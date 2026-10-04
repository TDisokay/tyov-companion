import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import "fake-indexeddb/auto";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { emptyGame, addVampire } from "../dist/application/create.js";
import { executeGame } from "../dist/application/commands.js";
import { previewResolutionEffects } from "../dist/application/preview.js";
import {
  activityActor,
  isChronicleActivity,
} from "../dist/application/activity.js";
import { Effect } from "../dist/application/contracts.js";
import { loadSnapshot, persistDelta } from "../dist/server/persistence.js";
import {
  createSolo,
  commitSolo,
  loadSolo,
  importSolo,
} from "../dist/storage/local.js";
import {
  archive,
  parseArchive,
  journalMarkdown,
} from "../dist/storage/archive.js";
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
test("archive import remaps references without rewriting story text or log payloads", async () => {
  const s = ready();
  s.vampires[0].origin = s.game.id;
  s.experiences[0].text = s.memories[0].id;
  s.logs.push({
    id: randomUUID(),
    gameId: s.game.id,
    revision: "0",
    eventIndex: 0,
    actorId: s.vampires[0].id,
    kind: "activity",
    payload: { summary: s.game.id, id: s.vampires[0].id },
    createdAt: new Date().toISOString(),
  });
  const copy = await loadSolo(await importSolo(archive(s)));
  assert.notEqual(copy.game.id, s.game.id);
  assert.equal(copy.vampires[0].origin, s.game.id);
  assert.equal(copy.experiences[0].text, s.memories[0].id);
  assert.equal(copy.experiences[0].memoryId, copy.memories[0].id);
  assert.equal(copy.logs[0].actorId, copy.vampires[0].id);
  assert.deepEqual(copy.logs[0].payload, s.logs[0].payload);
  parseArchive(archive(copy));
});

test("archives reject foreign, duplicate and orphan records before storage", async () => {
  const mutations = [
    (s) => {
      s.characters[0].gameId = randomUUID();
    },
    (s) => {
      s.characters[0].createdByVampireId = randomUUID();
    },
    (s) => {
      s.characters[0].representsVampireId = randomUUID();
    },
    (s) => {
      s.skills.push(structuredClone(s.skills[0]));
    },
    (s) => {
      s.marks[0].id = s.skills[0].id;
    },
    (s) => {
      s.relationships[0].characterId = randomUUID();
    },
    (s) => {
      s.relationships.push(structuredClone(s.relationships[0]));
    },
    (s) => {
      s.journal.push({
        id: randomUUID(),
        gameId: s.game.id,
        vampireId: s.vampires[0].id,
        resolutionId: randomUUID(),
        format: "journal",
        body: "Orphan entry",
        visibility: "owner",
        createdAt: new Date().toISOString(),
      });
    },
  ];
  for (const mutate of mutations) {
    const s = ready();
    mutate(s);
    assert.throws(() => parseArchive(archive(s)), /foreign|duplicate|orphan/);
    await assert.rejects(importSolo(archive(s)), /foreign|duplicate|orphan/);
  }
});

test("effect previews keep valid stages and leave the original record untouched", () => {
  const state = ready();
  const original = structuredClone(state);
  const slotId = randomUUID();
  const preview = previewResolutionEffects(state, {
    resolutionId: state.resolutions[0].id,
    draft: emptyDraft(),
    effects: [
      Effect.parse({ kind: "addSlot", id: slotId }),
      Effect.parse({ kind: "loseSkill", targetId: randomUUID() }),
    ],
    actor: actor(state),
  });
  assert.equal(preview.effectStages.length, 2);
  assert.equal(preview.effectStages[0], state);
  assert.equal(preview.placementState.slots.at(-1).id, slotId);
  assert.equal(preview.placementState.resolutions[0].status, "reserved");
  assert.match(preview.projectionError, /Skill/);
  assert.deepEqual(state, original);
});

test("inactive and random theft previews preserve the current placement", () => {
  const state = ready();
  for (const resolution of [
    null,
    {
      resolutionId: state.resolutions[0].id,
      draft: emptyDraft(),
      effects: [
        Effect.parse({ kind: "addSlot", id: randomUUID() }),
        Effect.parse({ kind: "stealResource", targetId: randomUUID() }),
      ],
      actor: actor(state),
    },
  ]) {
    const preview = previewResolutionEffects(state, resolution);
    assert.equal(preview.placementState, state);
    assert.deepEqual(preview.effectStages, [state]);
    assert.equal(preview.projectionError, "");
  }
});

