/**
 * Pure formatting, preset, and statistical helpers for BB84 QKD Lab.
 * No React or DOM dependencies.
 */

import type { EveStrategy } from './eve';
import { asymptoticKeyRate } from './keyrate';
import { runFullSession, runSession, type FullSessionResult } from './protocol';
import type { Bit } from './quantum';
import { mulberry32, randBasis, randBit } from './rng';
import { encode, measure } from './quantum';
import { intercept } from './eve';

export interface ScenarioPreset {
  id: string;
  label: string;
  description: string;
  numQubits: number;
  pEve: number;
  channelError: number;
  checkFraction: number;
  eveStrategy: EveStrategy;
}

export const SCENARIO_PRESETS: readonly ScenarioPreset[] = Object.freeze([
  {
    id: 'ideal',
    label: 'Ideal',
    description: 'No eavesdropper, noiseless channel',
    numQubits: 2048,
    pEve: 0,
    channelError: 0,
    checkFraction: 0.25,
    eveStrategy: 'intercept-resend-random',
  },
  {
    id: 'noisy-fiber',
    label: 'Noisy fiber (e=2%)',
    description: 'Realistic optical fiber bit errors, no Eve',
    numQubits: 2048,
    pEve: 0,
    channelError: 0.02,
    checkFraction: 0.25,
    eveStrategy: 'intercept-resend-random',
  },
  {
    id: 'full-attack',
    label: 'Full attack',
    description: 'Eve intercepts 100% of qubits in random bases',
    numQubits: 1024,
    pEve: 1,
    channelError: 0,
    checkFraction: 0.25,
    eveStrategy: 'intercept-resend-random',
  },
  {
    id: 'partial-attack',
    label: 'Partial attack (50%)',
    description: 'Eve intercepts half of the qubits (~12.5% QBER)',
    numQubits: 1024,
    pEve: 0.5,
    channelError: 0,
    checkFraction: 0.25,
    eveStrategy: 'intercept-resend-random',
  },
  {
    id: 'attack-in-noise',
    label: 'Attack in noise',
    description: 'Eve at 50% hidden behind 3% fiber noise',
    numQubits: 2048,
    pEve: 0.5,
    channelError: 0.03,
    checkFraction: 0.25,
    eveStrategy: 'intercept-resend-random',
  },
]);

/**
 * Convert a bit array to lowercase hex (MSB-first within each 4-bit nibble).
 * If length is not a multiple of 4, the final nibble is right-padded with 0s.
 */
export function bitsToHex(bits: readonly Bit[]): string {
  if (bits.length === 0) return '';
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    const b0 = bits[i] ?? 0;
    const b1 = bits[i + 1] ?? 0;
    const b2 = bits[i + 2] ?? 0;
    const b3 = bits[i + 3] ?? 0;
    const nibble = (b0 << 3) | (b1 << 2) | (b2 << 1) | b3;
    hex += nibble.toString(16);
  }
  return hex;
}

/** Group a hex string into space-separated chunks (default 4 chars per group). */
export function groupHex(hex: string, groupSize: number = 4): string {
  if (!hex) return '';
  const parts: string[] = [];
  for (let i = 0; i < hex.length; i += groupSize) {
    parts.push(hex.slice(i, i + groupSize));
  }
  return parts.join(' ');
}

