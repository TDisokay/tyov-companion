import type { GameSnapshot } from "../domain/types.ts";
// The list is a closed allowlist. Client input never supplies a table/column name.
export const collections = {
  vampires: "vampires",
  characters: "characters",
  relationships: "character_relationships",
  skills: "skills",
  marks: "marks",
  resources: "resources",
  slots: "memory_slots",
  memories: "memories",
  experiences: "experiences",
  prompts: "prompt_definitions",
  resolutions: "prompt_resolutions",
  journal: "journal_entries",
} as const;
export type Collection = keyof typeof collections;
const snake = (s: string) => s.replace(/[A-Z]/g, (x) => "_" + x.toLowerCase());
const camel = (s: string) =>
  s.replace(/_([a-z])/g, (_, x: string) => x.toUpperCase());
export function toRow(key: Collection, item: unknown): Record<string, unknown> {
  const x = { ...(item as Record<string, unknown>) };
  x.room_id = x.gameId;
  delete x.gameId;
  if (key === "resolutions") {
    const p = x.prompt as { number: number; tier: number };
    x.prompt_number = p.number;
    x.tier = p.tier;
    delete x.prompt;
    const d = x.roll as { d10: number; d6: number; d10Extra?: number } | null;
    x.d10 = d?.d10 ?? null;
    x.d6 = d?.d6 ?? null;
    x.d10_extra = d?.d10Extra ?? null;
    delete x.roll;
  }
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [snake(k), v]));
}
export function fromRow(
  key: Collection,
  row: Record<string, unknown>,
): unknown {
  const x = Object.fromEntries(
    Object.entries(row).map(([k, v]) => [camel(k), v]),
  );
  x.gameId = x.roomId;
  delete x.roomId;
  if (key === "resolutions") {
    x.prompt = { number: x.promptNumber, tier: x.tier };
    delete x.promptNumber;
    delete x.tier;
    x.roll =
      x.d10 === null
        ? null
        : x.d10Extra === null
          ? { kind: "d10-d6", d10: x.d10, d6: x.d6 }
          : { kind: "2d10-d6", d10: x.d10, d10Extra: x.d10Extra, d6: x.d6 };
    delete x.d10;
    delete x.d6;
    delete x.d10Extra;
  }
  return x;
}
export function rowKey(key: Collection, row: Record<string, unknown>): string {
  return key === "relationships"
    ? `${row.character_id}:${row.vampire_id}`
    : key === "prompts"
      ? String(row.number)
      : String(row.id);
}
export type SnapshotArray = GameSnapshot[Collection];
