# Release acceptance cases

The executable Phase 1 suite is `tests/schema.test.mjs`. It uses embedded PostgreSQL (PGlite) and a minimal stand-in for Supabase Auth roles. Run `npm ci`, `npm run typecheck`, then `npm test` from the project root to repeat it locally. These are local validation commands, not deployment steps.

Before calling the integrated application production-ready, add and run the following against an isolated real Supabase/PostgreSQL test environment:

- Full valid character creation succeeds; incomplete creation fails. Creation-to-playing is irreversible through normal commands.
- Cross-room foreign keys fail for every owned row, including journal-to-resolution links.
- Two independent connections competing for the final Diary space cannot both succeed.
- Two reservations for the same shared prompt allocate distinct entries in order; exhausted entries advance.
- A retry after a dropped response returns the same roll and resolution, including when its expected revision is now old.
- Reusing an idempotency key with different content fails.
- A lost response after a successful Resource transfer cannot apply it twice.
- Membership revocation during an operation fails at the transactional authorization check.
- Owner, member, outsider, anonymous and revoked-user access is tested for every exposed table.
- Room-visible letters are readable by members; private journals never appear in event payloads or another player's export.
- Browser users cannot write game rows, mutate membership, read join-code digests or call a privileged internal function.
- Join codes expire, revoke and rotate; use limits and rate limits hold under concurrent joins.
- Live commands from an inactive player fail; disconnect/reconnect preserves turn and pending roll.
- Realtime reconnect detects revision gaps and refetches, including after token expiry.
- Prompt-authorized slot increases/decreases, permanent promotion, Diary transfer conflicts, and alternate container capacities work atomically.
- Diary loss archives all its Memories; permanent Memories cannot be erased by a bulk loss command.
- Solo browser reload, concurrent tabs, quota/storage failure, archive roundtrip and versioned import migration preserve data.

The real deployment guide and application integration remain Phase 4/5 deliverables.
