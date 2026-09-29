import postgres from "postgres";

if (process.argv.includes("--help")) {
  console.log(
    "Read-only deployment check: node --env-file=.env.local scripts/check-db.mjs",
  );
  process.exit(0);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Load your private environment file.");
  process.exit(1);
}
const sslMode = process.env.DATABASE_SSL ?? "verify-full";
if (!["require", "verify-full", "disable"].includes(sslMode)) {
  console.error("DATABASE_SSL must be require, verify-full, or disable.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, {
  max: 1,
  prepare: false,
  connect_timeout: 10,
  ssl: sslMode === "disable" ? false : sslMode,
});
try {
  await sql.begin("read only", async (tx) => {
    const [role] = await tx`select current_user as name, rolsuper, rolbypassrls,
      pg_has_role(current_user,'tyov_runtime','USAGE') as runtime
      from pg_roles where rolname=current_user`;
    if (
      !role ||
      role.name !== "tyov_app" ||
      role.rolsuper ||
      role.rolbypassrls ||
      !role.runtime
    )
      throw new Error(
        "Expected the restricted tyov_app login with inherited tyov_runtime privileges.",
      );
    const [schema] =
      await tx`select exists(select 1 from information_schema.columns
      where table_schema='public' and table_name='room_members' and column_name='active') as ready`;
    if (!schema.ready)
      throw new Error("Migration 0003 is missing or inaccessible.");
    await tx`select room_id from private.command_receipts limit 0`;
    await tx`select actor_id from private.creation_receipts limit 0`;
    const [permissions] = await tx`select
      has_table_privilege('authenticated','public.rooms','INSERT') as browser_insert,
      has_table_privilege('authenticated','public.rooms','UPDATE') as browser_update,
      has_table_privilege('authenticated','private.room_invites','SELECT') as invite_read,
      has_table_privilege(current_user,'public.rooms','UPDATE') as server_update`;
    if (
      permissions.browser_insert ||
      permissions.browser_update ||
      permissions.invite_read ||
      !permissions.server_update
    )
      throw new Error(
        "Unexpected application grants. Review migrations before use.",
      );
    const [rls] =
      await tx`select bool_and(relrowsecurity) as enabled from pg_class
      where oid in ('public.rooms'::regclass,'public.logs'::regclass,'public.journal_entries'::regclass)`;
    if (!rls.enabled)
      throw new Error("Required row-level security is disabled.");
    const [publication] =
      await tx`select exists(select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename='logs') as ready`;
    if (!publication.ready)
      throw new Error("public.logs is not published for Supabase Realtime.");
    console.log(
      "PASS: restricted login, migration markers, sampled grants/RLS and log publication. No data changed.",
    );
  });
} catch (error) {
  // Connection errors may contain infrastructure details; never print the URL.
  console.error(
    "Database check failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
