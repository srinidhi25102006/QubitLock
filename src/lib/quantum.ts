/**
 * Real-amplitude single-qubit quantum model for BB84.
 *
 * Conventions:
 * - Basis: 0 = Z (rectilinear: |0>, |1>), 1 = X (diagonal: |+>, |->)
 * - Bit:   0 | 1
 * - State: QState = [a, b], real amplitudes normalized to a^2 + b^2 = 1.
 */

import type { Rng } from './rng';

/** Classical bit value. */
export type Bit = 0 | 1;

/** BB84 basis: 0 = Z (rectilinear), 1 = X (diagonal). */
export type Basis = 0 | 1;

/** Real-amplitude qubit state vector [a, b]. */
export type QState = readonly [number, number];

/** Outcome of a projective measurement in a BB84 basis. */
export interface MeasurementResult {
  bit: Bit;
  collapsedState: QState;
}

const INV_SQRT2 = 1 / Math.SQRT2;

/** Basis eigenstate vectors. */
export const Z0: QState = Object.freeze([1, 0]);
export const Z1: QState = Object.freeze([0, 1]);
export const X0: QState = Object.freeze([INV_SQRT2, INV_SQRT2]);
export const X1: QState = Object.freeze([INV_SQRT2, -INV_SQRT2]);

/**
 * Encode a classical bit in the chosen basis.
 * Returns the corresponding basis eigenstate vector:
 * - (bit=0, basis=0) -> Z0 = [1, 0]
 * - (bit=1, basis=0) -> Z1 = [0, 1]
 * - (bit=0, basis=1) -> X0 = [1/sqrt(2),  1/sqrt(2)]
 * - (bit=1, basis=1) -> X1 = [1/sqrt(2), -1/sqrt(2)]
 */
export function encode(bit: Bit, basis: Basis): QState {
  if (basis === 0) {
    return bit === 0 ? [1, 0] : [0, 1];
  }
  return bit === 0 ? [INV_SQRT2, INV_SQRT2] : [INV_SQRT2, -INV_SQRT2];
}

/** Real inner product <u|v>. */
export function innerProduct(u: QState, v: QState): number {
  return u[0] * v[0] + u[1] * v[1];
}

/**
 * Measure `state` projectively in `basis` using `rng`.
 *
 * Computes p0 = |<b0|psi>|^2 where b0 is the basis' first vector (Z0 for Z,
 * X0 for X), samples the outcome bit, and collapses the state to the basis
 * vector corresponding to the outcome.
 */
export function measure(state: QState, basis: Basis, rng: Rng): MeasurementResult {
  const b0 = encode(0, basis);
  const amplitude0 = innerProduct(b0, state);
  // Clamp to [0, 1] to guard against floating-point overshoot (e.g. 1 + 2e-16).
  const p0 = Math.min(1, Math.max(0, amplitude0 * amplitude0));
  const bit: Bit = rng() < p0 ? 0 : 1;
  const collapsedState = encode(bit, basis);
  return { bit, collapsedState };
}

/** Flip a classical bit. */
export function flipBit(bit: Bit): Bit {
  return bit === 0 ? 1 : 0;
}
