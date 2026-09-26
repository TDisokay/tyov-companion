import type { GameSnapshot } from "../domain/types.ts";
import type { ResolutionDraft } from "../components/prompts/model.ts";
import type { EffectInput } from "./contracts.ts";
import { executeGame, type Actor } from "./commands.ts";
import type { Runtime } from "./create.ts";

interface ResolutionPreview {
  resolutionId: string;
  draft: ResolutionDraft;
  effects: EffectInput[];
  actor: Actor;
}

const previewRuntime: Runtime = {
  id: () => crypto.randomUUID(),
  now: () => new Date().toISOString(),
  integer: () => {
    throw new Error("Random effects are resolved on submission.");
  },
};

/** Preview each effect prefix without committing a resolution or ending play. */
export function previewResolutionEffects(
  state: GameSnapshot,
  resolution: ResolutionPreview | null,
) {
  let placementState = state;
  let projectionError = "";
  const effectStages: GameSnapshot[] = [state];
  if (!resolution || resolution.effects.some((e) => e.kind === "stealResource"))
    return { placementState, effectStages, projectionError };

  const { resolutionId, draft, effects, actor } = resolution;
  for (let count = 1; count <= effects.length; count++) {
    try {
      const projected = executeGame(
        state,
        {
          kind: "resolve",
          resolutionId,
          draft: { ...draft, effectsConfirmed: true },
          effects: effects.slice(0, count),
          omitExperience: true,
          exceptionNote: "Placement preview",
        },
        actor,
        previewRuntime,
        true,
      ).state;
      projected.game.status = state.game.status;
      projected.vampires = projected.vampires.map((v) => ({
        ...v,
        status: state.vampires.find((original) => original.id === v.id)!.status,
      }));
      effectStages.push(projected);
      placementState = projected;
    } catch (error) {
      projectionError =
        error instanceof Error
          ? error.message
          : "Complete trait changes to preview placement.";
      break;
    }
  }
  return { placementState, effectStages, projectionError };
}
