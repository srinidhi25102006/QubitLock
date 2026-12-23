/**
 * Quantum Bit Error Rate (QBER) estimation and abort/accept verdict.
 */

import type { Bit } from './quantum';

export type Verdict = 'ACCEPT' | 'ABORT';

/** Default BB84 QBER abort threshold (Shor-Preskill asymptotic limit ~11%). */
export const DEFAULT_QBER_THRESHOLD = 0.11;

export interface QberEstimate {
  errors: number;
  total: number;
  /** Estimated QBER in [0, 1], or NaN when `total === 0`. */
  qber: number;
}

/** Count bit mismatches between two equal-length bit sequences. */
export function countBitErrors(a: readonly Bit[], b: readonly Bit[]): number {
  if (a.length !== b.length) {
    throw new RangeError(`Bit arrays must have equal length (${a.length} vs ${b.length})`);
  }
  let errors = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      errors++;
    }
  }
  return errors;
}

/** Estimate QBER from revealed check bits of Alice and Bob. */
export function estimateQber(
  aliceCheckBits: readonly Bit[],
  bobCheckBits: readonly Bit[],
): QberEstimate {
  const total = aliceCheckBits.length;
  const errors = countBitErrors(aliceCheckBits, bobCheckBits);
  const qber = total === 0 ? Number.NaN : errors / total;
  return { errors, total, qber };
}

/**
 * Compute session verdict from estimated QBER.
 * Aborts if `qberEstimate > threshold` or if no check bits were available (NaN).
 */
export function decideVerdict(
  qberEstimate: number,
  threshold: number = DEFAULT_QBER_THRESHOLD,
): Verdict {
  if (Number.isNaN(qberEstimate)) {
    return 'ABORT';
  }
  return qberEstimate > threshold ? 'ABORT' : 'ACCEPT';
}

/**
 * Analytic expected QBER for BB84 under random intercept-resend attack with
 * interception probability `pEve` and independent channel bit-flip error `e`:
 *
 *   Q = e + 0.25 * pEve * (1 - 2e)
 *
 * Derivation: on a sifted qubit, Eve causes an error with probability 0.25
 * when she intercepts (prob pEve), and the channel independently flips the bit
 * with probability e. Combining:
 *   Q = (1 - pEve)*e + pEve*(0.25*(1 - e) + 0.75*e)
 *     = e + 0.25 * pEve * (1 - 2e).
 */
export function theoreticalQber(pEve: number, channelError: number): number {
  return channelError + 0.25 * pEve * (1 - 2 * channelError);
}
