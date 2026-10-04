import { z } from "zod";
const text = z.string().trim().min(1).max(2000);
export const Creation = z
  .object({
    name: text.max(200),
    origin: text,
    chronology: z.string().max(200),
    skills: z.array(text).length(3),
    resources: z
      .array(z.object({ description: text, stationary: z.boolean() }))
      .length(3),
    mortals: z
      .array(
        z.object({
          name: text.max(200),
          description: text,
          characterId: z.string().uuid().optional(),
        }),
      )
      .min(3)
      .max(12),
    immortal: z.object({
      name: text.max(200),
      description: text,
      characterId: z.string().uuid().optional(),
    }),
    mark: text,
    concealment: z.string().max(2000),
    memories: z
      .array(z.object({ theme: text.max(200), experience: text }))
      .length(5),
  })
  .strict();
export type CreationInput = z.infer<typeof Creation>;
export const effectKinds = [
  "gainSkill",
  "restoreSkill",
  "restoreResource",
  "restoreMark",
  "checkSkill",
  "loseSkill",
  "uncheckSkill",
  "rewriteSkill",
  "gainResource",
  "loseResource",
  "takeResource",
  "transferResource",
  "stealResource",
  "rewriteResource",
  "gainMark",
  "loseMark",
  "rewriteMark",
  "gainCharacter",
  "updateCharacter",
  "updateVampire",
  "loseCharacter",
  "killCharacter",
  "forgetMemory",
  "permanentMemory",
  "rewriteExperience",
  "loseExperience",
  "restoreMemory",
  "addSlot",
  "retireSlot",
  "resizeSlot",
  "endVampire",
] as const;
export const Effect = z
  .object({
    kind: z.enum(effectKinds),
    id: z.string().uuid().optional(),
    targetId: z.string().uuid().optional(),
    recipientId: z.string().uuid().optional(),
    text: z.string().max(2000).default(""),
    name: z.string().max(200).default(""),
    chronology: z.string().max(200).default(""),
    stationary: z.boolean().default(false),
    mortality: z.enum(["mortal", "immortal"]).default("mortal"),
    status: z.enum(["alive", "dead", "lost", "converted"]).default("alive"),
    capacity: z.number().int().min(1).max(30).default(3),
  })
  .strict();
export type EffectInput = z.infer<typeof Effect>;
export const Draft = z
  .object({
    experience: z.string().max(2000),
    journal: z.string().max(20000),
    placement: z.enum(["append", "new"]),
    memoryId: z.string(),
    slotId: z.string(),
    theme: z.string().max(200),
    displacement: z.enum(["forget", "diary"]),
    diaryId: z.string(),
    diaryDescription: z.string().max(300),
    effectsConfirmed: z.literal(true),
  })
  .strict();
export const Command = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("saveRecord"),
      collection: z.enum([
        "vampires",
        "memories",
        "skills",
        "marks",
        "characters",
        "resources",
        "journal",
      ]),
      id: z.string().uuid().optional(),
      vampireId: z.string().uuid(),
      data: z
        .object({
          text: text.max(20000),
          name: z.string().trim().max(200).default(""),
          chronology: z.string().max(200).default(""),
          concealment: z.string().max(2000).default(""),
          checked: z.boolean().default(false),
          stationary: z.boolean().default(false),
          state: z.enum(["active", "lost"]).default("active"),
          mortality: z.enum(["mortal", "immortal"]).default("mortal"),
          status: z
            .enum(["alive", "dead", "lost", "converted"])
            .default("alive"),
          slotId: z.string().uuid().optional(),
          experiences: z
            .array(z.object({ id: z.string().uuid(), text }))
            .max(30)
            .default([]),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("deleteRecord"),
      collection: z.enum([
        "memories",
        "skills",
        "marks",
        "characters",
        "resources",
        "journal",
      ]),
      id: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("setTimeline"),
      chronology: z.string().trim().min(1).max(200),
      region: z.string().trim().max(200),
    })
    .strict(),
  z
    .object({
      kind: z.literal("writeJournal"),
      body: z.string().trim().min(1).max(20000),
    })
    .strict(),
  z.object({ kind: z.literal("createVampire"), creation: Creation }).strict(),
  z.object({ kind: z.literal("reserve") }).strict(),
  z
    .object({
      kind: z.literal("resolve"),
      resolutionId: z.string().uuid(),
      draft: Draft,
      effects: z.array(Effect).max(60),
      omitExperience: z.boolean(),
      exceptionNote: z.string().max(2000),
    })
    .strict(),
  z.object({ kind: z.literal("start") }).strict(),
  z.object({ kind: z.literal("leave") }).strict(),
  z.object({ kind: z.literal("rotateInvite") }).strict(),
  z.object({ kind: z.literal("close") }).strict(),
]);
export type GameCommand = z.infer<typeof Command>;
export const Envelope = z
  .object({
    commandId: z.string().uuid(),
    expectedRevision: z.string().regex(/^\d+$/).max(18),
    command: Command,
  })
  .strict();
export const NewRoom = z
  .object({
    commandId: z.string().uuid(),
    title: text.max(160),
    mode: z.enum(["epistolary", "live"]),
    allowTheft: z.boolean().default(false),
    diceCount: z.union([z.literal(1), z.literal(2)]).default(1),
  })
  .strict();
export const JoinRoom = z
  .object({ code: z.string().trim().min(8).max(40) })
  .strict();
