import { useEffect, useMemo, useState } from 'react';
import { ControlsPanel, type SimulatorParams } from './components/ControlsPanel';
import { ExplainersView } from './components/ExplainersView';
import { LabCharts } from './components/LabCharts';
import { ProtocolTimeline } from './components/ProtocolTimeline';
import { ResultsPanel } from './components/ResultsPanel';
import { runFullSession } from './lib/protocol';
import {
  SCENARIO_PRESETS,
  decodeParamsFromSearch,
  encodeParamsToSearch,
  sessionToCsv,
  sessionToJson,
  type ScenarioPreset,
  type SweepResult,
} from './lib/stats';

type ActiveTab = 'simulator' | 'explainers' | 'lab';
type ThemeMode = 'dark' | 'light';

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('bb84-theme');
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function generateSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! | 0;
}

function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const DEFAULT_PRESET = SCENARIO_PRESETS[1]!; // Noisy fiber (e=2%)

const FALLBACK_PARAMS: SimulatorParams = {
  numQubits: DEFAULT_PRESET.numQubits,
  pEve: DEFAULT_PRESET.pEve,
  channelError: DEFAULT_PRESET.channelError,
  checkFraction: DEFAULT_PRESET.checkFraction,
  eveStrategy: DEFAULT_PRESET.eveStrategy,
  seed: 20261223,
};

function findMatchingPresetId(params: SimulatorParams): string | null {
  for (const preset of SCENARIO_PRESETS) {
    if (
      preset.numQubits === params.numQubits &&
      Math.abs(preset.pEve - params.pEve) < 1e-6 &&
      Math.abs(preset.channelError - params.channelError) < 1e-6 &&
      Math.abs(preset.checkFraction - params.checkFraction) < 1e-6 &&
      preset.eveStrategy === params.eveStrategy
    ) {
      return preset.id;
    }
  }
  return null;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('simulator');
  const [params, setParams] = useState<SimulatorParams>(() =>
    decodeParamsFromSearch(window.location.search, FALLBACK_PARAMS),
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(() =>
    findMatchingPresetId(decodeParamsFromSearch(window.location.search, FALLBACK_PARAMS)),
  );
  const [sweepResult, setSweepResult] = useState<SweepResult | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
    } else {
      root.classList.remove('light');
    }
    try {
      window.localStorage.setItem('bb84-theme', theme);
    } catch {
      // Ignore storage quota/privacy restrictions.
    }
  }, [theme]);

  const result = useMemo(
    () =>
      runFullSession(
        {
          numQubits: params.numQubits,
          pEve: params.pEve,
          channelError: params.channelError,
          checkFraction: params.checkFraction,
          eveStrategy: params.eveStrategy,
        },
        params.seed,
      ),
    [params],
  );

  const handleParamsChange = (next: SimulatorParams) => {
    setParams(next);
    setActivePresetId(findMatchingPresetId(next));
  };

  const handleApplyPreset = (preset: ScenarioPreset) => {
    setParams((prev) => ({
      ...prev,
      numQubits: preset.numQubits,
      pEve: preset.pEve,
      channelError: preset.channelError,
      checkFraction: preset.checkFraction,
      eveStrategy: preset.eveStrategy,
    }));
    setActivePresetId(preset.id);
  };

  const handleRandomizeSeed = () => {
    setParams((prev) => ({ ...prev, seed: generateSeed() }));
  };

  const handleShareUrl = async () => {
    const search = encodeParamsToSearch(params);
    const shareUrl = `${window.location.origin}${window.location.pathname}${search}`;
    window.history.replaceState(null, '', shareUrl);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 1800);
    } catch {
      // URL bar is already updated even if clipboard permission is denied.
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 1800);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/90 bg-slate-950/90 backdrop-blur sticky top-0 z-20">
        <div className="mx-auto max-w-[1600px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center font-mono text-sm font-bold text-sky-300">
                Q
              </div>
              <div>
                <h1 className="text-base font-semibold tracking-tight text-slate-100 leading-tight">
                  BB84 QKD Lab
                </h1>
                <p className="text-[11px] text-slate-400">
                  Quantum Key Distribution Simulator &amp; Post-Processing Workbench
                </p>
              </div>
            </div>

            <nav
              role="tablist"
              aria-label="Workspace views"
              className="flex flex-wrap rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'simulator'}
                onClick={() => setActiveTab('simulator')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  activeTab === 'simulator'
                    ? 'bg-sky-500/20 text-sky-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Simulator
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'explainers'}
                onClick={() => setActiveTab('explainers')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  activeTab === 'explainers'
                    ? 'bg-sky-500/20 text-sky-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Explainers
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'lab'}
                onClick={() => setActiveTab('lab')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  activeTab === 'lab'
                    ? 'bg-sky-500/20 text-sky-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Lab &amp; Charts
              </button>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5"
            >
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  sessionToJson(result),
                  `bb84-session-seed-${params.seed}.json`,
                  'application/json',
                )
              }
              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:bg-slate-800 transition-colors"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  sessionToCsv(result),
                  `bb84-session-seed-${params.seed}.csv`,
                  'text/csv',
                )
              }
              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:bg-slate-800 transition-colors"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleShareUrl}
              aria-live="polite"
              aria-label="Copy shareable URL with current parameters and seed"
              className="rounded-md border border-sky-400/60 bg-sky-500/15 px-3 py-1 font-medium text-sky-100 hover:bg-sky-500/25 transition-colors"
            >
              {shareCopied ? 'Link copied!' : 'Share URL'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] p-3 sm:p-4 min-w-0">
        {activeTab === 'simulator' ? (
          <div className="grid grid-cols-1 xl:grid-cols-[290px_minmax(0,1fr)_340px] gap-4 items-start min-w-0">
            <ControlsPanel
              params={params}
              activePresetId={activePresetId}
              onChange={handleParamsChange}
              onApplyPreset={handleApplyPreset}
              onRandomizeSeed={handleRandomizeSeed}
            />
            <ProtocolTimeline session={result.session} />
            <ResultsPanel result={result} />
          </div>
        ) : activeTab === 'explainers' ? (
          <ExplainersView
            result={result}
            activePresetId={activePresetId}
            onApplyPreset={handleApplyPreset}
          />
        ) : (
          <LabCharts
            baseSeed={params.seed}
            eveStrategy={params.eveStrategy}
            sweepResult={sweepResult}
            onSweepResult={setSweepResult}
            onDownload={downloadTextFile}
          />
        )}
      </main>
    </div>
  );
}
