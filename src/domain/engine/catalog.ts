import type { PromptDefinition, PromptRef, UUID } from "../types.ts";

/** Source: supplied v1.04 base prompts, printed 1-80. No prompt prose is bundled.
 * Alternate prompt packs must supply their own per-prompt entry counts.
 */
export function createBaseCatalog(gameId: UUID): PromptDefinition[] {
  return Array.from({ length: 80 }, (_, i) => ({
    gameId,
    number: i + 1,
    variant: "base",
    entryCount: i < 71 ? 3 : 1,
    sourceReference: `TYOV 1.04, base prompt ${i + 1}`,
  }));
}
/** Engine hint, not automatic resolution: ending still needs the player's narration.
 * Base 69.3 offers an optional ending and deliberately returns false here.
 */
export function isMandatoryBaseEnding(
  definition: PromptDefinition,
  entry: PromptRef,
): boolean {
  return (
    definition.variant === "base" &&
    definition.number === entry.number &&
    entry.number >= 72 &&
    entry.number <= 80 &&
    entry.tier === 1
  );
}
