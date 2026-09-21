import { test } from "node:test";
import assert from "node:assert/strict";
import {
  navigationDelta,
  rollNavigation,
  selectPrompt,
  reservePrompt,
  markPromptResolved,
  applyMemoryActions,
  validateMemoryState,
  memoryViews,
  RuleError,
} from "../dist/domain/engine/index.js";
import { createCryptoRandom } from "../dist/adapters/random/crypto.js";

const time = "2026-09-17T00:00:00.000Z";
function fixture() {
  const game = {
    id: "game",
    mode: "solo",
    status: "playing",
    revision: "0",
    title: "Test",
    chronology: "",
    region: "",
    rules: {
      source: "TYOV-1.04",
      dice: "d10-d6",
      promptScope: "vampire",
      allowTheft: false,
      diaryCapacity: 4,
      startPrompt: 1,
      belowFirst: "clamp-to-first",
      beyondLast: "require-ending",
    },
  };
  return {
    game,
    vampires: [
      {
        id: "v",
        gameId: "game",
        playerId: null,
        name: "V",
        origin: "",
        chronology: "",
        status: "playing",
        currentPrompt: 1,
        endingReason: null,
      },
    ],
    slots: Array.from({ length: 5 }, (_, i) => ({
      id: `s${i + 1}`,
      gameId: "game",
      vampireId: "v",
      ordinal: i + 1,
      active: true,
      experienceCapacity: 3,
      restriction: null,
      ruleReference: null,
    })),
    memories: Array.from({ length: 5 }, (_, i) => ({
      id: `m${i + 1}`,
      gameId: "game",
      vampireId: "v",
      theme: `Theme ${i + 1}`,
      location: "mind",
      slotId: `s${i + 1}`,
      containerId: null,
      everDiary: false,
      experienceCapacity: 3,
      ruleReference: null,
      createdAt: time,
    })),
    experiences: Array.from({ length: 5 }, (_, i) => ({
      id: `e${i + 1}`,
      gameId: "game",
      vampireId: "v",
      memoryId: `m${i + 1}`,
      ordinal: 1,
      text: `I remember event ${i + 1}.`,
      state: "active",
      createdAt: time,
    })),
    resources: [],
    skills: [],
    marks: [],
    characters: [],
    relationships: [],
    journal: [],
    logs: [],
    liveTurn: null,
    prompts: Array.from({ length: 10 }, (_, i) => ({
      gameId: "game",
      number: i + 1,
      variant: "test",
      entryCount: 3,
      sourceReference: `Test ${i + 1}`,
    })),
    resolutions: [],
  };
}
function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
const exp = (id, text = "I remember; it matters.") => ({
  id,
  text,
  createdAt: time,
});
function reject(fn, code) {
  assert.throws(fn, (e) => e instanceof RuleError && e.code === code);
}
function claim(number, tier, extra = {}) {
  return {
    id: `r-${number}-${tier}`,
    gameId: "game",
    vampireId: "v",
    prompt: { number, tier },
    scopeKey: "v",
    status: "resolved",
    roll: null,
    startPrompt: 1,
    resolvedAt: time,
    ...extra,
  };
}
function diary(s = fixture()) {
  return applyMemoryActions(s, "v", [
    {
      kind: "createDiary",
      id: "d",
      description: "Leather book",
      stationary: false,
    },
    { kind: "storeMemory", memoryId: "m1", resourceId: "d" },
  ]);
}

