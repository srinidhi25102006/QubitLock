/**
 * BB84 QKD protocol simulation core.
 *
 * Pure, deterministic session runner driven entirely by a seeded mulberry32
 * PRNG. Channel noise is modeled as an independent classical bit flip with
 * probability `channelError` on Bob's measurement outcome (documented
 * simplification of physical depolarizing/optical channel noise).
 */

import { intercept, type EveStrategy } from './eve';
import {
  DEFAULT_QBER_THRESHOLD,
  decideVerdict,
  estimateQber,
  type Verdict,
} from './qber';
import { encode, flipBit, measure, type Basis, type Bit } from './quantum';
import { mulberry32, randBasis, randBit } from './rng';
import { extractBits, siftIndices, splitCheckAndKey } from './sifting';

export const DEFAULT_CHECK_FRACTION = 0.25;
export const DEFAULT_EVE_STRATEGY: EveStrategy = 'intercept-resend-random';

export interface SessionParams {
  /** Number of qubits prepared and transmitted by Alice. */
  numQubits: number;
  /** Probability in [0, 1] that Eve intercepts each qubit. */
  pEve: number;
  /** Eve's interception strategy. Defaults to 'intercept-resend-random'. */
  eveStrategy?: EveStrategy;
  /** Channel bit-flip probability in [0, 1] applied to Bob's measurement outcome. */
  channelError: number;
  /** Fraction of sifted bits revealed for QBER estimation and removed. Defaults to 0.25. */
  checkFraction?: number;
  /** QBER threshold above which the session aborts. Defaults to 0.11. */
  qberThreshold?: number;
}

export interface ResolvedSessionParams {
  numQubits: number;
  pEve: number;
  eveStrategy: EveStrategy;
  channelError: number;
  checkFraction: number;
  qberThreshold: number;
}

export interface QubitRow {
  aliceBit: Bit;
  aliceBasis: Basis;
  eveIntercepted: boolean;
  eveBasis: Basis | null;
  eveBit: Bit | null;
  bobBasis: Basis;
  bobBit: Bit;
  basisMatch: boolean;
}

export interface SessionResult {
  seed: number;
  params: ResolvedSessionParams;
  rows: QubitRow[];
  /** All qubit indices where Alice and Bob chose matching bases. */
  siftedIndices: number[];
  /** Subset of sifted indices revealed to estimate QBER and removed from the key. */
  checkIndices: number[];
  /** Remaining sifted indices kept as Alice's and Bob's raw keys. */
  keyIndices: number[];
  /** Alice's remaining key bits (check bits removed). */
  aliceKey: Bit[];
  /** Bob's remaining key bits (check bits removed). */
  bobKey: Bit[];
  /** Number of bit disagreements found among the revealed check bits. */
  checkErrors: number;
  /** Estimated QBER from the revealed check bits (NaN if no check bits). */
  qberEstimate: number;
  /** 'ABORT' if qberEstimate > qberThreshold (or no check bits), else 'ACCEPT'. */
  verdict: Verdict;
}

function assertProbability(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be a finite number in [0, 1], got ${value}`);
  }
}

function resolveParams(params: SessionParams): ResolvedSessionParams {
  if (!Number.isInteger(params.numQubits) || params.numQubits < 0) {
    throw new RangeError(
      `numQubits must be a non-negative integer, got ${params.numQubits}`,
    );
  }
  const resolved: ResolvedSessionParams = {
    numQubits: params.numQubits,
    pEve: params.pEve,
    eveStrategy: params.eveStrategy ?? DEFAULT_EVE_STRATEGY,
    channelError: params.channelError,
    checkFraction: params.checkFraction ?? DEFAULT_CHECK_FRACTION,
    qberThreshold: params.qberThreshold ?? DEFAULT_QBER_THRESHOLD,
  };
  assertProbability(resolved.pEve, 'pEve');
  assertProbability(resolved.channelError, 'channelError');
  assertProbability(resolved.checkFraction, 'checkFraction');
  assertProbability(resolved.qberThreshold, 'qberThreshold');
  return resolved;
}

/**
 * Run a single deterministic BB84 session.
 * Same `params` and `seed` always produce a deeply equal `SessionResult`.
 */
export function runSession(params: SessionParams, seed: number): SessionResult {
  const resolved = resolveParams(params);
  const rng = mulberry32(seed);
  const rows: QubitRow[] = new Array(resolved.numQubits);

  for (let i = 0; i < resolved.numQubits; i++) {
    // 1. Alice prepares a random bit in a random basis.
    const aliceBit = randBit(rng);
    const aliceBasis = randBasis(rng);
    const preparedState = encode(aliceBit, aliceBasis);

    // 2. Eve intercepts and resends with probability pEve.
    const eveResult = intercept(
      preparedState,
      resolved.pEve,
      resolved.eveStrategy,
      rng,
    );

    // 3. Bob measures in a random basis.
    const bobBasis = randBasis(rng);
    const bobMeasurement = measure(eveResult.state, bobBasis, rng);

    // 4. Simplified channel noise: flip Bob's outcome bit with probability e.
    const applyNoise = rng() < resolved.channelError;
    const bobBit: Bit = applyNoise ? flipBit(bobMeasurement.bit) : bobMeasurement.bit;

    rows[i] = {
      aliceBit,
      aliceBasis,
      eveIntercepted: eveResult.intercepted,
      eveBasis: eveResult.basis,
      eveBit: eveResult.bit,
      bobBasis,
      bobBit,
      basisMatch: aliceBasis === bobBasis,
    };
  }

  // 5. Basis sifting.
  const siftedIndices = siftIndices(rows);

  // 6. Randomly reveal checkFraction of sifted bits for QBER estimation and remove them.
  const { checkIndices, keyIndices } = splitCheckAndKey(
    siftedIndices,
    resolved.checkFraction,
    rng,
  );

  const aliceCheckBits = extractBits(rows, checkIndices, 'alice');
  const bobCheckBits = extractBits(rows, checkIndices, 'bob');
  const { errors: checkErrors, qber: qberEstimate } = estimateQber(
    aliceCheckBits,
    bobCheckBits,
  );

  const aliceKey = extractBits(rows, keyIndices, 'alice');
  const bobKey = extractBits(rows, keyIndices, 'bob');
  const verdict = decideVerdict(qberEstimate, resolved.qberThreshold);

  return {
    seed,
    params: resolved,
    rows,
    siftedIndices,
    checkIndices,
    keyIndices,
    aliceKey,
    bobKey,
    checkErrors,
    qberEstimate,
    verdict,
  };
}
