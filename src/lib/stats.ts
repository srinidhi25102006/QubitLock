/**
 * Pure formatting, preset, and statistical helpers for BB84 QKD Lab.
 * No React or DOM dependencies.
 */

import type { EveStrategy } from './eve';
import type { Bit } from './quantum';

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
