# Phase 4 validation

Historical validation record. In the cleaned repository, the Vite rehearsal and its six component-only tests were removed. Use `npm run check` and `npm run test:app` for the retained application. The recorded live-Supabase limitations still apply.

## Executable checks

| Command | Coverage |
|---|---|
| `npm run typecheck` | Strict TypeScript, including UI and server boundaries |
| `npm test` | 62 passing Node tests, including the nested PostgreSQL constraint suite |
| `npm run test:services` | Room-service integration against real PostgreSQL semantics through PGlite |
| `npm run test:app` | Next.js browser creation, draft recovery, trait change, resolution, reload, export/import, gained-slot placement, phone layout and unauthenticated API |
| `npm run build` | Optimized Next.js production compilation and route generation |

The persistence test exercises the actual migration chain and `tyov_runtime` role, creation activation, normalized snapshot roundtrips, Diary-to-permanent transitions, unchanged permanent rows, large revisions, outsider read restrictions and forbidden browser writes.

The service integration tests the actual create/join/read/command functions with injected database transactions: invalid invitations, duplicate creation retries, conflicting request bodies, unauthorized room reads, owner-only start, live-turn restrictions, duplicate reservations, stale revisions, journal redaction and leaving. Auth users are fixtures; it does not contact Supabase Auth. PGlite runs PostgreSQL in-process; it does not reproduce simultaneous network connections or a hosted Supabase installation.

## Before production use

Perform these checks on your configured project in Phase 5:

1. Register and confirm two test accounts in separate browser profiles; sign in and sign out.
2. Create and join both room modes; verify outsiders cannot read room data through either API or Supabase.
3. Start live play, attempt an out-of-turn action, and watch a committed dice roll arrive in the other browser.
4. Compose two async responses, submit against a stale revision, and verify the draft remains for review.
5. Disconnect/reconnect, rotate invitations, and verify expiry/revoked access and private journal filtering.
6. Exercise two genuinely concurrent submissions; verify only one expected-revision update commits and both retries remain safe.
7. Verify database TLS, email delivery, application secrets, HTTPS, backup restoration and hosting resource limits.

No live Supabase credentials were supplied or used. These production checks are pending, not implied by passing local tests. No application has been deployed.
