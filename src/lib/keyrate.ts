/**
 * Entropy, asymptotic key rate, and finite-key length estimation for BB84.
 *
 * Uses the educational finite-key approximation:
 *   Qup = Qest + sqrt(ln(1/eps) / (2*k))
 *   l   = floor( n * (1 - h(min(0.5, Qup))) - leakEC - 2*log2(1/eps) )
 *
 * where:
 *   n      = sifted key length entering post-processing (check bits removed)
 *   k      = number of revealed check bits used to estimate Qest
 *   leakEC = total parity bits disclosed during error correction + confirmation
 *   eps    = security/failure parameter (default 1e-6)
 */

export const DEFAULT_EPSILON = 1e-6;
export const KEY_UNUSABLE_STATUS = 'key too short / too noisy' as const;

export interface FinalKeyLengthParams {
  /** Number of sifted key bits remaining after check-bit removal (n). */
  keyLength: number;
  /** Observed error rate from revealed check bits (Qest). */
  qberEstimate: number;
  /** Number of revealed check bits (k). */
  checkBitCount: number;
  /** Total parity bits disclosed during error correction & confirmation. */
  leakEC: number;
  /** Security parameter epsilon (default 1e-6). */
  eps?: number;
}

export interface FinalKeyLengthResult {
  n: number;
  k: number;
  eps: number;
  qEst: number;
  /** Raw Hoeffding upper bound Qest + sqrt(ln(1/eps) / (2*k)). */
  qUp: number;
  /** Clamped bound in [0, 0.5] used inside binary entropy h(.). */
  effectiveQup: number;
  leakEC: number;
  /** Finite-key privacy amplification overhead: 2 * log2(1/eps). */
  securityMarginBits: number;
  /** Unclamped floor formula result (may be <= 0). */
  rawLength: number;
  /** Extractable final key length (>= 0). */
  finalLength: number;
  /** True iff rawLength > 0. */
  usable: boolean;
  /** Human-readable status when key cannot be extracted. */
  status: 'OK' | typeof KEY_UNUSABLE_STATUS;
  /** Asymptotic BB84 key rate r(Qest) = max(0, 1 - 2*h(Qest)). */
  asymptoticRate: number;
}

/**
 * Binary Shannon entropy h(p) = -p log2(p) - (1-p) log2(1-p).
 * Returns 0 at p = 0 and p = 1, and 1 at p = 0.5.
 */
export function binaryEntropy(p: number): number {
  if (!Number.isFinite(p) || p < 0 || p > 1) {
    throw new RangeError(`binaryEntropy input must be in [0, 1], got ${p}`);
  }
  if (p === 0 || p === 1) {
    return 0;
  }
  return -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
}

/**
 * Asymptotic Shor-Preskill BB84 secret key rate:
 *   r(Q) = max(0, 1 - 2*h(Q)) for Q in [0, 0.5], and 0 for Q > 0.5.
 * Hits 0 at Q ≈ 0.1100.
 */
export function asymptoticKeyRate(qber: number): number {
  if (!Number.isFinite(qber) || qber < 0) {
    return 0;
  }
  if (qber >= 0.5) {
    return 0;
  }
  return Math.max(0, 1 - 2 * binaryEntropy(qber));
}

/**
 * Hoeffding upper bound on the true QBER from `k` check bits:
 *   Qup = Qest + sqrt(ln(1/eps) / (2*k))
 */
export function computeQberUpperBound(
  qberEstimate: number,
  checkBitCount: number,
  eps: number = DEFAULT_EPSILON,
): number {
  if (!Number.isFinite(eps) || eps <= 0 || eps >= 1) {
    throw new RangeError(`eps must be in (0, 1), got ${eps}`);
  }
  if (Number.isNaN(qberEstimate) || !Number.isInteger(checkBitCount) || checkBitCount <= 0) {
    return 1;
  }
  const margin = Math.sqrt(Math.log(1 / eps) / (2 * checkBitCount));
  return qberEstimate + margin;
}

/**
 * Compute extractable final key length after Cascade and privacy amplification.
 * When `l <= 0`, returns `finalLength: 0`, `usable: false`, and status
 * `'key too short / too noisy'`.
 */
export function computeFinalKeyLength(
  params: FinalKeyLengthParams,
): FinalKeyLengthResult {
  const eps = params.eps ?? DEFAULT_EPSILON;
  if (!Number.isFinite(eps) || eps <= 0 || eps >= 1) {
    throw new RangeError(`eps must be in (0, 1), got ${eps}`);
  }
  if (!Number.isInteger(params.keyLength) || params.keyLength < 0) {
    throw new RangeError(`keyLength must be a non-negative integer, got ${params.keyLength}`);
  }
  if (!Number.isFinite(params.leakEC) || params.leakEC < 0) {
    throw new RangeError(`leakEC must be a non-negative finite number, got ${params.leakEC}`);
  }

  const n = params.keyLength;
  const k = params.checkBitCount;
  const qEst = params.qberEstimate;
  const qUp = computeQberUpperBound(qEst, k, eps);
  // Entropy peaks at p = 0.5; clamp Qup to [0, 0.5] so Qup > 0.5 never inflates l.
  const effectiveQup = Math.min(0.5, Math.max(0, Number.isFinite(qUp) ? qUp : 0.5));
  const securityMarginBits = 2 * Math.log2(1 / eps);

  const rawLength = Math.floor(
    n * (1 - binaryEntropy(effectiveQup)) - params.leakEC - securityMarginBits,
  );
  const usable = rawLength > 0 && n > 0;
  const finalLength = usable ? rawLength : 0;

  return {
    n,
    k,
    eps,
    qEst,
    qUp,
    effectiveQup,
    leakEC: params.leakEC,
    securityMarginBits,
    rawLength,
    finalLength,
    usable,
    status: usable ? 'OK' : KEY_UNUSABLE_STATUS,
    asymptoticRate: asymptoticKeyRate(qEst),
  };
}