/** Format a probability in [0, 1] as a percentage string, or '—' for NaN. */
export function formatPercent(value: number, decimals: number = 2): string {
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(decimals)}%`;
}

/** Compute arithmetic mean of a non-empty numeric array. */
export function mean(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
  }
  return sum / values.length;
}

/** Compute sample standard deviation (Bessel-corrected for length >= 2, else 0). */
export function stdDev(values: readonly number[]): number {
  if (values.length <= 1) return 0;
  const avg = mean(values);
  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i]! - avg;
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / (values.length - 1));
}

/* -------------------------------------------------------------------------- */
/* Shareable URL parameter encoding / decoding                                */
/* -------------------------------------------------------------------------- */

export interface UrlSessionParams {
  numQubits: number;
  pEve: number;
  channelError: number;
  checkFraction: number;
  eveStrategy: EveStrategy;
  seed: number;
}

function clampNum(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function encodeParamsToSearch(params: UrlSessionParams): string {
  const qs = new URLSearchParams();
  qs.set('n', String(params.numQubits));
  qs.set('pEve', params.pEve.toFixed(3));
  qs.set('e', params.channelError.toFixed(4));
  qs.set('cf', params.checkFraction.toFixed(3));
  qs.set('strat', params.eveStrategy);
  qs.set('seed', String(params.seed | 0));
  return `?${qs.toString()}`;
}

export function decodeParamsFromSearch(
  search: string,
  fallback: UrlSessionParams,
): UrlSessionParams {
  const qs = new URLSearchParams(search);
  const next: UrlSessionParams = { ...fallback };

  const nRaw = qs.get('n');
  if (nRaw !== null) {
    const n = Number.parseInt(nRaw, 10);
    if (Number.isFinite(n)) next.numQubits = clampNum(n, 32, 4096);
  }

  const pEveRaw = qs.get('pEve');
  if (pEveRaw !== null) {
    const pEve = Number.parseFloat(pEveRaw);
    if (Number.isFinite(pEve)) next.pEve = clampNum(pEve, 0, 1);
  }

  const eRaw = qs.get('e');
  if (eRaw !== null) {
    const e = Number.parseFloat(eRaw);
    if (Number.isFinite(e)) next.channelError = clampNum(e, 0, 0.1);
  }

  const cfRaw = qs.get('cf');
  if (cfRaw !== null) {
    const cf = Number.parseFloat(cfRaw);
    if (Number.isFinite(cf)) next.checkFraction = clampNum(cf, 0.05, 0.5);
  }

  const stratRaw = qs.get('strat');
  if (stratRaw === 'intercept-resend-random' || stratRaw === 'fixed-Z') {
    next.eveStrategy = stratRaw;
  }

  const seedRaw = qs.get('seed');
  if (seedRaw !== null) {
    const seed = Number.parseInt(seedRaw, 10);
    if (Number.isFinite(seed)) next.seed = seed | 0;
  }

  return next;
}

/* -------------------------------------------------------------------------- */
/* Monte Carlo Sweep Types & Pure Step Functions (used by Web Worker & tests) */
/* -------------------------------------------------------------------------- */

export interface QberSweepPoint {
  pEve: number;
  pEvePct: number;
  meanQber: number;
  stdDevQber: number;
  /** Recharts ErrorBar expects symmetric half-width (stdDev) or [low, high]. */
  errorBar: [number, number];
  theoryQber: number;
  trials: number;
}

export interface KeyRateSweepPoint {
  channelError: number;
  qberPct: number;
  asymptoticRate: number;
  measuredRate: number;
  measuredMeanQber: number;
  measuredTrials: number;
  usableTrials: number;
}

export interface DetectionSweepPoint {
  k: number;
  theoreticalDetection: number;
  measuredDetection: number;
  trials: number;
}

export interface StrategyComparisonPoint {
  pEve: number;
  pEvePct: number;
  randomOverall: number;
  randomZ: number;
  randomX: number;
  fixedZOverall: number;
  fixedZZ: number;
  fixedZX: number;
  trials: number;
}

export interface SweepConfig {
  baseSeed: number;
  qberTrialsPerPoint: number;
  qberNumQubits: number;
  eveStrategy: EveStrategy;
  keyRateTrialsPerPoint: number;
  keyRateNumQubits: number;
  detectionTrialsPerPoint: number;
  comparisonTrialsPerPoint: number;
  comparisonNumQubits: number;
}

export interface SweepResult {
  config: SweepConfig;
  qberSweep: QberSweepPoint[];
  keyRateCurve: { qberPct: number; asymptoticRate: number }[];
  keyRateMeasured: KeyRateSweepPoint[];
  detectionSweep: DetectionSweepPoint[];
  strategyComparison: StrategyComparisonPoint[];
  elapsedMs: number;
}

export const DEFAULT_SWEEP_CONFIG: SweepConfig = Object.freeze({
  baseSeed: 20261223,
  qberTrialsPerPoint: 50,
  qberNumQubits: 1024,
  eveStrategy: 'intercept-resend-random',
  keyRateTrialsPerPoint: 10,
  keyRateNumQubits: 4096,
  detectionTrialsPerPoint: 200,
  comparisonTrialsPerPoint: 30,
  comparisonNumQubits: 1024,
});

export const P_EVE_GRID: readonly number[] = Object.freeze([
  0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0,
]);

export const COMPARISON_P_EVE_GRID: readonly number[] = Object.freeze([
  0, 0.2, 0.4, 0.6, 0.8, 1.0,
]);

export const KEY_RATE_ERROR_GRID: readonly number[] = Object.freeze([
  0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.09, 0.1, 0.12,
]);

export const DETECTION_K_GRID: readonly number[] = Object.freeze([
  1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 24, 28,
]);

/** Run one pEve point (default 50 trials) for Chart 1: mean QBER vs pEve. */
export function runQberSweepPoint(
  pEve: number,
  trials: number,
  numQubits: number,
  eveStrategy: EveStrategy,
  baseSeed: number,
): QberSweepPoint {
  const qbers: number[] = [];
  for (let t = 0; t < trials; t++) {
    const seed = (baseSeed + Math.round(pEve * 1000) * 1009 + t * 7919) | 0;
    const res = runSession(
      {
        numQubits,
        pEve,
        channelError: 0,
        checkFraction: 0.25,
        eveStrategy,
      },
      seed,
    );
    if (Number.isFinite(res.qberEstimate)) {
      qbers.push(res.qberEstimate);
    }
  }
  const avg = mean(qbers);
  const sd = stdDev(qbers);
  const lowErr = Math.min(sd, avg); // Error bar never drops below 0 QBER.
  return {
    pEve,
    pEvePct: Math.round(pEve * 100),
    meanQber: avg,
    stdDevQber: sd,
    errorBar: [lowErr, sd],
    theoryQber: 0.25 * pEve,
    trials: qbers.length,
  };
}

/** Generate smooth asymptotic Shor-Preskill curve r(Q) = max(0, 1 - 2*h(Q)). */
export function buildAsymptoticRateCurve(
  maxQber: number = 0.15,
  step: number = 0.0025,
): { qberPct: number; asymptoticRate: number }[] {
  const curve: { qberPct: number; asymptoticRate: number }[] = [];
  for (let q = 0; q <= maxQber + 1e-9; q += step) {
    const clamped = Math.min(maxQber, q);
    curve.push({
      qberPct: Number((clamped * 100).toFixed(2)),
      asymptoticRate: asymptoticKeyRate(clamped),
    });
  }
  return curve;
}

/** Run one channel-error point using full Stage 2 sessions for Chart 2. */
export function runKeyRateSweepPoint(
  channelError: number,
  trials: number,
  numQubits: number,
  baseSeed: number,
): KeyRateSweepPoint {
  const rates: number[] = [];
  const qbers: number[] = [];
  let usableTrials = 0;

  for (let t = 0; t < trials; t++) {
    const seed = (baseSeed + 500_000 + Math.round(channelError * 10000) * 997 + t * 6151) | 0;
    const full = runFullSession(
      {
        numQubits,
        pEve: 0,
        channelError,
        checkFraction: 0.25,
      },
      seed,
    );
    const n = full.session.aliceKey.length;
    const rate = n > 0 ? full.finalKeyLength / n : 0;
    rates.push(rate);
    if (Number.isFinite(full.session.qberEstimate)) {
      qbers.push(full.session.qberEstimate);
    }
    if (full.status === 'KEY_ESTABLISHED') {
      usableTrials++;
    }
  }

  const avgQber = mean(qbers);
  return {
    channelError,
    qberPct: Number(((Number.isFinite(avgQber) ? avgQber : channelError) * 100).toFixed(2)),
    asymptoticRate: asymptoticKeyRate(channelError),
    measuredRate: mean(rates),
    measuredMeanQber: avgQber,
    measuredTrials: trials,
    usableTrials,
  };
}

/**
 * Simulate Eve detection probability under full intercept-resend (pEve = 1, e = 0)
 * when exactly `k` sifted qubits are revealed and checked for any disagreement.
 * Analytic formula: P(detect) = 1 - (0.75)^k.
 */
export function runDetectionSweepPoint(
  k: number,
  trials: number,
  baseSeed: number,
): DetectionSweepPoint {
  let detected = 0;
  for (let t = 0; t < trials; t++) {
    const rng = mulberry32((baseSeed + 900_000 + k * 4099 + t * 3571) | 0);
    let sifted = 0;
    let foundError = false;
    while (sifted < k) {
      const aBit = randBit(rng);
      const aBasis = randBasis(rng);
      const eveRes = intercept(encode(aBit, aBasis), 1, 'intercept-resend-random', rng);
      const bBasis = randBasis(rng);
      const bMeas = measure(eveRes.state, bBasis, rng);
      if (aBasis === bBasis) {
        sifted++;
        if (bMeas.bit !== aBit) {
          foundError = true;
          break;
        }
      }
    }
    if (foundError) detected++;
  }

  return {
    k,
    theoreticalDetection: 1 - Math.pow(0.75, k),
    measuredDetection: trials > 0 ? detected / trials : 0,
    trials,
  };
}

function measureBasisQbers(
  pEve: number,
  trials: number,
  numQubits: number,
  strategy: EveStrategy,
  baseSeed: number,
): { overall: number; zQber: number; xQber: number } {
  let totalErrors = 0;
  let totalSifted = 0;
  let zErrors = 0;
  let zTotal = 0;
  let xErrors = 0;
  let xTotal = 0;

  for (let t = 0; t < trials; t++) {
    const seed = (baseSeed + Math.round(pEve * 1000) * 1301 + t * 7907) | 0;
    const res = runSession(
      {
        numQubits,
        pEve,
        channelError: 0,
        checkFraction: 0.25,
        eveStrategy: strategy,
      },
      seed,
    );
    for (let i = 0; i < res.siftedIndices.length; i++) {
      const row = res.rows[res.siftedIndices[i]!]!;
      const err = row.aliceBit !== row.bobBit ? 1 : 0;
      totalSifted++;
      totalErrors += err;
      if (row.aliceBasis === 0) {
        zTotal++;
        zErrors += err;
      } else {
        xTotal++;
        xErrors += err;
      }
    }
  }

  return {
    overall: totalSifted > 0 ? totalErrors / totalSifted : 0,
    zQber: zTotal > 0 ? zErrors / zTotal : 0,
    xQber: xTotal > 0 ? xErrors / xTotal : 0,
  };
}

/**
 * Compare 'intercept-resend-random' vs 'fixed-Z' Eve strategies at one pEve value.
 * Both yield overall QBER ≈ 0.25*pEve, while fixed-Z leaves Z-basis at 0% and
 * pushes X-basis QBER to ≈ 0.5*pEve.
 */
export function runStrategyComparisonPoint(
  pEve: number,
  trials: number,
  numQubits: number,
  baseSeed: number,
): StrategyComparisonPoint {
  const randomStats = measureBasisQbers(
    pEve,
    trials,
    numQubits,
    'intercept-resend-random',
    (baseSeed + 1_300_000) | 0,
  );
  const fixedStats = measureBasisQbers(
    pEve,
    trials,
    numQubits,
    'fixed-Z',
    (baseSeed + 1_700_000) | 0,
  );

  return {
    pEve,
    pEvePct: Math.round(pEve * 100),
    randomOverall: randomStats.overall,
    randomZ: randomStats.zQber,
    randomX: randomStats.xQber,
    fixedZOverall: fixedStats.overall,
    fixedZZ: fixedStats.zQber,
    fixedZX: fixedStats.xQber,
    trials,
  };
}

/* -------------------------------------------------------------------------- */
/* JSON & CSV Export Serializers                                              */
/* -------------------------------------------------------------------------- */

function csvEscape(value: string | number | boolean | null): string {
  if (value === null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function sessionToJson(result: FullSessionResult): string {
  return JSON.stringify(
    {
      seed: result.session.seed,
      params: result.session.params,
      status: result.status,
      verdict: result.session.verdict,
      qberEstimate: result.session.qberEstimate,
      checkErrors: result.session.checkErrors,
      counts: {
        transmitted: result.session.params.numQubits,
        sifted: result.session.siftedIndices.length,
        check: result.session.checkIndices.length,
        rawKey: result.session.aliceKey.length,
        leakEC: result.leakEC,
        finalKey: result.finalKeyLength,
      },
      finalKeyHex: bitsToHex(result.aliceFinalKey),
      keyLengthBudget: result.keyLength,
      rows: result.session.rows,
    },
    null,
    2,
  );
}

export function sessionToCsv(result: FullSessionResult): string {
  const checkSet = new Set(result.session.checkIndices);
  const keySet = new Set(result.session.keyIndices);
  const lines = [
    'index,aliceBit,aliceBasis,eveIntercepted,eveBasis,eveBit,bobBasis,bobBit,basisMatch,role,isError',
  ];

  for (let i = 0; i < result.session.rows.length; i++) {
    const r = result.session.rows[i]!;
    const role = checkSet.has(i) ? 'CHECK' : keySet.has(i) ? 'KEY' : 'DROP';
    const isError = r.basisMatch && r.aliceBit !== r.bobBit;
    lines.push(
      [
        i,
        r.aliceBit,
        r.aliceBasis === 0 ? 'Z' : 'X',
        r.eveIntercepted,
        r.eveBasis === null ? '' : r.eveBasis === 0 ? 'Z' : 'X',
        r.eveBit,
        r.bobBasis === 0 ? 'Z' : 'X',
        r.bobBit,
        r.basisMatch,
        role,
        isError,
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function sweepToJson(sweep: SweepResult): string {
  return JSON.stringify(sweep, null, 2);
}

export function sweepToCsv(sweep: SweepResult): string {
  const lines: string[] = [];

  lines.push('# Chart 1: Mean QBER vs pEve');
  lines.push('pEve,meanQber,stdDevQber,theoryQber,trials');
  for (const pt of sweep.qberSweep) {
    lines.push(
      [pt.pEve, pt.meanQber, pt.stdDevQber, pt.theoryQber, pt.trials]
        .map(csvEscape)
        .join(','),
    );
  }

  lines.push('');
  lines.push('# Chart 2: Secret Key Rate vs QBER (Stage 2 measured)');
  lines.push('channelError,qberPct,asymptoticRate,measuredRate,measuredMeanQber,measuredTrials,usableTrials');
  for (const pt of sweep.keyRateMeasured) {
    lines.push(
      [
        pt.channelError,
        pt.qberPct,
        pt.asymptoticRate,
        pt.measuredRate,
        pt.measuredMeanQber,
        pt.measuredTrials,
        pt.usableTrials,
      ]
        .map(csvEscape)
        .join(','),
    );
  }

  lines.push('');
  lines.push('# Chart 3: Detection Probability vs Check Bits k');
  lines.push('k,theoreticalDetection,measuredDetection,trials');
  for (const pt of sweep.detectionSweep) {
    lines.push(
      [pt.k, pt.theoreticalDetection, pt.measuredDetection, pt.trials]
        .map(csvEscape)
        .join(','),
    );
  }

  lines.push('');
  lines.push('# Chart 4: Eve Strategy Comparison (Random Z/X vs Fixed-Z)');
  lines.push('pEve,randomOverall,randomZ,randomX,fixedZOverall,fixedZZ,fixedZX,trials');
  for (const pt of sweep.strategyComparison) {
    lines.push(
      [
        pt.pEve,
        pt.randomOverall,
        pt.randomZ,
        pt.randomX,
        pt.fixedZOverall,
        pt.fixedZZ,
        pt.fixedZX,
        pt.trials,
      ]
        .map(csvEscape)
        .join(','),
    );
  }

  return lines.join('\n');
}
