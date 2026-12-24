import { describe, expect, it } from 'vitest';
import {
  bitsToUtf8,
  buildBlochSnapshot,
  describeQubitStep,
  explainSession,
  runOneTimePad,
  stateToBlochXZ,
  utf8ToBits,
} from '../src/lib/explainers';
import { runFullSession } from '../src/lib/protocol';
import { X0, X1, Z0, Z1 } from '../src/lib/quantum';

describe('Bloch X-Z circle mapping', () => {
  it('maps the four BB84 eigenstates to the cardinal points of the X-Z circle', () => {
    const pZ0 = stateToBlochXZ(Z0);
    const pZ1 = stateToBlochXZ(Z1);
    const pX0 = stateToBlochXZ(X0);
    const pX1 = stateToBlochXZ(X1);

    expect(pZ0.x).toBeCloseTo(0, 12);
    expect(pZ0.z).toBeCloseTo(1, 12);

    expect(pZ1.x).toBeCloseTo(0, 12);
    expect(pZ1.z).toBeCloseTo(-1, 12);

    expect(pX0.x).toBeCloseTo(1, 12);
    expect(pX0.z).toBeCloseTo(0, 12);

    expect(pX1.x).toBeCloseTo(-1, 12);
    expect(pX1.z).toBeCloseTo(0, 12);
  });

  it('flags state disturbance when Eve measures in the wrong basis', () => {
    const disturbed = buildBlochSnapshot({
      aliceBit: 0,
      aliceBasis: 0, // |0>
      eveIntercepted: true,
      eveBasis: 1, // X basis -> collapses to |+> or |->
      eveBit: 0,
      bobBasis: 0,
      bobBit: 1,
      basisMatch: true,
    });

    expect(disturbed.beforeEveLabel).toBe('|0⟩');
    expect(disturbed.afterEveLabel).toBe('|+⟩');
    expect(disturbed.eveChangedState).toBe(true);
    expect(disturbed.bobAxis).toBe(0);
    expect(disturbed.bobOutcomeLabel).toBe('|1⟩');
  });

  it('produces Alice -> Eve -> Bob -> Sift log entries for a qubit', () => {
    const log = describeQubitStep(
      {
        aliceBit: 1,
        aliceBasis: 1,
        eveIntercepted: true,
        eveBasis: 0,
        eveBit: 0,
        bobBasis: 1,
        bobBit: 0,
        basisMatch: true,
      },
      7,
      'CHECK',
    );
    expect(log.map((e) => e.stage)).toEqual(['Alice', 'Eve', 'Bob', 'Sift']);
    expect(log[1]?.badge).toContain('WRONG');
    expect(log[3]?.badge).toBe('CHECK');
  });
});

describe('Why was Eve caught? explainer', () => {
  it('explains full attack abort with detection probability and counts', () => {
    const full = runFullSession({ numQubits: 1024, pEve: 1, channelError: 0 }, 2026);
    expect(full.status).toBe('ABORT');
    const exp = explainSession(full);

    expect(exp.headline).toContain('Eve was caught');
    expect(exp.verdictTone).toBe('orange');
    expect(exp.metrics.eveInterceptedSifted).toBe(exp.metrics.siftedTotal);
    expect(exp.metrics.detectProbAnyError).toBeGreaterThan(0.99);
    expect(exp.points.length).toBeGreaterThanOrEqual(4);
  });

  it('highlights fixed-Z basis asymmetry signature', () => {
    const full = runFullSession(
      { numQubits: 2048, pEve: 1, channelError: 0, eveStrategy: 'fixed-Z' },
      5555,
    );
    const exp = explainSession(full);
    expect(exp.metrics.zQber).toBe(0);
    expect(exp.metrics.xQber).toBeGreaterThan(0.3);
    expect(exp.points.some((p) => p.includes('Fixed-Z attack signature'))).toBe(true);
  });

  it('explains clean accepted session with no Eve', () => {
    const full = runFullSession({ numQubits: 2048, pEve: 0, channelError: 0 }, 111);
    const exp = explainSession(full);
    expect(exp.headline).toContain('No eavesdropper');
    expect(exp.verdictTone).toBe('teal');
  });
});

describe('One-Time-Pad demo', () => {
  it('round-trips UTF-8 text accurately through bit encoding', () => {
    const text = 'Hello BB84! Qubit=🔒';
    const bits = utf8ToBits(text);
    expect(bits.length % 8).toBe(0);
    expect(bitsToUtf8(bits)).toBe(text);
  });

  it('encrypts with Alice final key and decrypts with Bob final key', () => {
    const full = runFullSession({ numQubits: 4096, pEve: 0, channelError: 0.01 }, 2026);
    expect(full.status).toBe('KEY_ESTABLISHED');

    const msg = 'Meet at 22:00 UTC';
    const otp = runOneTimePad(msg, full.aliceFinalKey, full.bobFinalKey);
    expect(otp.ok).toBe(true);
    expect(otp.bitsConsumed).toBe(msg.length * 8);
    expect(otp.keyBitsAvailable).toBe(full.finalKeyLength);
    expect(otp.keyBitsRemaining).toBe(full.finalKeyLength - msg.length * 8);
    expect(otp.decryptedText).toBe(msg);
    expect(otp.roundTripMatch).toBe(true);
    expect(otp.ciphertextHex.length).toBe(msg.length * 2);
  });

  it('rejects empty key (ABORT) and message longer than available key', () => {
    const aborted = runOneTimePad('hi', [], []);
    expect(aborted.ok).toBe(false);
    expect(aborted.reason).toContain('No usable secret key');

    const tinyKey = [1, 0, 1, 0, 1, 0, 1, 0] as const; // 8 bits = 1 ASCII byte
    const tooLong = runOneTimePad('ab', tinyKey, tinyKey);
    expect(tooLong.ok).toBe(false);
    expect(tooLong.bitsConsumed).toBe(16);
    expect(tooLong.reason).toContain('16 bits');
  });
});
