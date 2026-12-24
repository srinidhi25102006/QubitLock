import { describe, expect, it } from 'vitest';
import { runFullSession } from '../src/lib/protocol';
import {
  DEFAULT_SWEEP_CONFIG,
  SCENARIO_PRESETS,
  bitsToHex,
  buildAsymptoticRateCurve,
  decodeParamsFromSearch,
  encodeParamsToSearch,
  formatPercent,
  groupHex,
  mean,
  runDetectionSweepPoint,
  runKeyRateSweepPoint,
  runQberSweepPoint,
  runStrategyComparisonPoint,
  sessionToCsv,
  sessionToJson,
  stdDev,
  sweepToCsv,
  sweepToJson,
} from '../src/lib/stats';

describe('stats & formatting helpers', () => {
  it('converts bits to hex MSB-first and groups chunks', () => {
    expect(bitsToHex([])).toBe('');
    expect(bitsToHex([1, 0, 1, 0, 0, 1, 0, 1])).toBe('a5');
    // Partial nibble right-padded with zeros: [1, 1] -> [1, 1, 0, 0] = 0xc
    expect(bitsToHex([1, 1])).toBe('c');
    expect(groupHex('deadbeef', 4)).toBe('dead beef');
    expect(groupHex('')).toBe('');
  });

  it('formats percentages safely including NaN', () => {
    expect(formatPercent(0.11, 1)).toBe('11.0%');
    expect(formatPercent(0.025, 2)).toBe('2.50%');
    expect(formatPercent(Number.NaN)).toBe('—');
  });

  it('computes mean and sample stdDev accurately', () => {
    expect(mean([2, 4, 6, 8])).toBe(5);
    expect(Number.isNaN(mean([]))).toBe(true);
    expect(stdDev([5])).toBe(0);
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(Math.sqrt(32 / 7), 12);
  });

  it('provides all 5 required scenario presets with valid bounds', () => {
    const labels = SCENARIO_PRESETS.map((p) => p.label);
    expect(labels).toEqual([
      'Ideal',
      'Noisy fiber (e=2%)',
      'Full attack',
      'Partial attack (50%)',
      'Attack in noise',
    ]);
    for (const preset of SCENARIO_PRESETS) {
      expect(preset.numQubits).toBeGreaterThanOrEqual(32);
      expect(preset.numQubits).toBeLessThanOrEqual(4096);
      expect(preset.pEve).toBeGreaterThanOrEqual(0);
      expect(preset.pEve).toBeLessThanOrEqual(1);
      expect(preset.channelError).toBeGreaterThanOrEqual(0);
      expect(preset.channelError).toBeLessThanOrEqual(0.1);
      expect(preset.checkFraction).toBeGreaterThan(0);
      expect(preset.checkFraction).toBeLessThanOrEqual(1);
    }
  });
});

