import { useEffect, useMemo, useState } from 'react';
import {
  buildBlochSnapshot,
  describeQubitStep,
  explainSession,
  runOneTimePad,
  type QubitRole,
  type StepLogEntry,
} from '../lib/explainers';
import type { FullSessionResult } from '../lib/protocol';
import {
  SCENARIO_PRESETS,
  formatPercent,
  groupHex,
  type ScenarioPreset,
} from '../lib/stats';
import { BasisReconciliation } from './BasisReconciliation';
import { BlochCircle } from './BlochCircle';

interface ExplainersViewProps {
  result: FullSessionResult;
  activePresetId: string | null;
  onApplyPreset: (preset: ScenarioPreset) => void;
}

const SPEED_OPTIONS = [
  { label: '0.5×', ms: 1600 },
  { label: '1×', ms: 900 },
  { label: '2×', ms: 450 },
  { label: '4×', ms: 200 },
] as const;

const TONE_CLASSES: Record<StepLogEntry['tone'], string> = {
  sky: 'border-sky-400/50 bg-sky-500/10 text-sky-100',
  violet: 'border-violet-400/50 bg-violet-500/15 text-violet-100',
  amber: 'border-amber-400/50 bg-amber-500/10 text-amber-100',
  teal: 'border-teal-400/50 bg-teal-500/10 text-teal-100',
  orange: 'border-orange-400/60 bg-orange-500/15 text-orange-100',
  slate: 'border-slate-700 bg-slate-950/70 text-slate-300',
};

