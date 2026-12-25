import { useEffect, useRef, useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  ErrorBar,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { EveStrategy } from '../lib/eve';
import {
  DEFAULT_SWEEP_CONFIG,
  sweepToCsv,
  sweepToJson,
  type SweepConfig,
  type SweepResult,
} from '../lib/stats';
import type {
  SweepWorkerRequest,
  SweepWorkerResponse,
} from '../workers/sweep.worker';

interface LabChartsProps {
  baseSeed: number;
  eveStrategy: EveStrategy;
  sweepResult: SweepResult | null;
  onSweepResult: (result: SweepResult) => void;
  onDownload: (content: string, filename: string, mimeType: string) => void;
}

export function LabCharts({
  baseSeed,
  eveStrategy,
  sweepResult,
  onSweepResult,
  onDownload,
}: LabChartsProps) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
    label: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const runIdRef = useRef(0);

  const terminateWorker = () => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      terminateWorker();
    };
  }, []);

  const startSweep = () => {
    terminateWorker();
    setError(null);
    const runId = ++runIdRef.current;

    const config: SweepConfig = {
      ...DEFAULT_SWEEP_CONFIG,
      baseSeed,
      eveStrategy,
    };

    const worker = new Worker(
      new URL('../workers/sweep.worker.ts', import.meta.url),
      { type: 'module' },
    );
    workerRef.current = worker;
    setRunning(true);
    setProgress({ completed: 0, total: 1, label: 'Starting worker...' });

    worker.onmessage = (event: MessageEvent<SweepWorkerResponse>) => {
      const msg = event.data;
      if (msg.runId !== runIdRef.current) return;

      if (msg.type === 'progress') {
        setProgress({
          completed: msg.completed,
          total: msg.total,
          label: msg.label,
        });
      } else if (msg.type === 'complete') {
        onSweepResult(msg.result);
        setRunning(false);
        setProgress(null);
        terminateWorker();
      } else if (msg.type === 'cancelled') {
        setRunning(false);
        setProgress(null);
        terminateWorker();
      } else if (msg.type === 'error') {
        setError(msg.message);
        setRunning(false);
        setProgress(null);
        terminateWorker();
      }
    };

    worker.onerror = (event) => {
      setError(event.message || 'Web Worker execution error');
      setRunning(false);
      setProgress(null);
      terminateWorker();
    };

    worker.postMessage({ type: 'start', runId, config } satisfies SweepWorkerRequest);
  };

  const cancelSweep = () => {
    if (workerRef.current) {
      workerRef.current.postMessage({
        type: 'cancel',
        runId: runIdRef.current,
      } satisfies SweepWorkerRequest);
      terminateWorker();
    }
    setRunning(false);
    setProgress(null);
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Control Strip */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Monte Carlo Sweep Lab (Web Worker)
            </h2>
            <p className="text-xs text-slate-400">
              Runs 50 trials/point for QBER vs pEve (N={DEFAULT_SWEEP_CONFIG.qberNumQubits}, e=0),
              full Stage 2 sessions for key rate vs QBER (N={DEFAULT_SWEEP_CONFIG.keyRateNumQubits}),
              and 200 trials/point for Eve detection vs check bits k.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {running ? (
              <button
                type="button"
                onClick={cancelSweep}
                className="rounded-md border border-orange-400/70 bg-orange-500/20 px-4 py-1.5 text-xs font-semibold text-orange-100 hover:bg-orange-500/30 transition-colors"
              >
                Cancel Sweep
              </button>
            ) : (
              <button
                type="button"
                onClick={startSweep}
                className="rounded-md border border-sky-400/70 bg-sky-500/20 px-4 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 transition-colors"
              >
                {sweepResult ? 'Re-run Sweeps' : 'Run Sweeps'}
              </button>
            )}

            {sweepResult && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onDownload(
                      sweepToJson(sweepResult),
                      `bb84-sweep-seed-${sweepResult.config.baseSeed}.json`,
                      'application/json',
                    )
                  }
                  className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 transition-colors"
                >
                  Export Sweep JSON
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDownload(
                      sweepToCsv(sweepResult),
                      `bb84-sweep-seed-${sweepResult.config.baseSeed}.csv`,
                      'text/csv',
                    )
                  }
                  className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 transition-colors"
                >
                  Export Sweep CSV
                </button>
              </>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        {running && progress && (
          <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
            <div className="flex items-center justify-between text-xs text-slate-300 font-mono">
              <span>{progress.label}</span>
              <span>
                {progress.completed} / {progress.total} ({progressPct}%)
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Monte Carlo sweep progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
              className="h-2.5 w-full rounded bg-slate-950 border border-slate-800 overflow-hidden"
            >
              <div
                className="h-full bg-sky-400 transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-orange-400/60 bg-orange-500/15 px-3 py-2 text-xs text-orange-200">
            Sweep error: {error}
          </div>
        )}

        {sweepResult && !running && (
          <div className="text-[11px] font-mono text-slate-400">
            Completed in {(sweepResult.elapsedMs / 1000).toFixed(2)}s · Base seed:{' '}
            <span className="text-sky-300">{sweepResult.config.baseSeed}</span> · Strategy:{' '}
            <span className="text-violet-300">{sweepResult.config.eveStrategy}</span>
          </div>
        )}
      </section>

      {!sweepResult ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 py-20 px-6 text-center">
          <p className="text-sm text-slate-300 font-medium">
            No Monte Carlo sweep data yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Click <span className="text-sky-300 font-medium">Run Sweeps</span> to execute all
            three experiments off the main thread in a Web Worker.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Chart 1: Mean QBER vs pEve */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                1. Mean QBER vs Eve Interception (pEve)
              </h3>
              <p className="text-xs text-slate-400">
                50 trials/point (N={sweepResult.config.qberNumQubits}, e=0). Error bars show ±1 std
                dev; dashed line is theory Q = 0.25·pEve.
              </p>
            </div>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={sweepResult.qberSweep}
                  margin={{ top: 14, right: 20, bottom: 26, left: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="pEvePct"
                    type="number"
                    domain={[0, 100]}
                    ticks={[0, 20, 40, 60, 80, 100]}
                    stroke="#94a3b8"
                    fontSize={11}
                    label={{
                      value: 'pEve (%)',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    domain={[0, 0.32]}
                    tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                    stroke="#94a3b8"
                    fontSize={11}
                    label={{
                      value: 'QBER',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: string) => {
                      const n = typeof value === 'number' ? value : Number(value);
                      return Number.isFinite(n) ? [`${(n * 100).toFixed(2)}%`, name] : ['—', name];
                    }}
                    labelFormatter={(label) => `pEve = ${label}%`}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '18px' }} />
                  <ReferenceLine
                    y={0.11}
                    stroke="#f59e0b"
                    strokeDasharray="5 4"
                    label={{
                      value: '11% threshold',
                      position: 'insideTopRight',
                      fill: '#fbbf24',
                      fontSize: 10,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="theoryQber"
                    name="Theory (0.25·pEve)"
                    stroke="#c084fc"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="meanQber"
                    name="Measured mean (±1σ)"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#38bdf8' }}
                    isAnimationActive={false}
                  >
                    <ErrorBar
                      dataKey="errorBar"
                      width={5}
                      strokeWidth={1.5}
                      stroke="#7dd3fc"
                      direction="y"
                    />
                  </Line>
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Chart 3: Detection probability vs check bits k */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                3. Eve Detection Probability vs Check Bits (k)
              </h3>
              <p className="text-xs text-slate-400">
                Full intercept-resend (pEve=1, e=0), {sweepResult.config.detectionTrialsPerPoint}{' '}
                trials/point vs analytic 1 − (0.75)ᵏ.
              </p>
            </div>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={sweepResult.detectionSweep}
                  margin={{ top: 14, right: 20, bottom: 26, left: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="k"
                    type="number"
                    domain={[1, 28]}
                    stroke="#94a3b8"
                    fontSize={11}
                    label={{
                      value: 'Check bits revealed (k)',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    domain={[0, 1]}
                    tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                    stroke="#94a3b8"
                    fontSize={11}
                    label={{
                      value: 'P(detect)',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: string) => {
                      const n = typeof value === 'number' ? value : Number(value);
                      return Number.isFinite(n) ? [`${(n * 100).toFixed(2)}%`, name] : ['—', name];
                    }}
                    labelFormatter={(label) => `k = ${label} check bits`}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '18px' }} />
                  <Line
                    type="monotone"
                    dataKey="theoreticalDetection"
                    name="Theory: 1 - (0.75)^k"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Scatter
                    dataKey="measuredDetection"
                    name="Measured detection rate"
                    fill="#2dd4bf"
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Chart 2: Secret Key Rate vs QBER (full width) */}
          <section className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                2. Secret Key Rate vs QBER (Asymptotic vs Stage 2 Finite-Key)
              </h3>
              <p className="text-xs text-slate-400">
                Shor-Preskill asymptotic curve r(Q) = max(0, 1 − 2·h(Q)) vs measured l/n from{' '}
                {sweepResult.config.keyRateTrialsPerPoint} full Stage 2 sessions per point (N=
                {sweepResult.config.keyRateNumQubits}, ε=1e-6). The gap reflects Cascade leakEC and
                finite-key security overhead.
              </p>
            </div>
            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  margin={{ top: 14, right: 24, bottom: 26, left: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="qberPct"
                    type="number"
                    domain={[0, 15]}
                    ticks={[0, 2, 4, 6, 8, 10, 11, 12, 14]}
                    stroke="#94a3b8"
                    fontSize={11}
                    allowDuplicatedCategory={false}
                    label={{
                      value: 'QBER (%)',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    domain={[0, 1]}
                    stroke="#94a3b8"
                    fontSize={11}
                    label={{
                      value: 'Rate (bits / sifted bit)',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: string) => {
                      const n = typeof value === 'number' ? value : Number(value);
                      return Number.isFinite(n) ? [n.toFixed(4), name] : ['—', name];
                    }}
                    labelFormatter={(label) => `QBER = ${label}%`}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '18px' }} />
                  <ReferenceLine
                    x={11}
                    stroke="#f59e0b"
                    strokeDasharray="5 4"
                    label={{
                      value: '11% limit',
                      position: 'insideTopRight',
                      fill: '#fbbf24',
                      fontSize: 10,
                    }}
                  />
                  <Line
                    data={sweepResult.keyRateCurve}
                    type="monotone"
                    dataKey="asymptoticRate"
                    name="Asymptotic r(Q) = max(0, 1 - 2h(Q))"
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Scatter
                    data={sweepResult.keyRateMeasured}
                    dataKey="measuredRate"
                    name="Measured Stage 2 rate (l / n)"
                    fill="#fb923c"
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>
          {/* Chart 4: Eve Strategy Comparison (full width) */}
          <section className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                4. Eve Strategy Comparison: Random Z/X vs Fixed-Z
              </h3>
              <p className="text-xs text-slate-400">
                Both strategies cause the same overall QBER (≈ 0.25·pEve), so overall QBER alone
                cannot distinguish them. Inspecting per-basis QBER exposes Fixed-Z immediately:
                Z-basis stays at 0% while X-basis climbs toward 50%·pEve ({sweepResult.config.comparisonTrialsPerPoint}{' '}
                trials/point, N={sweepResult.config.comparisonNumQubits}, e=0).
              </p>
            </div>
            <div className="h-[310px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={sweepResult.strategyComparison}
                  margin={{ top: 14, right: 24, bottom: 26, left: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="pEvePct"
                    type="number"
                    domain={[0, 100]}
                    ticks={[0, 20, 40, 60, 80, 100]}
                    stroke="#94a3b8"
                    fontSize={11}
                    label={{
                      value: 'pEve (%)',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    domain={[0, 0.55]}
                    tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                    stroke="#94a3b8"
                    fontSize={11}
                    label={{
                      value: 'QBER',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#94a3b8',
                      fontSize: 11,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: string) => {
                      const n = typeof value === 'number' ? value : Number(value);
                      return Number.isFinite(n) ? [`${(n * 100).toFixed(2)}%`, name] : ['—', name];
                    }}
                    labelFormatter={(label) => `pEve = ${label}%`}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '18px' }} />
                  <ReferenceLine
                    y={0.11}
                    stroke="#f59e0b"
                    strokeDasharray="5 4"
                    label={{
                      value: '11% threshold',
                      position: 'insideTopRight',
                      fill: '#fbbf24',
                      fontSize: 10,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="randomOverall"
                    name="Random Z/X (overall)"
                    stroke="#38bdf8"
                    strokeWidth={2.2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="fixedZOverall"
                    name="Fixed-Z (overall)"
                    stroke="#94a3b8"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="fixedZZ"
                    name="Fixed-Z (Z basis ≈ 0%)"
                    stroke="#2dd4bf"
                    strokeWidth={2.2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="fixedZX"
                    name="Fixed-Z (X basis ≈ 50%·pEve)"
                    stroke="#fb923c"
                    strokeWidth={2.4}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
