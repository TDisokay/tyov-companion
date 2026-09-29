import "server-only";
import { ProfileInput } from "../application/profile.ts";
import type { Profile, PlayerProfile } from "../domain/types.ts";
import { connection, type Queryable, type Row } from "./sql.ts";

export async function ensureProfile(db: Queryable, userId: string) {
  await db.query(
    "insert into public.profiles(id,display_name) values($1,$2) on conflict(id) do nothing",
    [userId, "Player"],
  );
}
export function playerProfile(row: Row): PlayerProfile {
  return {
    id: String(row.id),
    username: String(row.display_name),
    avatarUrl: String(row.avatar_url ?? ""),
    pronouns: String(row.pronouns ?? ""),
  };
}
function accountProfile(row: Row): Profile {
  return {
    ...playerProfile(row),
    bio: String(row.bio),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}
export async function readProfile(userId: string, run = connection) {
  return run(async (db) => {
    const rows = await db.query(
      `with inserted as (
        insert into public.profiles(id,display_name) values($1,$2)
        on conflict(id) do nothing returning *
      )
      select * from inserted
      union all
      select * from public.profiles where id=$1
      limit 1`,
      [userId, "Player"],
    );
    // A concurrent first request can win ON CONFLICT after this statement's
    // snapshot was taken. Read again with a fresh snapshot in that case.
    const row =
      rows[0] ??
      (
        await db.query("select * from public.profiles where id=$1", [userId])
      )[0];
    if (!row) throw new Error("Profile could not be loaded.");
    return accountProfile(row);
  });
}
export async function updateProfile(
  userId: string,
  raw: unknown,
  run = connection,
) {
  const data = ProfileInput.parse(raw);
  return run(async (db) => {
    const rows = await db.query(
      `insert into public.profiles(id,display_name,avatar_url,pronouns,bio)
       values($1,$2,$3,$4,$5)
       on conflict(id) do update set
         display_name=excluded.display_name,
         avatar_url=excluded.avatar_url,
         pronouns=excluded.pronouns,
         bio=excluded.bio
       returning *`,
      [userId, data.username, data.avatarUrl, data.pronouns, data.bio],
    );
    return accountProfile(rows[0]!);
  });
}
