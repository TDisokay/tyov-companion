# Release 0.5.0 verification

Validated on 2026-09-21.

- Node 22.23.2: `npm run check` passed (TypeScript, 63 engine/application/PostgreSQL-constraint tests, one room-service test containing authorization/invitation/idempotency scenarios, and optimized Next.js build).
- Real Next.js solo browser suite: creation, a trait effect, draft reload, resolution, export/import, new Memory slot placement, phone overflow, and unauthenticated API rejection.
- Four mocked online browser scenarios at 320, 390, 768, and 1440 pixels: per-vampire NPC relationships, shared-pool search, Resource-holder filtering, dedicated Shared/Room separation, signed-in navigation, initial dice movement from 1 to 4, and sign-out navigation/session clearance.
- Inspected generated desktop Shared and phone Prompt screenshots. Mobile game navigation uses visible compact buttons instead of clipped horizontal links.
- Engine regression cases verify opening positive/zero/negative movement and unchanged resumption of a legacy null-roll reservation.

The online browser suite intercepts auth and room API traffic; it is not a hosted Supabase or Realtime end-to-end test. No production credentials were used, no remote data changed, and no deployment was performed. Follow the two-account hosted acceptance steps in UPDATE-v0.5.0.md.
