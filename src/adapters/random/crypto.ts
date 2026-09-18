import type { RandomSource } from "../../domain/types.ts";
import { integer, requireRule } from "../../domain/engine/errors.ts";

/** Inject crypto.getRandomValues.bind(crypto) in the browser/server composition root.
 * Rejection sampling avoids modulo bias. Not part of the pure rules engine.
 */
export function createCryptoRandom(
  fill: (array: Uint32Array<ArrayBuffer>) => Uint32Array<ArrayBuffer>,
): RandomSource {
  return {
    integerInclusive(min, max) {
      integer(min, 0, 0xffffffff);
      integer(max, min, 0xffffffff);
      const width = max - min + 1;
      const limit = Math.floor(0x100000000 / width) * width;
      for (let attempt = 0; attempt < 1024; attempt++) {
        const value = fill(new Uint32Array(1))[0];
        requireRule(
          value !== undefined,
          "INVALID",
          "Random source returned no value",
        );
        if (value < limit) return min + (value % width);
      }
      throw new Error("Random source repeatedly failed rejection sampling");
    },
  };
}
