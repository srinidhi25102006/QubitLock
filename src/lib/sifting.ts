/**
 * BB84 sifting and check-bit sampling.
 *
 * Sifting keeps only positions where Alice's and Bob's bases matched.
 * A uniformly random fraction (`checkFraction`) of those sifted positions is
 * revealed to estimate QBER and permanently REMOVED from the remaining key.
 */

import type { Bit } from './quantum';
import { sampleIndices, type Rng } from './rng';

export interface SiftSplitResult {
  /** Indices revealed publicly to estimate QBER (sorted ascending). */
  checkIndices: number[];
  /** Remaining secret key indices with all check bits removed (sorted ascending). */
  keyIndices: number[];
}

/** Return the qubit indices where Alice and Bob chose matching bases. */
export function siftIndices(rows: readonly { basisMatch: boolean }[]): number[] {
  const matched: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.basisMatch) {
      matched.push(i);
    }
  }
  return matched;
}

/**
 * Randomly partition `siftedIndices` into disjoint `checkIndices` (revealed
 * for QBER estimation) and `keyIndices` (retained as raw sifted key).
 * Both returned arrays are sorted in ascending order.
 */
export function splitCheckAndKey(
  siftedIndices: readonly number[],
  checkFraction: number,
  rng: Rng,
): SiftSplitResult {
  if (!Number.isFinite(checkFraction) || checkFraction < 0 || checkFraction > 1) {
    throw new RangeError(`checkFraction must be in [0, 1], got ${checkFraction}`);
  }

  const checkCount = Math.round(siftedIndices.length * checkFraction);
  const checkPositions = new Set(sampleIndices(rng, siftedIndices.length, checkCount));

  const checkIndices: number[] = [];
  const keyIndices: number[] = [];

  for (let i = 0; i < siftedIndices.length; i++) {
    const idx = siftedIndices[i]!;
    if (checkPositions.has(i)) {
      checkIndices.push(idx);
    } else {
      keyIndices.push(idx);
    }
  }

  return { checkIndices, keyIndices };
}

/** Extract Alice's or Bob's bits at the given row indices. */
export function extractBits(
  rows: readonly { aliceBit: Bit; bobBit: Bit }[],
  indices: readonly number[],
  party: 'alice' | 'bob',
): Bit[] {
  const out = new Array<Bit>(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const row = rows[indices[i]!]!;
    out[i] = party === 'alice' ? row.aliceBit : row.bobBit;
  }
  return out;
}
