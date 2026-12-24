/**
 * Pure helpers for Stage 5 visual explainers:
 * - Bloch-circle (X-Z great circle) coordinates for real BB84 states
 * - Per-qubit step-mode narrative log
 * - "Why was Eve caught?" session auto-explanation
 * - UTF-8 One-Time-Pad encrypt/decrypt using the final secret key
 */

import type { FullSessionResult, QubitRow } from './protocol';
import { theoreticalQber } from './qber';
import { encode, type Basis, type Bit, type QState } from './quantum';
import { bitsToHex, formatPercent } from './stats';

/* -------------------------------------------------------------------------- */
/* 1. Bloch-circle (X-Z great circle) mapping                                 */
/* -------------------------------------------------------------------------- */

export interface BlochPoint {
  /** Expectation value <sigma_x> = 2ab in [-1, 1]. */
  x: number;
  /** Expectation value <sigma_z> = a^2 - b^2 in [-1, 1]. */
  z: number;
}

/** Return the Dirac ket label for a BB84 (bit, basis) pair. */
export function stateLabel(bit: Bit, basis: Basis): string {
  if (basis === 0) return bit === 0 ? '|0⟩' : '|1⟩';
  return bit === 0 ? '|+⟩' : '|−⟩';
}

/** Map a normalized real qubit state [a, b] onto the Bloch X-Z great circle. */
export function stateToBlochXZ(state: QState): BlochPoint {
  const [a, b] = state;
  return {
    x: 2 * a * b,
    z: a * a - b * b,
  };
}

export interface QubitBlochSnapshot {
  beforeEve: BlochPoint;
  beforeEveLabel: string;
  afterEve: BlochPoint;
  afterEveLabel: string;
  eveChangedState: boolean;
  bobAxis: Basis;
  bobOutcome: BlochPoint;
  bobOutcomeLabel: string;
}

