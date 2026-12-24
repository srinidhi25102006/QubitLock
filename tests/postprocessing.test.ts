import { describe, expect, it, vi } from 'vitest';
import { initialBlockSize, runCascade } from '../src/lib/cascade';
import {
  DEFAULT_EPSILON,
  KEY_UNUSABLE_STATUS,
  asymptoticKeyRate,
  binaryEntropy,
  computeFinalKeyLength,
} from '../src/lib/keyrate';
import { amplifyPrivacy, toeplitzHash, toeplitzSeedLength } from '../src/lib/privacy';
import { runFullSession, runSession } from '../src/lib/protocol';
import type { Bit } from '../src/lib/quantum';
import { mulberry32, randBit } from '../src/lib/rng';

describe('keyrate and entropy helpers', () => {
  it('computes binary entropy h(0)=0, h(1)=0, h(0.5)=1', () => {
    expect(binaryEntropy(0)).toBe(0);
    expect(binaryEntropy(1)).toBe(0);
    expect(binaryEntropy(0.5)).toBe(1);
    expect(binaryEntropy(0.25)).toBeCloseTo(0.8112781244591328, 12);
  });

  it('computes asymptotic key rate r(Q) with r(0.11) within 0.005 of 0', () => {
    expect(asymptoticKeyRate(0)).toBe(1);
    // Exact Shor-Preskill limit is Q ~= 0.110028; at Q = 0.11, r(0.11) ~= 0.000168.
    expect(Math.abs(asymptoticKeyRate(0.11))).toBeLessThanOrEqual(0.005);
    expect(asymptoticKeyRate(0.115)).toBe(0);
    expect(asymptoticKeyRate(0.5)).toBe(0);
    expect(asymptoticKeyRate(0.8)).toBe(0);
  });

  it('clamps Qup at 0.5 inside final key length so high noise never inflates l', () => {
    const res = computeFinalKeyLength({
      keyLength: 1000,
      qberEstimate: 0.6,
      checkBitCount: 100,
      leakEC: 200,
    });
    expect(res.effectiveQup).toBe(0.5);
    expect(res.usable).toBe(false);
    expect(res.finalLength).toBe(0);
    expect(res.status).toBe(KEY_UNUSABLE_STATUS);
  });
});

describe('Cascade error correction', () => {
  it('computes initial block size k1 = max(4, ceil(0.73 / Qest))', () => {
    expect(initialBlockSize(0)).toBe(0);
    expect(initialBlockSize(0.25)).toBe(4);
    expect(initialBlockSize(0.15)).toBe(5);
    expect(initialBlockSize(0.08)).toBe(10);
    expect(initialBlockSize(0.05)).toBe(15);
    expect(initialBlockSize(0.03)).toBe(25);
    expect(initialBlockSize(0.01)).toBe(73);
  });

  it('corrects all errors for Q in {0.01, 0.03, 0.05, 0.08} over 100 runs (N=4096)', () => {
    const qValues = [0.01, 0.03, 0.05, 0.08];

    for (let qi = 0; qi < qValues.length; qi++) {
      const q = qValues[qi]!;
      for (let run = 0; run < 100; run++) {
        const seed = 100_000 + qi * 10_000 + run * 97;
        const session = runSession(
          { numQubits: 4096, pEve: 0, channelError: q },
          seed,
        );
        const aliceBefore = session.aliceKey.slice();
        const bobBefore = session.bobKey.slice();
        const cascadeRng = mulberry32((seed ^ 0x9e3779b9) | 0);
        const result = runCascade(
          session.aliceKey,
          session.bobKey,
          session.qberEstimate,
          cascadeRng,
        );

        expect(result.confirmed).toBe(true);
        expect(result.correctedKey).toEqual(session.aliceKey);
        expect(result.leakEC).toBeGreaterThan(0);
        // Ensure pure behavior: input keys must not be mutated.
        expect(session.aliceKey).toEqual(aliceBefore);
        expect(session.bobKey).toEqual(bobBefore);
      }
    }
  }, 20_000);

  it('skips Cascade passes when Qest === 0 but still confirms and fixes unexpected errors', () => {
    const alice: Bit[] = [0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 1, 0];
    const clean = runCascade(alice, alice.slice(), 0, mulberry32(42));
    expect(clean.skipped).toBe(true);
    expect(clean.passesRun).toBe(0);
    expect(clean.confirmed).toBe(true);
    expect(clean.confirmationChecks).toBe(32);
    expect(clean.leakEC).toBe(32);
    expect(clean.correctedKey).toEqual(alice);

    // Flip 2 hidden bits while reporting Qest = 0: confirmation must catch & fix both.
    const dirtyBob = alice.slice();
    dirtyBob[3] = (dirtyBob[3]! ^ 1) as Bit;
    dirtyBob[11] = (dirtyBob[11]! ^ 1) as Bit;
    const fixed = runCascade(alice, dirtyBob, 0, mulberry32(43));
    expect(fixed.skipped).toBe(true);
    expect(fixed.confirmed).toBe(true);
    expect(fixed.confirmationMismatches).toBeGreaterThanOrEqual(1);
    expect(fixed.correctedKey).toEqual(alice);
    expect(fixed.leakEC).toBeGreaterThan(32);
  });
});

