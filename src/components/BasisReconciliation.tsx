import { useEffect, useMemo, useState } from 'react';
import type { SessionResult } from '../lib/protocol';

interface BasisReconciliationProps {
  session: SessionResult;
}

const SAMPLE_SIZES = [16, 24, 32] as const;

export function BasisReconciliation({ session }: BasisReconciliationProps) {
  const [sampleSize, setSampleSize] = useState<number>(24);
  const [revealed, setRevealed] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);

  const count = Math.min(sampleSize, session.rows.length);

  const items = useMemo(() => {
    const checkSet = new Set(session.checkIndices);
    const keySet = new Set(session.keyIndices);
    return session.rows.slice(0, count).map((row, idx) => ({
      idx,
      aliceBasis: row.aliceBasis,
      aliceBit: row.aliceBit,
      bobBasis: row.bobBasis,
      bobBit: row.bobBit,
      basisMatch: row.basisMatch,
      isCheck: checkSet.has(idx),
      isKey: keySet.has(idx),
      isError: row.basisMatch && row.aliceBit !== row.bobBit,
    }));
  }, [session, count]);

  useEffect(() => {
    setRevealed(0);
    setPlaying(false);
  }, [session.seed, session.params.numQubits, sampleSize]);

  useEffect(() => {
    if (!playing) return;
    if (revealed >= count) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setRevealed((r) => Math.min(count, r + 1));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [playing, revealed, count]);

  const keptCount = items.slice(0, revealed).filter((x) => x.isKey).length;
  const checkCount = items.slice(0, revealed).filter((x) => x.isCheck).length;
  const dropCount = items.slice(0, revealed).filter((x) => !x.basisMatch).length;
  const siftedTape = items.slice(0, revealed).filter((x) => x.basisMatch);

  const handlePlay = () => {
    if (revealed >= count) {
      setRevealed(0);
    }
    setPlaying((p) => !p);
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Basis-Reconciliation Animation
          </h3>
          <p className="text-xs text-slate-400">
            Alice and Bob compare bases publicly (never bit values). Matching bases survive;
            mismatched qubits are dropped; check bits are peeled off for QBER estimation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <select
            value={sampleSize}
            onChange={(e) => setSampleSize(Number(e.target.value))}
            aria-label="Basis reconciliation sample size"
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            {SAMPLE_SIZES.map((s) => (
              <option key={s} value={s}>
                First {s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handlePlay}
            className={`rounded border px-3 py-1 font-semibold transition-colors ${
              playing
                ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                : 'border-sky-400/70 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
            }`}
          >
            {playing ? 'Pause' : revealed >= count ? 'Replay' : 'Animate'}
          </button>
          <button
            type="button"
            disabled={revealed >= count}
            onClick={() => {
              setPlaying(false);
              setRevealed((r) => Math.min(count, r + 1));
            }}
            className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-700"
          >
            Step
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setRevealed(count);
            }}
            className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 hover:bg-slate-700"
          >
            Reveal All
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setRevealed(0);
            }}
            className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 hover:bg-slate-700"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Summary counters */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-300">
        <span>
          Progress: <strong>{revealed}</strong> / {count}
        </span>
        <span className="text-sky-300">KEY: {keptCount}</span>
        <span className="text-amber-300">CHECK: {checkCount}</span>
        <span className="text-slate-400">DROP: {dropCount}</span>
      </div>

      {/* Animated column grid */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex gap-1.5 min-w-full">
          {/* Row labels */}
          <div className="sticky left-0 z-10 bg-slate-900/95 pr-2 flex flex-col justify-between gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 py-0.5">
            <div className="h-6 flex items-center">#</div>
            <div className="h-9 flex items-center">Alice</div>
            <div className="h-9 flex items-center">Bob</div>
            <div className="h-7 flex items-center">Sift</div>
          </div>

          {items.map((item, idx) => {
            const isRevealed = idx < revealed;
            const isActive = idx === revealed - 1 && revealed > 0;

            let colClass = 'border-slate-800 bg-slate-950/60 opacity-60';
            if (isRevealed) {
              if (item.isError) colClass = 'border-orange-400/70 bg-orange-500/15 opacity-100';
              else if (item.isCheck) colClass = 'border-amber-400/60 bg-amber-500/15 opacity-100';
              else if (item.basisMatch) colClass = 'border-sky-400/60 bg-sky-500/15 opacity-100';
              else colClass = 'border-slate-800 bg-slate-950/40 opacity-45';
            }

            return (
              <div
                key={item.idx}
                className={`w-10 shrink-0 rounded-md border p-1 flex flex-col items-center gap-1.5 font-mono transition-all duration-150 ${colClass} ${
                  isActive ? 'ring-2 ring-sky-400 scale-[1.04]' : ''
                }`}
              >
                <div className="h-5 text-[10px] text-slate-500 flex items-center">{item.idx}</div>
                <div className="h-8 w-full rounded bg-slate-900/70 flex flex-col items-center justify-center leading-none">
                  <span className="text-[10px] text-sky-300">
                    {item.aliceBasis === 0 ? 'Z+' : 'X×'}
                  </span>
                  <span className="text-[11px] font-bold text-slate-100 mt-0.5">
                    {item.aliceBit}
                  </span>
                </div>
                <div className="h-8 w-full rounded bg-slate-900/70 flex flex-col items-center justify-center leading-none">
                  <span className="text-[10px] text-amber-300">
                    {item.bobBasis === 0 ? 'Z+' : 'X×'}
                  </span>
                  <span className="text-[11px] font-bold text-slate-100 mt-0.5">
                    {item.bobBit}
                  </span>
                </div>
                <div className="h-6 flex items-center font-sans text-[9px] font-bold">
                  {!isRevealed ? (
                    <span className="text-slate-600">·</span>
                  ) : item.isError ? (
                    <span className="text-orange-300">ERR</span>
                  ) : item.isCheck ? (
                    <span className="text-amber-300">CHK</span>
                  ) : item.basisMatch ? (
                    <span className="text-sky-200">KEY</span>
                  ) : (
                    <span className="text-slate-500">DROP</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Growing sifted key tape */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 flex flex-col gap-1.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Reconciled Sifted Bits (from revealed columns)
        </div>
        {siftedTape.length === 0 ? (
          <div className="text-xs text-slate-500 italic">
            Click Animate or Step to watch matching bases enter the sifted key tape.
          </div>
        ) : (
          <div className="flex flex-wrap gap-1 font-mono text-xs">
            {siftedTape.map((item) => (
              <span
                key={item.idx}
                title={`Qubit #${item.idx}: Alice=${item.aliceBit}, Bob=${item.bobBit}`}
                className={`inline-flex items-center justify-center w-6 h-6 rounded border font-bold ${
                  item.isError
                    ? 'border-orange-400/70 bg-orange-500/20 text-orange-200'
                    : item.isCheck
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                      : 'border-sky-400/50 bg-sky-500/20 text-sky-100'
                }`}
              >
                {item.bobBit}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
