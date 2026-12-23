/**
 * Cascade interactive error correction (Brassard & Salvail, 1993).
 *
 * - 4 passes by default.
 * - First block size k1 = max(4, ceil(0.73 / Qest)), doubling each pass.
 *   If Qest === 0, the Cascade passes are skipped (confirmation still runs).
 * - Seeded Fisher-Yates shuffle before passes 2..4.
 * - On parity mismatch, binary-search locates a single erroneous bit in the
 *   block, flips Bob's bit, and cascades back into earlier passes' blocks
 *   containing that bit (reusing already-disclosed Alice block parities).
 * - Every parity bit disclosed by Alice (top-level blocks, binary-search
 *   bisections, and confirmation checks) is counted in `leakEC`.
 * - Confirmation step: 32 consecutive random-subset parity checks; if a
 *   mismatch is caught, binary-search corrects one error, cascades back into
 *   earlier passes, and resets the confirmation streak to 0.
 */

import { flipBit, type Bit } from './quantum';
import { randInt, type Rng } from './rng';

export const DEFAULT_CASCADE_PASSES = 4;
export const DEFAULT_CONFIRM_ROUNDS = 32;

export interface CascadeOptions {
  /** Number of Cascade passes (default 4). */
  passes?: number;
  /** Consecutive random-subset confirmation parities (default 32). */
  confirmRounds?: number;
}

export interface CascadePassStats {
  pass: number;
  blockSize: number;
  numBlocks: number;
  /** Parity bits disclosed during this pass's initial sweep and triggered cascades. */
  leakBits: number;
  /** Errors corrected while processing this pass (including cascaded corrections). */
  errorsCorrected: number;
}

export interface CascadeResult {
  /** Bob's reconciled key (same length as input; input arrays are never mutated). */
  correctedKey: Bit[];
  /** Total parity bits disclosed across Cascade passes and confirmation. */
  leakEC: number;
  /** Number of Cascade passes executed (0 if skipped due to Qest === 0 or empty key). */
  passesRun: number;
  /** Total bit flips performed on Bob's key. */
  errorsCorrected: number;
  /** True if Cascade passes were skipped because Qest === 0. */
  skipped: boolean;
  /** Number of confirmation parity checks performed (including retries on mismatch). */
  confirmationChecks: number;
  /** Number of mismatches caught during confirmation. */
  confirmationMismatches: number;
  /** True iff the key passed `confirmRounds` consecutive random-subset parity checks. */
  confirmed: boolean;
  /** Per-pass diagnostic metrics. */
  passStats: CascadePassStats[];
}

interface PassState {
  blockSize: number;
  blocks: number[][];
  blockOfKeyIndex: Int32Array;
  aliceParity: Uint8Array;
  bobParity: Uint8Array;
}

/** Initial Cascade block size: k1 = max(4, ceil(0.73 / Qest)). */
export function initialBlockSize(qberEstimate: number): number {
  if (!Number.isFinite(qberEstimate) || qberEstimate <= 0) {
    return 0;
  }
  return Math.max(4, Math.ceil(0.73 / qberEstimate));
}

function xorParity(bits: readonly Bit[], indices: readonly number[]): Bit {
  let parity = 0;
  for (let i = 0; i < indices.length; i++) {
    parity ^= bits[indices[i]!]!;
  }
  return parity as Bit;
}

function createShuffledPermutation(length: number, rng: Rng): number[] {
  const perm = new Array<number>(length);
  for (let i = 0; i < length; i++) {
    perm[i] = i;
  }
  for (let i = length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const tmp = perm[i]!;
    perm[i] = perm[j]!;
    perm[j] = tmp;
  }
  return perm;
}

