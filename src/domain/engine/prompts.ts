import type {
  GameSnapshot,
  NavigationRoll,
  PromptDefinition,
  PromptRef,
  PromptResolution,
  UUID,
} from "../types.ts";
import { navigationDelta } from "./dice.ts";
import { integer, requireRule } from "./errors.ts";

export type PromptSelection =
  | { kind: "prompt"; prompt: PromptRef; landedOn: number; skipped: number[] }
  | { kind: "require-ending"; landedOn: number; skipped: number[] };

/** A catalog has consecutive numbered prompts beginning at 1, each with >=1 entry.
 * Only metadata is needed. Missing metadata is an error, never a silent skip.
 */
export function validateCatalog(
  catalog: readonly PromptDefinition[],
  gameId: UUID,
): PromptDefinition[] {
  requireRule(catalog.length > 0, "INVALID", "Prompt metadata is required");
  const sorted = [...catalog].sort((a, b) => a.number - b.number);
  sorted.forEach((p, i) => {
    requireRule(
      p.gameId === gameId && p.number === i + 1,
      "INVALID",
      "Catalog must be scoped and contiguous from 1",
    );
    integer(p.entryCount, 1);
  });
  return sorted;
}

export function selectPrompt(
  catalog: readonly PromptDefinition[],
  claims: readonly PromptResolution[],
  gameId: UUID,
  scopeKey: UUID,
  currentPrompt: number,
  roll: NavigationRoll | null,
): PromptSelection {
  const sorted = validateCatalog(catalog, gameId);
  integer(currentPrompt, 1, sorted.length);
  const landedOn = Math.max(
    1,
    currentPrompt + (roll ? navigationDelta(roll) : 0),
  );
  const used = new Map<number, Set<number>>();
  for (const claim of claims) {
    if (
      claim.gameId !== gameId ||
      claim.scopeKey !== scopeKey ||
      claim.status === "cancelled"
    )
      continue;
    const definition = sorted[claim.prompt.number - 1];
    requireRule(
      definition !== undefined,
      "INVALID",
      "Claim references an unknown prompt",
    );
    integer(claim.prompt.tier, 1, definition.entryCount);
    const tiers = used.get(definition.number) ?? new Set<number>();
    requireRule(
      !tiers.has(claim.prompt.tier),
      "CONFLICT",
      "Duplicate prompt claim",
    );
    tiers.add(claim.prompt.tier);
    used.set(definition.number, tiers);
  }
  for (const tiers of used.values()) {
    for (let tier = 1; tier <= tiers.size; tier++) {
      requireRule(
        tiers.has(tier),
        "CONFLICT",
        "Prompt claim history contains a gap; restore its pending reservation",
      );
    }
  }
  const skipped: number[] = [];
  for (let number = landedOn; number <= sorted.length; number++) {
    const definition = sorted[number - 1]!;
    const tier = (used.get(number)?.size ?? 0) + 1;
    if (tier <= definition.entryCount)
      return { kind: "prompt", prompt: { number, tier }, landedOn, skipped };
    skipped.push(number); // Always forward, even after a negative roll.
  }
  return { kind: "require-ending", landedOn, skipped };
}

export type ReserveResult =
  | {
      kind: "reserved" | "resumed";
      state: GameSnapshot;
      resolution: PromptResolution;
    }
  | { kind: "require-ending"; state: GameSnapshot; selection: PromptSelection };

/** Reservation state transition only. Auth, durable receipts/revision and row locking
 * belong to the future transaction adapter. The caller supplies generated IDs/dice.
 */
export function reservePrompt(
  state: GameSnapshot,
  vampireId: UUID,
  id: UUID,
  roll: NavigationRoll | null,
): ReserveResult {
  requireRule(state.game.status === "playing", "ENDED", "Game is not playing");
  const vampire = state.vampires.find(
    (v) => v.id === vampireId && v.gameId === state.game.id,
  );
  requireRule(vampire, "NOT_FOUND", "Vampire not found");
  requireRule(vampire.status === "playing", "ENDED", "Vampire is not playing");
  if (state.game.mode === "live")
    requireRule(
      state.liveTurn?.gameId === state.game.id &&
        state.liveTurn.vampireId === vampireId,
      "TURN",
      "Another vampire has the turn",
    );
  const pending = state.resolutions.filter(
    (r) =>
      r.vampireId === vampireId &&
      r.gameId === state.game.id &&
      r.status === "reserved",
  );
  requireRule(pending.length <= 1, "CONFLICT", "Multiple pending prompts");
  if (pending[0]) return { kind: "resumed", state, resolution: pending[0] };
  requireRule(
    !state.resolutions.some((r) => r.id === id),
    "CONFLICT",
    "Resolution ID already exists",
  );
  const first = !state.resolutions.some(
    (r) =>
      r.vampireId === vampireId &&
      r.gameId === state.game.id &&
      r.status === "resolved",
  );
  requireRule(
    first ? roll === null : roll !== null,
    "INVALID",
    first
      ? "First encounter uses prompt 1 without dice"
      : "A navigation roll is required",
  );
  if (roll)
    requireRule(
      roll.kind === state.game.rules.dice,
      "INVALID",
      "Dice scheme differs from game settings",
    );
  const scopeKey =
    state.game.rules.promptScope === "game" ? state.game.id : vampireId;
  const startPrompt = first
    ? state.game.rules.startPrompt
    : vampire.currentPrompt;
  const selection = selectPrompt(
    state.prompts,
    state.resolutions,
    state.game.id,
    scopeKey,
    startPrompt,
    roll,
  );
  if (selection.kind === "require-ending")
    return { kind: "require-ending", state, selection };
  const resolution: PromptResolution = {
    id,
    gameId: state.game.id,
    vampireId,
    prompt: selection.prompt,
    scopeKey,
    status: "reserved",
    roll,
    startPrompt,
    resolvedAt: null,
  };
  return {
    kind: "reserved",
    resolution,
    state: {
      ...state,
      resolutions: [...state.resolutions, resolution],
      vampires: state.vampires.map((v) =>
        v.id === vampireId
          ? { ...v, currentPrompt: selection.prompt.number }
          : v,
      ),
    },
  };
}

/** Last step of an authorized resolution transaction AFTER its required effects and
 * Experience are validated by the command handler. Not a standalone client command.
 */
export function markPromptResolved(
  state: GameSnapshot,
  resolutionId: UUID,
  resolvedAt: string,
): GameSnapshot {
  const resolution = state.resolutions.find(
    (r) => r.id === resolutionId && r.gameId === state.game.id,
  );
  requireRule(
    resolution?.status === "reserved",
    "CONFLICT",
    "Expected a pending resolution",
  );
  requireRule(
    Number.isFinite(Date.parse(resolvedAt)),
    "INVALID",
    "Invalid resolution timestamp",
  );
  return {
    ...state,
    resolutions: state.resolutions.map((r) =>
      r.id === resolutionId ? { ...r, status: "resolved", resolvedAt } : r,
    ),
  };
}
