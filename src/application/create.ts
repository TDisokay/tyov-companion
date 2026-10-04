import type { GameSnapshot, Mode, UUID } from "../domain/types.ts";
import {
  createBaseCatalog,
  validateMemoryState,
} from "../domain/engine/index.ts";
import { Creation, type CreationInput } from "./contracts.ts";
import { creationCharacters } from "./characters.ts";
export interface Runtime {
  id: () => UUID;
  now: () => string;
  integer: (min: number, max: number) => number;
}
export function emptyGame(id: UUID, title: string, mode: Mode): GameSnapshot {
  return {
    game: {
      id,
      title,
      mode,
      status: "creation",
      revision: "0",
      chronology: "",
      region: "",
      rules: {
        source: "TYOV-1.04",
        dice: "d10-d6",
        promptScope: mode === "solo" ? "vampire" : "game",
        allowTheft: false,
        diaryCapacity: 4,
        startPrompt: 1,
        belowFirst: "clamp-to-first",
        beyondLast: "require-ending",
      },
    },
    vampires: [],
    characters: [],
    relationships: [],
    skills: [],
    marks: [],
    resources: [],
    slots: [],
    memories: [],
    experiences: [],
    prompts: createBaseCatalog(id),
    resolutions: [],
    journal: [],
    logs: [],
    liveTurn: null,
  };
}
export function addVampire(
  input: GameSnapshot,
  raw: CreationInput,
  playerId: UUID | null,
  r: Runtime,
): GameSnapshot {
  const c = Creation.parse(raw);
  if (input.game.status !== "creation")
    throw new Error("Character creation is closed.");
  if (input.vampires.some((v) => v.playerId === playerId))
    throw new Error("You already have a vampire in this game.");
  const s = structuredClone(input),
    id = r.id(),
    base = { gameId: s.game.id, vampireId: id };
  s.vampires.push({
    id,
    gameId: s.game.id,
    playerId,
    name: c.name,
    origin: c.origin,
    chronology: c.chronology,
    status: "playing",
    currentPrompt: 1,
    endingReason: null,
  });
  c.skills.forEach((description) =>
    s.skills.push({
      ...base,
      id: r.id(),
      description,
      state: "active",
      checked: false,
    }),
  );
  c.resources.forEach((resource) =>
    s.resources.push({
      id: r.id(),
      gameId: s.game.id,
      holderId: id,
      ...resource,
      state: "active",
      kind: "ordinary",
      memoryCapacity: null,
      ruleReference: null,
    }),
  );
  s.marks.push({
    ...base,
    id: r.id(),
    description: c.mark,
    concealment: c.concealment,
    state: "active",
  });
  [
    ...c.mortals.map((x) => ({ ...x, mortality: "mortal" as const })),
    { ...c.immortal, mortality: "immortal" as const },
  ].forEach((person) => {
    if ("characterId" in person && person.characterId) {
      const candidate = creationCharacters(input, person.mortality).find(
        (x) => x.id === person.characterId,
      );
      if (input.game.mode === "solo" || !candidate)
        throw new Error("Choose an available shared character.");
      let shared = s.characters.find(
        (x) =>
          x.id === candidate.id ||
          (candidate.representsVampireId &&
            x.representsVampireId === candidate.representsVampireId),
      );
      if (!shared) {
        shared = { ...candidate, id: r.id() };
        s.characters.push(shared);
      }
      if (
        s.relationships.some(
          (x) => x.characterId === shared.id && x.vampireId === id,
        )
      )
        throw new Error("Choose each shared character only once.");
      s.relationships.push({
        ...base,
        characterId: shared.id,
        description: person.description,
      });
      return;
    }
    const characterId = r.id();
    s.characters.push({
      id: characterId,
      gameId: s.game.id,
      name: person.name,
      description: person.description,
      mortality: person.mortality,
      status: "alive",
      createdByVampireId: id,
      representsVampireId: null,
    });
    s.relationships.push({
      ...base,
      characterId,
      description: person.description,
    });
  });
  c.memories.forEach((m, i) => {
    const slotId = r.id(),
      memoryId = r.id();
    s.slots.push({
      ...base,
      id: slotId,
      ordinal: i + 1,
      active: true,
      experienceCapacity: 3,
      restriction: null,
      ruleReference: null,
    });
    s.memories.push({
      ...base,
      id: memoryId,
      theme: m.theme,
      location: "mind",
      slotId,
      containerId: null,
      everDiary: false,
      experienceCapacity: 3,
      ruleReference: null,
      createdAt: r.now(),
    });
    s.experiences.push({
      ...base,
      id: r.id(),
      memoryId,
      ordinal: 1,
      text: m.experience,
      state: "active",
      createdAt: r.now(),
    });
  });
  if (s.game.mode === "solo") s.game.status = "playing";
  validateMemoryState(s);
  return s;
}
