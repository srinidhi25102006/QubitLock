import { describe, expect, it, vi } from 'vitest';
import { runSession } from '../src/lib/protocol';
import { decideVerdict, theoreticalQber } from '../src/lib/qber';

/** Compute mean estimated QBER across `runs` independent seeded sessions. */
function meanQberOverRuns(
  params: {
    numQubits: number;
    pEve: number;
    channelError: number;
    checkFraction?: number;
    eveStrategy?: 'intercept-resend-random' | 'fixed-Z';
  },
  runs: number,
  baseSeed: number,
): number {
  let sum = 0;
  for (let i = 0; i < runs; i++) {
    const res = runSession(params, baseSeed + i * 7919);
    sum += res.qberEstimate;
  }
  return sum / runs;
}

describe('BB84 protocol core', () => {
  it('produces zero QBER and identical sifted keys when no Eve and e=0', () => {
    const result = runSession(
      { numQubits: 4096, pEve: 0, channelError: 0 },
      12345,
    );

    expect(result.qberEstimate).toBe(0);
    expect(result.checkErrors).toBe(0);
    expect(result.verdict).toBe('ACCEPT');
    expect(result.aliceKey).toEqual(result.bobKey);

    // Every single sifted index (both check and remaining key) must match exactly.
    for (const idx of result.siftedIndices) {
      const row = result.rows[idx]!;
      expect(row.basisMatch).toBe(true);
      expect(row.eveIntercepted).toBe(false);
      expect(row.aliceBit).toBe(row.bobBit);
    }
  });

  it('sifted length is ~N/2 for N=4096 within 3 sigma', () => {
    const N = 4096;
    const result = runSession({ numQubits: N, pEve: 0, channelError: 0 }, 999);

    // Binomial(N=4096, p=0.5): mean = 2048, sigma = sqrt(4096 * 0.5 * 0.5) = 32.
    // 3 * sigma = 96, covering ~99.73% of random draws.
    const expectedMean = N / 2;
    const threeSigma = 3 * Math.sqrt(N * 0.25);
    expect(Math.abs(result.siftedIndices.length - expectedMean)).toBeLessThanOrEqual(
      threeSigma,
    );
  });

  it('pEve=1, e=0: mean QBER over 200 runs (N=2048) within 0.01 of 0.25', () => {
    const mean = meanQberOverRuns(
      { numQubits: 2048, pEve: 1, channelError: 0 },
      200,
      10_000,
    );

    // Per run: E[sifted] = 1024, E[check] = 256 (checkFraction = 0.25).
    // Over 200 runs (~51,200 check bits): SE = sqrt(0.25 * 0.75 / 51200) ~= 0.00191.
    // Tolerance 0.01 is ~5.2 * SE, tight yet virtually immune to false failures.
    expect(Math.abs(mean - 0.25)).toBeLessThanOrEqual(0.01);
  });

  it('pEve=0.5, e=0: mean QBER over 200 runs (N=2048) within 0.01 of 0.125', () => {
    const mean = meanQberOverRuns(
      { numQubits: 2048, pEve: 0.5, channelError: 0 },
      200,
      20_000,
    );

    // Over 200 runs (~51,200 check bits): SE = sqrt(0.125 * 0.875 / 51200) ~= 0.00146.
    // Tolerance 0.01 is ~6.8 * SE.
    expect(Math.abs(mean - 0.125)).toBeLessThanOrEqual(0.01);
  });

  it('e=0.03, no Eve: mean QBER over 200 runs (N=2048) within 0.005 of 0.03', () => {
    const mean = meanQberOverRuns(
      { numQubits: 2048, pEve: 0, channelError: 0.03 },
      200,
      30_000,
    );

    // Over 200 runs (~51,200 check bits): SE = sqrt(0.03 * 0.97 / 51200) ~= 0.000754.
    // Tolerance 0.005 is ~6.6 * SE.
    expect(Math.abs(mean - 0.03)).toBeLessThanOrEqual(0.005);
  });

  it('combined Q = e + 0.25*pEve*(1-2e) holds for 3 parameter pairs', () => {
    const pairs = [
      { pEve: 0.4, channelError: 0.02 }, // Q = 0.02 + 0.1 * 0.96 = 0.116
      { pEve: 0.8, channelError: 0.05 }, // Q = 0.05 + 0.2 * 0.90 = 0.23
      { pEve: 1.0, channelError: 0.1 },  // Q = 0.10 + 0.25 * 0.80 = 0.30
    ];

    for (let idx = 0; idx < pairs.length; idx++) {
      const { pEve, channelError } = pairs[idx]!;
      const expected = theoreticalQber(pEve, channelError);
      const mean = meanQberOverRuns(
        { numQubits: 2048, pEve, channelError },
        300,
        40_000 + idx * 100_000,
      );

      // Over 300 runs (~76,800 check bits), worst-case SE (at Q=0.30) is
      // sqrt(0.30 * 0.70 / 76800) ~= 0.00165. Tolerance 0.01 is > 6 * SE.
      expect(Math.abs(mean - expected)).toBeLessThanOrEqual(0.01);
    }
  });

  it('same seed produces deeply equal SessionResult; different seed differs', () => {
    const params = {
      numQubits: 512,
      pEve: 0.5,
      channelError: 0.04,
      checkFraction: 0.25,
    };
    const r1 = runSession(params, 424242);
    const r2 = runSession(params, 424242);
    const r3 = runSession(params, 424243);

    expect(r1).toEqual(r2);
    expect(r1.rows).not.toEqual(r3.rows);
  });

  it('check bits are completely absent from the remaining key', () => {
    const result = runSession(
      { numQubits: 2048, pEve: 0.3, channelError: 0.02, checkFraction: 0.25 },
      7777,
    );

    const checkSet = new Set(result.checkIndices);
    const keySet = new Set(result.keyIndices);

    // No duplicates within either set.
    expect(checkSet.size).toBe(result.checkIndices.length);
    expect(keySet.size).toBe(result.keyIndices.length);

    // Check bits and remaining key indices are strictly disjoint.
    for (const idx of result.checkIndices) {
      expect(keySet.has(idx)).toBe(false);
    }

    // Union of check and key indices equals siftedIndices exactly.
    const union = [...result.checkIndices, ...result.keyIndices].sort((a, b) => a - b);
    expect(union).toEqual(result.siftedIndices);

    // Check fraction size matches rounded count.
    expect(result.checkIndices.length).toBe(
      Math.round(result.siftedIndices.length * 0.25),
    );

    // Extracted key arrays match keyIndices length and corresponding row bits.
    expect(result.aliceKey.length).toBe(result.keyIndices.length);
    expect(result.bobKey.length).toBe(result.keyIndices.length);
    for (let i = 0; i < result.keyIndices.length; i++) {
      const row = result.rows[result.keyIndices[i]!]!;
      expect(result.aliceKey[i]).toBe(row.aliceBit);
      expect(result.bobKey[i]).toBe(row.bobBit);
    }
  });

  it('verdict strictly applies ABORT if qberEstimate > 0.11 else ACCEPT', () => {
    expect(decideVerdict(0)).toBe('ACCEPT');
    expect(decideVerdict(0.11)).toBe('ACCEPT');
    expect(decideVerdict(0.110001)).toBe('ABORT');
    expect(decideVerdict(0.25)).toBe('ABORT');
    expect(decideVerdict(Number.NaN)).toBe('ABORT');

    const safe = runSession({ numQubits: 2048, pEve: 0, channelError: 0.01 }, 55);
    expect(safe.verdict).toBe('ACCEPT');

    const attacked = runSession({ numQubits: 2048, pEve: 1, channelError: 0 }, 55);
    expect(attacked.verdict).toBe('ABORT');
  });

  it('fixed-Z Eve (P1) leaves Z-basis bits undisturbed and causes ~50% error in X-basis', () => {
    const result = runSession(
      { numQubits: 8192, pEve: 1, channelError: 0, eveStrategy: 'fixed-Z' },
      8888,
    );

    let zTotal = 0;
    let zErrors = 0;
    let xTotal = 0;
    let xErrors = 0;

    for (const idx of result.siftedIndices) {
      const row = result.rows[idx]!;
      expect(row.eveBasis).toBe(0);
      if (row.aliceBasis === 0) {
        zTotal++;
        if (row.aliceBit !== row.bobBit) zErrors++;
      } else {
        xTotal++;
        if (row.aliceBit !== row.bobBit) xErrors++;
      }
    }

    expect(zTotal).toBeGreaterThan(1500);
    expect(zErrors).toBe(0);

    // X-basis sifted bits ~2048, p=0.5 -> SE = sqrt(0.25 / 2048) ~= 0.011.
    // Tolerance 0.05 is > 4.5 * SE.
    expect(Math.abs(xErrors / xTotal - 0.5)).toBeLessThanOrEqual(0.05);
  });

  it('never calls Math.random during protocol execution', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random must not be called in protocol logic');
    });
    try {
      const result = runSession(
        { numQubits: 512, pEve: 0.5, channelError: 0.05, eveStrategy: 'intercept-resend-random' },
        31415,
      );
      expect(result.rows.length).toBe(512);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
