import { useState } from 'react';
import type { FullSessionResult } from '../lib/protocol';
import { theoreticalQber } from '../lib/qber';
import { bitsToHex, formatPercent, groupHex } from '../lib/stats';

interface ResultsPanelProps {
  result: FullSessionResult;
}

export function ResultsPanel({ result }: ResultsPanelProps) {
  const [copied, setCopied] = useState(false);

  const { session, cascade, keyLength } = result;
  const nTotal = session.params.numQubits;
  const nSifted = session.siftedIndices.length;
  const kCheck = session.checkIndices.length;
  const nRaw = session.aliceKey.length;
  const nAfterEC = cascade ? cascade.correctedKey.length : 0;
  const nFinal = result.finalKeyLength;

  const qEst = session.qberEstimate;
  const qTheory = theoreticalQber(session.params.pEve, session.params.channelError);
  const threshold = session.params.qberThreshold;
  const gaugeMax = Math.max(0.3, Number.isFinite(qEst) ? Math.ceil(qEst * 10) / 10 + 0.05 : 0.3);
  const qberPct = Number.isFinite(qEst) ? Math.min(100, (qEst / gaugeMax) * 100) : 0;
  const thresholdPct = (threshold / gaugeMax) * 100;
  const theoryPct = Math.min(100, (qTheory / gaugeMax) * 100);

  const hexKey = groupHex(bitsToHex(result.aliceFinalKey));
  const keysMatch =
    result.aliceFinalKey.length === result.bobFinalKey.length &&
    result.aliceFinalKey.every((b, i) => b === result.bobFinalKey[i]);

  const handleCopy = async () => {
    if (!hexKey) return;
    try {
      await navigator.clipboard.writeText(bitsToHex(result.aliceFinalKey));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be blocked in restricted contexts; fail silently.
    }
  };

  const accepted = session.verdict === 'ACCEPT';

  const funnelSteps = [
    {
      label: 'Transmitted (N)',
      count: nTotal,
      detail: 'Alice prepared & sent',
      color: 'bg-slate-400',
    },
    {
      label: 'Sifted (basis match)',
      count: nSifted,
      detail: `${formatPercent(nTotal > 0 ? nSifted / nTotal : 0, 1)} of N`,
      color: 'bg-sky-400',
    },
    {
      label: 'After check (raw key)',
      count: nRaw,
      detail: `${kCheck} check bits revealed & dropped`,
      color: 'bg-amber-400',
    },
    {
      label: 'After error correction',
      count: nAfterEC,
      detail: cascade
        ? `leakEC = ${cascade.leakEC} bits (${cascade.errorsCorrected} fixed)`
        : 'Skipped (session aborted)',
      color: 'bg-violet-400',
    },
    {
      label: 'Final secret key (l)',
      count: nFinal,
      detail:
        result.status === 'KEY_ESTABLISHED'
          ? 'Toeplitz PA verified'
          : result.status,
      color: result.status === 'KEY_ESTABLISHED' ? 'bg-teal-400' : 'bg-orange-500',
    },
  ];

  return (
    <aside className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-5">
      {/* Verdict Banner */}
      <div
        role="status"
        aria-live="polite"
        className={`rounded-lg border p-3.5 ${
          accepted
            ? 'border-teal-400/60 bg-teal-500/15 text-teal-100'
            : 'border-orange-400/70 bg-orange-500/15 text-orange-100'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider opacity-85">
            Session Verdict
          </span>
          <span className="rounded border border-current/40 px-2 py-0.5 text-[10px] font-mono">
            QBER ≤ {formatPercent(threshold, 0)}
          </span>
        </div>
        <div className="mt-1 text-2xl font-bold tracking-tight">
          {accepted ? 'ACCEPT' : 'ABORT'}
        </div>
        <div className="mt-0.5 text-xs opacity-90">
          {result.status === 'KEY_ESTABLISHED'
            ? 'Secret key established and verified.'
            : result.status === 'ABORT'
              ? 'Eavesdropping or excess noise detected — key discarded.'
              : result.status}
        </div>
      </div>

      {/* QBER Threshold Gauge */}
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Estimated QBER
          </h3>
          <span
            className={`text-lg font-bold font-mono ${
              accepted ? 'text-teal-300' : 'text-orange-300'
            }`}
          >
            {formatPercent(qEst, 2)}
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Estimated QBER relative to threshold"
          aria-valuemin={0}
          aria-valuemax={Math.round(gaugeMax * 100)}
          aria-valuenow={Number.isFinite(qEst) ? Math.round(qEst * 1000) / 10 : 0}
          className="relative h-5 rounded-md bg-slate-950 border border-slate-800 overflow-visible"
        >
          {/* Filled bar */}
          <div
            className={`h-full rounded-l-md transition-all duration-150 ${
              accepted ? 'bg-teal-400/80' : 'bg-orange-500/85'
            }`}
            style={{ width: `${qberPct}%` }}
          />
          {/* Analytic theory marker */}
          <div
            className="absolute -top-1 -bottom-1 w-0.5 bg-sky-300/80"
            style={{ left: `${theoryPct}%` }}
            title={`Theoretical QBER: ${formatPercent(qTheory, 2)}`}
          />
          {/* 11% threshold line */}
          <div
            className="absolute -top-1.5 -bottom-1.5 w-0.5 bg-amber-300"
            style={{ left: `${thresholdPct}%` }}
            title={`Abort threshold: ${formatPercent(threshold, 0)}`}
          />
        </div>

        <div className="flex justify-between text-[10px] font-mono text-slate-500">
          <span>0%</span>
          <span className="text-amber-300">11% threshold</span>
          <span>{formatPercent(gaugeMax, 0)}</span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-950/60 border border-slate-800/80 rounded-lg p-2.5">
          <div>
            <div className="text-slate-500">Check errors</div>
            <div className="font-mono text-slate-200">
              {session.checkErrors} / {kCheck}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Expected (theory)</div>
            <div className="font-mono text-sky-300">{formatPercent(qTheory, 2)}</div>
          </div>
        </div>
      </div>

      {/* Key Funnel Graphic */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Key Funnel
          </h3>
          {cascade && (
            <span className="text-[11px] font-mono text-violet-300">
              leakEC: {cascade.leakEC} bits
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          {funnelSteps.map((step) => {
            const pct = nTotal > 0 ? Math.max(step.count > 0 ? 3 : 0, (step.count / nTotal) * 100) : 0;
            return (
              <div key={step.label} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-200">{step.label}</span>
                  <span className="font-mono font-semibold text-slate-100">
                    {step.count.toLocaleString()} bits
                  </span>
                </div>
                <div className="h-2.5 w-full rounded bg-slate-950 border border-slate-800/80 overflow-hidden">
                  <div
                    className={`h-full ${step.color} transition-all duration-150`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-500">{step.detail}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Finite-key breakdown */}
      {keyLength && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] flex flex-col gap-1 font-mono">
          <div className="font-sans text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5">
            Finite-Key Budget (ε = {keyLength.eps.toExponential(0)})
          </div>
          <div className="flex justify-between text-slate-300">
            <span>Qup (Hoeffding)</span>
            <span>{formatPercent(keyLength.qUp, 2)}</span>
          </div>
          <div className="flex justify-between text-slate-300">
            <span>leakEC</span>
            <span>{keyLength.leakEC} bits</span>
          </div>
          <div className="flex justify-between text-slate-300">
            <span>2·log₂(1/ε)</span>
            <span>{keyLength.securityMarginBits.toFixed(1)} bits</span>
          </div>
          <div className="flex justify-between border-t border-slate-800 pt-1 text-slate-100 font-semibold">
            <span>Raw formula l</span>
            <span>{keyLength.rawLength} bits</span>
          </div>
        </div>
      )}

      {/* Final Key (Hex + length) */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Final Key ({nFinal} bits)
          </h3>
          {nFinal > 0 && (
            <button
              type="button"
              onClick={handleCopy}
              aria-live="polite"
              aria-label="Copy final key in hexadecimal format"
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
            >
              {copied ? 'Copied' : 'Copy hex'}
            </button>
          )}
        </div>

        {nFinal > 0 ? (
          <>
            <div className="max-h-32 overflow-y-auto break-all rounded-lg border border-teal-500/40 bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-teal-200">
              {hexKey}
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>Alice === Bob: {keysMatch ? 'verified equal' : 'MISMATCH'}</span>
              <span className="font-mono">{bitsToHex(result.aliceFinalKey).length} hex chars</span>
            </div>
          </>
        ) : (
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
            No key generated — <span className="font-medium text-orange-300">{result.status}</span>.
          </div>
        )}
      </div>
    </aside>
  );
}
