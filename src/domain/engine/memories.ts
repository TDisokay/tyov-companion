import type {
  Experience,
  GameSnapshot,
  Memory,
  MemorySlot,
  Resource,
  UUID,
} from "../types.ts";
import { integer, nonempty, requireRule } from "./errors.ts";

function unique(items: readonly { id: UUID }[]): void {
  requireRule(
    new Set(items.map((x) => x.id)).size === items.length,
    "CONFLICT",
    "Duplicate record ID",
  );
}
function activeExperiences(s: GameSnapshot, id: UUID): Experience[] {
  return s.experiences.filter((e) => e.memoryId === id && e.state === "active");
}

/** Validate a complete in-memory aggregate at an atomic transition boundary.
 * This mirrors Memory-related SQL constraints. It is not a JSON import decoder.
 */
export function validateMemoryState(s: GameSnapshot): void {
  for (const items of [
    s.vampires,
    s.slots,
    s.memories,
    s.experiences,
    s.resources,
  ]) {
    unique(items);
    requireRule(
      items.every((x) => x.gameId === s.game.id),
      "INVALID",
      "Cross-game record",
    );
  }
  const vampires = new Set(s.vampires.map((v) => v.id));
  const slots = new Map(s.slots.map((x) => [x.id, x]));
  const memories = new Map(s.memories.map((x) => [x.id, x]));
  const resources = new Map(s.resources.map((x) => [x.id, x]));
  const occupied = new Set<UUID>();
  const positions = new Set<string>();
  const diaryHolders = new Set<UUID>();
  for (const slot of s.slots) {
    requireRule(
      vampires.has(slot.vampireId),
      "INVALID",
      "Slot owner is missing",
    );
    integer(slot.ordinal, 1);
    integer(slot.experienceCapacity, 1);
    const key = JSON.stringify([slot.vampireId, slot.ordinal]);
    requireRule(!positions.has(key), "CONFLICT", "Duplicate slot ordinal");
    positions.add(key);
    if (
      slot.ordinal > 5 ||
      slot.experienceCapacity !== 3 ||
      slot.restriction !== null ||
      !slot.active
    ) {
      nonempty(slot.ruleReference ?? "");
    }
  }
  for (const resource of s.resources) {
    requireRule(
      vampires.has(resource.holderId),
      "INVALID",
      "Resource holder is missing",
    );
    nonempty(resource.description);
    if (resource.kind === "ordinary")
      requireRule(
        resource.memoryCapacity === null,
        "INVALID",
        "Ordinary Resource cannot hold Memories",
      );
    else {
      integer(resource.memoryCapacity, 1);
      if (resource.kind === "diary")
        requireRule(
          resource.memoryCapacity === 4,
          "INVALID",
          "Diary capacity is four",
        );
      else nonempty(resource.ruleReference);
      if (resource.state === "active") {
        const count = s.memories.filter(
          (m) => m.containerId === resource.id,
        ).length;
        requireRule(
          count <= resource.memoryCapacity,
          "CAPACITY",
          "Memory container is full",
        );
        if (resource.kind === "diary") {
          requireRule(
            count >= 1,
            "INVALID",
            "Active Diary needs at least one Memory",
          );
          requireRule(
            !diaryHolders.has(resource.holderId),
            "CAPACITY",
            "Only one active Diary per vampire",
          );
          diaryHolders.add(resource.holderId);
        }
      }
    }
  }
  for (const memory of s.memories) {
    requireRule(
      vampires.has(memory.vampireId),
      "INVALID",
      "Memory owner is missing",
    );
    nonempty(memory.theme);
    integer(memory.experienceCapacity, 1);
    if (memory.experienceCapacity !== 3) nonempty(memory.ruleReference ?? "");
    const count = activeExperiences(s, memory.id).length;
    requireRule(
      count <= memory.experienceCapacity,
      "CAPACITY",
      "Memory Experience capacity exceeded",
    );
    requireRule(
      memory.location === "forgotten" || count > 0,
      "INVALID",
      "Retained Memory needs an Experience",
    );
    if (memory.location === "mind") {
      const slot = slots.get(memory.slotId);
      requireRule(
        slot?.active &&
          slot.vampireId === memory.vampireId &&
          memory.containerId === null,
        "INVALID",
        "Memory needs an active slot belonging to its vampire",
      );
      requireRule(
        slot.experienceCapacity === memory.experienceCapacity,
        "INVALID",
        "Slot/Memory capacity mismatch",
      );
      requireRule(
        !occupied.has(slot.id),
        "CAPACITY",
        "Memory slot is occupied",
      );
      occupied.add(slot.id);
    } else if (memory.location === "diary") {
      const resource = resources.get(memory.containerId);
      requireRule(
        resource?.state === "active" &&
          resource.kind !== "ordinary" &&
          memory.slotId === null &&
          memory.everDiary,
        "INVALID",
        "Stored Memory needs an available container and frozen history",
      );
    } else {
      requireRule(
        memory.location === "permanent" || memory.location === "forgotten",
        "INVALID",
        "Invalid Memory location",
      );
      requireRule(
        memory.slotId === null && memory.containerId === null,
        "INVALID",
        "Archived/permanent Memory cannot occupy a slot",
      );
      if (memory.location === "permanent") nonempty(memory.ruleReference);
    }
  }
  positions.clear();
  for (const e of s.experiences) {
    const memory = memories.get(e.memoryId);
    requireRule(
      memory && memory.vampireId === e.vampireId,
      "INVALID",
      "Experience has no matching Memory owner",
    );
    nonempty(e.text);
    integer(e.ordinal, 1);
    const key = JSON.stringify([e.memoryId, e.ordinal]);
    requireRule(
      !positions.has(key),
      "CONFLICT",
      "Duplicate Experience ordinal",
    );
    positions.add(key);
  }
}

