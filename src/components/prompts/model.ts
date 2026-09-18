import type { GameSnapshot, UUID } from "../../domain/types";
import type { MemoryAction } from "../../domain/engine/memories";
export interface ResolutionDraft {
  experience: string;
  journal: string;
  placement: "append" | "new";
  memoryId: string;
  slotId: string;
  theme: string;
  displacement: "forget" | "diary";
  diaryId: string;
  diaryDescription: string;
  effectsConfirmed: boolean;
}
export const emptyDraft = (): ResolutionDraft => ({
  experience: "",
  journal: "",
  placement: "append",
  memoryId: "",
  slotId: "",
  theme: "",
  displacement: "forget",
  diaryId: "",
  diaryDescription: "",
  effectsConfirmed: false,
});
/** UI selection to engine actions; NOT authorization for the prompt's effects. */
export function placementActions(
  s: GameSnapshot,
  vampireId: UUID,
  d: ResolutionDraft,
  ids: { memory: string; experience: string; diary: string },
  createdAt: string,
): MemoryAction[] {
  const experience = {
    id: ids.experience,
    text: d.experience.trim(),
    createdAt,
  };
  if (d.placement === "append")
    return [{ kind: "appendExperience", memoryId: d.memoryId, experience }];
  const slot = s.slots.find(
    (x) => x.id === d.slotId && x.vampireId === vampireId && x.active,
  );
  if (!slot) throw new Error("Choose an active Memory slot.");
  const old = s.memories.find((m) => m.slotId === slot.id);
  const actions: MemoryAction[] = [];
  if (old) {
    if (d.displacement === "forget")
      actions.push({ kind: "forgetMemory", memoryId: old.id });
    else {
      let resourceId = d.diaryId;
      if (!resourceId) {
        resourceId = ids.diary;
        actions.push({
          kind: "createDiary",
          id: resourceId,
          description: d.diaryDescription.trim(),
          stationary: false,
        });
      }
      actions.push({ kind: "storeMemory", memoryId: old.id, resourceId });
    }
  }
  actions.push({
    kind: "createMemory",
    id: ids.memory,
    slotId: slot.id,
    theme: d.theme.trim(),
    experience,
  });
  return actions;
}
