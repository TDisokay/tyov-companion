# Phase 5 — Self-deployment guide

**For the cleaned repository:** begin with [github-vercel.md](github-vercel.md). The working folder is now `tyov-companion`; the application itself and migrations are unchanged. The historical Vite preview is removed. Any old phase-folder name below refers to the folder containing `package.json`.

Follow these steps in order. You perform the account creation, SQL execution and deployment. Nothing in this package automatically deploys the app. The main route uses Vercel for Next.js and Supabase for PostgreSQL, Auth and Realtime; these services are separate.

## 1. Prepare the application

Extract `tyov-companion.zip`. Open a terminal in the extracted `tyov-companion` folder—the folder containing `package.json`. Install Node.js 22.12 or newer within the 22.x release line, then check and install:

```sh
node --version
npm --version
npm ci
npm run dev
```

Open http://127.0.0.1:3000 and create a solo character. Refresh to check persistence. Export a save. Stop the server with Ctrl+C when finished.

Use the same hostname consistently: `localhost` and `127.0.0.1` have separate browser storage. Local solo saves will not automatically appear on your eventual hosted domain; export locally and import on that domain. Do the same before changing domains later.

## 2. Create a Supabase project

1. Sign in at [Supabase](https://supabase.com/dashboard), create a new project and wait for it to become ready. Use a dedicated project for this application.
2. Choose a region near your intended application-server region and players. Store the project’s administrator database password securely; it is not the application login password you will create below.
3. Record the project URL, project reference and public API key from the project’s Connect dialog or Settings → API Keys. Prefer a publishable key (`sb_publishable_...`). Put it in this app’s existing variable `NEXT_PUBLIC_SUPABASE_ANON_KEY`; keep that variable name even though its value is a publishable key. A legacy `anon` key also works while enabled. Never use a secret or `service_role` key there. [Supabase key types](https://supabase.com/docs/guides/getting-started/api-keys)
4. Check the current plan’s database, Auth, Realtime and backup limits. This guide does not assume a permanently free production service.

## 3. Apply the schema once

In the project’s SQL Editor, run the complete contents of each file separately, in this order, using the project’s administrative SQL role:

1. `supabase/migrations/0001_domain.sql`
2. `supabase/migrations/0002_creation.sql`
3. `supabase/migrations/0003_runtime.sql`

Each file has its own transaction. Wait for success before proceeding. These are **not rerunnable setup scripts**. If this project already has the Phase 4 migrations, skip the files already applied. There are no new Phase 5 schema migrations. Keep a record of successful filenames; manual SQL Editor execution does not register Supabase CLI migration history.

After an error, use a fresh SQL Editor execution (or `rollback;` if a persistent session remains in a failed transaction), correct the cause and rerun only the failed file. Do not drop tables to resolve an “already exists” message. Do not combine this manual workflow with `supabase db push` until its migration history has been reconciled.

The schema includes RLS and intentionally prevents direct browser writes. Leave these protections enabled. Do not expose the `private` schema through the Data API.

## 4. Create the application database login

`tyov_runtime` is a permission group created by migration 0003. Create a separate login that inherits it. Generate **two different** random values locally by running this command twice:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Store the first as your application database password; store the second as `ROOM_CODE_SECRET`. These generated values are secrets. Do not share their output or commit them.

In the SQL Editor, replace `PASTE_FIRST_RANDOM_VALUE` below with the first value, then execute:

```sql
create role tyov_app
  login inherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls
  password 'PASTE_FIRST_RANDOM_VALUE';
grant tyov_runtime to tyov_app;
grant connect on database postgres to tyov_app;
```

Use an actual random value, not the placeholder. Do not grant this role to `anon`, `authenticated` or an end user. Do not run the app with the administrator `postgres` password. This login is powerful within the app’s own tables, so keep it server-only. Review/delete the saved SQL snippet containing the password once you have stored it securely. [PostgreSQL roles in Supabase](https://supabase.com/docs/guides/database/postgres/roles)

## 5. Build the server connection string

For Vercel, open **Connect → Transaction pooler** in Supabase. Copy the real host and port from that dialog. Replace the username with `tyov_app.PROJECT_REF` and use the application password from step 4. Keep the database name `postgres`.

Template only:

```text
postgresql://tyov_app.PROJECT_REF:APP_PASSWORD@POOLER_HOST:6543/postgres
```

Replace every uppercase placeholder; do not construct the pooler host from the region. Hexadecimal passwords from step 4 require no special URL escaping. Other passwords must be percent-encoded if they contain URL-reserved characters. The application already disables prepared statements for transaction pooling. [Connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres)

A custom pooler username uses `ROLE.PROJECT_REF`. A direct connection instead uses only `tyov_app` and the direct hostname/port. For a persistent server, use direct connectivity when supported by its network, or the shared session pooler for IPv4-only connectivity. [Supavisor username and mode format](https://supabase.com/docs/guides/troubleshooting/supavisor-faq-YyP5tI)

For a Vercel/serverless deployment, use `DATABASE_SSL=require` with the transaction pooler. This encrypts the connection and matches Supabase's serverless Postgres.js guidance. `verify-full` additionally verifies server identity, but requires the project root certificate from Supabase Database settings to be available to the deployed Node process. For local or persistent hosts, `NODE_EXTRA_CA_CERTS` may point to that PEM file using an absolute path. A Windows certificate path does not exist on Vercel. Never use `DATABASE_SSL=disable` or `NODE_TLS_REJECT_UNAUTHORIZED=0` in production.

## 6. Configure email/password authentication

In Supabase Authentication settings:

1. Enable the Email provider and email/password signups. Keep email confirmation enabled for public registration.
2. Set the Site URL to `http://127.0.0.1:3000` while testing locally. You will replace it with the final HTTPS site URL after deployment. Use a separate Supabase project for ongoing development once production is in use.
3. Add only the local/final redirect URLs you actually use. Avoid broad production wildcard redirects. This app uses client-side email/password Auth, not OAuth or an SSR callback route; no `/auth/callback` endpoint needs to be invented.
4. Configure custom SMTP: enter the provider’s host, port, username, password and sender identity. Complete any sender-domain verification the provider requires, then send a confirmation to a test address outside your Supabase team.

Supabase’s default email service restricts recipients to authorized project-team addresses and is not a production mail service. SMTP credentials belong in Supabase Auth settings, not in the app’s public variables. [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)

The app’s signup form requires a password of at least twelve characters. After confirming their email, players can return to `/login` and sign in. Keep the default confirmation template’s confirmation URL behavior unless you deliberately implement a different flow. The current UI has no password-reset screen; plan account support accordingly. [Auth URL configuration](https://supabase.com/docs/guides/auth/redirect-urls)

## 7. Confirm Realtime publication

Migration 0001 adds `public.logs` to `supabase_realtime` when that publication exists. Verify in the SQL Editor:

```sql
select pubname, schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public' and tablename = 'logs';
```

Expected: one row. If there is no row, enable replication for `public.logs` in Supabase’s Realtime/replication settings, or, if the publication exists, run:

```sql
alter publication supabase_realtime add table public.logs;
```

Do not rerun that statement if the table is already published. No other game tables or private journals need publication: log notifications cause an authorized snapshot reload. [Postgres Changes setup](https://supabase.com/docs/guides/realtime/postgres-changes)

## 8. Connect the app locally

Copy `.env.example` to `.env.local` in the project root. File names beginning with a dot may be hidden by your file manager. Use these exact names:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLIC_KEY
DATABASE_URL=YOUR_RESTRICTED_CONNECTION_STRING
DATABASE_SSL=require
ROOM_CODE_SECRET=YOUR_SECOND_RANDOM_VALUE
```

The first two values are public browser configuration. The database URL and room-code secret are server-only. The secret must remain stable across application instances and restarts; changing it invalidates existing invitation-code digests.

Then run:

```sh
node --env-file=.env.local scripts/check-db.mjs
npm run dev
```

The first command uses your database login for read-only checks of role inheritance, migration markers, selected grants/RLS and the Realtime publication. It does not insert data or prove full security. Expected output starts with `PASS`. If it fails, fix the reported configuration before continuing.

Open `/login`, create/confirm two accounts in separate browser profiles, and test the checklist in step 11 locally. Stop/restart `npm run dev` whenever environment variables change.

## 9. Put the source in a private Git repository

Create an empty private repository in your chosen Git hosting service. From the folder containing `package.json`, run:

```sh
git init
git add .
git status
git diff --cached --name-only
```

Review the list before committing. `.env.local`, `node_modules`, `.next`, generated test output, private SQL snippets, database dumps and CA/private-key files must not be included. `.env.example` contains placeholders and is intended to be committed. Never include the book PDF in this repository.

After review:

```sh
git commit -m "Add Thousand Year Old Vampire companion"
git branch -M main
git remote add origin YOUR_PRIVATE_REPOSITORY_URL
git push -u origin main
```

Replace the repository URL. If you already use Git, preserve the existing repository and remote rather than repeating initialization.

## 10. Deploy on Vercel yourself

1. Sign in to Vercel and import the private repository as a new project.
2. Select **Next.js** as the framework. Set the root directory to the folder containing `package.json`—normally the repository root if you followed step 9.
3. Select Node.js **22.x** in project settings. Use `npm ci` for installation and `npm run build` for the build. Leave the output directory at the Next.js default. Do not choose static export: multiplayer needs the Node API routes.
4. Add all five variables from step 8 to the **Production** environment. Use exact values without surrounding quotes. Treat `DATABASE_URL` and `ROOM_CODE_SECRET` as sensitive secrets. No Supabase service-role key is required.
5. Do not attach production database credentials to untrusted preview builds. Leave preview multiplayer unconfigured or use a separate development Supabase project.
6. Choose **Deploy**. When Vercel reports success, open the generated HTTPS URL. If it fails, use the build/runtime logs and the troubleshooting table below.
7. Set Supabase Auth’s Site URL to this exact production HTTPS URL and add the required redirect URL. Repeat this update if you later use a custom domain.
8. Repeat step 11 on the deployed URL before sharing it with your group.

Vercel provides a native Next.js deployment path. The standalone output setting in this project also supports the optional Node route below; you do not need to upload `.next/standalone` manually to Vercel. [Next.js hosting](https://vercel.com/docs/frameworks/full-stack/nextjs)

After changing environment variables, redeploy. In particular, the `NEXT_PUBLIC_` values are baked into the browser build; changing only a running process’s environment does not update those client values. Keep production/preview values separate. [Vercel environment settings](https://vercel.com/docs/environment-variables)

## 11. Acceptance checklist

Use two real accounts in different browser profiles, plus a signed-out profile. Use a disposable test room; do not risk a real chronicle for testing.

- **Solo:** create a vampire, resolve an entry, refresh, export JSON/Markdown, import JSON as a separate copy.
- **Live room:** owner creates a room and shares its code; both players create vampires; owner starts. The other player cannot act out of turn. A committed dice roll appears in the other browser before the first player finishes writing. Resolving advances the turn.
- **Epistolary room:** both players can reserve prompts and write independently. Shared Characters/Resources agree after reload. Submitted letters are visible to both.
- **Conflict:** load the same room in two tabs; cause one to change it before submitting from the other. The stale submission must fail and preserve the draft. Review and retry. Confirm no duplicate resolution or reroll.
- **Privacy:** a private journal written in a live room is absent from the other member’s snapshot and journal view. An outsider opening the room URL receives no record. A signed-out API request returns 401.
- **Recovery:** disconnect/reconnect; the pending prompt returns with its original dice. Confirm updates arrive promptly with a working WebSocket, not merely on the fifteen-second fallback poll.
- **Invites/access:** rotate the code while waiting; the old code fails for a new member. Starting closes joins. Leaving removes access and keeps the departing vampire archived.
- **Memory rules:** a full Memory cannot receive a fourth Experience; new Memories require displacement or an available slot. Diary storage freezes additions; losing the Diary forgets its contents. Permanent Memories cannot be rewritten or forgotten.

Local Phase 4 checks passed: 63 engine/database/service tests, 9 browser scenarios and the production build. Those did not contact Supabase Auth/Realtime or simulate independent networked database connections. The checklist above is still your production acceptance gate.

## 12. Updates, backups and recovery

Before upgrades, save a Git release/tag and export solo games. For online data, use the Supabase backup facilities appropriate to your plan and confirm how to restore a backup into a separate test project. Include all application tables in `public`, the `private` schema, Auth user identities and role definitions in your recovery plan. Recreate/restrict the application login after a restore as needed. A dump of just `public.rooms` is not a recoverable game backup. Store app secrets separately and securely. [Supabase backup behavior](https://supabase.com/docs/guides/platform/backups)

Do not run migrations automatically on every server start. Review new migrations, back up first, apply once and deploy the matching app release. Roll back application code through your host only if it remains compatible with the current schema; a code rollback does not undo SQL migrations.

The app currently archives rooms and traits rather than offering hard deletion. Do not remove Auth users from Supabase casually: their IDs are referenced by profiles and rooms. Password reset/account deletion/owner transfer need an explicit operator workflow before offering them as product features.

For a database-password rotation, update `tyov_app` through your administrator connection, update `DATABASE_URL` in the host, and redeploy/restart. For an invitation-secret rotation, update every instance consistently and tell owners to rotate their waiting-room invitations afterward. Do not prune command receipts casually: they make retries idempotent.

## Troubleshooting

| Symptom | Check |
|---|---|
| `npm` not recognized | Install Node, reopen the terminal and check `node --version` |
| PowerShell blocks `npm.ps1` | Use `npm.cmd ci` / `npm.cmd run dev`, or use Command Prompt; no broad execution-policy change is needed |
| Port 3000 is busy | Stop the other server or use `npm run dev -- --port 3001`; update local Auth URL for that test |
| “Multiplayer is not configured” | Both public Supabase values must exist before the Next.js build; restart/redeploy |
| Email address not authorized / confirmation absent | Configure SMTP and verify sender identity; default delivery does not support arbitrary player addresses |
| Login says session expired | Confirm email, sign in again, and ensure frontend and server use the same Supabase project |
| Authentication fails on the database connection | Use the `tyov_app` password, correct pooled username and exact Connect host/port |
| Database certificate error | Fix endpoint/trust-chain configuration; keep certificate verification enabled |
| “Permission denied” | Apply migration 0003 and verify inherited `tyov_runtime`; do not fix by granting browser writes |
| Room fails but solo works | Run `check-db.mjs`, then inspect host runtime and Supabase logs without sharing secrets |
| Feed updates only after a delay | Confirm `public.logs` publication, member RLS, signed-in WebSocket and network proxy support |
| 409 room changed | Reload, review retained draft, resubmit; do not overwrite with a stale snapshot |
| 429 too many requests | Wait a minute; look for duplicate tabs or aggressive clients before changing limits |
| “Relation already exists” in setup | Determine which migration already succeeded; do not drop a working database |
| Online game absent from another device | Sign into the same account/project; local solo records require export/import |

## Optional: host the standalone Node server

This is an alternative to step 10 for an operator with an existing Node host and HTTPS reverse proxy. It still uses the configured Supabase backend. Build on the same OS/architecture family as the target host and inject the public configuration before building:

```sh
npm ci
npm run build
node scripts/prepare-standalone.mjs
```

The preparation script copies `.next/static` and, when present, `public` into the standalone output. Next.js does not include those assets automatically. [Standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)

Transfer the **contents** of `.next/standalone` to a release directory on your server. Inspect the output first and exclude any `.env*` files; provide secrets through the server’s environment/secret facility. From that release directory, launch under your process supervisor:

```sh
node server.js
```

Configure `NODE_ENV=production`, `PORT=3000`, `HOSTNAME=127.0.0.1` and all application variables in that supervisor. If a container must accept traffic on its network interface, use `HOSTNAME=0.0.0.0` with the platform’s access controls. Put an HTTPS reverse proxy in front, arrange automatic restarts, and point your domain at that host. Set Supabase’s Site URL to its final HTTPS origin. Do not expose an unencrypted public server as the final installation: browser cryptography and secure sessions depend on a trustworthy origin.

The exact process-supervisor, DNS and TLS steps depend on your chosen host; the Vercel route above is the complete managed-hosting walkthrough. No Docker image, server, DNS record, account or deployment was created while preparing this guide.
