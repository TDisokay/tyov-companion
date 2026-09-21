# Push to GitHub and import into Vercel

This cleaned package preserves the latest room-log JSON and batched-query fixes. It contains no credentials, dependency folder, compiled build, Git history, or remote configuration. Your existing project folder remains your backup. Copy your local `.env.local` into this working copy only if you need local testing; never commit it. Keep certificates outside the repository.

## Check locally

Use Node 22 (22.12 or newer), open a terminal in the folder containing `package.json`, then run:

```sh
npm ci
npm run check
```

Optional browser tests: `npx playwright install chromium`, then `npm run test:app` with Supabase variables unset and port 3000 free. The historical Vite demo and its six component-only tests have been removed; the real Next.js browser tests remain.

## Create an empty private GitHub repository

On GitHub, create a private repository named `tyov-companion`. Leave its README/license/gitignore initialization options unchecked because this folder already contains the project files. Do not upload the ZIP itself or the book PDF.

In this extracted folder:

```sh
git init
git branch -M main
git add .
git status
git diff --cached --name-only
```

Review the filenames. `.env.local`, certificates, `node_modules`, `.next`, `.vercel`, database dumps and personal game exports must not appear. The tracked `.env.example` must remain blank/placeholders. Then:

```sh
git commit -m "Prepare TYOV companion for Vercel"
git remote add origin https://github.com/YOUR_USERNAME/tyov-companion.git
git push -u origin main
```

Replace `YOUR_USERNAME`. Use GitHub's normal authentication flow. In Windows Command Prompt, `npm.cmd` can be used if PowerShell blocks `npm.ps1`.

For an existing repository, copy these files into a new branch of your checkout, preserve its `.git`, and review removals rather than initializing another repository or force-pushing. Ignore rules do not untrack previously committed secrets. If a credential was already pushed, rotate it; deleting the current file does not erase its history.

## Import into Vercel

1. Choose Add New → Project and import the repository.
2. Set Framework Preset to **Next.js** and Root Directory to **`.`**, where `package.json` sits.
3. Use Node **22.x**, Install Command **`npm ci`**, Build Command **`npm run build`**, and the default Next.js output directory. No custom `vercel.json` is needed.
4. Add the five variables listed below to Production, then deploy yourself. Keep production secrets out of untrusted preview deployments; use a separate Supabase project for preview multiplayer.
5. Point Supabase Auth's Site URL/allowed redirects to the final HTTPS address. Run the two-account acceptance checklist in [the deployment guide](phase-5-deployment.md).

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Your project HTTPS URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public publishable/anon key |
| `DATABASE_URL` | Restricted `tyov_app` login through the transaction pooler |
| `DATABASE_SSL` | `require` |
| `ROOM_CODE_SECRET` | Your existing stable random secret |

Choose a Vercel function region near your Supabase database using the project's region settings. A database on another continent can make a sequence of queries slow. Public variables require a rebuild after changes. Use `DATABASE_SSL=require` with the Supabase transaction pooler on Vercel; this encrypts the connection and matches Supabase's serverless Postgres.js guidance. A Windows `NODE_EXTRA_CA_CERTS` path does not exist on Vercel, so do not copy that local path into hosting settings. `verify-full` additionally verifies server identity but requires the Supabase root certificate to be available to the deployed Node process. Never use `DATABASE_SSL=disable` or `NODE_TLS_REJECT_UNAUTHORIZED=0` in production.

If your database is already configured, **do not rerun the three creation migrations** just because you cleaned the repository. No schema migration is introduced by this cleanup. Preserve your existing `ROOM_CODE_SECRET` so invitation-code hashes remain usable.

Vercel supports Next.js without a custom adapter: [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs). Node version configuration: [supported runtimes](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

Nothing has been pushed or deployed on your behalf. This package reflects the latest saved project archive; changes that exist only on your computer need to be merged before pushing.
