import type { GameSnapshot } from "../domain/types.ts";
import type { GameCommand } from "./contracts.ts";
import type { Actor } from "./commands.ts";
import type { Runtime } from "./create.ts";
import { updateVampireRecord } from "./characters.ts";

export function editRecord(
  s: GameSnapshot,
  c: Extract<GameCommand, { kind: "saveRecord" | "deleteRecord" }>,
  actor: Actor,
  r: Runtime,
) {
  if (
    !s.vampires.some(
      (v) => v.id === actor.vampireId && v.playerId === actor.userId,
    )
  )
    throw new Error("Create your vampire first.");
  if (s.game.status === "creation")
    throw new Error("Start the chronicle before editing records.");
  if (s.game.status === "ended" && c.collection !== "journal")
    throw new Error("This chronicle has ended.");
  const existing = c.id
    ? s[c.collection].find((x) => x.id === c.id)
    : undefined;
  if (c.id && !existing)
    throw new Error("This record no longer exists. Reload the record.");
  if (c.kind === "deleteRecord") {
    if (!actor.owner) throw new Error("Only the owner can delete records.");
    if (
      c.collection === "resources" &&
      s.memories.some((m) => m.containerId === c.id)
    )
      throw new Error("Move or delete the Memories in this container first.");
    if (c.collection === "characters") {
      if (s.characters.find((x) => x.id === c.id)?.representsVampireId)
        throw new Error("A vampire's shared character cannot be deleted.");
      s.relationships = s.relationships.filter((x) => x.characterId !== c.id);
    }
    if (c.collection === "memories")
      s.experiences = s.experiences.filter((x) => x.memoryId !== c.id);
    // The collection is validated by the command schema, never a table name from a client.
    const list = s[c.collection];
    list.splice(
      list.findIndex((x) => x.id === c.id),
      1,
    );
    closeEmptyDiaries(s);
    return `Deleted a ${c.collection === "memories" ? "memory" : c.collection === "journal" ? "journal entry" : c.collection.slice(0, -1)}.`;
  }
  if (!s.vampires.some((v) => v.id === c.vampireId))
    throw new Error("Choose a vampire in this chronicle.");
  const d = c.data,
    base = { id: c.id ?? r.id(), gameId: s.game.id },
    personal = { ...base, vampireId: c.vampireId };
  if (c.collection !== "journal" && d.text.length > 2000)
    throw new Error("Trait descriptions must be 2000 characters or fewer.");
  switch (c.collection) {
    case "vampires": {
      if (!existing || c.id !== c.vampireId)
        throw new Error("Choose an existing vampire record.");
      updateVampireRecord(s, c.id, {
        name: d.name,
        origin: d.text,
        chronology: d.chronology,
      });
      break;
    }
    case "skills": {
      const patch = { description: d.text, checked: d.checked, state: d.state };
      if (existing) Object.assign(existing, patch);
      else s.skills.push({ ...personal, ...patch });
      break;
    }
    case "marks": {
      const patch = {
        description: d.text,
        concealment: d.concealment,
        state: d.state,
      };
      if (existing) Object.assign(existing, patch);
      else s.marks.push({ ...personal, ...patch });
      break;
    }
    case "resources": {
      const resource = s.resources.find((x) => x.id === c.id);
      if (
        resource &&
        d.state === "lost" &&
        s.memories.some((m) => m.containerId === resource.id)
      )
        throw new Error(
          "Move or forget the stored Memories before marking this container lost.",
        );
      const patch = {
        description: d.text,
        stationary: d.stationary,
        state: d.state,
      };
      if (resource) Object.assign(resource, patch);
      else
        s.resources.push({
          ...base,
          holderId: c.vampireId,
          ...patch,
          kind: "ordinary",
          memoryCapacity: null,
          ruleReference: null,
        });
      break;
    }
    case "characters": {
      if (s.characters.find((x) => x.id === c.id)?.representsVampireId)
        throw new Error("Edit this vampire from the character record tab.");
      if (!d.name) throw new Error("Enter a character name.");
      const patch = {
        name: d.name,
        description: d.text,
        mortality: d.mortality,
        status: d.status,
      };
      if (existing) Object.assign(existing, patch);
      else {
        s.characters.push({
          ...base,
          ...patch,
          createdByVampireId: c.vampireId,
          representsVampireId: null,
        });
        s.relationships.push({
          gameId: s.game.id,
          characterId: base.id,
          vampireId: c.vampireId,
          description: d.text,
        });
      }
      break;
    }
    case "journal":
      if (existing) Object.assign(existing, { body: d.text });
      else
        s.journal.push({
          ...personal,
          body: d.text,
          resolutionId: null,
          format: s.game.mode === "solo" ? "journal" : "letter",
          visibility: s.game.mode === "solo" ? "owner" : "room",
          chronology: s.game.chronology,
          region: s.game.region,
          createdAt: r.now(),
        });
      break;
    case "memories": {
      if (!d.name) throw new Error("Enter a Memory theme.");
      const m = s.memories.find((x) => x.id === c.id);
      if (m) {
        m.theme = d.name;
        for (const e of d.experiences) {
          const experience = s.experiences.find(
            (x) => x.id === e.id && x.memoryId === m.id,
          );
          if (!experience)
            throw new Error("Choose an Experience in this Memory.");
          experience.text = e.text;
        }
      } else {
        const slot = s.slots.find(
          (x) =>
            x.id === d.slotId &&
            x.vampireId === c.vampireId &&
            x.active &&
            !s.memories.some((m) => m.slotId === x.id),
        );
        if (!slot)
          throw new Error(
            "Choose an empty Memory slot. Free a slot through prompt resolution first.",
          );
        s.memories.push({
          ...personal,
          theme: d.name,
          location: "mind",
          slotId: slot.id,
          containerId: null,
          everDiary: false,
          experienceCapacity: slot.experienceCapacity,
          ruleReference: slot.ruleReference,
          createdAt: r.now(),
        });
        s.experiences.push({
          id: r.id(),
          gameId: s.game.id,
          vampireId: c.vampireId,
          memoryId: base.id,
          ordinal: 1,
          text: d.text,
          state: "active",
          createdAt: r.now(),
        });
      }
      break;
    }
  }
  return `${existing ? "Updated" : "Added"} a ${c.collection === "memories" ? "memory" : c.collection === "journal" ? "journal entry" : c.collection.slice(0, -1)}.`;
}

function closeEmptyDiaries(s: GameSnapshot) {
  s.resources = s.resources.map((x) =>
    x.kind === "diary" && !s.memories.some((m) => m.containerId === x.id)
      ? { ...x, kind: "ordinary", memoryCapacity: null, ruleReference: null }
      : x,
  );
}