test("all 60 d10-d6 outcomes retain sign, including six zero outcomes", () => {
  const results = [];
  for (let d10 = 1; d10 <= 10; d10++)
    for (let d6 = 1; d6 <= 6; d6++)
      results.push(navigationDelta({ kind: "d10-d6", d10, d6 }));
  assert.equal(Math.min(...results), -5);
  assert.equal(Math.max(...results), 9);
  assert.equal(results.filter((x) => x === 0).length, 6);
  assert.equal(results.reduce((a, b) => a + b) / 60, 2);
});
test("all 600 accelerated dice outcomes use the sum of both d10s", () => {
  for (let a = 1; a <= 10; a++)
    for (let b = 1; b <= 10; b++)
      for (let c = 1; c <= 6; c++) {
        assert.equal(
          navigationDelta({ kind: "2d10-d6", d10: a, d10Extra: b, d6: c }),
          a + b - c,
        );
      }
});
test("dice reject fractional, zero and out-of-range faces", () => {
  for (const d10 of [0, 11, 1.5, NaN, Infinity])
    reject(() => navigationDelta({ kind: "d10-d6", d10, d6: 1 }), "INVALID");
  reject(() => navigationDelta({ kind: "d10-d6", d10: 1, d6: 7 }), "INVALID");
});
test("injected rolling validates generated values", () => {
  const values = [9, 2];
  let calls = 0;
  assert.deepEqual(
    rollNavigation("d10-d6", { integerInclusive: () => values[calls++] }),
    { kind: "d10-d6", d10: 9, d6: 2 },
  );
  reject(
    () => rollNavigation("d10-d6", { integerInclusive: () => 0 }),
    "INVALID",
  );
});
test("crypto adapter rejects biased tail and maps both range endpoints", () => {
  const values = [0xffffffff, 0, 9];
  let calls = 0;
  const rng = createCryptoRandom((a) => {
    a[0] = values[calls++];
    return a;
  });
  assert.equal(rng.integerInclusive(1, 10), 1);
  assert.equal(calls, 2);
  assert.equal(rng.integerInclusive(1, 10), 10);
});
test("zero revisits the current prompt at its next tier", () => {
  const s = fixture();
  const result = selectPrompt(s.prompts, [claim(3, 1)], "game", "v", 3, {
    kind: "d10-d6",
    d10: 2,
    d6: 2,
  });
  assert.deepEqual(result.prompt, { number: 3, tier: 2 });
});
test("negative movement clamps only below the first prompt", () => {
  const s = fixture();
  assert.equal(
    selectPrompt(s.prompts, [], "game", "v", 8, {
      kind: "d10-d6",
      d10: 1,
      d6: 6,
    }).prompt.number,
    3,
  );
  assert.equal(
    selectPrompt(s.prompts, [], "game", "v", 2, {
      kind: "d10-d6",
      d10: 1,
      d6: 6,
    }).prompt.number,
    1,
  );
});
test("exhaustion advances through multiple used prompts without another roll", () => {
  const s = fixture();
  const claims = [1, 2].flatMap((n) => [1, 2, 3].map((t) => claim(n, t)));
  const result = selectPrompt(s.prompts, claims, "game", "v", 1, null);
  assert.deepEqual(result.prompt, { number: 3, tier: 1 });
  assert.deepEqual(result.skipped, [1, 2]);
});
test("negative landing on exhausted entry still skips FORWARD", () => {
  const s = fixture();
  assert.equal(
    selectPrompt(
      s.prompts,
      [1, 2, 3].map((t) => claim(3, t)),
      "game",
      "v",
      5,
      { kind: "d10-d6", d10: 1, d6: 3 },
    ).prompt.number,
    4,
  );
});
test("catalog supports one entry and more than three entries", () => {
  const s = fixture();
  s.prompts[0].entryCount = 1;
  s.prompts[1].entryCount = 4;
  const result = selectPrompt(
    s.prompts,
    [claim(1, 1), ...[1, 2, 3].map((t) => claim(2, t))],
    "game",
    "v",
    1,
    null,
  );
  assert.deepEqual(result.prompt, { number: 2, tier: 4 });
});
test("out-of-catalog movement requires an explicit ending", () => {
  const s = fixture();
  assert.equal(
    selectPrompt(s.prompts, [], "game", "v", 10, {
      kind: "d10-d6",
      d10: 10,
      d6: 1,
    }).kind,
    "require-ending",
  );
  assert.equal(
    selectPrompt(
      s.prompts,
      [1, 2, 3].map((t) => claim(10, t)),
      "game",
      "v",
      10,
      null,
    ).kind,
    "require-ending",
  );
});
test("missing or duplicate metadata is an error", () => {
  const s = fixture();
  reject(
    () => selectPrompt(s.prompts.slice(1), [], "game", "v", 1, null),
    "INVALID",
  );
  s.prompts[1].number = 1;
  reject(() => selectPrompt(s.prompts, [], "game", "v", 1, null), "INVALID");
});
test("duplicate or gapped claims fail; foreign scopes do not consume tiers", () => {
  const s = fixture();
  reject(
    () =>
      selectPrompt(s.prompts, [claim(1, 1), claim(1, 1)], "game", "v", 1, null),
    "CONFLICT",
  );
  reject(
    () => selectPrompt(s.prompts, [claim(1, 2)], "game", "v", 1, null),
    "CONFLICT",
  );
  assert.equal(
    selectPrompt(
      s.prompts,
      [claim(1, 1, { scopeKey: "other" })],
      "game",
      "v",
      1,
      null,
    ).prompt.tier,
    1,
  );
});
test("first reservation requires dice, moves from position 1, and preserves input", () => {
  const s = deepFreeze(fixture());
  reject(() => reservePrompt(s, "v", "new", null), "INVALID");
  for (const [d10, d6, expected] of [
    [5, 2, 4],
    [1, 1, 1],
    [1, 6, 1],
  ]) {
    const roll = { kind: "d10-d6", d10, d6 };
    const r = reservePrompt(s, "v", "new", roll);
    assert.equal(r.kind, "reserved");
    assert.equal(r.resolution.prompt.number, expected);
    assert.deepEqual(r.resolution.roll, roll);
  }
  assert.equal(s.resolutions.length, 0);
});
test("legacy pending opening encounter resumes without rolling or changing claims", () => {
  const r = reservePrompt(fixture(), "v", "legacy", {
    kind: "d10-d6",
    d10: 1,
    d6: 1,
  });
  r.state.resolutions[0].roll = null;
  const again = reservePrompt(r.state, "v", "ignored", null);
  assert.equal(again.kind, "resumed");
  assert.equal(again.state, r.state);
  assert.equal(again.resolution.roll, null);
});
test("retry resumes pending prompt regardless of supplied replacement dice", () => {
  const r = reservePrompt(fixture(), "v", "new", {
    kind: "d10-d6",
    d10: 1,
    d6: 1,
  });
  const again = reservePrompt(r.state, "v", "another", {
    kind: "d10-d6",
    d10: 10,
    d6: 1,
  });
  assert.equal(again.kind, "resumed");
  assert.equal(again.resolution.id, "new");
  assert.equal(again.state, r.state);
});
test("shared async reservations claim sequential entries across vampires", () => {
  const s = fixture();
  s.game.mode = "epistolary";
  s.game.rules.promptScope = "game";
  s.vampires.push({ ...s.vampires[0], id: "v2" });
  const a = reservePrompt(s, "v", "a", { kind: "d10-d6", d10: 1, d6: 1 }),
    b = reservePrompt(a.state, "v2", "b", { kind: "d10-d6", d10: 1, d6: 1 });
  assert.equal(a.resolution.prompt.tier, 1);
  assert.equal(b.resolution.prompt.tier, 2);
});
test("resolved prompt advances next navigation from its actual selected number", () => {
  let s = reservePrompt(fixture(), "v", "a", {
    kind: "d10-d6",
    d10: 1,
    d6: 1,
  }).state;
  s = markPromptResolved(s, "a", time);
  const r = reservePrompt(s, "v", "b", { kind: "d10-d6", d10: 5, d6: 1 });
  assert.equal(r.resolution.prompt.number, 5);
  assert.equal(r.state.vampires[0].currentPrompt, 5);
  reject(() => markPromptResolved(s, "a", time), "CONFLICT");
});
test("live turn and ended status block reservation", () => {
  const s = fixture();
  s.game.mode = "live";
  s.liveTurn = { gameId: "game", vampireId: "v2", turnNumber: "1" };
  reject(
    () => reservePrompt(s, "v", "a", { kind: "d10-d6", d10: 1, d6: 1 }),
    "TURN",
  );
  s.game.status = "ended";
  reject(
    () => reservePrompt(s, "v", "a", { kind: "d10-d6", d10: 1, d6: 1 }),
    "ENDED",
  );
});
test("wrong dice scheme is rejected after first encounter", () => {
  const s = markPromptResolved(
    reservePrompt(fixture(), "v", "a", { kind: "d10-d6", d10: 1, d6: 1 }).state,
    "a",
    time,
  );
  reject(
    () =>
      reservePrompt(s, "v", "b", {
        kind: "2d10-d6",
        d10: 1,
        d10Extra: 1,
        d6: 1,
      }),
    "INVALID",
  );
});
test("three Experiences fit; a fourth fails without mutating input", () => {
  const original = deepFreeze(fixture());
  const s = applyMemoryActions(original, "v", [
    { kind: "appendExperience", memoryId: "m1", experience: exp("a") },
    { kind: "appendExperience", memoryId: "m1", experience: exp("b") },
  ]);
  assert.equal(s.experiences.filter((e) => e.memoryId === "m1").length, 3);
  reject(
    () =>
      applyMemoryActions(s, "v", [
        { kind: "appendExperience", memoryId: "m1", experience: exp("c") },
      ]),
    "CAPACITY",
  );
  assert.equal(original.experiences.length, 5);
  assert.equal(s.experiences.length, 7);
});
test("new Memory needs a vacant slot and the player chooses what to forget", () => {
  const action = {
    kind: "createMemory",
    id: "new",
    slotId: "s3",
    theme: "A new age",
    experience: exp("new-e"),
  };
  reject(() => applyMemoryActions(fixture(), "v", [action]), "CAPACITY");
  const s = applyMemoryActions(fixture(), "v", [
    { kind: "forgetMemory", memoryId: "m3" },
    action,
  ]);
  assert.equal(s.memories.find((m) => m.id === "m3").location, "forgotten");
  assert.ok(s.experiences.some((e) => e.id === "e3"));
  assert.equal(memoryViews(s, "v").remembered.length, 5);
});
test("empty or second active Diary is rejected atomically", () => {
  const create = {
    kind: "createDiary",
    id: "other-d",
    description: "Another book",
    stationary: false,
  };
  reject(() => applyMemoryActions(fixture(), "v", [create]), "INVALID");
  reject(
    () =>
      applyMemoryActions(diary(), "v", [
        create,
        { kind: "storeMemory", memoryId: "m2", resourceId: "other-d" },
      ]),
    "CAPACITY",
  );
});
test("Diary stores four Memories; a fifth rolls back", () => {
  let s = diary();
  s = applyMemoryActions(
    s,
    "v",
    [2, 3, 4].map((n) => ({
      kind: "storeMemory",
      memoryId: `m${n}`,
      resourceId: "d",
    })),
  );
  assert.equal(memoryViews(s, "v").diary.length, 4);
  reject(
    () =>
      applyMemoryActions(s, "v", [
        { kind: "storeMemory", memoryId: "m5", resourceId: "d" },
      ]),
    "CAPACITY",
  );
  assert.equal(s.memories.find((m) => m.id === "m5").location, "mind");
});
test("Diary frees mind slots and freezes stored Memories", () => {
  const s = diary();
  assert.equal(memoryViews(s, "v").remembered.length, 4);
  reject(
    () =>
      applyMemoryActions(s, "v", [
        { kind: "appendExperience", memoryId: "m1", experience: exp("x") },
      ]),
    "FROZEN",
  );
  const newState = applyMemoryActions(s, "v", [
    {
      kind: "createMemory",
      id: "new",
      slotId: "s1",
      theme: "New",
      experience: exp("x"),
    },
  ]);
  assert.equal(memoryViews(newState, "v").remembered.length, 5);
});
test("Diary loss forgets contents but preserves text and freeze history", () => {
  const s = applyMemoryActions(diary(), "v", [
    { kind: "loseResource", resourceId: "d" },
  ]);
  assert.equal(s.resources[0].state, "lost");
  assert.equal(s.memories[0].location, "forgotten");
  assert.equal(s.memories[0].everDiary, true);
  assert.equal(s.experiences[0].text, fixture().experiences[0].text);
  const restored = applyMemoryActions(s, "v", [
    {
      kind: "restoreMemory",
      memoryId: "m1",
      slotId: "s1",
      ruleReference: "prompt-specific restoration",
    },
  ]);
  reject(
    () =>
      applyMemoryActions(restored, "v", [
        { kind: "appendExperience", memoryId: "m1", experience: exp("new") },
      ]),
    "FROZEN",
  );
});
test("permanent Memory leaves slot and cannot be rewritten or forgotten", () => {
  const s = applyMemoryActions(fixture(), "v", [
    { kind: "makePermanent", memoryId: "m1", ruleReference: "base 33.2" },
  ]);
  assert.equal(s.memories[0].slotId, null);
  assert.equal(memoryViews(s, "v").permanent.length, 1);
  reject(
    () =>
      applyMemoryActions(s, "v", [{ kind: "forgetMemory", memoryId: "m1" }]),
    "FROZEN",
  );
  reject(
    () =>
      applyMemoryActions(s, "v", [
        {
          kind: "rewriteExperience",
          experienceId: "e1",
          text: "Changed",
          ruleReference: "test",
        },
      ]),
    "FROZEN",
  );
});
test("permanent rewrite occurs before promotion in the same batch", () => {
  const s = applyMemoryActions(fixture(), "v", [
    {
      kind: "rewriteExperience",
      experienceId: "e1",
      text: "A less interesting account.",
      ruleReference: "base 33.2",
    },
    { kind: "makePermanent", memoryId: "m1", ruleReference: "base 33.2" },
  ]);
  assert.equal(s.experiences[0].text, "A less interesting account.");
});
test("slot retirement forgets its Memory; a sixth thematic slot can be granted", () => {
  const s = applyMemoryActions(fixture(), "v", [
    { kind: "retireSlot", slotId: "s1", ruleReference: "base 22.3" },
    {
      kind: "addSlot",
      id: "s6",
      ordinal: 6,
      capacity: 3,
      restriction: "Beauty, nature or peace",
      ruleReference: "base 52.1",
    },
  ]);
  assert.equal(s.slots[0].active, false);
  assert.equal(s.memories[0].location, "forgotten");
  assert.equal(s.slots.length, 6);
  reject(
    () =>
      applyMemoryActions(s, "v", [
        {
          kind: "createMemory",
          id: "new",
          slotId: "s1",
          theme: "New",
          experience: exp("x"),
        },
      ]),
    "INVALID",
  );
});
test("capacity exceptions update slot and Memory together", () => {
  const s = applyMemoryActions(fixture(), "v", [
    {
      kind: "resizeSlot",
      slotId: "s1",
      capacity: 5,
      ruleReference: "alternate 51.3",
    },
    ...[2, 3, 4, 5].map((n) => ({
      kind: "appendExperience",
      memoryId: "m1",
      experience: exp(`extra-${n}`),
    })),
  ]);
  assert.equal(s.memories[0].experienceCapacity, 5);
  reject(
    () =>
      applyMemoryActions(s, "v", [
        {
          kind: "resizeSlot",
          slotId: "s1",
          capacity: 3,
          ruleReference: "test",
        },
      ]),
    "CAPACITY",
  );
});
test("last Experience loss archives the empty Memory and retains its text", () => {
  const s = applyMemoryActions(fixture(), "v", [
    { kind: "loseExperience", experienceId: "e1", ruleReference: "base 51.1" },
  ]);
  assert.equal(s.memories[0].location, "forgotten");
  assert.equal(s.experiences[0].state, "lost");
  assert.equal(s.experiences[0].text, fixture().experiences[0].text);
});
test("Resource transfer moves Diary access, not Memory origin attribution", () => {
  const s = diary();
  s.vampires.push({ ...s.vampires[0], id: "v2" });
  const moved = applyMemoryActions(s, "v", [
    { kind: "transferResource", resourceId: "d", recipientId: "v2" },
  ]);
  assert.equal(memoryViews(moved, "v").diary.length, 0);
  assert.equal(memoryViews(moved, "v2").diary.length, 1);
  assert.equal(moved.memories[0].vampireId, "v");
  reject(
    () =>
      applyMemoryActions(moved, "v", [
        { kind: "loseResource", resourceId: "d" },
      ]),
    "NOT_FOUND",
  );
  const lost = applyMemoryActions(moved, "v2", [
    { kind: "loseResource", resourceId: "d" },
  ]);
  assert.equal(lost.memories[0].location, "forgotten");
});
test("validator rejects cross-game, duplicate and orphan Experience records", () => {
  let s = fixture();
  s.memories[0].gameId = "foreign";
  reject(() => validateMemoryState(s), "INVALID");
  s = fixture();
  s.experiences.push({ ...s.experiences[0] });
  reject(() => validateMemoryState(s), "CONFLICT");
  s = fixture();
  s.experiences[0].memoryId = "missing";
  reject(() => validateMemoryState(s), "INVALID");
});