/** Build the before/after-Eve Bloch snapshot and Bob measurement axis for one row. */
export function buildBlochSnapshot(row: QubitRow): QubitBlochSnapshot {
  const aliceState = encode(row.aliceBit, row.aliceBasis);
  const beforeEve = stateToBlochXZ(aliceState);
  const beforeEveLabel = stateLabel(row.aliceBit, row.aliceBasis);

  const afterBasis = row.eveIntercepted && row.eveBasis !== null ? row.eveBasis : row.aliceBasis;
  const afterBit = row.eveIntercepted && row.eveBit !== null ? row.eveBit : row.aliceBit;
  const afterState = encode(afterBit, afterBasis);
  const afterEve = stateToBlochXZ(afterState);
  const afterEveLabel = stateLabel(afterBit, afterBasis);

  const eveChangedState =
    row.eveIntercepted && (afterBasis !== row.aliceBasis || afterBit !== row.aliceBit);

  const bobOutcome = stateToBlochXZ(encode(row.bobBit, row.bobBasis));
  const bobOutcomeLabel = stateLabel(row.bobBit, row.bobBasis);

  return {
    beforeEve,
    beforeEveLabel,
    afterEve,
    afterEveLabel,
    eveChangedState,
    bobAxis: row.bobBasis,
    bobOutcome,
    bobOutcomeLabel,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Per-qubit Step Mode Log                                                 */
/* -------------------------------------------------------------------------- */

export interface StepLogEntry {
  stage: 'Alice' | 'Eve' | 'Bob' | 'Sift';
  badge: string;
  detail: string;
  tone: 'sky' | 'violet' | 'amber' | 'teal' | 'orange' | 'slate';
}

export type QubitRole = 'KEY' | 'CHECK' | 'DROP';

/** Generate the structured Alice -> Eve -> Bob -> Sift message log for one qubit. */
export function describeQubitStep(
  row: QubitRow,
  index: number,
  role: QubitRole,
): StepLogEntry[] {
  const aBasisName = row.aliceBasis === 0 ? 'Z (+)' : 'X (×)';
  const bBasisName = row.bobBasis === 0 ? 'Z (+)' : 'X (×)';
  const aState = stateLabel(row.aliceBit, row.aliceBasis);

  const entries: StepLogEntry[] = [
    {
      stage: 'Alice',
      badge: `${aBasisName} · ${row.aliceBit}`,
      detail: `Qubit #${index}: encoded classical bit ${row.aliceBit} in ${aBasisName} basis as ${aState}.`,
      tone: 'sky',
    },
  ];

  if (row.eveIntercepted && row.eveBasis !== null && row.eveBit !== null) {
    const eBasisName = row.eveBasis === 0 ? 'Z (+)' : 'X (×)';
    const eState = stateLabel(row.eveBit, row.eveBasis);
    const sameBasis = row.eveBasis === row.aliceBasis;
    entries.push({
      stage: 'Eve',
      badge: sameBasis ? `HIT ${eBasisName}` : `WRONG ${eBasisName}`,
      detail: sameBasis
        ? `Intercepted in ${eBasisName} (matched Alice), measured ${row.eveBit}, resent ${eState} undisturbed.`
        : `Intercepted in ${eBasisName} (wrong basis!), collapsed ${aState} → ${eState}, introducing a 50% error risk if Bob matches Alice.`,
      tone: sameBasis ? 'violet' : 'orange',
    });
  } else {
    entries.push({
      stage: 'Eve',
      badge: 'PASS',
      detail: 'Did not intercept this qubit; quantum state traveled untouched.',
      tone: 'slate',
    });
  }

  const isError = row.basisMatch && row.aliceBit !== row.bobBit;
  let bobDetail = `Measured in ${bBasisName} basis and obtained bit ${row.bobBit}.`;
  if (isError) {
    if (!row.eveIntercepted || row.eveBasis === row.aliceBasis) {
      bobDetail += ' Bit disagrees with Alice due to simulated channel noise flip.';
    } else {
      bobDetail += ' Bit disagrees with Alice due to Eve’s wrong-basis collapse (or channel noise).';
    }
  }

  entries.push({
    stage: 'Bob',
    badge: `${bBasisName} · ${row.bobBit}`,
    detail: bobDetail,
    tone: isError ? 'orange' : 'amber',
  });

  let siftDetail = '';
  let siftTone: StepLogEntry['tone'] = 'slate';
  if (!row.basisMatch) {
    siftDetail = `Bases differed (Alice ${aBasisName} vs Bob ${bBasisName}) — qubit discarded during sifting.`;
    siftTone = 'slate';
  } else if (role === 'CHECK') {
    siftDetail = isError
      ? 'Matched basis, selected as CHECK bit — publicly revealed, ERROR counted toward QBER, then removed.'
      : 'Matched basis, selected as CHECK bit — publicly revealed, matched Alice, then removed from key.';
    siftTone = isError ? 'orange' : 'amber';
  } else {
    siftDetail = isError
      ? 'Matched basis, kept in raw KEY — error will be located and corrected by Cascade.'
      : 'Matched basis, kept in raw KEY — bits agree.';
    siftTone = isError ? 'orange' : 'teal';
  }

  entries.push({
    stage: 'Sift',
    badge: role,
    detail: siftDetail,
    tone: siftTone,
  });

  return entries;
}

/* -------------------------------------------------------------------------- */
/* 3. "Why was Eve caught?" session explainer                                 */
/* -------------------------------------------------------------------------- */

export interface EveExplanation {
  headline: string;
  summary: string;
  verdictTone: 'teal' | 'orange' | 'amber';
  points: string[];
  metrics: {
    siftedTotal: number;
    eveInterceptedSifted: number;
    eveWrongBasisSifted: number;
    zQber: number;
    xQber: number;
    checkCount: number;
    checkErrors: number;
    qberEstimate: number;
    qberTheory: number;
    detectProbAnyError: number;
  };
}

/** Generate a data-driven explanation of why Eve was (or was not) caught. */
export function explainSession(result: FullSessionResult): EveExplanation {
  const { session } = result;
  const { pEve, channelError, qberThreshold, eveStrategy } = session.params;

  let eveInterceptedSifted = 0;
  let eveWrongBasisSifted = 0;
  let zTotal = 0;
  let zErrors = 0;
  let xTotal = 0;
  let xErrors = 0;

  for (let i = 0; i < session.siftedIndices.length; i++) {
    const row = session.rows[session.siftedIndices[i]!]!;
    if (row.eveIntercepted) {
      eveInterceptedSifted++;
      if (row.eveBasis !== row.aliceBasis) {
        eveWrongBasisSifted++;
      }
    }
    const err = row.aliceBit !== row.bobBit ? 1 : 0;
    if (row.aliceBasis === 0) {
      zTotal++;
      zErrors += err;
    } else {
      xTotal++;
      xErrors += err;
    }
  }

  const siftedTotal = session.siftedIndices.length;
  const checkCount = session.checkIndices.length;
  const checkErrors = session.checkErrors;
  const qberEstimate = session.qberEstimate;
  const qberTheory =
    eveStrategy === 'fixed-Z'
      ? channelError + 0.25 * pEve * (1 - 2 * channelError)
      : theoreticalQber(pEve, channelError);

  const zQber = zTotal > 0 ? zErrors / zTotal : Number.NaN;
  const xQber = xTotal > 0 ? xErrors / xTotal : Number.NaN;

  // Probability of seeing >= 1 error across k check bits at error rate qberTheory.
  const detectProbAnyError =
    checkCount > 0 ? 1 - Math.pow(Math.max(0, 1 - qberTheory), checkCount) : 0;

  const accepted = session.verdict === 'ACCEPT';
  let headline: string;
  let summary: string;
  let verdictTone: EveExplanation['verdictTone'];

  if (!accepted && pEve > 0) {
    headline = 'Eve was caught by quantum disturbance';
    summary = `Estimated QBER (${formatPercent(qberEstimate, 2)}) exceeded the ${formatPercent(qberThreshold, 0)} abort threshold, so Alice and Bob discarded the entire key before post-processing.`;
    verdictTone = 'orange';
  } else if (!accepted && pEve === 0) {
    headline = 'Aborted due to channel noise (no Eve active)';
    summary = `Even with pEve = 0, estimated QBER (${formatPercent(qberEstimate, 2)}) crossed ${formatPercent(qberThreshold, 0)}. BB84 conservatively treats all unexplained errors as potential eavesdropping.`;
    verdictTone = 'orange';
  } else if (accepted && pEve > 0) {
    headline = 'Eve stayed under the 11% abort threshold';
    summary = `With pEve = ${formatPercent(pEve, 0)} and e = ${formatPercent(channelError, 1)}, the observed QBER (${formatPercent(qberEstimate, 2)}) was ≤ ${formatPercent(qberThreshold, 0)}.`;
    verdictTone = 'amber';
  } else {
    headline = 'No eavesdropper detected';
    summary = `QBER (${formatPercent(qberEstimate, 2)}) stayed safely below ${formatPercent(qberThreshold, 0)}, matching a clean channel with e = ${formatPercent(channelError, 1)}.`;
    verdictTone = 'teal';
  }

  const points: string[] = [];

  if (pEve > 0) {
    points.push(
      `Out of ${siftedTotal} sifted qubits, Eve intercepted ${eveInterceptedSifted} (${formatPercent(siftedTotal > 0 ? eveInterceptedSifted / siftedTotal : 0, 1)}) and guessed the wrong basis on ${eveWrongBasisSifted} of them — each wrong guess flipped Bob’s bit with 50% probability (expected Eve error ≈ 0.25 × ${pEve.toFixed(2)} = ${formatPercent(0.25 * pEve, 2)}).`,
    );
  } else {
    points.push(
      `Eve did not intercept any qubits (pEve = 0%). All ${siftedTotal} sifted qubits experienced only channel noise (e = ${formatPercent(channelError, 1)}).`,
    );
  }

  points.push(
    `Revealing k = ${checkCount} random check bits uncovered ${checkErrors} error${checkErrors === 1 ? '' : 's'} (Qest = ${formatPercent(qberEstimate, 2)} vs analytic Q = ${formatPercent(qberTheory, 2)}).`,
  );

  if (eveStrategy === 'fixed-Z' && pEve > 0) {
    points.push(
      `Fixed-Z attack signature: Z-basis QBER is ${formatPercent(zQber, 2)} while X-basis QBER is ${formatPercent(xQber, 2)}! Checking per-basis QBER exposes fixed-Z immediately because Eve never disturbs |0⟩/|1⟩ but randomizes |+⟩/|−⟩.`,
    );
  } else if (Number.isFinite(zQber) && Number.isFinite(xQber)) {
    points.push(
      `Per-basis breakdown: Z-basis QBER = ${formatPercent(zQber, 2)}, X-basis QBER = ${formatPercent(xQber, 2)} (roughly symmetric under random-basis attacks and isotropic noise).`,
    );
  }

  if (pEve > 0) {
    points.push(
      `With k = ${checkCount} check bits, the probability of observing at least 1 mismatch at Q = ${formatPercent(qberTheory, 2)} is ${formatPercent(detectProbAnyError, 2)}.`,
    );
  }

  if (accepted && result.status === 'KEY_ESTABLISHED') {
    points.push(
      `After Cascade leaked ${result.leakEC} parity bits, finite-key Toeplitz privacy amplification compressed the key to ${result.finalKeyLength} secret bits to bound any remaining eavesdropper knowledge.`,
    );
  } else if (accepted && result.status !== 'KEY_ESTABLISHED') {
    points.push(
      `Although QBER passed the threshold, post-processing yielded 0 usable bits (${result.status}). Increase N or lower noise/check overhead to extract a positive finite-size key.`,
    );
  }

  return {
    headline,
    summary,
    verdictTone,
    points,
    metrics: {
      siftedTotal,
      eveInterceptedSifted,
      eveWrongBasisSifted,
      zQber,
      xQber,
      checkCount,
      checkErrors,
      qberEstimate,
      qberTheory,
      detectProbAnyError,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 4. One-Time-Pad (OTP) Encrypt / Decrypt using final secret key             */
/* -------------------------------------------------------------------------- */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: false });

/** Convert a UTF-8 string into MSB-first classical bits (8 bits per byte). */
export function utf8ToBits(text: string): Bit[] {
  const bytes = textEncoder.encode(text);
  const bits = new Array<Bit>(bytes.length * 8);
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]!;
    for (let b = 0; b < 8; b++) {
      bits[i * 8 + b] = ((byte >>> (7 - b)) & 1) as Bit;
    }
  }
  return bits;
}

/** Convert an MSB-first bit array (length multiple of 8) back to a UTF-8 string. */
export function bitsToUtf8(bits: readonly Bit[]): string {
  const byteLen = Math.floor(bits.length / 8);
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | bits[i * 8 + b]!;
    }
    bytes[i] = val;
  }
  return textDecoder.decode(bytes);
}

