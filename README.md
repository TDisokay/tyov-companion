# TYOV Companion _(tyov-companion)_

An unofficial digital companion for solo and multiplayer Thousand Year Old Vampire chronicles.

TYOV Companion tracks characters, memories, resources, journals, and prompt navigation without reproducing the book's prompt text or artwork. Bring your own copy of _Thousand Year Old Vampire_ and make the narrative decisions yourself; the application handles record keeping and enforces its documented game constraints.

## Table of Contents

- [Background](#background)
- [Install](#install)
- [Usage](#usage)
- [Configuration](#configuration)
- [Testing](#testing)
- [Project Structure](#project-structure)
- [Deployment](#deployment)
- [Security](#security)
- [Thanks](#thanks)
- [Contributing](#contributing)
- [License](#license)

## Background

The application supports three ways to play:

- Solo chronicles stored in the browser, with JSON import and export.
- Epistolary rooms where players write asynchronously in a shared world.
- Live rooms where players take turns together.

The project uses Next.js and React for the application, IndexedDB for local games, and Supabase Auth, PostgreSQL, and Realtime for multiplayer. The implementation follows _Thousand Year Old Vampire_ version 1.04. Interpretations and deliberate conventions are recorded in [the rules notes](docs/rules.md).

This companion is a bookkeeping tool rather than an automated prompt referee. The user interface includes the base prompt catalog, but players still interpret prompt prose and decide whether their narrative choices fit.

## Install

### Dependencies

Install Node.js 22 and npm. The required Node major version is also recorded in `.nvmrc`.

Clone the repository, then install the locked dependencies:

```sh
npm ci
```

Multiplayer additionally requires an existing Supabase project and a restricted PostgreSQL application login. Solo play has no external service dependency.

## Usage

Start the development server:

```sh
npm run dev
```

Open <http://127.0.0.1:3000>.

Solo records remain in browser storage for that origin. Export saves regularly before clearing browser data, changing computers, or moving the application to another domain.

Create a production build and run it locally with:

```sh
npm run build
npm start
```

## Configuration

Solo mode works with no environment variables. For multiplayer, copy the example file and fill in values from your Supabase project:

```sh
cp .env.example .env.local
```

On PowerShell, use:

```powershell
Copy-Item .env.example .env.local
```

| Variable                        | Purpose                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Public Supabase project URL used by the browser client                       |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase anonymous key used by the browser client                     |
| `DATABASE_URL`                  | Server-only connection string for the restricted `tyov_app` PostgreSQL login |
| `DATABASE_SSL`                  | PostgreSQL TLS mode; defaults to `verify-full` for certificate verification |
| `ROOM_CODE_SECRET`              | Stable server-only secret of at least 32 random characters                   |

Apply the SQL files in `supabase/migrations` in filename order. Keep `.env.local`, database credentials, and `ROOM_CODE_SECRET` out of version control.

After configuring the database, run the read-only deployment check:

```sh
node --env-file=.env.local scripts/check-db.mjs
```

The check verifies the runtime role, schema markers, selected grants, row-level security, and Realtime publication without changing application data. Use `DATABASE_SSL=verify-full` in production. The driver's `require` mode encrypts traffic but does not verify certificates; `disable` turns TLS off and is intended only for local databases. Existing configurations using `require` must be updated explicitly.

## Testing

Run the main verification suite:

```sh
npm run check
```

This runs TypeScript checking, domain and database tests, room-service tests, and a production build.

Install Chromium and run the browser tests with:

```sh
npx playwright install chromium
npm run test:app
```

`test:app` expects port 3000 to be free and explicitly disables Supabase configuration, even when `.env.local` is present. The separate suites cover configured multiplayer and multi-browser behavior:

```sh
npm run test:online
npm run test:ui
```

Real authentication, email delivery, TLS, and Realtime still require acceptance testing against your own Supabase project.

## Project Structure

| Path                  | Purpose                                                           |
| --------------------- | ----------------------------------------------------------------- |
| `src/app`             | Next.js pages, layouts, styles, and API routes                    |
| `src/client`          | Interactive application screens and browser integrations          |
| `src/components`      | Reusable interface components                                     |
| `src/application`     | Commands, use cases, and application contracts                    |
| `src/domain`          | Data types and pure game rules                                    |
| `src/server`          | Authentication, transactions, database mapping, and room services |
| `src/storage`         | Local saves, drafts, archives, and import/export                  |
| `supabase/migrations` | Ordered database schema and security migrations                   |
| `scripts`             | Database verification and standalone-build preparation            |
| `tests`               | Domain, database, service, and browser tests                      |

## Deployment

The Next.js configuration produces a standalone build suitable for container or Node.js hosting. Before deployment:

1. Apply every database migration in filename order.
2. Configure all five multiplayer environment variables on the host.
3. Run `npm run check`.
4. Run the read-only database check against the deployment database.

The repository root containing `README.md` and `package.json` must be the deployment root.

## Security

Only the Supabase URL and anonymous key belong in `NEXT_PUBLIC_` variables. Keep `DATABASE_URL` and `ROOM_CODE_SECRET` on the server. Production database connections should retain certificate verification, and the application login must remain restricted rather than using an owner or service-role connection.

Do not commit filled environment files, certificates, database backups, exported player records, or room invitation secrets. Report security issues privately to the repository maintainer rather than opening a public issue.

## Thanks

_Thousand Year Old Vampire_ was created by Tim Hutchings. This project is an independent, unofficial companion and does not include the game's prompt prose or artwork.

## Contributing

Use the repository issue tracker for questions and proposed changes. Before submitting a pull request, open an issue to confirm the change fits the project's direction.

Contributions should preserve the documented rule interpretations, keep multiplayer authorization on the server, and include focused tests for behavior changes. Run the following before submitting:

```sh
npm run check
```

## License

UNLICENSED. Copyright remains with the repository owner. No permission is granted to copy, modify, or distribute this repository unless the owner provides it separately.
