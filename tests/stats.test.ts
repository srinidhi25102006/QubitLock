import { describe, expect, it } from 'vitest';
import { SCENARIO_PRESETS, bitsToHex, formatPercent, groupHex, mean, stdDev } from '../src/lib/stats';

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