interface ExperienceInput {
  id: UUID;
  text: string;
  createdAt: string;
}
/** Trusted effect primitives. Prompt-only effects need server-validated rule references.
 * Never expose this union as an unrestricted public mutation endpoint.
 */
export type MemoryAction =
  | {
      kind: "createMemory";
      id: UUID;
      slotId: UUID;
      theme: string;
      experience: ExperienceInput;
    }
  | { kind: "appendExperience"; memoryId: UUID; experience: ExperienceInput }
  | { kind: "forgetMemory"; memoryId: UUID }
  | { kind: "createDiary"; id: UUID; description: string; stationary: boolean }
  | { kind: "storeMemory"; memoryId: UUID; resourceId: UUID }
  | { kind: "closeEmptyDiary"; resourceId: UUID }
  | { kind: "loseResource"; resourceId: UUID }
  | { kind: "transferResource"; resourceId: UUID; recipientId: UUID }
  | {
      kind: "addSlot";
      id: UUID;
      ordinal: number;
      capacity: number;
      restriction: string | null;
      ruleReference: string;
    }
  | { kind: "retireSlot"; slotId: UUID; ruleReference: string }
  | {
      kind: "resizeSlot";
      slotId: UUID;
      capacity: number;
      ruleReference: string;
    }
  | { kind: "makePermanent"; memoryId: UUID; ruleReference: string }
  | {
      kind: "rewriteExperience";
      experienceId: UUID;
      text: string;
      ruleReference: string;
    }
  | { kind: "loseExperience"; experienceId: UUID; ruleReference: string }
  | {
      kind: "restoreMemory";
      memoryId: UUID;
      slotId: UUID;
      ruleReference: string;
    };

/** All actions are applied to a private copy; only the fully valid result is returned.
 * This permits create Diary + deposit, swap Memories, and lose Diary + archive contents.
 * IDs, prose and timestamps are caller inputs; no hidden randomness or I/O.
 */