describe('Stage 4 URL codec, sweeps, and exports', () => {
  it('encodes and decodes shareable URL parameters with clamping and fallbacks', () => {
    const original = {
      numQubits: 2048,
      pEve: 0.35,
      channelError: 0.025,
      checkFraction: 0.3,
      eveStrategy: 'fixed-Z' as const,
      seed: 123456,
    };
    const qs = encodeParamsToSearch(original);
    expect(decodeParamsFromSearch(qs, { ...original, seed: 0 })).toEqual(original);

    // Invalid/out-of-range values clamp or fall back safely.
    const clamped = decodeParamsFromSearch('?n=99999&pEve=-1&e=5&cf=0.99&strat=bad&seed=abc', original);
    expect(clamped.numQubits).toBe(4096);
    expect(clamped.pEve).toBe(0);
    expect(clamped.channelError).toBe(0.1);
    expect(clamped.checkFraction).toBe(0.5);
    expect(clamped.eveStrategy).toBe('fixed-Z');
    expect(clamped.seed).toBe(123456);
  });

  it('computes accurate sweep points for QBER, key rate, and detection probability', () => {
    const qPt = runQberSweepPoint(0.5, 50, 1024, 'intercept-resend-random', 2026);
    expect(qPt.pEvePct).toBe(50);
    expect(qPt.theoryQber).toBe(0.125);
    expect(qPt.trials).toBe(50);
    // SE over 50 * ~128 check bits (~6400) is sqrt(0.125*0.875/6400) ~= 0.0041.
    // Tolerance 0.025 is ~6 * SE.
    expect(Math.abs(qPt.meanQber - 0.125)).toBeLessThanOrEqual(0.025);
    expect(qPt.stdDevQber).toBeGreaterThan(0);

    const curve = buildAsymptoticRateCurve(0.15, 0.0025);
    expect(curve[0]?.asymptoticRate).toBe(1);
    expect(curve[curve.length - 1]?.asymptoticRate).toBe(0);

    const rPt = runKeyRateSweepPoint(0.02, 5, 4096, 2026);
    expect(rPt.measuredRate).toBeGreaterThan(0);
    expect(rPt.measuredRate).toBeLessThanOrEqual(rPt.asymptoticRate);

    const dPt = runDetectionSweepPoint(10, 300, 2026);
    const expectedDet = 1 - Math.pow(0.75, 10); // ~0.9437
    // Binomial SE = sqrt(p*(1-p)/300) ~= 0.0133; tolerance 0.06 is ~4.5 * SE.
    expect(dPt.theoreticalDetection).toBeCloseTo(expectedDet, 12);
    expect(Math.abs(dPt.measuredDetection - expectedDet)).toBeLessThanOrEqual(0.06);
  });

  it('serializes session and sweep data to valid JSON and CSV', () => {
    const full = runFullSession({ numQubits: 64, pEve: 0.25, channelError: 0.01 }, 42);
    const parsedSession = JSON.parse(sessionToJson(full));
    expect(parsedSession.seed).toBe(42);
    expect(parsedSession.rows.length).toBe(64);

    const sessionCsvLines = sessionToCsv(full).split('\n');
    expect(sessionCsvLines[0]).toBe(
      'index,aliceBit,aliceBasis,eveIntercepted,eveBasis,eveBit,bobBasis,bobBit,basisMatch,role,isError',
    );
    expect(sessionCsvLines.length).toBe(65);

    const sweep = {
      config: DEFAULT_SWEEP_CONFIG,
      qberSweep: [runQberSweepPoint(0, 2, 128, 'intercept-resend-random', 1)],
      keyRateCurve: buildAsymptoticRateCurve(0.15, 0.05),
      keyRateMeasured: [runKeyRateSweepPoint(0, 1, 512, 1)],
      detectionSweep: [runDetectionSweepPoint(4, 10, 1)],
      strategyComparison: [runStrategyComparisonPoint(1, 2, 128, 1)],
      elapsedMs: 12,
    };
    const parsedSweep = JSON.parse(sweepToJson(sweep));
    expect(parsedSweep.qberSweep.length).toBe(1);
    expect(parsedSweep.strategyComparison.length).toBe(1);
    const csv = sweepToCsv(sweep);
    expect(csv).toContain('# Chart 1: Mean QBER vs pEve');
    expect(csv).toContain('# Chart 2: Secret Key Rate vs QBER');
    expect(csv).toContain('# Chart 3: Detection Probability vs Check Bits k');
    expect(csv).toContain('# Chart 4: Eve Strategy Comparison (Random Z/X vs Fixed-Z)');
  });

  it('strategy comparison reveals fixed-Z asymmetry (Z~0%, X~50% at pEve=1)', () => {
    const pt = runStrategyComparisonPoint(1, 20, 1024, 2026);
    expect(pt.pEvePct).toBe(100);
    // Fixed-Z never disturbs Z-basis qubits when e = 0.
    expect(pt.fixedZZ).toBe(0);
    // X-basis under fixed-Z at pEve=1 has expected error 0.5 over ~5120 sifted X bits.
    // SE = sqrt(0.25 / 5120) ~= 0.007; tolerance 0.04 is > 5.7 * SE.
    expect(Math.abs(pt.fixedZX - 0.5)).toBeLessThanOrEqual(0.04);
    expect(Math.abs(pt.fixedZOverall - 0.25)).toBeLessThanOrEqual(0.03);
    expect(Math.abs(pt.randomOverall - 0.25)).toBeLessThanOrEqual(0.03);
    expect(Math.abs(pt.randomZ - pt.randomX)).toBeLessThanOrEqual(0.05);
  });
});
