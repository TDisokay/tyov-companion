import { z } from "zod";
import type { GameSnapshot, SoloSave } from "../domain/types.ts";
import {
  validateMemoryState,
  validateCatalog,
} from "../domain/engine/index.ts";
const id = z.string().uuid(),
  text = z.string().max(20000),
  date = z.string().datetime({ offset: true }),
  state = z.enum(["active", "lost"]);
const base = { id, gameId: id },
  owned = { ...base, vampireId: id };
const list = <T extends z.ZodType>(schema: T) => z.array(schema).max(20000);
const snapshot = z.object({
  game: z
    .object({
      ...base,
      mode: z.enum(["solo", "epistolary", "live"]),
      status: z.enum(["creation", "playing", "ended"]),
      revision: z.string().regex(/^\d+$/),
      title: text,
      chronology: text,
      region: text,
      rules: z.object({
        source: z.literal("TYOV-1.04"),
        dice: z.enum(["d10-d6", "2d10-d6"]),
        promptScope: z.enum(["game", "vampire"]),
        allowTheft: z.boolean(),
        diaryCapacity: z.literal(4),
        startPrompt: z.literal(1),
        belowFirst: z.literal("clamp-to-first"),
        beyondLast: z.literal("require-ending"),
      }),
    })
    .omit({ gameId: true }),
  vampires: list(
    z.object({
      ...base,
      playerId: id.nullable(),
      name: text,
      origin: text,
      chronology: text,
      status: z.enum(["creation", "playing", "ended"]),
      currentPrompt: z.number().int().positive(),
      endingReason: text.nullable(),
    }),
  ),
  skills: list(
    z.object({ ...owned, description: text, checked: z.boolean(), state }),
  ),
  marks: list(
    z.object({ ...owned, description: text, concealment: text, state }),
  ),
  resources: list(
    z.object({
      ...base,
      holderId: id,
      description: text,
      stationary: z.boolean(),
      kind: z.enum(["ordinary", "diary", "memory_container"]),
      state,
      memoryCapacity: z.number().int().positive().nullable(),
      ruleReference: text.nullable(),
    }),
  ),
  characters: list(
    z.object({
      ...base,
      name: text,
      description: text,
      mortality: z.enum(["mortal", "immortal"]),
      status: z.enum(["alive", "dead", "lost", "converted"]),
      representsVampireId: id.nullable(),
      createdByVampireId: id,
    }),
  ),
  relationships: list(
    z.object({ gameId: id, characterId: id, vampireId: id, description: text }),
  ),
  slots: list(
    z.object({
      ...owned,
      ordinal: z.number().int().positive(),
      active: z.boolean(),
      experienceCapacity: z.number().int().positive(),
      restriction: text.nullable(),
      ruleReference: text.nullable(),
    }),
  ),
  memories: list(
    z.object({
      ...owned,
      theme: text,
      location: z.enum(["mind", "diary", "permanent", "forgotten"]),
      slotId: id.nullable(),
      containerId: id.nullable(),
      everDiary: z.boolean(),
      experienceCapacity: z.number().int().positive(),
      ruleReference: text.nullable(),
      createdAt: date,
    }),
  ),
  experiences: list(
    z.object({
      ...owned,
      memoryId: id,
      ordinal: z.number().int().positive(),
      text,
      state,
      createdAt: date,
    }),
  ),
  prompts: list(
    z.object({
      gameId: id,
      number: z.number().int().positive(),
      variant: text,
      entryCount: z.number().int().positive(),
      sourceReference: text,
    }),
  ),
  resolutions: list(
    z.object({
      ...owned,
      prompt: z.object({
        number: z.number().int().positive(),
        tier: z.number().int().positive(),
      }),
      scopeKey: id,
      status: z.enum(["reserved", "resolved", "cancelled"]),
      roll: z
        .union([
          z.object({
            kind: z.literal("d10-d6"),
            d10: z.number().int().min(1).max(10),
            d6: z.number().int().min(1).max(6),
          }),
          z.object({
            kind: z.literal("2d10-d6"),
            d10: z.number().int().min(1).max(10),
            d10Extra: z.number().int().min(1).max(10),
            d6: z.number().int().min(1).max(6),
          }),
        ])
        .nullable(),
      startPrompt: z.number().int().positive(),
      resolvedAt: date.nullable(),
    }),
  ),
  journal: list(
    z.object({
      ...owned,
      resolutionId: id.nullable(),
      chronology: text.optional(),
      region: text.optional(),
      format: z.enum(["journal", "letter"]),
      body: text,
      visibility: z.enum(["owner", "room"]),
      createdAt: date,
    }),
  ),
  logs: list(
    z.object({
      ...base,
      revision: z.string().regex(/^\d+$/),
      eventIndex: z.number().int().nonnegative(),
      actorId: id,
      kind: text,
      payload: z.record(z.string(), z.json()),
      createdAt: date,
    }),
  ),
  liveTurn: z
    .object({
      gameId: id,
      vampireId: id,
      turnNumber: z.string().regex(/^\d+$/),
    })
    .nullable(),
});
export function parseArchive(raw: unknown): SoloSave {
  const parsed = z
    .object({
      format: z.literal("tyov-save"),
      schemaVersion: z.literal(1),
      exportedAt: date,
      snapshot,
    })
    .parse(raw);
  const s = parsed.snapshot as GameSnapshot;
  if (
    s.game.mode !== "solo" ||
    s.vampires.length > 1 ||
    s.liveTurn !== null ||
    s.vampires.some((v) => v.playerId !== null)
  )
    throw new Error("Import expects an offline solo archive.");
  validateMemoryState(s);
  validateCatalog(s.prompts, s.game.id);
  const vid = s.vampires[0]?.id;
  const identifiers = new Set([s.game.id]);
  for (const records of Object.values(s)) {
    if (!Array.isArray(records)) continue;
    for (const record of records) {
      if (record.gameId !== s.game.id)
        throw new Error("Archive contains a foreign record.");
      if ("id" in record) {
        if (identifiers.has(record.id))
          throw new Error("Archive contains a duplicate record ID.");
        identifiers.add(record.id);
      }
    }
  }
  for (const key of [
    "skills",
    "marks",
    "experiences",
    "memories",
    "journal",
    "resolutions",
  ] as const)
    for (const item of s[key])
      if (item.gameId !== s.game.id || item.vampireId !== vid)
        throw new Error("Archive contains a foreign record.");
  for (const p of s.resolutions)
    if (p.scopeKey !== (s.game.rules.promptScope === "game" ? s.game.id : vid))
      throw new Error("Invalid prompt scope.");
  const characters = new Set(s.characters.map((c) => c.id));
  const relationships = new Set<string>();
  for (const character of s.characters)
    if (
      character.createdByVampireId !== vid ||
      (character.representsVampireId !== null &&
        character.representsVampireId !== vid)
    )
      throw new Error("Archive contains a foreign Character owner.");
  for (const relationship of s.relationships) {
    if (
      !characters.has(relationship.characterId) ||
      relationship.vampireId !== vid
    )
      throw new Error("Archive contains an orphan relationship.");
    const key = `${relationship.characterId}:${relationship.vampireId}`;
    if (relationships.has(key))
      throw new Error("Archive contains a duplicate relationship.");
    relationships.add(key);
  }
  const resolutions = new Set(s.resolutions.map((r) => r.id));
  for (const entry of s.journal)
    if (entry.resolutionId !== null && !resolutions.has(entry.resolutionId))
      throw new Error("Archive contains an orphan journal entry.");
  for (const log of s.logs)
    if (log.actorId !== vid)
      throw new Error("Archive contains a foreign activity actor.");
  return { ...parsed, snapshot: s };
}
export function archive(s: GameSnapshot): SoloSave {
  return {
    format: "tyov-save",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    snapshot: s,
  };
}
/** Human-readable chronicle; the JSON save remains the complete importable backup. */
export function journalMarkdown(s: GameSnapshot) {
  const name = (id: string) =>
    s.vampires.find((v) => v.id === id)?.name ?? "Unknown vampire";
  const lines = [
    `# ${s.game.title}`,
    "",
    `Mode: ${s.game.mode} | Status: ${s.game.status}`,
  ];
  if (s.game.chronology) lines.push(`Story date: ${s.game.chronology}`);
  lines.push("", "## Character records");
  for (const v of s.vampires) {
    lines.push("", `### ${v.name}`, "", v.origin);
    if (v.chronology) lines.push("", `Chronicle began: ${v.chronology}`);
    lines.push("", `Status: ${v.status} | Current prompt: ${v.currentPrompt}`);
    if (v.endingReason) lines.push("", `Ending: ${v.endingReason}`);
    lines.push("", "#### Skills", "");
    for (const x of s.skills.filter((x) => x.vampireId === v.id))
      lines.push(
        `- ${x.description} (${x.state}${x.checked ? "; checked" : "; unchecked"})`,
      );
    lines.push("", "#### Marks", "");
    for (const x of s.marks.filter((x) => x.vampireId === v.id))
      lines.push(
        `- ${x.description} (${x.state})${x.concealment ? `; concealment: ${x.concealment}` : ""}`,
      );
    lines.push("", "#### Resources", "");
    for (const x of s.resources.filter((x) => x.holderId === v.id))
      lines.push(
        `- ${x.description} (${x.state}; ${x.stationary ? "stationary" : "portable"}${x.kind !== "ordinary" ? `; ${x.kind.replaceAll("_", " ")}` : ""})`,
      );
    lines.push("", "#### Memories and Experiences");
    for (const m of s.memories.filter((m) => m.vampireId === v.id)) {
      const container = s.resources.find((r) => r.id === m.containerId);
      const location =
        m.location === "mind"
          ? "Remembered"
          : m.location === "diary"
            ? "In a Diary"
            : m.location === "permanent"
              ? "Permanent"
              : "Forgotten";
      lines.push("", `##### ${m.theme} (${location})`, "");
      if (container)
        lines.push(
          `Stored in: ${container.description}; held by ${name(container.holderId)}`,
          "",
        );
      for (const e of s.experiences
        .filter((e) => e.memoryId === m.id)
        .sort((a, b) => a.ordinal - b.ordinal))
        lines.push(`- ${e.state === "lost" ? "[Lost] " : ""}${e.text}`);
    }
  }
  lines.push("", "## Characters and relationships");
  for (const c of s.characters) {
    lines.push("", `### ${c.name} (${c.mortality}; ${c.status})`, "");
    const relationships = s.relationships.filter((r) => r.characterId === c.id);
    if (!relationships.some((r) => r.description === c.description))
      lines.push(c.description, "");
    for (const r of relationships)
      lines.push(`- Relationship to ${name(r.vampireId)}: ${r.description}`);
  }
  lines.push("", "## Journal");
  if (!s.journal.length) lines.push("", "No journal entries recorded.");
  for (const j of [...s.journal].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  )) {
    const resolution = s.resolutions.find((r) => r.id === j.resolutionId);
    lines.push(
      "",
      `### ${name(j.vampireId)}${j.chronology ? ` - ${j.chronology}` : ""}`,
      "",
      resolution
        ? `Prompt ${resolution.prompt.number}, entry ${resolution.prompt.tier}`
        : "Freeform account",
      "",
      j.body,
    );
  }
  return lines.join("\n") + "\n";
}
export function download(
  name: string,
  body: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(new Blob([body], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
