import type { GameSnapshot, UUID, Json } from "../domain/types.ts";
import {
  applyMemoryActions,
  markPromptResolved,
  reservePrompt,
  rollNavigation,
  isMandatoryBaseEnding,
  validateMemoryState,
} from "../domain/engine/index.ts";
import type { MemoryAction } from "../domain/engine/memories.ts";
import { placementActions } from "../components/prompts/model.ts";
import { Command, type GameCommand, type EffectInput } from "./contracts.ts";
import { addVampire, type Runtime } from "./create.ts";
import { editRecord } from "./records.ts";
import { updateVampireRecord } from "./characters.ts";
export interface Actor {
  userId: UUID | null;
  vampireId: UUID | null;
  owner: boolean;
  turnOrder: UUID[];
  memberCount: number;
}
export interface Transition {
  state: GameSnapshot;
  steps: GameSnapshot[];
  summary: string;
  details: { [key: string]: Json };
}
export function executeGame(
  input: GameSnapshot,
  raw: GameCommand,
  actor: Actor,
  r: Runtime,
  previewEffects = false,
): Transition {
  const command = Command.parse(raw),
    steps: GameSnapshot[] = [];
  let s = structuredClone(input),
    summary = "",
    details: { [key: string]: Json } = {};
  const snapshot = () => steps.push(structuredClone(s));
  const vampire = () => {
    const v = s.vampires.find(
      (v) => v.id === actor.vampireId && v.playerId === actor.userId,
    );
    if (!v) throw new Error("Create your vampire first.");
    return v;
  };
  const active = () => {
    const v = vampire();
    if (s.game.status !== "playing" || v.status !== "playing")
      throw new Error("This chronicle is not active.");
    if (s.game.mode === "live" && s.liveTurn?.vampireId !== v.id)
      throw new Error("Wait for your turn.");
    return v;
  };
  const end = (reason: string) => {
    const v = vampire();
    v.status = "ended";
    v.endingReason = reason;
  };
  const memory = (actions: MemoryAction[]) => {
    // Emptying the final Diary Memory leaves the physical book as an ordinary Resource.
    const a = actions[0];
    let removed: string | undefined;
    if (a?.kind === "forgetMemory" || a?.kind === "makePermanent")
      removed = a.memoryId;
    if (a?.kind === "loseExperience") {
      const e = s.experiences.find((x) => x.id === a.experienceId);
      if (
        e &&
        s.experiences.filter(
          (x) => x.memoryId === e.memoryId && x.state === "active",
        ).length === 1
      )
        removed = e.memoryId;
    }
    const m = s.memories.find((x) => x.id === removed),
      container = s.resources.find((x) => x.id === m?.containerId);
    if (
      container?.kind === "diary" &&
      s.memories.filter((x) => x.containerId === container.id).length === 1
    )
      actions = [
        ...actions,
        { kind: "closeEmptyDiary", resourceId: container.id },
      ];
    s = applyMemoryActions(s, vampire().id, actions);
    snapshot();
  };
  const resourceLoss = (id: string) =>
    memory([{ kind: "loseResource", resourceId: id }]);
  function effect(e: EffectInput, reference: string) {
    const v = vampire(),
      vid = v.id;
    const newId = () => {
      const id = e.id ?? r.id();
      if (
        Object.values(s).some(
          (xs) =>
            Array.isArray(xs) &&
            xs.some((x: unknown) =>
              Boolean(x && typeof x === "object" && "id" in x && x.id === id),
            ),
        )
      )
        throw new Error("Trait identifier already exists.");
      return id;
    };
    const skill = () => {
      const x = s.skills.find(
        (x) =>
          x.id === e.targetId && x.vampireId === vid && x.state === "active",
      );
      if (!x) throw new Error("Choose an available Skill.");
      return x;
    };
    const owned = () => {
      const x = s.resources.find(
        (x) =>
          x.id === e.targetId && x.holderId === vid && x.state === "active",
      );
      if (!x) throw new Error("Choose an available Resource you hold.");
      return x;
    };
    const prose = () => {
      if (!e.text.trim()) throw new Error("Describe this trait change.");
      return e.text.trim();
    };
    const target = () => {
      if (!e.targetId) throw new Error("Choose a target for this effect.");
      return e.targetId;
    };
    const unchecked = s.skills.filter(
      (x) => x.vampireId === vid && x.state === "active" && !x.checked,
    );
    const resources = s.resources.filter(
      (x) => x.holderId === vid && x.state === "active",
    );
    switch (e.kind) {
      case "restoreSkill":
      case "restoreMark": {
        const list = e.kind === "restoreSkill" ? s.skills : s.marks;
        const x = list.find(
          (x) =>
            x.id === e.targetId && x.vampireId === vid && x.state === "lost",
        );
        if (!x) throw new Error("Choose your lost trait.");
        x.state = "active";
        break;
      }
      case "restoreResource": {
        const x = s.resources.find(
          (x) =>
            x.id === e.targetId && x.holderId === vid && x.state === "lost",
        );
        if (!x) throw new Error("Choose your lost Resource.");
        x.state = "active";
        if (x.kind === "diary")
          s.resources = s.resources.map((y) =>
            y.id === x.id
              ? {
                  ...y,
                  kind: "ordinary",
                  memoryCapacity: null,
                  ruleReference: null,
                }
              : y,
          );
        break;
      }
      case "gainSkill":
        s.skills.push({
          id: newId(),
          gameId: s.game.id,
          vampireId: vid,
          description: prose(),
          checked: false,
          state: "active",
        });
        break;
      case "checkSkill":
        if (unchecked.length) {
          const x = skill();
          if (x.checked) throw new Error("A Skill can only be checked once.");
          x.checked = true;
        } else if (resources.length) {
          owned();
          resourceLoss(target());
          details.substitution = true;
        } else end("Unable to check a Skill or lose a Resource.");
        break;
      case "loseResource":
        if (resources.length) {
          owned();
          resourceLoss(target());
        } else if (unchecked.length) {
          const x = skill();
          if (x.checked) throw new Error("Choose an unchecked Skill.");
          x.checked = true;
          details.substitution = true;
        } else end("Unable to lose a Resource or check a Skill.");
        break;
      case "loseSkill":
        if (!s.skills.some((x) => x.vampireId === vid && x.state === "active"))
          end("Unable to lose the required Skill.");
        else skill().state = "lost";
        break;
      case "uncheckSkill":
        skill().checked = false;
        break;
      case "rewriteSkill":
        skill().description = prose();
        break;
      case "gainResource":
        s.resources.push({
          id: newId(),
          gameId: s.game.id,
          holderId: vid,
          description: prose(),
          stationary: e.stationary,
          state: "active",
          kind: "ordinary",
          memoryCapacity: null,
          ruleReference: null,
        });
        break;
      case "rewriteResource": {
        const x = owned();
        x.description = prose();
        x.stationary = e.stationary;
        break;
      }
      case "transferResource":
        if (
          !e.recipientId ||
          !s.vampires.some(
            (x) => x.id === e.recipientId && x.status === "playing",
          )
        )
          throw new Error("Choose a living recipient.");
        memory([
          {
            kind: "transferResource",
            resourceId: target(),
            recipientId: e.recipientId,
          },
        ]);
        break;
      case "takeResource":
      case "stealResource": {
        if (e.kind === "stealResource" && !s.game.rules.allowTheft)
          throw new Error("Optional theft is not enabled.");
        const x = s.resources.find(
          (x) =>
            x.id === e.targetId &&
            x.holderId !== vid &&
            (x.state === "active" || e.kind === "stealResource"),
        );
        if (!x) throw new Error("Choose another vampire’s available Resource.");
        const prior = x.holderId;
        if (e.kind === "stealResource") {
          const die = r.integer(1, 6);
          details.theftDie = die;
          if (x.state === "lost") {
            if (die <= 3) {
              x.state = "active";
              x.holderId = vid;
              // Lost contents stay forgotten; recovering the object does not restore Memories.
              if (x.kind === "diary") {
                s.resources = s.resources.map((resource) =>
                  resource.id === x.id
                    ? {
                        ...resource,
                        kind: "ordinary",
                        memoryCapacity: null,
                        ruleReference: null,
                      }
                    : resource,
                );
              }
            }
            break;
          }
          s = applyMemoryActions(s, prior, [
            die <= 3
              ? { kind: "transferResource", resourceId: x.id, recipientId: vid }
              : { kind: "loseResource", resourceId: x.id },
          ]);
        } else
          s = applyMemoryActions(s, prior, [
            { kind: "transferResource", resourceId: x.id, recipientId: vid },
          ]);
        snapshot();
        break;
      }
      case "gainMark":
        s.marks.push({
          id: newId(),
          gameId: s.game.id,
          vampireId: vid,
          description: prose(),
          concealment: e.name,
          state: "active",
        });
        break;
      case "loseMark":
      case "rewriteMark": {
        const x = s.marks.find(
          (x) =>
            x.id === e.targetId && x.vampireId === vid && x.state === "active",
        );
        if (!x) throw new Error("Choose your Mark.");
        if (e.kind === "loseMark") x.state = "lost";
        else {
          x.description = prose();
          x.concealment = e.name;
        }
        break;
      }
      case "gainCharacter": {
        if (!e.name.trim()) throw new Error("Name the Character.");
        const id = newId();
        s.characters.push({
          id,
          gameId: s.game.id,
          name: e.name,
          description: prose(),
          mortality: e.mortality,
          status: e.status,
          createdByVampireId: vid,
          representsVampireId: null,
        });
        s.relationships.push({
          gameId: s.game.id,
          vampireId: vid,
          characterId: id,
          description: e.text,
        });
        break;
      }
      case "loseCharacter":
      case "killCharacter": {
        const x = s.characters.find((x) => x.id === e.targetId);
        if (!x || x.representsVampireId)
          throw new Error("Choose a supporting Character.");
        x.status = e.kind === "loseCharacter" ? "lost" : "dead";
        break;
      }
      case "updateCharacter": {
        const x = s.characters.find((x) => x.id === e.targetId);
        if (!x || x.representsVampireId)
          throw new Error(
            "Choose a supporting Character. Use Update your character record for your vampire.",
          );
        x.description = prose();
        if (e.name.trim()) x.name = e.name;
        x.mortality = e.mortality;
        x.status = e.status;
        const rel = s.relationships.find(
          (y) => y.characterId === x.id && y.vampireId === vid,
        );
        if (rel) rel.description = e.text;
        else
          s.relationships.push({
            gameId: s.game.id,
            vampireId: vid,
            characterId: x.id,
            description: e.text,
          });
        break;
      }
      case "updateVampire":
        updateVampireRecord(s, vid, {
          name: e.name,
          origin: prose(),
          chronology: e.chronology,
        });
        break;
      case "forgetMemory":
      case "permanentMemory": {
        memory([
          {
            kind: e.kind === "forgetMemory" ? "forgetMemory" : "makePermanent",
            memoryId: target(),
            ruleReference: reference,
          } as MemoryAction,
        ]);
        break;
      }
      case "rewriteExperience":
        memory([
          {
            kind: "rewriteExperience",
            experienceId: target(),
            text: prose(),
            ruleReference: reference,
          },
        ]);
        break;
      case "loseExperience":
        memory([
          {
            kind: "loseExperience",
            experienceId: target(),
            ruleReference: reference,
          },
        ]);
        break;
      case "restoreMemory":
        memory([
          {
            kind: "restoreMemory",
            memoryId: target(),
            slotId: e.recipientId ?? "",
            ruleReference: reference,
          },
        ]);
        break;
      case "addSlot":
        memory([
          {
            kind: "addSlot",
            id: newId(),
            ordinal:
              Math.max(
                0,
                ...s.slots
                  .filter((x) => x.vampireId === vid)
                  .map((x) => x.ordinal),
              ) + 1,
            capacity: e.capacity,
            restriction: e.text || null,
            ruleReference: reference,
          },
        ]);
        break;
      case "retireSlot":
        memory([
          { kind: "retireSlot", slotId: target(), ruleReference: reference },
        ]);
        break;
      case "resizeSlot":
        memory([
          {
            kind: "resizeSlot",
            slotId: target(),
            capacity: e.capacity,
            ruleReference: reference,
          },
        ]);
        break;
      case "endVampire":
        end(prose());
        break;
    }
    snapshot();
  }
  switch (command.kind) {
    case "saveRecord":
    case "deleteRecord":
      summary = editRecord(s, command, actor, r);
      snapshot();
      break;
    case "setTimeline": {
      if (!actor.owner)
        throw new Error("Only the owner can update the timeline.");
      if (s.game.status !== "playing")
        throw new Error("Start the chronicle before updating story time.");
      s.game.chronology = command.chronology;
      s.game.region = command.region;
      summary = `Moved the story to ${command.chronology}${command.region ? " · " + command.region : ""}.`;
      snapshot();
      break;
    }
    case "writeJournal": {
      if (s.game.status === "creation")
        throw new Error("Start the chronicle before writing journal notes.");
      const v = vampire();
      s.journal.push({
        id: r.id(),
        gameId: s.game.id,
        vampireId: v.id,
        resolutionId: null,
        format: s.game.mode === "epistolary" ? "letter" : "journal",
        visibility: s.game.mode !== "solo" ? "room" : "owner",
        body: command.body,
        createdAt: r.now(),
        chronology: s.game.chronology,
        region: s.game.region,
      });
      summary =
        s.game.mode !== "solo"
          ? "Added a letter."
          : "Added a private journal entry.";
      snapshot();
      break;
    }

    case "createVampire":
      s = addVampire(s, command.creation, actor.userId, r);
      summary = "Created a vampire.";
      snapshot();
      break;
    case "start": {
      if (!actor.owner || s.game.status !== "creation")
        throw new Error("Only the owner can start a waiting room.");
      if (s.game.mode !== "solo" && actor.memberCount < 2)
        throw new Error(
          "At least two players are needed to start a chronicle.",
        );
      if (
        actor.turnOrder.length !== actor.memberCount ||
        !actor.turnOrder.length
      )
        throw new Error("Every member must create a vampire.");
      s.game.status = "playing";
      if (s.game.mode === "live")
        s.liveTurn = {
          gameId: s.game.id,
          vampireId: actor.turnOrder[0]!,
          turnNumber: "1",
        };
      summary = "The chronicle began.";
      snapshot();
      break;
    }
    case "reserve": {
      const v = active(),
        pending = s.resolutions.find(
          (x) => x.vampireId === v.id && x.status === "reserved",
        );
      const roll = pending
        ? null
        : rollNavigation(s.game.rules.dice, { integerInclusive: r.integer });
      const result = reservePrompt(s, v.id, r.id(), roll);
      if (result.kind === "require-ending") {
        end(
          "The journey has passed the final prompt. Write the ending in your journal.",
        );
        summary = "Reached the end of the prompt catalog.";
      } else {
        s = result.state;
        summary = `Encountered prompt ${result.resolution.prompt.number}, entry ${result.resolution.prompt.tier}.`;
        if (roll) details.roll = roll as unknown as Json;
      }
      snapshot();
      break;
    }
    case "resolve": {
      const v = active();
      const pending = s.resolutions.find(
        (x) =>
          x.id === command.resolutionId &&
          x.vampireId === v.id &&
          x.status === "reserved",
      );
      if (!pending)
        throw new Error("This prompt is no longer pending. Reload the record.");
      const ref = `Base ${pending.prompt.number}.${pending.prompt.tier}`;
      if (command.omitExperience && !command.exceptionNote.trim())
        throw new Error("Explain the prompt’s Experience exemption or ending.");
      for (const e of command.effects) {
        effect(e, ref);
        if (vampire().status === "ended") break;
      }
      if (previewEffects) break;
      if (s.game.mode !== "solo" && !command.draft.journal.trim())
        throw new Error(
          "Write a letter to the other vampires before resolving this prompt.",
        );
      if (!command.omitExperience)
        memory(
          placementActions(
            s,
            v.id,
            command.draft,
            { memory: r.id(), experience: r.id(), diary: r.id() },
            r.now(),
          ),
        );
      const body = command.draft.journal.trim();
      if (body || command.exceptionNote.trim())
        s.journal.push({
          id: r.id(),
          gameId: s.game.id,
          vampireId: v.id,
          resolutionId: pending.id,
          format: s.game.mode !== "solo" ? "letter" : "journal",
          visibility: s.game.mode !== "solo" ? "room" : "owner",
          body: [
            body,
            command.exceptionNote.trim()
              ? `Rule note: ${command.exceptionNote.trim()}`
              : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
          createdAt: r.now(),
          chronology: s.game.chronology,
          region: s.game.region,
        });
      const definition = s.prompts.find(
        (x) => x.number === pending.prompt.number,
      )!;
      if (
        isMandatoryBaseEnding(definition, pending.prompt) &&
        vampire().status !== "ended"
      )
        end("The final prompt was resolved.");
      s = markPromptResolved(s, pending.id, r.now());
      summary = `Resolved prompt ${pending.prompt.number}, entry ${pending.prompt.tier}.`;
      snapshot();
      break;
    }
    case "close":
      if (!actor.owner) throw new Error("Only the owner can close the room.");
      s.game.status = "ended";
      for (const v of s.vampires)
        if (v.status !== "ended") {
          v.status = "ended";
          v.endingReason = "The room was closed by its owner.";
        }
      summary = "The room was closed.";
      snapshot();
      break;
    default:
      throw new Error("This command is handled by the room service.");
  }
  if (
    !previewEffects &&
    (command.kind === "resolve" || command.kind === "reserve") &&
    s.game.mode === "live" &&
    (command.kind === "resolve" || vampire().status === "ended")
  ) {
    const order = actor.turnOrder.filter((id) =>
      s.vampires.some((v) => v.id === id && v.status === "playing"),
    );
    if (order.length) {
      const prior = actor.turnOrder.indexOf(actor.vampireId!);
      const candidates = [
        ...actor.turnOrder.slice(prior + 1),
        ...actor.turnOrder.slice(0, prior + 1),
      ];
      s.liveTurn = {
        gameId: s.game.id,
        vampireId: candidates.find((id) => order.includes(id))!,
        turnNumber: (BigInt(s.liveTurn?.turnNumber ?? "0") + 1n).toString(),
      };
    } else s.liveTurn = null;
  }
  if (s.vampires.length && s.vampires.every((v) => v.status === "ended"))
    s.game.status = "ended";
  validateMemoryState(s);
  snapshot();
  return { state: s, steps, summary, details };
}