test("removing last Diary Memory can keep its physical object as a Resource", () => {
  const s = applyMemoryActions(diary(), "v", [
    { kind: "makePermanent", memoryId: "m1", ruleReference: "base 33.2" },
    { kind: "closeEmptyDiary", resourceId: "d" },
  ]);
  assert.equal(s.resources[0].kind, "ordinary");
  assert.equal(s.resources[0].state, "active");
  assert.equal(s.memories[0].location, "permanent");
});
test("closing an occupied Diary and unknown actions are rejected", () => {
  reject(
    () =>
      applyMemoryActions(diary(), "v", [
        { kind: "closeEmptyDiary", resourceId: "d" },
      ]),
    "INVALID",
  );
  reject(
    () => applyMemoryActions(fixture(), "v", [{ kind: "inventedAction" }]),
    "INVALID",
  );
});
test("base catalog contains 71 three-entry prompts and nine single-entry endings", async () => {
  const { createBaseCatalog, isMandatoryBaseEnding } =
    await import("../dist/domain/engine/index.js");
  const c = createBaseCatalog("game");
  assert.equal(c.length, 80);
  assert.ok(c.slice(0, 71).every((p) => p.entryCount === 3));
  assert.ok(c.slice(71).every((p) => p.entryCount === 1));
  assert.equal(isMandatoryBaseEnding(c[71], { number: 72, tier: 1 }), true);
  assert.equal(isMandatoryBaseEnding(c[68], { number: 69, tier: 3 }), false);
  assert.equal(
    isMandatoryBaseEnding(
      { ...c[71], variant: "alternate" },
      { number: 72, tier: 1 },
    ),
    false,
  );
});
