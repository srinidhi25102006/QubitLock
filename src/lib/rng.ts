/**
 * Deterministic seeded PRNG utilities.
 *
 * All protocol randomness MUST flow through an Rng instance created from a
 * seed via mulberry32. Math.random must never be called in src/lib.
 */

import type { Basis, Bit } from './quantum';

/** Returns a pseudo-random floating-point number in [0, 1). */
export type Rng = () => number;

/**
 * Mulberry32 32-bit seeded PRNG.
 * Produces identical sequences for identical 32-bit integer seeds.
 */
export function mulberry32(seed: number): Rng {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draw a uniform random classical bit (0 | 1). */
export function randBit(rng: Rng): Bit {
  return rng() < 0.5 ? 0 : 1;
}

/** Draw a uniform random measurement/preparation basis (0 = Z, 1 = X). */
export function randBasis(rng: Rng): Basis {
  return rng() < 0.5 ? 0 : 1;
}

/** Draw a uniform random integer in [0, maxExclusive). */
export function randInt(rng: Rng, maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError(`maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
  return Math.floor(rng() * maxExclusive);
}

/**
 * Sample `sampleSize` distinct indices from [0, populationSize) uniformly at
 * random using a partial Fisher-Yates shuffle, returned in ascending order.
 */
export function sampleIndices(
  rng: Rng,
  populationSize: number,
  sampleSize: number,
): number[] {
  if (!Number.isInteger(populationSize) || populationSize < 0) {
    throw new RangeError(`populationSize must be a non-negative integer, got ${populationSize}`);
  }
  if (!Number.isInteger(sampleSize) || sampleSize < 0 || sampleSize > populationSize) {
    throw new RangeError(
      `sampleSize must be an integer in [0, ${populationSize}], got ${sampleSize}`,
    );
  }
  if (sampleSize === 0) return [];

  const pool = new Array<number>(populationSize);
  for (let i = 0; i < populationSize; i++) {
    pool[i] = i;
  }

  // Partial Fisher-Yates: shuffle the first `sampleSize` slots.
  for (let i = 0; i < sampleSize; i++) {
    const j = i + randInt(rng, populationSize - i);
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  const chosen = pool.slice(0, sampleSize);
  chosen.sort((a, b) => a - b);
  return chosen;
}
