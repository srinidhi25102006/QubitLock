import { useEffect, useMemo, useState } from 'react';
import type { SessionResult } from '../lib/protocol';

type RowFilter = 'all' | 'sifted' | 'key' | 'check' | 'eve' | 'error';

interface TimelineEntry {
  index: number;
  aliceBit: 0 | 1;
  aliceBasis: 0 | 1;
  eveIntercepted: boolean;
  eveBasis: 0 | 1 | null;
  eveBit: 0 | 1 | null;
  bobBasis: 0 | 1;
  bobBit: 0 | 1;
  basisMatch: boolean;
  role: 'KEY' | 'CHECK' | 'DROP';
  isError: boolean;
}

interface ProtocolTimelineProps {
  session: SessionResult;
}

function basisLabel(basis: 0 | 1): string {
  return basis === 0 ? 'Z (+)' : 'X (×)';
}

const FILTER_OPTIONS: { id: RowFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'sifted', label: 'Sifted' },
  { id: 'key', label: 'Key' },
  { id: 'check', label: 'Check' },
  { id: 'eve', label: 'Eve touched' },
  { id: 'error', label: 'Errors' },
];

export function ProtocolTimeline({ session }: ProtocolTimelineProps) {
  const [filter, setFilter] = useState<RowFilter>('all');
  const [pageSize, setPageSize] = useState<number>(50);
  const [page, setPage] = useState<number>(1);

  const entries = useMemo<TimelineEntry[]>(() => {
    const checkSet = new Set(session.checkIndices);
    const keySet = new Set(session.keyIndices);
    const out: TimelineEntry[] = new Array(session.rows.length);

    for (let i = 0; i < session.rows.length; i++) {
      const r = session.rows[i]!;
      let role: 'KEY' | 'CHECK' | 'DROP' = 'DROP';
      if (checkSet.has(i)) role = 'CHECK';
      else if (keySet.has(i)) role = 'KEY';

      out[i] = {
        index: i,
        aliceBit: r.aliceBit,
        aliceBasis: r.aliceBasis,
        eveIntercepted: r.eveIntercepted,
        eveBasis: r.eveBasis,
        eveBit: r.eveBit,
        bobBasis: r.bobBasis,
        bobBit: r.bobBit,
        basisMatch: r.basisMatch,
        role,
        isError: r.basisMatch && r.aliceBit !== r.bobBit,
      };
    }
    return out;
  }, [session]);

  const counts = useMemo(() => {
    let eve = 0;
    let error = 0;
    for (let i = 0; i < entries.length; i++) {
      if (entries[i]!.eveIntercepted) eve++;
      if (entries[i]!.isError) error++;
    }
    return {
      all: entries.length,
      sifted: session.siftedIndices.length,
      key: session.keyIndices.length,
      check: session.checkIndices.length,
      eve,
      error,
    };
  }, [entries, session.siftedIndices.length, session.keyIndices.length, session.checkIndices.length]);

  const filtered = useMemo(() => {
    switch (filter) {
      case 'sifted':
        return entries.filter((e) => e.basisMatch);
      case 'key':
        return entries.filter((e) => e.role === 'KEY');
      case 'check':
        return entries.filter((e) => e.role === 'CHECK');
      case 'eve':
        return entries.filter((e) => e.eveIntercepted);
      case 'error':
        return entries.filter((e) => e.isError);
      default:
        return entries;
    }
  }, [entries, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));

  useEffect(() => {
    setPage(1);
  }, [filter, pageSize, session.seed, session.params.numQubits]);

  const clampedPage = Math.min(page, totalPages);
  const start = (clampedPage - 1) * pageSize;
  const pageRows = filtered.slice(start, start + pageSize);

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Protocol Timeline</h2>
          <p className="text-xs text-slate-400">
            Showing {filtered.length === 0 ? 0 : start + 1}–
            {Math.min(start + pageSize, filtered.length)} of {filtered.length.toLocaleString()}{' '}
            qubits
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(opt.id)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                {opt.label}{' '}
                <span className="font-mono text-[10px] opacity-80">
                  {counts[opt.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Colorblind-safe Okabe-Ito legend with explicit text labels */}
      <div className="flex flex-wrap items-center gap-3 py-2 text-[11px] text-slate-300 border-b border-slate-800/80">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-sky-400" />
          <span>KEY = kept sifted bit</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-400" />
          <span>CHECK = revealed &amp; removed</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-slate-500" />
          <span>DROP = basis mismatch</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-violet-400" />
          <span>EVE = intercepted</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-orange-500" />
          <span>ERR = bit mismatch</span>
        </span>
      </div>

      {/* Paginated table */}
      <div className="overflow-x-auto flex-1 mt-2 max-h-[560px] overflow-y-auto rounded-lg border border-slate-800/80">
        <table className="w-full text-left text-xs border-collapse font-mono">
          <thead className="sticky top-0 z-10 bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 px-2.5 font-medium">#</th>
              <th className="py-2 px-2.5 font-medium">Alice</th>
              <th className="py-2 px-2.5 font-medium">Eve</th>
              <th className="py-2 px-2.5 font-medium">Bob</th>
              <th className="py-2 px-2.5 font-medium">Basis</th>
              <th className="py-2 px-2.5 font-medium">Role</th>
              <th className="py-2 px-2.5 font-medium">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center font-sans text-slate-500">
                  No qubits match the selected filter.
                </td>
              </tr>
            ) : (
              pageRows.map((row) => {
                // Okabe-Ito-friendly tinting paired with explicit text badges
                let rowBg = 'bg-slate-950/30 text-slate-400';
                if (row.isError) {
                  rowBg = 'bg-orange-500/15 text-orange-100';
                } else if (row.role === 'CHECK') {
                  rowBg = 'bg-amber-500/10 text-amber-100';
                } else if (row.role === 'KEY') {
                  rowBg = 'bg-sky-500/10 text-sky-100';
                }

                return (
                  <tr key={row.index} className={`${rowBg} hover:bg-slate-800/50`}>
                    <td className="py-1.5 px-2.5 text-slate-400">{row.index}</td>
                    <td className="py-1.5 px-2.5 whitespace-nowrap">
                      {basisLabel(row.aliceBasis)} ·{' '}
                      <span className="font-semibold text-slate-100">{row.aliceBit}</span>
                    </td>
                    <td className="py-1.5 px-2.5 whitespace-nowrap">
                      {row.eveIntercepted && row.eveBasis !== null && row.eveBit !== null ? (
                        <span className="inline-flex items-center gap-1 rounded border border-violet-400/50 bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-violet-200">
                          EVE
                          <span className="font-mono font-normal">
                            {row.eveBasis === 0 ? 'Z' : 'X'}·{row.eveBit}
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-600">PASS</span>
                      )}
                    </td>
                    <td className="py-1.5 px-2.5 whitespace-nowrap">
                      {basisLabel(row.bobBasis)} ·{' '}
                      <span className="font-semibold text-slate-100">{row.bobBit}</span>
                    </td>
                    <td className="py-1.5 px-2.5 font-sans">
                      {row.basisMatch ? (
                        <span className="rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                          MATCH
                        </span>
                      ) : (
                        <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                          DIFF
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2.5 font-sans">
                      {row.role === 'KEY' ? (
                        <span className="rounded border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-100">
                          KEY
                        </span>
                      ) : row.role === 'CHECK' ? (
                        <span className="rounded border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-100">
                          CHECK
                        </span>
                      ) : (
                        <span className="rounded border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-500">
                          DROP
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2.5 font-sans">
                      {!row.basisMatch ? (
                        <span className="text-[10px] text-slate-600">—</span>
                      ) : row.isError ? (
                        <span className="rounded border border-orange-400/60 bg-orange-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-orange-100">
                          ERR
                        </span>
                      ) : (
                        <span className="rounded border border-teal-400/40 bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-teal-200">
                          OK
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination bar */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span>Rows/page:</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            aria-label="Rows per page"
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={clampedPage <= 1}
            onClick={() => setPage(1)}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs disabled:opacity-40 hover:bg-slate-700"
          >
            First
          </button>
          <button
            type="button"
            disabled={clampedPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs disabled:opacity-40 hover:bg-slate-700"
          >
            Prev
          </button>
          <span className="px-2 font-mono text-slate-200">
            {clampedPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={clampedPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs disabled:opacity-40 hover:bg-slate-700"
          >
            Next
          </button>
          <button
            type="button"
            disabled={clampedPage >= totalPages}
            onClick={() => setPage(totalPages)}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs disabled:opacity-40 hover:bg-slate-700"
          >
            Last
          </button>
        </div>
      </div>
    </section>
  );
}