test("chronicle activity hides room administration and keeps game events", () => {
  for (const summary of [
    "Rotated the invitation.",
    "Created the room.",
    "A player joined.",
    "A player left the room.",
  ]) {
    assert.equal(isChronicleActivity({ payload: { summary } }), false);
  }
  assert.equal(
    isChronicleActivity({ payload: { summary: "Resolved a prompt." } }),
    true,
  );
  assert.equal(isChronicleActivity({ payload: {} }), true);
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
      "0005_record_editing.sql",
      "20261004044304_shared_starting_vampires.sql",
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

test("record editing permits member updates and enforces owner deletion for every collection", () => {
  let s = ready();
  const a = actor(s),
    member = { ...a, owner: false };
  for (const collection of [
    "skills",
    "marks",
    "resources",
    "characters",
    "journal",
    "memories",
  ]) {
    if (collection === "memories")
      s = executeGame(
        s,
        { kind: "deleteRecord", collection, id: s.memories[0].id },
        a,
        runtime,
      ).state;
    const data = {
      text: "A new record",
      name: "New name",
      slotId: s.slots.find((x) => !s.memories.some((m) => m.slotId === x.id))
        ?.id,
    };
    s = executeGame(
      s,
      { kind: "saveRecord", collection, vampireId: a.vampireId, data },
      member,
      runtime,
    ).state;
    const added = s[collection].at(-1);
    assert.throws(
      () =>
        executeGame(
          s,
          { kind: "deleteRecord", collection, id: added.id },
          member,
          runtime,
        ),
      /Only the owner/,
    );
    s = executeGame(
      s,
      {
        kind: "saveRecord",
        collection,
        id: added.id,
        vampireId: a.vampireId,
        data: { text: "Edited text", name: "Edited name" },
      },
      member,
      runtime,
    ).state;
    assert.equal(
      s[collection].find((x) => x.id === added.id)[
        collection === "journal"
          ? "body"
          : collection === "memories"
            ? "theme"
            : "description"
      ],
      collection === "memories" ? "Edited name" : "Edited text",
    );
    s = executeGame(
      s,
      { kind: "deleteRecord", collection, id: added.id },
      a,
      runtime,
    ).state;
    assert.ok(!s[collection].some((x) => x.id === added.id));
    assert.ok(!s.relationships.some((x) => x.characterId === added.id));
    assert.ok(!s.experiences.some((x) => x.memoryId === added.id));
  }
});

test("creation shares mortals by ID and keeps personal origins out of the room timeline", () => {
  const user = randomUUID(),
    guest = randomUUID();
  let s = addVampire(
    emptyGame(randomUUID(), "Shared history", "epistolary"),
    creation,
    user,
    runtime,
  );
  const mortal = s.characters[0];
  const shared = {
    ...creation,
    chronology: "A different origin",
    mortals: [
      { name: mortal.name, characterId: mortal.id, description: "My teacher" },
      ...creation.mortals.slice(1),
    ],
  };
  s = addVampire(s, shared, guest, runtime);
  assert.equal(s.characters.filter((c) => c.id === mortal.id).length, 1);
  assert.equal(
    s.relationships.filter((r) => r.characterId === mortal.id).length,
    2,
  );
  assert.equal(s.game.chronology, "");
  const a = actor(s, user);
  for (const command of [
    { kind: "setTimeline", chronology: "1500", region: "Rome" },
    { kind: "writeJournal", body: "Too early" },
    {
      kind: "saveRecord",
      collection: "skills",
      vampireId: a.vampireId,
      data: { text: "Too early" },
    },
    {
      kind: "deleteRecord",
      collection: "skills",
      id: s.skills[0].id,
    },
    {
      kind: "saveRecord",
      collection: "journal",
      vampireId: a.vampireId,
      data: { text: "Too early" },
    },
  ])
    assert.throws(
      () => executeGame(s, command, a, runtime),
      /Start the chronicle/,
    );
  s = executeGame(s, { kind: "start" }, a, runtime).state;
  s = executeGame(
    s,
    { kind: "setTimeline", chronology: "1500", region: "Rome" },
    a,
    runtime,
  ).state;
  s = executeGame(
    s,
    { kind: "writeJournal", body: "The present" },
    actor(s, guest),
    runtime,
  ).state;
  assert.equal(s.journal[0].chronology, "1500");
  s = executeGame(
    s,
    { kind: "setTimeline", chronology: "1600", region: "Paris" },
    a,
    runtime,
  ).state;
  s = executeGame(
    s,
    {
      kind: "saveRecord",
      collection: "journal",
      id: s.journal[0].id,
      vampireId: a.vampireId,
      data: { text: "Corrected prose" },
    },
    a,
    runtime,
  ).state;
  assert.equal(s.journal[0].chronology, "1500");
  assert.equal(s.journal[0].region, "Rome");
  assert.equal(s.vampires[1].chronology, "A different origin");
});

test("final journal notes remain available after an ending", () => {
  let s = ready();
  s = executeGame(s, { kind: "close" }, actor(s), runtime).state;
  s = executeGame(
    s,
    { kind: "writeJournal", body: "Here ends my story." },
    actor(s),
    runtime,
  ).state;
  s = executeGame(
    s,
    {
      kind: "saveRecord",
      collection: "journal",
      vampireId: s.vampires[0].id,
      data: { text: "One final letter." },
    },
    actor(s),
    runtime,
  ).state;
  assert.equal(s.journal.length, 2);
});

test("deleting the final Diary Memory preserves the empty physical Resource", () => {
  let s = ready();
  const resource = s.resources[0],
    memory = s.memories[0];
  Object.assign(resource, { kind: "diary", memoryCapacity: 4 });
  Object.assign(memory, {
    location: "diary",
    slotId: null,
    containerId: resource.id,
    everDiary: true,
  });
  assert.throws(
    () =>
      executeGame(
        s,
        { kind: "deleteRecord", collection: "resources", id: resource.id },
        actor(s),
        runtime,
      ),
    /Memories in this container/,
  );
  s = executeGame(
    s,
    { kind: "deleteRecord", collection: "memories", id: memory.id },
    actor(s),
    runtime,
  ).state;
  assert.equal(s.resources[0].kind, "ordinary");
  assert.equal(s.resources[0].memoryCapacity, null);
  assert.ok(!s.experiences.some((e) => e.memoryId === memory.id));
});

test("creation can link other player vampires and existing immortals without duplicating them", () => {
  const first = randomUUID(),
    second = randomUUID();
  const base = addVampire(
    emptyGame(randomUUID(), "Shared", "epistolary"),
    creation,
    first,
    runtime,
  );
  const maker = base.characters.find((c) => c.mortality === "immortal");
  const shared = {
    ...creation,
    mortals: [
      {
        name: "Ada",
        characterId: base.vampires[0].id,
        description: "My oldest friend",
      },
      ...creation.mortals.slice(1),
    ],
    immortal: {
      name: maker.name,
      characterId: maker.id,
      description: "Also my maker",
    },
  };
  const next = addVampire(base, shared, second, runtime);
  const proxy = next.characters.find(
    (c) => c.representsVampireId === base.vampires[0].id,
  );
  assert.ok(proxy);
  assert.equal(
    next.relationships.find((r) => r.characterId === proxy.id).description,
    "My oldest friend",
  );
  assert.equal(next.characters.filter((c) => c.id === maker.id).length, 1);
  assert.equal(
    next.relationships.filter((r) => r.characterId === maker.id).length,
    2,
  );
  const third = addVampire(
    next,
    {
      ...creation,
      immortal: {
        name: proxy.name,
        characterId: proxy.id,
        description: "My sire",
      },
    },
    randomUUID(),
    runtime,
  );
  assert.equal(
    third.characters.filter(
      (c) => c.representsVampireId === base.vampires[0].id,
    ).length,
    1,
  );
  assert.throws(
    () =>
      addVampire(
        base,
        {
          ...shared,
          immortal: { ...shared.immortal, characterId: base.characters[0].id },
        },
        second,
        runtime,
      ),
    /available shared/,
  );
  assert.throws(
    () =>
      addVampire(
        base,
        {
          ...shared,
          immortal: { ...shared.immortal, characterId: base.vampires[0].id },
        },
        second,
        runtime,
      ),
    /only once/,
  );
  assert.equal(base.characters.length, 4);
});

test("record edits and prompt identity changes persist and synchronize the shared vampire", () => {
  let s = ready();
  const id = s.vampires[0].id;
  s.characters.push({
    id: randomUUID(),
    gameId: s.game.id,
    name: "Ada",
    description: creation.origin,
    mortality: "immortal",
    status: "alive",
    createdByVampireId: id,
    representsVampireId: id,
  });
  s = executeGame(
    s,
    {
      kind: "saveRecord",
      collection: "vampires",
      id,
      vampireId: id,
      data: {
        name: "New identity",
        text: "A new background",
        chronology: "1300",
      },
    },
    actor(s),
    runtime,
  ).state;
  assert.equal(s.vampires[0].name, "New identity");
  assert.equal(s.characters.at(-1).name, "New identity");
  const changed = executeGame(
    s,
    resolve(s, {
      effects: [
        Effect.parse({
          kind: "updateVampire",
          name: "Another name",
          text: "A changed past",
          chronology: "1400",
        }),
      ],
    }),
    actor(s),
    runtime,
  ).state;
  assert.equal(changed.vampires[0].name, "Another name");
  assert.equal(changed.vampires[0].chronology, "1400");
  assert.equal(changed.characters.at(-1).description, "A changed past");
  assert.throws(() =>
    executeGame(
      s,
      { kind: "deleteRecord", collection: "vampires", id },
      actor(s),
      runtime,
    ),
  );
  assert.throws(
    () =>
      executeGame(
        s,
        resolve(s, {
          effects: [
            Effect.parse({
              kind: "updateVampire",
              name: "",
              text: "Background",
            }),
          ],
        }),
        actor(s),
        runtime,
      ),
    /name and mortal/,
  );
});

test("optional theft obeys room settings and handles active and lost resources on both rolls", () => {
  const first = randomUUID(),
    second = randomUUID();
  let s = addVampire(
    emptyGame(randomUUID(), "Theft", "epistolary"),
    creation,
    first,
    runtime,
  );
  s = addVampire(s, creation, second, runtime);
  s = executeGame(s, { kind: "start" }, actor(s, first), runtime).state;
  s = executeGame(s, { kind: "reserve" }, actor(s, first), runtime).state;
  const resource = s.resources.find((r) => r.holderId === s.vampires[1].id);
  const command = resolve(s, {
    effects: [Effect.parse({ kind: "stealResource", targetId: resource.id })],
  });
  assert.throws(
    () => executeGame(s, command, actor(s, first), runtime),
    /not enabled/,
  );
  s.game.rules.allowTheft = true;
  for (const state of ["active", "lost"]) {
    resource.state = state;
    for (const die of [1, 6]) {
      const result = executeGame(s, command, actor(s, first), {
        ...runtime,
        integer: () => die,
      });
      const taken = result.state.resources.find((r) => r.id === resource.id);
      assert.equal(taken.state, die === 1 ? "active" : "lost");
      assert.equal(
        taken.holderId,
        die === 1 ? s.vampires[0].id : s.vampires[1].id,
      );
      assert.equal(result.details.theftDie, die);
      assert.equal(resource.state, state);
    }
  }
  resource.kind = "diary";
  resource.memoryCapacity = 4;
  const result = executeGame(s, command, actor(s, first), runtime).state;
  assert.equal(
    result.resources.find((r) => r.id === resource.id).kind,
    "ordinary",
  );
  assert.equal(result.memories.length, s.memories.length);
});

test("chronicle export includes attributed records and ordered journal prose without place placeholders", () => {
  const s = ready();
  s.skills[0].state = "lost";
  s.memories[0].location = "forgotten";
  s.memories[0].slotId = null;
  s.journal = [
    {
      vampireId: s.vampires[0].id,
      chronology: "1500",
      createdAt: "2026-02-02",
      resolutionId: s.resolutions[0].id,
      body: "Later account",
    },
    {
      vampireId: s.vampires[0].id,
      chronology: "1400",
      createdAt: "2026-01-01",
      resolutionId: null,
      body: "Earlier account",
    },
  ];
  const text = journalMarkdown(s);
  for (const expected of [
    "### Ada",
    creation.origin,
    "Writing (lost",
    "Pale eyes",
    "Home",
    "Forgotten",
    "Relationship to Ada",
    "Prompt 1, entry 1",
    "Earlier account",
    "Later account",
  ])
    assert.ok(text.includes(expected), expected);
  assert.ok(text.indexOf("Earlier account") < text.indexOf("Later account"));
  assert.ok(!text.includes("Place not recorded"));
  assert.ok(!text.includes(s.vampires[0].id));
});

test("activity attribution prefers usernames and supports solo actors", () => {
  const s = ready(),
    userId = randomUUID();
  s.vampires[0].playerId = userId;
  assert.equal(
    activityActor({ actorId: userId }, s, [
      { id: userId, username: "Night scribe" },
    ]),
    "Night scribe",
  );
  assert.equal(activityActor({ actorId: s.vampires[0].id }, s), "Ada");
});
