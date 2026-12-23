import { describe, expect, it } from 'vitest';
import { X0, X1, Z0, Z1, encode, innerProduct, measure } from '../src/lib/quantum';
import { mulberry32 } from '../src/lib/rng';

describe('quantum model', () => {
  it('encodes basis eigenstates with unit norm and proper orthogonality', () => {
    expect(encode(0, 0)).toEqual(Z0);
    expect(encode(1, 0)).toEqual(Z1);
    expect(encode(0, 1)).toEqual(X0);
    expect(encode(1, 1)).toEqual(X1);

    for (const basis of [0, 1] as const) {
      const b0 = encode(0, basis);
      const b1 = encode(1, basis);
      expect(innerProduct(b0, b0)).toBeCloseTo(1, 12);
      expect(innerProduct(b1, b1)).toBeCloseTo(1, 12);
      expect(innerProduct(b0, b1)).toBeCloseTo(0, 12);
    }
  });

  it('measuring Z0 in Z gives 0 always and collapses to Z0', () => {
    const rng = mulberry32(101);
    for (let i = 0; i < 1000; i++) {
      const { bit, collapsedState } = measure(Z0, 0, rng);
      expect(bit).toBe(0);
      expect(collapsedState).toEqual(Z0);
    }
  });

  it('measuring Z1 in Z gives 1 always and collapses to Z1', () => {
    const rng = mulberry32(102);
    for (let i = 0; i < 1000; i++) {
      const { bit, collapsedState } = measure(Z1, 0, rng);
      expect(bit).toBe(1);
      expect(collapsedState).toEqual(Z1);
    }
  });

  it('measuring Z0 in X gives ~50/50 over 10,000 samples', () => {
    const rng = mulberry32(2026);
    const samples = 10_000;
    let zeros = 0;

    for (let i = 0; i < samples; i++) {
      const { bit, collapsedState } = measure(Z0, 1, rng);
      if (bit === 0) {
        zeros++;
        expect(collapsedState[0]).toBeCloseTo(X0[0], 12);
        expect(collapsedState[1]).toBeCloseTo(X0[1], 12);
      } else {
        expect(collapsedState[0]).toBeCloseTo(X1[0], 12);
        expect(collapsedState[1]).toBeCloseTo(X1[1], 12);
      }
    }

    const fractionZeros = zeros / samples;
    // Binomial(n=10000, p=0.5): sigma = sqrt(0.5 * 0.5 / 10000) = 0.005.
    // Tolerance 0.02 = 4 * sigma (P(|Z| <= 4) > 0.99993).
    expect(Math.abs(fractionZeros - 0.5)).toBeLessThanOrEqual(0.02);
  });

  it('measuring X1 in X gives 1 always and collapses to X1', () => {
    const rng = mulberry32(303);
    for (let i = 0; i < 1000; i++) {
      const { bit, collapsedState } = measure(X1, 1, rng);
      expect(bit).toBe(1);
      expect(collapsedState[0]).toBeCloseTo(X1[0], 12);
      expect(collapsedState[1]).toBeCloseTo(X1[1], 12);
    }
  });

  it('measuring X0 in X gives 0 always and collapses to X0', () => {
    const rng = mulberry32(304);
    for (let i = 0; i < 1000; i++) {
      const { bit, collapsedState } = measure(X0, 1, rng);
      expect(bit).toBe(0);
      expect(collapsedState[0]).toBeCloseTo(X0[0], 12);
      expect(collapsedState[1]).toBeCloseTo(X0[1], 12);
    }
  });

  it('collapse is real: repeat measurement in same basis yields identical outcome', () => {
    const rng = mulberry32(404);
    for (let i = 0; i < 500; i++) {
      const first = measure(Z0, 1, rng);
      const second = measure(first.collapsedState, 1, rng);
      expect(second.bit).toBe(first.bit);
      expect(second.collapsedState[0]).toBeCloseTo(first.collapsedState[0], 12);
      expect(second.collapsedState[1]).toBeCloseTo(first.collapsedState[1], 12);
    }
  });
});
