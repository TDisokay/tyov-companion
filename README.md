# Thousand Year Old Vampire companion

An unofficial Next.js application for solo chronicles, asynchronous letters and live multiplayer rooms. Bring your own copy of Tim Hutchings's book. Prompt prose and artwork are not included; players interpret prompt effects while the app tracks traits and enforces record constraints.

## Run locally

Use Node.js 22.12+ within the 22.x release line:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. Solo play works without configuration. Browser storage is local to this origin; export saves before switching computers or domains.

For multiplayer, copy `.env.example` to `.env.local` and configure your existing Supabase project. Never commit the filled environment file. Database migrations and complete setup instructions are in [the deployment guide](docs/phase-5-deployment.md).

## GitHub and Vercel

Follow [docs/github-vercel.md](docs/github-vercel.md). It includes the exact Git commands and hosting settings. The repository root must be the folder containing this README and `package.json`.

## Verify

```sh
npm run check
```

This checks TypeScript, engine/database tests, room-service integration and the production build. To run the actual application in Chromium:

```sh
npx playwright install chromium
npm run test:app
```

Browser tests expect no Supabase environment configuration and port 3000 to be free. Real Supabase Auth, SMTP, TLS and Realtime need the deployment guide's two-account acceptance checks on your own project.

## Source layout

| Directory | Purpose |
|---|---|
| `src/app` | Next.js pages, styles and API routes |
| `src/client`, `src/components` | Interactive screens and reusable components |
| `src/application`, `src/domain` | Commands, data types and pure game rules |
| `src/server` | Auth, transactions, database mapping and room services |
| `src/storage` | Local saves, drafts and export/import |
| `supabase/migrations` | Three ordered schema migrations; apply once |
| `scripts` | Read-only database check and optional standalone preparation |
| `tests` | Game, database, service and Next.js browser tests |

[Rules and source references](docs/rules.md) document the Diary-capacity discrepancy and other explicit interpretations. The UI implements the base catalog; alternate catalogs and arbitrary special containers are not exposed. This companion is not an automated prompt referee.

## Cleanup notes

- Preserved the latest JSON logging fix and batched database-query changes.
- Removed the Vite-only rehearsal app, its dependencies and historical component-demo tests. The real Next.js app/tests remain.
- Moved the shared stylesheet into `src/app/globals.css`.
- Replaced phase handoff instructions with this README and the GitHub/Vercel checklist.
- Added Node version and text-format configuration; expanded exclusions for local secrets, certificates, backups and generated output.

No database schema changes, dependency version upgrades, Git push or deployment are part of this cleanup. No license has been selected for you. Keep the repository private unless you choose appropriate terms for sharing it; the original game's content is not included.
