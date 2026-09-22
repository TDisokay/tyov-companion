import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import "fake-indexeddb/auto";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { emptyGame, addVampire } from "../dist/application/create.js";
import { executeGame } from "../dist/application/commands.js";
import { Effect } from "../dist/application/contracts.js";
import { loadSnapshot, persistDelta } from "../dist/server/persistence.js";
import {
  createSolo,
  commitSolo,
  loadSolo,
  importSolo,
} from "../dist/storage/local.js";
import { archive, parseArchive } from "../dist/storage/archive.js";
import { emptyDraft } from "../dist/components/prompts/model.js";
const runtime = {
  id: randomUUID,
  now: () => new Date().toISOString(),
  integer: () => 1,
};
const creation = {
  name: "Ada",
  origin: "A keeper of records.",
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
function actor(s, user = null) {
  return {
    userId: user,
    vampireId: s.vampires.find((v) => v.playerId === user)?.id ?? null,
    owner: true,
    memberCount: s.vampires.length || 1,
    turnOrder: s.vampires.map((v) => v.id),
  };
}
function resolve(s, extras = {}) {
  return {
    kind: "resolve",
    resolutionId: s.resolutions.find((x) => x.status === "reserved").id,
    draft: {
      ...emptyDraft(),
      experience: "The centuries changed me.",
      journal:
        s.game.mode === "solo" ? "" : "Friends, the centuries have changed me.",
      memoryId: s.memories[0].id,
      effectsConfirmed: true,
    },
    effects: [],
    omitExperience: false,
    exceptionNote: "",
    ...extras,
  };
}
function ready() {
  let s = addVampire(
    emptyGame(randomUUID(), "Test", "solo"),
    creation,
    null,
    runtime,
  );
  return executeGame(s, { kind: "reserve" }, actor(s), runtime).state;
}
test("local command retries, conflicts, reload, archive import and atomic failure", async () => {
  const id = await createSolo(),
    cid = randomUUID();
  let s = await commitSolo(id, "0", cid, { kind: "createVampire", creation });
  assert.equal(s.game.revision, "1");
  assert.equal(
    (await commitSolo(id, "0", cid, { kind: "createVampire", creation })).game
      .revision,
    "1",
  );
  await assert.rejects(commitSolo(id, "1", cid, { kind: "reserve" }), /reused/);
  await assert.rejects(
    commitSolo(id, "0", randomUUID(), { kind: "reserve" }),
    /Another tab/,
  );
  s = await commitSolo(id, "1", randomUUID(), { kind: "reserve" });
  await assert.rejects(
    commitSolo(
      id,
      "2",
      randomUUID(),
      resolve(s, {
        draft: {
          ...emptyDraft(),
          experience: "Unplaced",
          effectsConfirmed: true,
        },
      }),
    ),
    /Memory/,
  );
  assert.equal((await loadSolo(id)).game.revision, "2");
  s = await commitSolo(id, "2", randomUUID(), resolve(s));
  assert.equal(s.experiences.length, 6);
  const copyId = await importSolo(archive(s)),
    copy = await loadSolo(copyId);
  assert.notEqual(copyId, id);
  assert.notEqual(copy.vampires[0].id, s.vampires[0].id);
  assert.equal(copy.experiences.length, 6);
  parseArchive(archive(copy));
});
test("new slot preview and committed placement use the same stable identifier", () => {
  const s = ready(),
    id = randomUUID(),
    c = resolve(s, { effects: [Effect.parse({ kind: "addSlot", id })] });
  const p = executeGame(s, c, actor(s), runtime, true).state;
  assert.equal(p.slots.at(-1).id, id);
  assert.equal(p.resolutions[0].status, "reserved");
  c.draft = {
    ...c.draft,
    placement: "new",
    slotId: id,
    theme: "New centuries",
  };
  const n = executeGame(s, c, actor(s), runtime).state;
  assert.equal(n.memories.at(-1).slotId, id);
  assert.equal(n.resolutions[0].status, "resolved");
});
test("trait effects reject foreign ownership and immutable Memory changes", () => {
  const s = ready();
  assert.throws(
    () =>
      executeGame(
        s,
        resolve(s, {
          effects: [
            Effect.parse({ kind: "loseSkill", targetId: randomUUID() }),
          ],
        }),
        actor(s),
        runtime,
      ),
    /Skill/,
  );
  const c = resolve(s, {
    omitExperience: true,
    exceptionNote: "No experience required",
    effects: [
      Effect.parse({ kind: "permanentMemory", targetId: s.memories[0].id }),
      Effect.parse({ kind: "forgetMemory", targetId: s.memories[0].id }),
    ],
  });
  assert.throws(() => executeGame(s, c, actor(s), runtime), /Permanent/);
  assert.equal(s.memories[0].location, "mind");
});
test("live turns and shared prompt claims are enforced", () => {
  const u = randomUUID(),
    other = randomUUID();
  let s = emptyGame(randomUUID(), "Together", "live");
  s = addVampire(s, creation, u, runtime);
  s = addVampire(s, creation, other, runtime);
  s = executeGame(s, { kind: "start" }, actor(s, u), runtime).state;
  assert.throws(
    () => executeGame(s, { kind: "reserve" }, actor(s, other), runtime),
    /turn/,
  );
  s = executeGame(s, { kind: "reserve" }, actor(s, u), runtime).state;
  s = executeGame(s, resolve(s), actor(s, u), runtime).state;
  assert.equal(s.liveTurn.vampireId, s.vampires[1].id);
  s = executeGame(s, { kind: "reserve" }, actor(s, other), runtime).state;
  assert.equal(s.resolutions.at(-1).prompt.tier, 2);
});
test("real PostgreSQL persistence roundtrip, diary emptying, permanent immutability and runtime role", async () => {
  const db = new PGlite();
  const q = {
    query: async (sql, values = []) => (await db.query(sql, values)).rows,
  };
  try {
    await db.exec(
      `create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`,
    );
    for (const f of [
      "0001_domain.sql",
      "0002_creation.sql",
      "0003_runtime.sql",
      "0004_timeline_public_journal.sql",
    ])
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + f, import.meta.url),
          "utf8",
        ),
      );
    const user = randomUUID(),
      id = randomUUID();
    await q.query("insert into auth.users values($1)", [user]);
    await db.exec("set role tyov_runtime");
    await q.query(
      "insert into public.profiles(id,display_name) values($1,$2)",
      [user, "Test"],
    );
    await q.query(
      "insert into public.rooms(id,owner_id,title,mode) values($1,$2,$3,$4)",
      [id, user, "Test", "epistolary"],
    );
    await q.query(
      "insert into public.room_members(room_id,user_id,seat) values($1,$2,0)",
      [id, user],
    );
    let s = emptyGame(id, "Test", "epistolary");
    await persistDelta(q, { ...s, prompts: [] }, s);
    async function command(c) {
      const transition = executeGame(s, c, actor(s, user), runtime);
      await db.exec("begin");
      try {
        let old = s;
        for (const step of transition.steps) {
          await persistDelta(q, old, step);
          old = step;
        }
        await db.exec("commit");
      } catch (e) {
        await db.exec("rollback");
        throw e;
      }
      s = await loadSnapshot(q, id);
      return transition;
    }
    await command({ kind: "createVampire", creation });
    assert.equal(s.memories.length, 5);
    const guest = randomUUID();
    await db.exec("reset role");
    await q.query("insert into auth.users values($1)", [guest]);
    await db.exec("set role tyov_runtime");
    await q.query(
      "insert into public.profiles(id,display_name) values($1,$2)",
      [guest, "Guest"],
    );
    await q.query(
      "insert into public.room_members(room_id,user_id,seat) values($1,$2,1)",
      [id, guest],
    );
    const withGuest = addVampire(s, creation, guest, runtime);
    await db.exec("begin");
    await persistDelta(q, s, withGuest);
    await db.exec("commit");
    s = await loadSnapshot(q, id);
    await command({ kind: "start" });
    await command({ kind: "reserve" });
    await command(
      resolve(s, {
        draft: {
          ...emptyDraft(),
          experience: "A new road.",
          journal: "Friends, I have found a new road.",
          placement: "new",
          slotId: s.slots[0].id,
          theme: "Wandering",
          displacement: "diary",
          diaryDescription: "The old book",
          effectsConfirmed: true,
        },
      }),
    );
    assert.equal(
      s.memories.find((m) => m.location === "diary").everDiary,
      true,
    );
    await command({ kind: "reserve" });
    const diaryMemory = s.memories.find((m) => m.location === "diary");
    await command(
      resolve(s, {
        omitExperience: true,
        exceptionNote: "Test permanence",
        effects: [
          Effect.parse({ kind: "permanentMemory", targetId: diaryMemory.id }),
        ],
      }),
    );
    assert.equal(
      s.resources.find((r) => r.description === "The old book").kind,
      "ordinary",
    );
    assert.equal(
      s.memories.find((m) => m.id === diaryMemory.id).location,
      "permanent",
    );
    await command({ kind: "reserve" }); // Unchanged permanent rows must not be rewritten.
    await q.query(
      "update public.rooms set revision='9007199254740993' where id=$1",
      [id],
    );
    assert.equal((await loadSnapshot(q, id)).game.revision, "9007199254740993");
    await db.exec("reset role; set role authenticated");
    assert.equal((await q.query("select id from public.rooms")).length, 0);
    await assert.rejects(
      q.query("update public.rooms set title=$1 where id=$2", ["Attack", id]),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

test("multiplayer requires two players and a nonblank shared letter in both modes", () => {
  for (const mode of ["live", "epistolary"]) {
    const user = randomUUID(),
      guest = randomUUID();
    let s = addVampire(
      emptyGame(randomUUID(), "Letters", mode),
      creation,
      user,
      runtime,
    );
    assert.throws(
      () => executeGame(s, { kind: "start" }, actor(s, user), runtime),
      /two players/,
    );
    s = addVampire(s, creation, guest, runtime);
    s = executeGame(s, { kind: "start" }, actor(s, user), runtime).state;
    s = executeGame(s, { kind: "reserve" }, actor(s, user), runtime).state;
    const command = resolve(s);
    assert.throws(
      () =>
        executeGame(
          s,
          { ...command, draft: { ...command.draft, journal: "  " } },
          actor(s, user),
          runtime,
        ),
      /letter/,
    );
    s = executeGame(s, command, actor(s, user), runtime).state;
    assert.equal(s.journal.at(-1).visibility, "room");
    assert.equal(s.journal.at(-1).format, "letter");
  }
});

test("timeline stamps survive archive import and character loss preserves identity", () => {
  let s = addVampire(
    emptyGame(randomUUID(), "Time", "solo"),
    creation,
    null,
    runtime,
  );
  s = executeGame(
    s,
    { kind: "setTimeline", chronology: "Winter 1450", region: "Venice" },
    actor(s),
    runtime,
  ).state;
  s = executeGame(
    s,
    { kind: "writeJournal", body: "A winter account." },
    actor(s),
    runtime,
  ).state;
  const restored = parseArchive(archive(s)).snapshot;
  assert.equal(restored.journal[0].chronology, "Winter 1450");
  assert.equal(restored.journal[0].region, "Venice");
  s = executeGame(s, { kind: "reserve" }, actor(s), runtime).state;
  const person = s.characters.find((c) => !c.representsVampireId);
  const name = person.name;
  s = executeGame(
    s,
    resolve(s, {
      effects: [Effect.parse({ kind: "loseCharacter", targetId: person.id })],
    }),
    actor(s),
    runtime,
  ).state;
  assert.equal(s.characters.find((c) => c.id === person.id).status, "lost");
  assert.equal(s.characters.find((c) => c.id === person.id).name, name);
});
