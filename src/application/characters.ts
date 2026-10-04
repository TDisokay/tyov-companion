import type { Character, GameSnapshot } from "../domain/types.ts";

/** Include player vampires even in rooms created before they had shared records. */
export function creationCharacters(
  s: GameSnapshot,
  mortality: "mortal" | "immortal",
): Character[] {
  const characters = s.characters.filter(
    (c) =>
      c.status === "alive" &&
      (c.mortality === mortality || Boolean(c.representsVampireId)),
  );
  return [
    ...characters,
    ...s.vampires
      .filter(
        (v) =>
          v.status === "playing" &&
          !s.characters.some((c) => c.representsVampireId === v.id),
      )
      .map((v): Character => ({
        id: v.id,
        gameId: s.game.id,
        name: v.name,
        description: v.origin,
        mortality: "immortal",
        status: "alive",
        createdByVampireId: v.id,
        representsVampireId: v.id,
      })),
  ];
}

export function updateVampireRecord(
  s: GameSnapshot,
  id: string,
  data: { name: string; origin: string; chronology: string },
) {
  const vampire = s.vampires.find((v) => v.id === id);
  if (!vampire) throw new Error("Choose a vampire in this chronicle.");
  if (!data.name.trim() || !data.origin.trim())
    throw new Error("Enter a name and mortal background.");
  Object.assign(vampire, {
    ...data,
    name: data.name.trim(),
    origin: data.origin.trim(),
  });
  for (const c of s.characters.filter((c) => c.representsVampireId === id)) {
    c.name = vampire.name;
    c.description = vampire.origin;
  }
}