export interface OtpResult {
  ok: boolean;
  reason?: string;
  plaintext: string;
  bitsConsumed: number;
  keyBitsAvailable: number;
  keyBitsRemaining: number;
  ciphertextBits: Bit[];
  ciphertextHex: string;
  decryptedText: string;
  roundTripMatch: boolean;
}

/**
 * Encrypt `message` using Alice's final key and decrypt using Bob's final key
 * via bitwise XOR (one-time pad). Never reuses key bits beyond `bitsConsumed`.
 */
export function runOneTimePad(
  message: string,
  aliceKey: readonly Bit[],
  bobKey: readonly Bit[],
): OtpResult {
  const msgBits = utf8ToBits(message);
  const bitsConsumed = msgBits.length;
  const keyBitsAvailable = Math.min(aliceKey.length, bobKey.length);

  if (keyBitsAvailable === 0) {
    return {
      ok: false,
      reason: 'No usable secret key available (session aborted or key too short / too noisy).',
      plaintext: message,
      bitsConsumed,
      keyBitsAvailable: 0,
      keyBitsRemaining: 0,
      ciphertextBits: [],
      ciphertextHex: '',
      decryptedText: '',
      roundTripMatch: false,
    };
  }

  if (bitsConsumed > keyBitsAvailable) {
    return {
      ok: false,
      reason: `Message requires ${bitsConsumed} bits, but only ${keyBitsAvailable} key bits are available.`,
      plaintext: message,
      bitsConsumed,
      keyBitsAvailable,
      keyBitsRemaining: 0,
      ciphertextBits: [],
      ciphertextHex: '',
      decryptedText: '',
      roundTripMatch: false,
    };
  }

  const ciphertextBits = new Array<Bit>(bitsConsumed);
  const decryptedBits = new Array<Bit>(bitsConsumed);
  for (let i = 0; i < bitsConsumed; i++) {
    const c = (msgBits[i]! ^ aliceKey[i]!) as Bit;
    ciphertextBits[i] = c;
    decryptedBits[i] = (c ^ bobKey[i]!) as Bit;
  }

  const decryptedText = bitsToUtf8(decryptedBits);
  return {
    ok: true,
    plaintext: message,
    bitsConsumed,
    keyBitsAvailable,
    keyBitsRemaining: keyBitsAvailable - bitsConsumed,
    ciphertextBits,
    ciphertextHex: bitsToHex(ciphertextBits),
    decryptedText,
    roundTripMatch: decryptedText === message,
  };
}
