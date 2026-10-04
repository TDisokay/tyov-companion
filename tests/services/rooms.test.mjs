import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { readProfile, updateProfile } from "../../dist/server/profiles.js";
import {
  createRoom,
  joinRoom,
  listRooms,
  readRoom,
  roomCommand,
} from "../../dist/server/rooms.js";
import { emptyDraft } from "../../dist/components/prompts/model.js";
import { handle } from "../../dist/server/http.js";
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
  let queryCount = 0;
  const q = {
    query: async (sql, values = []) => {
      queryCount += 1;
      return (await db.query(sql, values)).rows;
    },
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
      "0005_record_editing.sql",
      "20261004044304_shared_starting_vampires.sql",
      "20260925080653_account_profiles.sql",
      "20260925085916_persist_room_invitation.sql",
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
    assert.equal(
      (await readRoom(room.id, owner.id, run)).state.game.rules.allowTheft,
      false,
    );
    const theftRoom = await createRoom(
      owner,
      { ...input, commandId: randomUUID(), allowTheft: true },
      run,
    );
    assert.equal(
      (await readRoom(theftRoom.id, owner.id, run)).state.game.rules.allowTheft,
      true,
    );
    const beforeRoomRead = queryCount;
    assert.equal(
      (await readRoom(room.id, owner.id, run)).joinCode,
      room.joinCode,
    );
    assert.equal(queryCount - beforeRoomRead, 2);
    await assert.rejects(
      createRoom(owner, { ...input, title: "Different" }, run),
      /identifier/,
    );
    await assert.rejects(
      joinRoom(guest, { code: "INVALID-CODE" }, run),
      /invalid/,
    );
    await joinRoom(guest, { code: room.joinCode }, run);
    assert.equal((await readRoom(room.id, guest.id, run)).joinCode, undefined);
    const beforeProfileRead = queryCount;
    const initialProfile = await readProfile(owner.id, run);
    assert.equal(queryCount - beforeProfileRead, 1);
    assert.equal(initialProfile.username, "Player");
    const editedProfile = {
      username: "Night scribe",
      avatarUrl: "data:image/png;base64,iVBORw0KGgo=",
      pronouns: "they/them",
      bio: "Private profile notes",
    };
    await updateProfile(owner.id, editedProfile, run);
    assert.deepEqual(await readProfile(owner.id, run), {
      ...initialProfile,
      ...editedProfile,
    });
    assert.equal((await readProfile(guest.id, run)).username, "Player");
    for (const invalid of [
      { username: "x" },
      { username: "a".repeat(41) },
      { username: "email@example.com" },
      { bio: "a".repeat(501) },
      { avatarUrl: "https://example.com/tracker.png" },
      { avatarUrl: "data:image/svg+xml;base64,PHN2Zz4=" },
      { id: guest.id },
    ])
      await assert.rejects(
        updateProfile(owner.id, { ...editedProfile, ...invalid }, run),
      );
    const roster = await readRoom(room.id, guest.id, run);
    assert.equal(roster.members[0].profile.username, editedProfile.username);
    assert.equal(roster.members[0].profile.avatarUrl, editedProfile.avatarUrl);
    assert.ok(roster.profiles.every((p) => !("bio" in p) && !("email" in p)));
    // The Data API still restricts profiles to their owners and disallows writes.
    await db.exec("reset role; set role authenticated");
    await q.query("select set_config('request.jwt.claim.sub',$1,false)", [
      guest.id,
    ]);
    assert.equal(
      (await q.query("select * from public.profiles where id=$1", [owner.id]))
        .length,
      0,
    );
    await assert.rejects(
      q.query(
        "update public.profiles set display_name='Imposter' where id=$1",
        [owner.id],
      ),
      /permission denied/,
    );
    await db.exec("reset role; set role tyov_runtime");
    const beforeDeniedRead = queryCount;
    await assert.rejects(readRoom(room.id, outsider.id, run), /access/);
    assert.equal(
      queryCount - beforeDeniedRead,
      1,
      "deny before loading game data",
    );
    await assert.rejects(readRoom(randomUUID(), outsider.id, run), /access/);
    const databaseFailure = new Error(
      "private database detail: secret-row-value",
    );
    const failingRun = (work) =>
      run((db) =>
        work({
          query: (sql, values) => {
            if (sql.startsWith("insert into public.vampires"))
              throw databaseFailure;
            return db.query(sql, values);
          },
        }),
      );
    const beforeFailedWrite = await readRoom(room.id, owner.id, run);
    const failedCommand = {
      commandId: randomUUID(),
      expectedRevision: beforeFailedWrite.state.game.revision,
      command: { kind: "createVampire", creation },
    };
    await assert.rejects(
      roomCommand(room.id, owner, failedCommand, failingRun),
      (error) => error === databaseFailure,
    );
    const response = await handle(() =>
      roomCommand(room.id, owner, failedCommand, failingRun),
    );
    assert.equal(response.status, 500);
    assert.ok(!(await response.text()).includes("secret-row-value"));
    assert.deepEqual(
      (await readRoom(room.id, owner.id, run)).state,
      beforeFailedWrite.state,
    );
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
    await assert.rejects(
      command(owner, {
        kind: "setTimeline",
        chronology: "1400",
        region: "Rome",
      }),
      /Start the chronicle/,
    );
    await assert.rejects(
      command(owner, { kind: "writeJournal", body: "Too early" }),
      /Start the chronicle/,
    );
    const waiting = (await readRoom(room.id, owner.id, run)).state;
    await command(guest, {
      kind: "createVampire",
      creation: {
        ...creation,
        mortals: [
          { ...creation.mortals[0], characterId: waiting.characters[0].id },
          {
            name: waiting.vampires[0].name,
            characterId: waiting.vampires[0].id,
            description: "My oldest friend",
          },
          creation.mortals[2],
        ],
        immortal: {
          ...creation.immortal,
          characterId: waiting.characters.find(
            (c) => c.mortality === "immortal",
          ).id,
        },
      },
    });
    assert.equal(
      (await readRoom(room.id, owner.id, run)).state.relationships.filter(
        (x) => x.characterId === waiting.characters[0].id,
      ).length,
      2,
    );
    await assert.rejects(command(guest, { kind: "start" }), /owner/);
    await command(owner, { kind: "start" });
    const sharedVampire = (
      await readRoom(room.id, owner.id, run)
    ).state.characters.find(
      (c) => c.representsVampireId === waiting.vampires[0].id,
    );
    assert.ok(sharedVampire);
    await command(owner, {
      kind: "saveRecord",
      collection: "vampires",
      id: waiting.vampires[0].id,
      vampireId: waiting.vampires[0].id,
      data: {
        name: "Ada renamed",
        text: creation.origin,
        chronology: creation.chronology,
      },
    });
    const renamed = (await readRoom(room.id, owner.id, run)).state;
    assert.equal(
      renamed.vampires.find((v) => v.id === waiting.vampires[0].id).name,
      "Ada renamed",
    );
    assert.equal(
      renamed.characters.find((c) => c.id === sharedVampire.id).name,
      "Ada renamed",
    );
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
    // Every editor goes through the real SQL persistence path, including dependent deletion.
    for (const collection of [
      "skills",
      "marks",
      "characters",
      "resources",
      "journal",
      "memories",
    ]) {
      const before = (await readRoom(room.id, owner.id, run)).state;
      if (collection === "memories")
        await command(owner, {
          kind: "deleteRecord",
          collection,
          id: before.memories[0].id,
        });
      await command(guest, {
        kind: "saveRecord",
        collection,
        vampireId: v.id,
        data: {
          text: "Added by a member",
          name: "New record",
          slotId: before.memories[0].slotId,
        },
      });
      let current = (await readRoom(room.id, owner.id, run)).state;
      const added = current[collection].find(
        (x) => !before[collection].some((old) => old.id === x.id),
      );
      assert.ok(added);
      await assert.rejects(
        command(guest, { kind: "deleteRecord", collection, id: added.id }),
        /Only the owner/,
      );
      await command(guest, {
        kind: "saveRecord",
        collection,
        id: added.id,
        vampireId: v.id,
        data: { text: "Edited by a member", name: "Updated record" },
      });
      current = (await readRoom(room.id, owner.id, run)).state;
      assert.equal(
        current[collection].find((x) => x.id === added.id)[
          collection === "journal"
            ? "body"
            : collection === "memories"
              ? "theme"
              : "description"
        ],
        collection === "memories" ? "Updated record" : "Edited by a member",
      );
      await command(owner, { kind: "deleteRecord", collection, id: added.id });
      current = (await readRoom(room.id, owner.id, run)).state;
      assert.ok(!current[collection].some((x) => x.id === added.id));
      assert.ok(!current.experiences.some((x) => x.memoryId === added.id));
      assert.ok(!current.relationships.some((x) => x.characterId === added.id));
    }
    await command(guest, { kind: "reserve" });
    const permanentState = (await readRoom(room.id, guest.id, run)).state;
    const guestVampire = permanentState.vampires.find(
      (x) => x.playerId === guest.id,
    );
    const permanent = permanentState.memories.find(
      (x) => x.vampireId === guestVampire.id,
    );
    await command(guest, {
      kind: "resolve",
      resolutionId: permanentState.resolutions.find(
        (x) => x.vampireId === guestVampire.id && x.status === "reserved",
      ).id,
      draft: {
        ...emptyDraft(),
        journal: "An indelible memory.",
        effectsConfirmed: true,
      },
      effects: [{ kind: "permanentMemory", targetId: permanent.id }],
      omitExperience: true,
      exceptionNote: "Testing an ending's permanent Memory.",
    });
    const experience = permanentState.experiences.find(
      (x) => x.memoryId === permanent.id,
    );
    await command(guest, {
      kind: "saveRecord",
      collection: "memories",
      id: permanent.id,
      vampireId: guestVampire.id,
      data: {
        text: "Corrected theme",
        name: "Corrected theme",
        experiences: [
          { id: experience.id, text: "Corrected prose, still permanent." },
        ],
      },
    });
    const corrected = (await readRoom(room.id, owner.id, run)).state;
    assert.equal(
      corrected.memories.find((x) => x.id === permanent.id).location,
      "permanent",
    );
    assert.equal(
      corrected.experiences.find((x) => x.id === experience.id).text,
      "Corrected prose, still permanent.",
    );
    await assert.rejects(
      command(guest, {
        kind: "deleteRecord",
        collection: "memories",
        id: permanent.id,
      }),
      /Only the owner/,
    );
    await command(owner, {
      kind: "deleteRecord",
      collection: "memories",
      id: permanent.id,
    });
    await command(guest, { kind: "leave" });
    const afterLeave = await readRoom(room.id, owner.id, run);
    assert.ok(!afterLeave.members.some((member) => member.userId === guest.id));
    assert.ok(afterLeave.profiles.some((profile) => profile.id === guest.id));
    await assert.rejects(readRoom(room.id, guest.id, run), /access/);
    assert.equal(
      (await readRoom(room.id, owner.id, run)).state.liveTurn.vampireId,
      v.id,
    );
  } finally {
    await db.close();
  }
});