export function applyMemoryActions(
  input: GameSnapshot,
  vampireId: UUID,
  actions: readonly MemoryAction[],
): GameSnapshot {
  validateMemoryState(input);
  requireRule(
    input.vampires.some((v) => v.id === vampireId),
    "NOT_FOUND",
    "Vampire not found",
  );
  const s: GameSnapshot = {
    ...input,
    resources: input.resources.map((x) => ({ ...x })),
    slots: input.slots.map((x) => ({ ...x })),
    memories: input.memories.map((x) => ({ ...x })),
    experiences: input.experiences.map((x) => ({ ...x })),
  };
  function getMemory(id: UUID): Memory {
    const m = s.memories.find((x) => x.id === id);
    requireRule(m, "NOT_FOUND", "Memory not found");
    const controller =
      m.location === "diary"
        ? s.resources.find((r) => r.id === m.containerId)?.holderId
        : m.vampireId;
    requireRule(
      controller === vampireId,
      "INVALID",
      "Memory is not controlled by this vampire",
    );
    return m;
  }
  function getSlot(id: UUID): MemorySlot {
    const slot = s.slots.find((x) => x.id === id && x.vampireId === vampireId);
    requireRule(slot, "NOT_FOUND", "Slot not found");
    return slot;
  }
  function getResource(id: UUID): Resource {
    const resource = s.resources.find(
      (r) => r.id === id && r.holderId === vampireId && r.state === "active",
    );
    requireRule(resource, "NOT_FOUND", "Available Resource not found");
    return resource;
  }
  function replace(m: Memory): void {
    s.memories = s.memories.map((x) => (x.id === m.id ? m : x));
  }
  function forget(m: Memory): void {
    requireRule(
      m.location !== "permanent",
      "FROZEN",
      "Permanent Memory cannot be forgotten",
    );
    replace({ ...m, location: "forgotten", slotId: null, containerId: null });
  }
  function append(m: Memory, e: ExperienceInput): void {
    requireRule(
      m.location === "mind" && !m.everDiary,
      "FROZEN",
      "Cannot append to this Memory",
    );
    nonempty(e.text);
    requireRule(
      Number.isFinite(Date.parse(e.createdAt)),
      "INVALID",
      "Invalid Experience timestamp",
    );
    requireRule(
      !s.experiences.some((x) => x.id === e.id),
      "CONFLICT",
      "Experience ID already exists",
    );
    requireRule(
      activeExperiences(s, m.id).length < m.experienceCapacity,
      "CAPACITY",
      "Memory is full",
    );
    const ordinal =
      s.experiences
        .filter((x) => x.memoryId === m.id)
        .reduce((max, x) => Math.max(max, x.ordinal), 0) + 1;
    s.experiences.push({
      ...e,
      gameId: s.game.id,
      vampireId: m.vampireId,
      memoryId: m.id,
      ordinal,
      state: "active",
    });
  }
  for (const action of actions) {
    switch (action.kind) {
      case "createMemory": {
        const slot = getSlot(action.slotId);
        requireRule(slot.active, "INVALID", "Slot is retired");
        requireRule(
          !s.memories.some((m) => m.id === action.id),
          "CONFLICT",
          "Memory ID already exists",
        );
        requireRule(
          !s.memories.some((m) => m.slotId === slot.id),
          "CAPACITY",
          "Slot is occupied; choose a Memory to forget or store",
        );
        nonempty(action.theme);
        const memory: Memory = {
          id: action.id,
          gameId: s.game.id,
          vampireId,
          theme: action.theme,
          location: "mind",
          slotId: slot.id,
          containerId: null,
          everDiary: false,
          experienceCapacity: slot.experienceCapacity,
          ruleReference: slot.ruleReference,
          createdAt: action.experience.createdAt,
        };
        s.memories.push(memory);
        append(memory, action.experience);
        break;
      }
      case "appendExperience":
        append(getMemory(action.memoryId), action.experience);
        break;
      case "forgetMemory":
        forget(getMemory(action.memoryId));
        break;
      case "createDiary": {
        requireRule(
          !s.resources.some((r) => r.id === action.id),
          "CONFLICT",
          "Resource ID already exists",
        );
        nonempty(action.description);
        s.resources.push({
          id: action.id,
          gameId: s.game.id,
          holderId: vampireId,
          description: action.description,
          kind: "diary",
          state: "active",
          stationary: action.stationary,
          memoryCapacity: 4,
          ruleReference: null,
        });
        break;
      }
      case "storeMemory": {
        const memory = getMemory(action.memoryId),
          resource = getResource(action.resourceId);
        requireRule(
          memory.location === "mind",
          "INVALID",
          "Only a remembered Memory can be stored",
        );
        requireRule(
          resource.kind !== "ordinary",
          "INVALID",
          "Resource is not a Memory container",
        );
        replace({
          ...memory,
          location: "diary",
          slotId: null,
          containerId: resource.id,
          everDiary: true,
        });
        break;
      }
      case "closeEmptyDiary": {
        const resource = getResource(action.resourceId);
        requireRule(
          resource.kind === "diary" &&
            !s.memories.some((m) => m.containerId === resource.id),
          "INVALID",
          "Only an empty Diary can be closed",
        );
        // The physical object remains an active ordinary Resource; no forced loss.
        s.resources = s.resources.map((r) =>
          r.id === resource.id
            ? {
                ...r,
                kind: "ordinary",
                memoryCapacity: null,
                ruleReference: null,
              }
            : r,
        );
        break;
      }
      case "loseResource": {
        const resource = getResource(action.resourceId);
        resource.state = "lost";
        for (const memory of s.memories.filter(
          (m) => m.containerId === resource.id,
        ))
          forget(memory);
        break;
      }
      case "transferResource": {
        const resource = getResource(action.resourceId);
        requireRule(
          s.vampires.some((v) => v.id === action.recipientId),
          "NOT_FOUND",
          "Recipient not found",
        );
        resource.holderId = action.recipientId;
        break;
      }
      case "addSlot": {
        nonempty(action.ruleReference);
        integer(action.capacity, 1);
        integer(action.ordinal, 1);
        requireRule(
          !s.slots.some((x) => x.id === action.id),
          "CONFLICT",
          "Slot ID already exists",
        );
        s.slots.push({
          id: action.id,
          gameId: s.game.id,
          vampireId,
          ordinal: action.ordinal,
          active: true,
          experienceCapacity: action.capacity,
          restriction: action.restriction,
          ruleReference: action.ruleReference,
        });
        break;
      }
      case "retireSlot": {
        nonempty(action.ruleReference);
        const slot = getSlot(action.slotId);
        requireRule(slot.active, "INVALID", "Slot already retired");
        for (const memory of s.memories.filter((m) => m.slotId === slot.id))
          forget(memory);
        slot.active = false;
        slot.ruleReference = action.ruleReference;
        break;
      }
      case "resizeSlot": {
        nonempty(action.ruleReference);
        integer(action.capacity, 1);
        const slot = getSlot(action.slotId);
        requireRule(slot.active, "INVALID", "Slot is retired");
        slot.experienceCapacity = action.capacity;
        slot.ruleReference = action.ruleReference;
        for (const memory of s.memories.filter((m) => m.slotId === slot.id)) {
          replace({
            ...memory,
            experienceCapacity: action.capacity,
            ruleReference: action.ruleReference,
          });
        }
        break;
      }
      case "makePermanent": {
        nonempty(action.ruleReference);
        const memory = getMemory(action.memoryId);
        requireRule(
          memory.location === "mind" || memory.location === "diary",
          "INVALID",
          "Only a retained Memory can become permanent",
        );
        replace({
          ...memory,
          location: "permanent",
          slotId: null,
          containerId: null,
          ruleReference: action.ruleReference,
        });
        break;
      }
      case "rewriteExperience":
      case "loseExperience": {
        nonempty(action.ruleReference);
        const experience = s.experiences.find(
          (e) => e.id === action.experienceId,
        );
        requireRule(
          experience?.state === "active",
          "NOT_FOUND",
          "Active Experience not found",
        );
        const memory = getMemory(experience.memoryId);
        requireRule(
          memory.location !== "permanent",
          "FROZEN",
          "Permanent Memory cannot be changed",
        );
        if (action.kind === "rewriteExperience") {
          nonempty(action.text);
          experience.text = action.text;
        } else {
          experience.state = "lost";
          // App interpretation: an emptied Memory no longer occupies a mind slot.
          if (activeExperiences(s, memory.id).length === 0) forget(memory);
        }
        break;
      }
      case "restoreMemory": {
        nonempty(action.ruleReference);
        const memory = getMemory(action.memoryId),
          slot = getSlot(action.slotId);
        requireRule(
          memory.location === "forgotten",
          "INVALID",
          "Only forgotten Memories may be restored",
        );
        requireRule(
          slot.active && !s.memories.some((m) => m.slotId === slot.id),
          "CAPACITY",
          "Restore requires an empty active slot",
        );
        replace({
          ...memory,
          location: "mind",
          slotId: slot.id,
          containerId: null,
          experienceCapacity: slot.experienceCapacity,
          ruleReference: action.ruleReference,
        });
        break;
      }
      default:
        requireRule(false, "INVALID", "Unknown Memory action");
    }
  }
  validateMemoryState(s);
  return s;
}

/** Player archive and vampire knowledge are deliberately distinct views. */
export function memoryViews(
  state: GameSnapshot,
  vampireId: UUID,
): {
  remembered: Memory[];
  diary: Memory[];
  permanent: Memory[];
  forgotten: Memory[];
} {
  const held = new Set(
    state.resources
      .filter((r) => r.holderId === vampireId && r.state === "active")
      .map((r) => r.id),
  );
  return {
    remembered: state.memories.filter(
      (m) => m.vampireId === vampireId && m.location === "mind",
    ),
    diary: state.memories.filter(
      (m) => m.location === "diary" && held.has(m.containerId),
    ),
    permanent: state.memories.filter(
      (m) => m.vampireId === vampireId && m.location === "permanent",
    ),
    forgotten: state.memories.filter(
      (m) => m.vampireId === vampireId && m.location === "forgotten",
    ),
  };
}