export function ExplainersView({
  result,
  activePresetId,
  onApplyPreset,
}: ExplainersViewProps) {
  const { session } = result;
  const maxIndex = Math.max(0, session.rows.length - 1);

  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState<number>(900);
  const [otpMessage, setOtpMessage] = useState('Hello Bob! QKD works.');

  useEffect(() => {
    setStepIndex(0);
    setPlaying(false);
  }, [session.seed, session.params.numQubits, session.params.pEve, session.params.channelError, session.params.eveStrategy]);

  useEffect(() => {
    if (!playing) return;
    if (stepIndex >= maxIndex) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStepIndex((idx) => Math.min(maxIndex, idx + 1));
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [playing, stepIndex, maxIndex, speedMs]);

  const roleSets = useMemo(() => {
    return {
      check: new Set(session.checkIndices),
      key: new Set(session.keyIndices),
    };
  }, [session.checkIndices, session.keyIndices]);

  const currentIdx = Math.min(stepIndex, maxIndex);
  const currentRow = session.rows[currentIdx];
  const currentRole: QubitRole = roleSets.check.has(currentIdx)
    ? 'CHECK'
    : roleSets.key.has(currentIdx)
      ? 'KEY'
      : 'DROP';

  const bloch = useMemo(
    () => (currentRow ? buildBlochSnapshot(currentRow) : null),
    [currentRow],
  );
  const stepLog = useMemo(
    () => (currentRow ? describeQubitStep(currentRow, currentIdx, currentRole) : []),
    [currentRow, currentIdx, currentRole],
  );
  const explanation = useMemo(() => explainSession(result), [result]);

  const otpDisabled = result.status !== 'KEY_ESTABLISHED' || result.finalKeyLength === 0;
  const otpResult = useMemo(
    () =>
      runOneTimePad(otpMessage, result.aliceFinalKey, result.bobFinalKey),
    [otpMessage, result.aliceFinalKey, result.bobFinalKey],
  );

  const jumpToNext = (predicate: (i: number) => boolean) => {
    setPlaying(false);
    for (let i = currentIdx + 1; i < session.rows.length; i++) {
      if (predicate(i)) {
        setStepIndex(i);
        return;
      }
    }
    for (let i = 0; i <= currentIdx; i++) {
      if (predicate(i)) {
        setStepIndex(i);
        return;
      }
    }
  };

  const otpPct =
    otpResult.keyBitsAvailable > 0
      ? Math.min(100, (otpResult.bitsConsumed / otpResult.keyBitsAvailable) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Quick scenario switcher for smooth demos */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Demo Scenario
        </span>
        <div className="flex flex-wrap gap-1.5">
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                activePresetId === preset.id
                  ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                  : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Top row: Step Mode + Bloch Circle */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Step Mode &amp; Bloch X–Z Circle
            </h2>
            <p className="text-xs text-slate-400">
              Step through Alice → Eve → Bob qubit by qubit and inspect state collapse on the X–Z
              great circle.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStepIndex(0);
              }}
              className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 hover:bg-slate-700"
            >
              Reset
            </button>
            <button
              type="button"
              disabled={currentIdx <= 0}
              onClick={() => {
                setPlaying(false);
                setStepIndex((i) => Math.max(0, i - 1));
              }}
              className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className={`rounded border px-3 py-1 font-semibold transition-colors ${
                playing
                  ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                  : 'border-sky-400/70 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
              }`}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              disabled={currentIdx >= maxIndex}
              onClick={() => {
                setPlaying(false);
                setStepIndex((i) => Math.min(maxIndex, i + 1));
              }}
              className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-700"
            >
              Next
            </button>

            <div className="flex items-center gap-1 ml-1 pl-2 border-l border-slate-700">
              <span className="text-[11px] text-slate-400">Speed:</span>
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setSpeedMs(opt.ms)}
                  className={`rounded border px-2 py-0.5 text-[11px] font-mono ${
                    speedMs === opt.ms
                      ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scrubber + quick jump buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-xs text-slate-300 min-w-[110px]">
            Qubit #{currentIdx} / {maxIndex}
          </span>
          <input
            type="range"
            min={0}
            max={maxIndex}
            value={currentIdx}
            onChange={(e) => {
              setPlaying(false);
              setStepIndex(Number(e.target.value));
            }}
            aria-label="Step qubit index"
            className="flex-1 min-w-[180px] accent-sky-400"
          />
          <button
            type="button"
            onClick={() => jumpToNext((i) => session.rows[i]!.eveIntercepted)}
            className="rounded border border-violet-400/50 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-100 hover:bg-violet-500/25"
          >
            Next Eve
          </button>
          <button
            type="button"
            onClick={() =>
              jumpToNext(
                (i) =>
                  session.rows[i]!.basisMatch &&
                  session.rows[i]!.aliceBit !== session.rows[i]!.bobBit,
              )
            }
            className="rounded border border-orange-400/60 bg-orange-500/15 px-2.5 py-1 text-[11px] font-medium text-orange-100 hover:bg-orange-500/25"
          >
            Next Error
          </button>
        </div>

        {/* Bloch circle + Message Log side by side */}
        {currentRow && bloch && (
          <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5 items-start">
            <BlochCircle
              snapshot={bloch}
              eveIntercepted={currentRow.eveIntercepted}
              isError={currentRow.basisMatch && currentRow.aliceBit !== currentRow.bobBit}
            />

            <div className="flex flex-col gap-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Per-Qubit Message Log (Alice → Eve → Bob → Sift)
              </div>
              {stepLog.map((entry) => (
                <div
                  key={entry.stage}
                  className={`rounded-lg border px-3.5 py-2.5 flex flex-col gap-1 ${TONE_CLASSES[entry.tone]}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider">
                      {entry.stage}
                    </span>
                    <span className="rounded border border-current/40 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                      {entry.badge}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed opacity-95">{entry.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Basis-reconciliation animation */}
      <BasisReconciliation session={session} />

      {/* Bottom row: Why was Eve caught? + One-Time-Pad Demo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Why was Eve caught? */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-3">
          <div
            className={`rounded-lg border px-3.5 py-3 ${
              explanation.verdictTone === 'orange'
                ? 'border-orange-400/60 bg-orange-500/15 text-orange-100'
                : explanation.verdictTone === 'amber'
                  ? 'border-amber-400/60 bg-amber-500/15 text-amber-100'
                  : 'border-teal-400/60 bg-teal-500/15 text-teal-100'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider opacity-85">
              Why was Eve caught?
            </div>
            <h3 className="mt-0.5 text-base font-bold">{explanation.headline}</h3>
            <p className="mt-1 text-xs leading-relaxed opacity-95">{explanation.summary}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono text-[11px]">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div className="font-sans text-[10px] text-slate-400">Qest / Qtheory</div>
              <div className="text-slate-100 font-semibold mt-0.5">
                {formatPercent(explanation.metrics.qberEstimate, 1)} /{' '}
                {formatPercent(explanation.metrics.qberTheory, 1)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div className="font-sans text-[10px] text-slate-400">Check errors</div>
              <div className="text-slate-100 font-semibold mt-0.5">
                {explanation.metrics.checkErrors} / {explanation.metrics.checkCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div className="font-sans text-[10px] text-slate-400">Z-basis QBER</div>
              <div className="text-sky-300 font-semibold mt-0.5">
                {formatPercent(explanation.metrics.zQber, 1)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div className="font-sans text-[10px] text-slate-400">X-basis QBER</div>
              <div className="text-violet-300 font-semibold mt-0.5">
                {formatPercent(explanation.metrics.xQber, 1)}
              </div>
            </div>
          </div>

          <ul className="space-y-2 text-xs leading-relaxed text-slate-300 list-disc pl-5">
            {explanation.points.map((pt, idx) => (
              <li key={idx}>{pt}</li>
            ))}
          </ul>
        </section>

        {/* One-Time-Pad Demo */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                One-Time-Pad (OTP) Message Demo
              </h3>
              <p className="text-xs text-slate-400">
                Alice encrypts a UTF-8 message via XOR with her final key; Bob decrypts with his
                matching key.
              </p>
            </div>
            <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[11px] text-teal-300 whitespace-nowrap">
              {result.finalKeyLength} bits available
            </span>
          </div>

          {otpDisabled ? (
            <div className="rounded-lg border border-orange-400/50 bg-orange-500/10 p-4 text-xs text-orange-100">
              <div className="font-semibold">OTP disabled — no secret key available.</div>
              <p className="mt-1 opacity-90">
                Current session status: <span className="font-mono">{result.status}</span>. Select
                &ldquo;Ideal&rdquo; or &ldquo;Noisy fiber (e=2%)&rdquo; (or increase N) to establish
                a usable key before encrypting.
              </p>
            </div>
          ) : (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-slate-200">Plaintext message</span>
                <input
                  type="text"
                  value={otpMessage}
                  onChange={(e) => setOtpMessage(e.target.value)}
                  placeholder="Type a secret message..."
                  className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-400 focus:outline-none"
                />
              </label>

              {/* Key bits consumed meter */}
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[11px] font-mono text-slate-300">
                  <span>
                    Bits consumed: <strong>{otpResult.bitsConsumed}</strong> /{' '}
                    {otpResult.keyBitsAvailable}
                  </span>
                  <span className={otpResult.ok ? 'text-teal-300' : 'text-orange-300'}>
                    {otpResult.ok
                      ? `${otpResult.keyBitsRemaining} unused`
                      : 'Exceeds key length'}
                  </span>
                </div>
                <div className="h-2 rounded bg-slate-950 border border-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      otpResult.ok ? 'bg-teal-400' : 'bg-orange-500'
                    }`}
                    style={{ width: `${otpPct}%` }}
                  />
                </div>
              </div>

              {!otpResult.ok ? (
                <div className="rounded-lg border border-orange-400/50 bg-orange-500/10 p-3 text-xs text-orange-100">
                  {otpResult.reason}
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div>
                    <div className="text-[11px] text-slate-400 mb-1">
                      Ciphertext (message ⊕ Alice&apos;s key, hex)
                    </div>
                    <div className="max-h-20 overflow-y-auto break-all rounded-md border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] text-amber-200">
                      {otpResult.ciphertextHex ? groupHex(otpResult.ciphertextHex) : '(empty)'}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                      <span>Bob decrypted (ciphertext ⊕ Bob&apos;s key)</span>
                      <span className="font-mono text-teal-300">
                        {otpResult.roundTripMatch ? 'exact match' : 'MISMATCH'}
                      </span>
                    </div>
                    <div className="rounded-md border border-teal-500/40 bg-slate-950 p-2 text-xs text-teal-100 min-h-[34px]">
                      {otpResult.decryptedText || (
                        <span className="text-slate-500 italic">(empty)</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <p className="text-[10px] text-slate-500 mt-auto">
                Each key bit may be used only once for information-theoretic secrecy.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