function buildPassState(
  aliceKey: readonly Bit[],
  bobKey: readonly Bit[],
  perm: readonly number[],
  blockSize: number,
): PassState {
  const n = aliceKey.length;
  const effectiveBlockSize = Math.min(blockSize, Math.max(1, n));
  const numBlocks = Math.ceil(n / effectiveBlockSize);
  const blocks: number[][] = new Array(numBlocks);
  const blockOfKeyIndex = new Int32Array(n);
  const aliceParity = new Uint8Array(numBlocks);
  const bobParity = new Uint8Array(numBlocks);

  for (let b = 0; b < numBlocks; b++) {
    const start = b * effectiveBlockSize;
    const end = Math.min(n, start + effectiveBlockSize);
    const blockIndices: number[] = new Array(end - start);
    let ap = 0;
    let bp = 0;
    for (let i = start; i < end; i++) {
      const keyIdx = perm[i]!;
      blockIndices[i - start] = keyIdx;
      blockOfKeyIndex[keyIdx] = b;
      ap ^= aliceKey[keyIdx]!;
      bp ^= bobKey[keyIdx]!;
    }
    blocks[b] = blockIndices;
    aliceParity[b] = ap;
    bobParity[b] = bp;
  }

  return {
    blockSize: effectiveBlockSize,
    blocks,
    blockOfKeyIndex,
    aliceParity,
    bobParity,
  };
}

/**
 * Binary-search a subset known to have odd parity mismatch between Alice and Bob.
 * Queries the left half parity from Alice on each step (right half is implied by
 * parent parity XOR left parity), costing ceil(log2(len)) leaked parity bits.
 */
function binarySearchError(
  aliceKey: readonly Bit[],
  bobKey: readonly Bit[],
  indices: readonly number[],
): { keyIndex: number; leakBits: number } {
  let lo = 0;
  let hi = indices.length;
  let leakBits = 0;

  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    let aliceLeft = 0;
    let bobLeft = 0;
    for (let i = lo; i < mid; i++) {
      const idx = indices[i]!;
      aliceLeft ^= aliceKey[idx]!;
      bobLeft ^= bobKey[idx]!;
    }
    leakBits++;

    if (aliceLeft !== bobLeft) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  return { keyIndex: indices[lo]!, leakBits };
}

/**
 * Draw a non-empty random subset of [0, length) where each bit is included
 * independently with probability 0.5.
 */
function drawRandomSubset(length: number, rng: Rng): number[] {
  const subset: number[] = [];
  for (let i = 0; i < length; i++) {
    if (rng() < 0.5) {
      subset.push(i);
    }
  }
  if (subset.length === 0 && length > 0) {
    subset.push(randInt(rng, length));
  }
  return subset;
}

/**
 * Run Cascade error correction on Bob's key against Alice's key.
 * Pure: does not mutate `aliceKey` or `bobKey`.
 */
