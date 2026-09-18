import type { D6, D10, NavigationRoll, RandomSource, Rules } from "../types.ts";
import { integer, requireRule } from "./errors.ts";

/** Deterministic given a roll. No RNG, clock, browser or database access. */
export function navigationDelta(roll: NavigationRoll): number {
  requireRule(
    roll.kind === "d10-d6" || roll.kind === "2d10-d6",
    "INVALID",
    "Unknown dice scheme",
  );
  integer(roll.d10, 1, 10);
  integer(roll.d6, 1, 6);
  if (roll.kind === "2d10-d6") integer(roll.d10Extra, 1, 10);
  return roll.d10 + (roll.kind === "2d10-d6" ? roll.d10Extra : 0) - roll.d6;
}
/** Boundary helper. Randomness is explicitly injected, never hidden in a reducer. */
export function rollNavigation(
  scheme: Rules["dice"],
  random: RandomSource,
): NavigationRoll {
  requireRule(
    scheme === "d10-d6" || scheme === "2d10-d6",
    "INVALID",
    "Unknown dice scheme",
  );
  const d10 = random.integerInclusive(1, 10) as D10;
  const d10Extra =
    scheme === "2d10-d6" ? (random.integerInclusive(1, 10) as D10) : undefined;
  const d6 = random.integerInclusive(1, 6) as D6;
  const roll: NavigationRoll =
    d10Extra === undefined
      ? { kind: "d10-d6", d10, d6 }
      : { kind: "2d10-d6", d10, d10Extra, d6 };
  navigationDelta(roll); // Reject malformed injected RNG output.
  return roll;
}
