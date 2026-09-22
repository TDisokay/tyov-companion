import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  createRoom,
  joinRoom,
  listRooms,
  readRoom,
  roomCommand,
} from "../../dist/server/rooms.js";
import { emptyDraft } from "../../dist/components/prompts/model.js";
const creation = {
  name: "Ada",
  origin: "A scribe.",
  chronology: "1200",
  skills: ["Writing", "Hunting", "Hiding"],
  resources: ["Home", "Coins", "Seal"].map((description) => ({
    description,
    stationary: false,
  })),
  mortals: ["A", "B", "C"].map((name) => ({ name, description: "A friend." })),
  immortal: { name: "Old one", description: "My maker." },
  mark: "Pale eyes",
  concealment: "A veil",
  memories: Array.from({ length: 5 }, (_, i) => ({
    theme: "Memory " + i,
    experience: "I remembered a different life.",
  })),
};
test("room service authorization, invitations, idempotency, stale revisions, public journals, scoped reads, timeline and leaving", async () => {
  const db = new PGlite();
  process.env.ROOM_CODE_SECRET =
    "test-secret-for-integration-only-not-for-production";
  const q = {
    query: async (sql, values = []) => (await db.query(sql, values)).rows,
  };
  const run = async (work) => {
    await db.exec("begin");
    try {
      const result = await work(q);
      await db.exec("commit");
      return result;
    } catch (e) {
      await db.exec("rollback");
      throw e;
    }
  };
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`,
    );
    for (const f of [
      "0001_domain.sql",
      "0002_creation.sql",
      "0003_runtime.sql",
      "0004_timeline_public_journal.sql",
    ])
      await db.exec(
        await readFile(
          new URL("../../supabase/migrations/" + f, import.meta.url),
          "utf8",
        ),
      );
    const owner = { id: randomUUID() },
      guest = { id: randomUUID() },
      outsider = { id: randomUUID() };
    for (const u of [owner, guest, outsider])
      await q.query("insert into auth.users values($1)", [u.id]);
    await db.exec("set role tyov_runtime");
    const input = {
      commandId: randomUUID(),
      title: "Room",
      mode: "live",
      allowTheft: false,
      diceCount: 1,
    };
    const room = await createRoom(owner, input, run);
    assert.deepEqual(await listRooms(owner.id, run), [
      {
        id: room.id,
        title: input.title,
        mode: input.mode,
        status: "creation",
      },
    ]);
    assert.deepEqual(await createRoom(owner, input, run), room);
    await assert.rejects(
      createRoom(owner, { ...input, title: "Different" }, run),
      /identifier/,
    );
    await assert.rejects(
      joinRoom(guest, { code: "INVALID-CODE" }, run),
      /invalid/,
    );
    await joinRoom(guest, { code: room.joinCode }, run);
    await assert.rejects(readRoom(room.id, outsider.id, run), /access/);
    const command = async (user, cmd) => {
      const { state } = await readRoom(room.id, user.id, run);
      const body = {
        commandId: randomUUID(),
        expectedRevision: state.game.revision,
        command: cmd,
      };
      const response = await roomCommand(room.id, user, body, run);
      if (cmd.kind !== "leave") {
        assert.equal(response.state.game.revision, response.revision);
        assert.equal(response.ownerId, owner.id);
        assert.ok(
          response.state.journal.every(
            (entry) =>
              entry.visibility === "room" ||
              response.state.vampires.some(
                (v) => v.id === entry.vampireId && v.playerId === user.id,
              ),
          ),
        );
      }
      return body;
    };
    const c = await command(owner, { kind: "createVampire", creation });
    await roomCommand(room.id, owner, c, run);
    await command(guest, { kind: "createVampire", creation });
    await assert.rejects(command(guest, { kind: "start" }), /owner/);
    await command(owner, { kind: "start" });
    await assert.rejects(
      joinRoom(outsider, { code: room.joinCode }, run),
      /no longer/,
    );
    await assert.rejects(command(guest, { kind: "reserve" }), /turn/);
    const reserve = await command(owner, { kind: "reserve" });
    const first = await readRoom(room.id, owner.id, run);
    await roomCommand(room.id, owner, reserve, run);
    assert.equal(
      (await readRoom(room.id, owner.id, run)).state.resolutions.length,
      1,
    );
    await assert.rejects(
      roomCommand(room.id, owner, { ...reserve, commandId: randomUUID() }, run),
      /changed/,
    );
    const s = first.state,
      v = s.vampires.find((v) => v.playerId === owner.id);
    await command(owner, {
      kind: "resolve",
      resolutionId: s.resolutions[0].id,
      draft: {
        ...emptyDraft(),
        experience: "Time passed.",
        memoryId: s.memories.find((m) => m.vampireId === v.id).id,
        journal: "A letter to the room.",
        effectsConfirmed: true,
      },
      effects: [],
      omitExperience: false,
      exceptionNote: "",
    });
    assert.equal(
      (await readRoom(room.id, owner.id, run)).state.journal.length,
      1,
    );
    assert.equal(
      (await readRoom(room.id, guest.id, run)).state.journal.length,
      1,
    );
    await command(owner, {
      kind: "writeJournal",
      body: "A public live-mode account.",
    });
    assert.equal(
      (await readRoom(room.id, guest.id, run)).state.journal.length,
      2,
    );
    assert.equal(
      (await readRoom(room.id, owner.id, run)).state.journal.length,
      2,
    );
    await assert.rejects(
      command(guest, {
        kind: "setTimeline",
        chronology: "1500",
        region: "Paris",
      }),
      /owner/,
    );
    await command(owner, {
      kind: "setTimeline",
      chronology: "1500",
      region: "Paris",
    });
    await command(owner, {
      kind: "writeJournal",
      body: "From the new century.",
    });
    const journalView = await readRoom(room.id, guest.id, run, "journal");
    assert.equal(journalView.state.game.chronology, "1500");
    assert.equal(journalView.state.journal.at(-1).chronology, "1500");
    assert.equal(journalView.state.journal.at(-1).region, "Paris");
    assert.equal(journalView.state.skills.length, 0);
    const recordView = await readRoom(room.id, owner.id, run, "record");
    assert.equal(recordView.state.journal.length, 0);
    assert.ok(recordView.state.skills.length > 0);
    const activityView = await readRoom(room.id, owner.id, run, "activity");
    assert.equal(activityView.state.memories.length, 0);
    assert.ok(activityView.state.logs.length <= 20);
    await command(guest, { kind: "leave" });
    await assert.rejects(readRoom(room.id, guest.id, run), /access/);
    assert.equal(
      (await readRoom(room.id, owner.id, run)).state.liveTurn.vampireId,
      v.id,
    );
  } finally {
    await db.close();
  }
});
