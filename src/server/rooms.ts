import "server-only";
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
} from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { Envelope, NewRoom, JoinRoom } from "../application/contracts.ts";
import { executeGame, type Actor } from "../application/commands.ts";
import { emptyGame } from "../application/create.ts";
import { transaction, type Queryable } from "./sql.ts";
import { loadSnapshot, persistDelta, type RoomView } from "./persistence.ts";
import { HttpError } from "./http.ts";
const runtime = {
  id: randomUUID,
  now: () => new Date().toISOString(),
  integer: (min: number, max: number) => randomInt(min, max + 1),
};
const digest = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
function secret() {
  const key = process.env.ROOM_CODE_SECRET;
  if (!key || key.length < 32)
    throw new HttpError(503, "Invitation service is not configured.");
  return key;
}
// Deterministic, secret-derived code supports retries without storing plaintext.
function invitation(room: string, nonce: string) {
  return createHmac("sha256", secret())
    .update(`${room}:${nonce}`)
    .digest("hex")
    .slice(0, 20)
    .toUpperCase();
}
function codeDigest(code: string) {
  return createHmac("sha256", secret())
    .update(code.trim().toUpperCase())
    .digest("hex");
}
async function profile(db: Queryable, user: User) {
  await db.query(
    "insert into public.profiles(id,display_name) values($1,$2) on conflict(id) do nothing",
    [user.id, "Player"],
  );
}
async function membership(db: Queryable, id: string, user: string) {
  const rows = await db.query(
    "select * from public.room_members where room_id=$1 and user_id=$2 and active",
    [id, user],
  );
  if (!rows.length)
    throw new HttpError(403, "You do not have access to this room.");
}
async function bump(
  db: Queryable,
  id: string,
  user: string,
  summary: string,
  details: Record<string, unknown> = {},
) {
  const rows = await db.query(
    "update public.rooms set revision=revision+1 where id=$1 returning revision::text",
    [id],
  );
  const revision = String(rows[0]!.revision);
  await db.query(
    "insert into public.logs(id,room_id,revision,event_index,actor_id,kind,payload) values($1,$2,$3,0,$4,$5,$6::jsonb)",
    [randomUUID(), id, revision, user, "activity", { summary, ...details }],
  );
  return revision;
}
async function issue(db: Queryable, room: string, nonce: string) {
  const code = invitation(room, nonce);
  await db.query(
    `insert into private.room_invites(room_id,code_digest,expires_at,use_limit,uses) values($1,$2,now()+interval '7 days',11,0) on conflict(room_id) do update set code_digest=excluded.code_digest,expires_at=excluded.expires_at,revoked_at=null,uses=0,use_limit=11`,
    [room, codeDigest(code)],
  );
  return code;
}
export async function createRoom(user: User, raw: unknown, run = transaction) {
  const data = NewRoom.parse(raw);
  return run(async (db) => {
    await profile(db, user);
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
      user.id,
    ]);
    const receipts = await db.query(
      "select * from private.creation_receipts where actor_id=$1 and command_id=$2",
      [user.id, data.commandId],
    );
    if (receipts[0]) {
      if (receipts[0].request_digest !== digest(data))
        throw new HttpError(409, "This request identifier was already used.");
      const result = receipts[0].result as { id: string };
      return { ...result, joinCode: invitation(result.id, data.commandId) };
    }
    const id = randomUUID();
    await db.query(
      "insert into public.rooms(id,owner_id,title,mode,dice_count,allow_theft) values($1,$2,$3,$4,$5,$6)",
      [id, user.id, data.title, data.mode, data.diceCount, data.allowTheft],
    );
    await db.query(
      "insert into public.room_members(room_id,user_id,seat) values($1,$2,0)",
      [id, user.id],
    );
    const base = emptyGame(id, data.title, data.mode);
    await persistDelta(db, { ...base, prompts: [] }, base);
    const joinCode = await issue(db, id, data.commandId);
    await bump(db, id, user.id, "Created the room.");
    await db.query(
      "insert into private.creation_receipts values($1,$2,$3,$4::jsonb)",
      [user.id, data.commandId, digest(data), { id }],
    );
    return { id, joinCode };
  });
}
export async function joinRoom(user: User, raw: unknown, run = transaction) {
  const data = JoinRoom.parse(raw);
  return run(async (db) => {
    await profile(db, user);
    const hash = codeDigest(data.code);
    const found = await db.query(
      "select room_id from private.room_invites where code_digest=$1",
      [hash],
    );
    const id = found[0]?.room_id;
    if (!id) throw new HttpError(400, "Invitation is invalid or expired.");
    const rooms = await db.query(
      "select *,revision::text as revision from public.rooms where id=$1 for update",
      [id],
    );
    const old = await db.query(
      "select active from public.room_members where room_id=$1 and user_id=$2",
      [id, user.id],
    );
    if (old[0]?.active) return { id };
    if (old.length || rooms[0]?.status !== "creation")
      throw new HttpError(400, "This room no longer accepts new members.");
    const valid = await db.query(
      `select * from private.room_invites where room_id=$1 and code_digest=$2 and revoked_at is null and expires_at>now() and (use_limit is null or uses<use_limit)`,
      [id, hash],
    );
    if (!valid.length)
      throw new HttpError(400, "Invitation is invalid or expired.");
    const seats = await db.query(
      "select count(*)::int as n,coalesce(max(seat),-1)+1 as seat from public.room_members where room_id=$1",
      [id],
    );
    if (Number(seats[0]?.n) >= 12)
      throw new HttpError(400, "This room is full.");
    await db.query(
      "insert into public.room_members(room_id,user_id,seat) values($1,$2,$3)",
      [id, user.id, seats[0]!.seat],
    );
    await db.query(
      "update private.room_invites set uses=uses+1 where room_id=$1",
      [id],
    );
    await bump(db, String(id), user.id, "A player joined.");
    return { id };
  });
}
export async function listRooms(user: string, run = transaction) {
  return run((db) => listRoomsQuery(db, user));
}
export async function listRoomsQuery(db: Queryable, user: string) {
  return db.query(
    "select r.id,r.title,r.mode,r.status from public.rooms r join public.room_members m on m.room_id=r.id where m.user_id=$1 and m.active order by r.created_at desc",
    [user],
  );
}
async function roomView(
  db: Queryable,
  id: string,
  user: string,
  view: RoomView = "full",
) {
  const state = await loadSnapshot(db, id, view);
  state.journal = state.journal.map((j) => ({ ...j, visibility: "room" }));
  const rows = await db.query(
    "select r.owner_id,m.user_id,m.seat from public.rooms r join public.room_members m on m.room_id=r.id where r.id=$1 and m.active order by m.seat",
    [id],
  );
  return {
    state,
    ownerId: String(rows[0]!.owner_id),
    members: rows.map((m) => ({
      userId: String(m.user_id),
      seat: Number(m.seat),
    })),
  };
}
export async function readRoom(
  id: string,
  user: string,
  run = transaction,
  view: RoomView = "full",
) {
  return run(async (db) => {
    await db.query("select id from public.rooms where id=$1 for share", [id]);
    await membership(db, id, user);
    return roomView(db, id, user, view);
  });
}
export async function roomCommand(
  id: string,
  user: User,
  raw: unknown,
  run = transaction,
  view: RoomView = "full",
) {
  const data = Envelope.parse(raw);
  return run(async (db) => {
    const rooms = await db.query(
      "select *,revision::text as revision from public.rooms where id=$1 for update",
      [id],
    );
    if (!rooms.length) throw new HttpError(404, "Room not found.");
    await membership(db, id, user.id);
    const receipts = await db.query(
      "select * from private.command_receipts where room_id=$1 and actor_id=$2 and command_id=$3",
      [id, user.id, data.commandId],
    );
    if (receipts[0]) {
      if (receipts[0].request_digest !== digest(data))
        throw new HttpError(
          409,
          "Request identifier reused with different data.",
        );
      const result = receipts[0].result as object;
      return {
        ...result,
        ...(await roomView(db, id, user.id, view)),
        ...(data.command.kind === "rotateInvite"
          ? { joinCode: invitation(id, data.commandId) }
          : {}),
      };
    }
    if (String(rooms[0]!.revision) !== data.expectedRevision)
      throw new HttpError(
        409,
        "The room changed. Reload it, review your draft, and submit again.",
      );
    const state = await loadSnapshot(
        db,
        id,
        data.command.kind === "saveRecord" ||
          data.command.kind === "deleteRecord"
          ? "full"
          : "prompt",
      ),
      members = await db.query(
        "select user_id from public.room_members where room_id=$1 and active order by seat",
        [id],
      );
    const actor: Actor = {
      userId: user.id,
      owner: rooms[0]!.owner_id === user.id,
      vampireId: state.vampires.find((v) => v.playerId === user.id)?.id ?? null,
      memberCount: members.length,
      turnOrder: members.flatMap((m) =>
        state.vampires.filter((v) => v.playerId === m.user_id).map((v) => v.id),
      ),
    };
    let summary = "",
      joinCode: string | undefined,
      details: Record<string, unknown> = {};
    if (data.command.kind === "rotateInvite") {
      if (!actor.owner || state.game.status !== "creation")
        throw new HttpError(
          403,
          "Only the owner of a waiting room can rotate its invitation.",
        );
      joinCode = await issue(db, id, data.commandId);
      summary = "Rotated the invitation.";
    } else if (data.command.kind === "leave") {
      if (actor.owner)
        throw new HttpError(
          400,
          "As owner, close the room instead of leaving.",
        );
      await db.query(
        "update public.room_members set active=false where room_id=$1 and user_id=$2",
        [id, user.id],
      );
      const after = structuredClone(state),
        v = after.vampires.find((v) => v.id === actor.vampireId);
      if (v) {
        v.status = "ended";
        v.endingReason = "The player left the room.";
      }
      if (after.liveTurn?.vampireId === v?.id) {
        const next = actor.turnOrder.find(
          (vid) =>
            vid !== v?.id &&
            after.vampires.some((x) => x.id === vid && x.status === "playing"),
        );
        after.liveTurn = next
          ? {
              gameId: id,
              vampireId: next,
              turnNumber: (BigInt(after.liveTurn!.turnNumber) + 1n).toString(),
            }
          : null;
      }
      if (
        after.game.status === "playing" &&
        after.vampires.every((x) => x.status === "ended")
      )
        after.game.status = "ended";
      await persistDelta(db, state, after);
      summary = "A player left the room.";
    } else {
      try {
        const result = executeGame(state, data.command, actor, runtime);
        if (
          data.command.kind === "saveRecord" ||
          data.command.kind === "deleteRecord"
        )
          await db.query("select set_config('tyov.record_edit','on',true)");
        let before = state;
        for (const step of result.steps) {
          await persistDelta(db, before, step);
          before = step;
        }
        summary = result.summary;
        details = result.details;
      } catch (e) {
        throw new HttpError(
          400,
          e instanceof Error ? e.message : "Invalid game command.",
        );
      }
    }
    const revision = await bump(db, id, user.id, summary, details);
    const result = { revision };
    await db.query(
      "insert into private.command_receipts(room_id,actor_id,command_id,request_digest,result) values($1,$2,$3,$4,$5::jsonb)",
      [id, user.id, data.commandId, digest(data), result],
    );
    return {
      ...result,
      ...(data.command.kind === "leave"
        ? {}
        : await roomView(db, id, user.id, view)),
      ...(joinCode ? { joinCode } : {}),
    };
  });
}