describe('Toeplitz privacy amplification', () => {
  it('hashes x using exact Toeplitz matrix structure T[i][j] = seed[i + (n - 1 - j)]', () => {
    const x: Bit[] = [1, 0, 1, 1]; // n = 4
    const l = 3;
    const seed: Bit[] = [1, 0, 1, 1, 0, 1]; // length = n + l - 1 = 6
    expect(toeplitzSeedLength(x.length, l)).toBe(6);

    // Row 0: [seed[3], seed[2], seed[1], seed[0]] = [1, 1, 0, 1] -> dot [1,0,1,1] = 1^0^0^1 = 0
    // Row 1: [seed[4], seed[3], seed[2], seed[1]] = [0, 1, 1, 0] -> dot [1,0,1,1] = 0^0^1^0 = 1
    // Row 2: [seed[5], seed[4], seed[3], seed[2]] = [1, 0, 1, 1] -> dot [1,0,1,1] = 1^0^1^1 = 1
    expect(toeplitzHash(x, seed, l)).toEqual([0, 1, 1]);
  });

  it('produces equal final keys whose length matches the finite-key formula', () => {
    const full = runFullSession(
      { numQubits: 4096, pEve: 0, channelError: 0.02 },
      202601,
    );

    expect(full.status).toBe('KEY_ESTABLISHED');
    expect(full.cascade).not.toBeNull();
    expect(full.privacy).not.toBeNull();
    expect(full.aliceFinalKey).toEqual(full.bobFinalKey);

    const n = full.session.aliceKey.length;
    const k = full.session.checkIndices.length;
    const qEst = full.session.qberEstimate;
    const leakEC = full.leakEC;
    const eps = DEFAULT_EPSILON;
    const qUp = qEst + Math.sqrt(Math.log(1 / eps) / (2 * k));
    const expectedLen = Math.floor(
      n * (1 - binaryEntropy(Math.min(0.5, qUp))) - leakEC - 2 * Math.log2(1 / eps),
    );

    expect(expectedLen).toBeGreaterThan(0);
    expect(full.finalKeyLength).toBe(expectedLen);
    expect(full.aliceFinalKey.length).toBe(expectedLen);
    expect(full.privacy!.seed.length).toBe(n + expectedLen - 1);
  });

  it('Q = 0.15 returns no key (or ABORT) and never a mismatched key', () => {
    for (let i = 0; i < 20; i++) {
      const full = runFullSession(
        { numQubits: 4096, pEve: 0, channelError: 0.15 },
        50_000 + i * 313,
      );

      expect(full.aliceFinalKey).toEqual(full.bobFinalKey);
      expect(full.finalKeyLength).toBe(0);
      expect(full.aliceFinalKey).toEqual([]);
      expect(['ABORT', KEY_UNUSABLE_STATUS]).toContain(full.status);
    }
  });

  it('reports "key too short / too noisy" when ACCEPTED but l <= 0', () => {
    const full = runFullSession(
      { numQubits: 128, pEve: 0, channelError: 0.02 },
      9001,
    );

    expect(full.session.verdict).toBe('ACCEPT');
    expect(full.status).toBe(KEY_UNUSABLE_STATUS);
    expect(full.finalKeyLength).toBe(0);
    expect(full.aliceFinalKey).toEqual([]);
    expect(full.bobFinalKey).toEqual([]);
  });

  it('PA output bias: mean bit over 200 random keys is within 0.02 of 0.5', () => {
    const rng = mulberry32(77777);
    const numKeys = 200;
    const inputLen = 128;
    const outputLen = 64;
    let ones = 0;
    const totalBits = numKeys * outputLen; // 12,800 output bits

    for (let k = 0; k < numKeys; k++) {
      const key = Array.from({ length: inputLen }, () => randBit(rng));
      const { aliceFinalKey } = amplifyPrivacy(key, key, outputLen, rng);
      for (let i = 0; i < outputLen; i++) {
        ones += aliceFinalKey[i]!;
      }
    }

    const meanBit = ones / totalBits;
    // Binomial(n=12800, p=0.5): sigma = sqrt(0.25 / 12800) ~= 0.00442.
    // Tolerance 0.02 is ~4.5 * sigma (P(|Z| <= 4.5) > 0.99999).
    expect(Math.abs(meanBit - 0.5)).toBeLessThanOrEqual(0.02);
  });

  it('full session is deterministic and never calls Math.random', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random must not be called in post-processing');
    });
    try {
      const params = { numQubits: 2048, pEve: 0, channelError: 0.02 };
      const r1 = runFullSession(params, 13579);
      const r2 = runFullSession(params, 13579);
      expect(r1).toEqual(r2);
      expect(r1.status).toBe('KEY_ESTABLISHED');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