export function runCascade(
  aliceKey: readonly Bit[],
  bobKey: readonly Bit[],
  qberEstimate: number,
  rng: Rng,
  options: CascadeOptions = {},
): CascadeResult {
  if (aliceKey.length !== bobKey.length) {
    throw new RangeError(
      `aliceKey and bobKey must have equal length (${aliceKey.length} vs ${bobKey.length})`,
    );
  }

  const numPasses = options.passes ?? DEFAULT_CASCADE_PASSES;
  const confirmRounds = options.confirmRounds ?? DEFAULT_CONFIRM_ROUNDS;
  if (!Number.isInteger(numPasses) || numPasses < 0) {
    throw new RangeError(`passes must be a non-negative integer, got ${numPasses}`);
  }
  if (!Number.isInteger(confirmRounds) || confirmRounds < 0) {
    throw new RangeError(`confirmRounds must be a non-negative integer, got ${confirmRounds}`);
  }

  const n = aliceKey.length;
  const bob: Bit[] = bobKey.slice();

  if (n === 0) {
    return {
      correctedKey: bob,
      leakEC: 0,
      passesRun: 0,
      errorsCorrected: 0,
      skipped: true,
      confirmationChecks: 0,
      confirmationMismatches: 0,
      confirmed: true,
      passStats: [],
    };
  }

  const k1 = initialBlockSize(qberEstimate);
  const skipPasses = k1 === 0 || numPasses === 0;
  const executedPasses: PassState[] = [];
  const passStats: CascadePassStats[] = [];

  // Track odd blocks per pass so we always pop from the earliest pass (smallest block).
  const oddBlockSets: Set<number>[] = [];

  let leakEC = 0;
  let errorsCorrected = 0;

  const flipAndCascade = (keyIdx: number) => {
    bob[keyIdx] = flipBit(bob[keyIdx]!);
    errorsCorrected++;

    // Update Bob's parity in every executed pass containing keyIdx.
    // Reusing already-disclosed Alice parities costs 0 extra leaked bits.
    for (let p = 0; p < executedPasses.length; p++) {
      const ps = executedPasses[p]!;
      const b = ps.blockOfKeyIndex[keyIdx]!;
      ps.bobParity[b] = (ps.bobParity[b]! ^ 1) as 0 | 1;
      const oddSet = oddBlockSets[p]!;
      if (ps.aliceParity[b] !== ps.bobParity[b]) {
        oddSet.add(b);
      } else {
        oddSet.delete(b);
      }
    }
  };

  const drainOddBlocks = (activePassStats: CascadePassStats | null) => {
    while (true) {
      let chosenPass = -1;
      let chosenBlock = -1;

      for (let p = 0; p < oddBlockSets.length; p++) {
        const oddSet = oddBlockSets[p]!;
        if (oddSet.size > 0) {
          chosenPass = p;
          chosenBlock = oddSet.values().next().value as number;
          oddSet.delete(chosenBlock);
          break;
        }
      }

      if (chosenPass === -1) break;

      const blockIndices = executedPasses[chosenPass]!.blocks[chosenBlock]!;
      const { keyIndex, leakBits } = binarySearchError(aliceKey, bob, blockIndices);
      leakEC += leakBits;
      if (activePassStats) {
        activePassStats.leakBits += leakBits;
        activePassStats.errorsCorrected++;
      }

      flipAndCascade(keyIndex);
    }
  };

  if (!skipPasses) {
    let blockSize = k1;
    for (let p = 0; p < numPasses; p++) {
      // Pass 1 uses identity order; passes 2..numPasses use a fresh seeded shuffle.
      const perm =
        p === 0
          ? Array.from({ length: n }, (_, i) => i)
          : createShuffledPermutation(n, rng);

      const passState = buildPassState(aliceKey, bob, perm, blockSize);
      executedPasses.push(passState);
      const oddSet = new Set<number>();
      oddBlockSets.push(oddSet);

      const stats: CascadePassStats = {
        pass: p + 1,
        blockSize: passState.blockSize,
        numBlocks: passState.blocks.length,
        leakBits: passState.blocks.length, // 1 disclosed Alice parity per block
        errorsCorrected: 0,
      };
      leakEC += passState.blocks.length;

      for (let b = 0; b < passState.blocks.length; b++) {
        if (passState.aliceParity[b] !== passState.bobParity[b]) {
          oddSet.add(b);
        }
      }

      drainOddBlocks(stats);
      passStats.push(stats);

      blockSize *= 2;
    }
  }

  // Confirmation step: require `confirmRounds` consecutive random-subset parity matches.
  let confirmationChecks = 0;
  let confirmationMismatches = 0;
  let consecutiveClean = 0;
  const maxConfirmationFixes = n; // Every fix flips a true error, so at most n fixes exist.

  while (consecutiveClean < confirmRounds && confirmationMismatches <= maxConfirmationFixes) {
    const subset = drawRandomSubset(n, rng);
    const aliceParity = xorParity(aliceKey, subset);
    const bobParity = xorParity(bob, subset);
    leakEC++;
    confirmationChecks++;

    if (aliceParity === bobParity) {
      consecutiveClean++;
    } else {
      confirmationMismatches++;
      consecutiveClean = 0;

      const { keyIndex, leakBits } = binarySearchError(aliceKey, bob, subset);
      leakEC += leakBits;
      flipAndCascade(keyIndex);
      drainOddBlocks(null);
    }
  }

  return {
    correctedKey: bob,
    leakEC,
    passesRun: executedPasses.length,
    errorsCorrected,
    skipped: skipPasses,
    confirmationChecks,
    confirmationMismatches,
    confirmed: consecutiveClean >= confirmRounds,
    passStats,
  };
}
