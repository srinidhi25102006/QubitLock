/**
 * Privacy amplification via Toeplitz-matrix universal hashing over GF(2).
 *
 * For input key x of length n and target output length l:
 * - Public seed has length n + l - 1 random bits.
 * - Toeplitz matrix T (l x n) is defined by T[i][j] = seed[i + (n - 1 - j)],
 *   so T[i+1][j+1] = T[i][j] along every descending diagonal.
 * - Compressed key is y = T * x mod 2.
 */

import type { Bit } from './quantum';
import { randBit, type Rng } from './rng';

export interface PrivacyAmplificationResult {
  /** Public Toeplitz seed of length n + l - 1 (empty when l === 0). */
  seed: Bit[];
  /** Input length (n). */
  inputLength: number;
  /** Output length (l). */
  outputLength: number;
  /** Alice's compressed final key of length l. */
  aliceFinalKey: Bit[];
  /** Bob's compressed final key of length l. */
  bobFinalKey: Bit[];
}

/** Required number of public seed bits for an (n -> l) Toeplitz matrix. */
export function toeplitzSeedLength(inputLength: number, outputLength: number): number {
  if (!Number.isInteger(inputLength) || inputLength < 0) {
    throw new RangeError(`inputLength must be a non-negative integer, got ${inputLength}`);
  }
  if (!Number.isInteger(outputLength) || outputLength < 0) {
    throw new RangeError(`outputLength must be a non-negative integer, got ${outputLength}`);
  }
  if (outputLength === 0 || inputLength === 0) {
    return 0;
  }
  return inputLength + outputLength - 1;
}

/** Generate a public Toeplitz seed of `n + l - 1` uniform random bits. */
export function generateToeplitzSeed(
  inputLength: number,
  outputLength: number,
  rng: Rng,
): Bit[] {
  const len = toeplitzSeedLength(inputLength, outputLength);
  const seed = new Array<Bit>(len);
  for (let i = 0; i < len; i++) {
    seed[i] = randBit(rng);
  }
  return seed;
}

/**
 * Compute y = T * x mod 2 where T is the (outputLength x input.length) Toeplitz
 * matrix over GF(2) specified by `seed` (length n + l - 1).
 */
export function toeplitzHash(
  input: readonly Bit[],
  seed: readonly Bit[],
  outputLength: number,
): Bit[] {
  const n = input.length;
  const l = outputLength;
  const expectedSeedLen = toeplitzSeedLength(n, l);

  if (l === 0 || n === 0) {
    return [];
  }
  if (seed.length !== expectedSeedLen) {
    throw new RangeError(
      `Toeplitz seed length must be ${expectedSeedLen} (n + l - 1), got ${seed.length}`,
    );
  }

  const output = new Array<Bit>(l);
  const nMinus1 = n - 1;

  for (let i = 0; i < l; i++) {
    let acc = 0;
    const rowOffset = i + nMinus1;
    for (let j = 0; j < n; j++) {
      // T[i][j] = seed[i + (n - 1 - j)], constant along descending diagonals.
      acc ^= seed[rowOffset - j]! & input[j]!;
    }
    output[i] = acc as Bit;
  }

  return output;
}

/**
 * Apply Toeplitz privacy amplification to Alice's and Bob's reconciled keys
 * using a shared public random seed of length n + l - 1.
 */
export function amplifyPrivacy(
  aliceKey: readonly Bit[],
  bobKey: readonly Bit[],
  outputLength: number,
  rng: Rng,
): PrivacyAmplificationResult {
  if (aliceKey.length !== bobKey.length) {
    throw new RangeError(
      `aliceKey and bobKey must have equal length (${aliceKey.length} vs ${bobKey.length})`,
    );
  }

  const n = aliceKey.length;
  const seed = generateToeplitzSeed(n, outputLength, rng);
  const aliceFinalKey = toeplitzHash(aliceKey, seed, outputLength);
  const bobFinalKey = toeplitzHash(bobKey, seed, outputLength);

  return {
    seed,
    inputLength: n,
    outputLength,
    aliceFinalKey,
    bobFinalKey,
  };
}
