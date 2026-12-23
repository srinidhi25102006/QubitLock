/**
 * Eve (eavesdropper) intercept-resend strategies.
 *
 * - "intercept-resend-random" (P0): picks a random basis Z or X, measures the
 *   qubit projectively, and resends the collapsed state.
 * - "fixed-Z" (P1): always measures in the Z basis and resends the collapsed
 *   state.
 */

import { measure, type Basis, type Bit, type QState } from './quantum';
import { randBasis, type Rng } from './rng';

export type EveStrategy = 'intercept-resend-random' | 'fixed-Z';

export interface EveResult {
  intercepted: boolean;
  basis: Basis | null;
  bit: Bit | null;
  /** Outgoing quantum state forwarded to Bob (collapsed if intercepted). */
  state: QState;
}

/**
 * Apply Eve's intercept-resend attack to a qubit in transit.
 *
 * With probability `pEve`, Eve intercepts the qubit, measures it in a basis
 * determined by `strategy`, and forwards the post-measurement collapsed state.
 */
export function intercept(
  state: QState,
  pEve: number,
  strategy: EveStrategy,
  rng: Rng,
): EveResult {
  if (!Number.isFinite(pEve) || pEve < 0 || pEve > 1) {
    throw new RangeError(`pEve must be in [0, 1], got ${pEve}`);
  }

  // Always draw from rng so the stream position for subsequent qubits stays aligned.
  const intercepted = rng() < pEve;
  if (!intercepted) {
    return {
      intercepted: false,
      basis: null,
      bit: null,
      state,
    };
  }

  const basis: Basis = strategy === 'fixed-Z' ? 0 : randBasis(rng);
  const { bit, collapsedState } = measure(state, basis, rng);
  return {
    intercepted: true,
    basis,
    bit,
    state: collapsedState,
  };
}
