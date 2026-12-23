import { useMemo, useState } from 'react';
import { ControlsPanel, type SimulatorParams } from './components/ControlsPanel';
import { ProtocolTimeline } from './components/ProtocolTimeline';
import { ResultsPanel } from './components/ResultsPanel';
import { runFullSession } from './lib/protocol';
import { SCENARIO_PRESETS, type ScenarioPreset } from './lib/stats';

function generateSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! | 0;
}

const DEFAULT_PRESET = SCENARIO_PRESETS[1]!; // Noisy fiber (e=2%)

export default function App() {
  const [params, setParams] = useState<SimulatorParams>({
    numQubits: DEFAULT_PRESET.numQubits,
    pEve: DEFAULT_PRESET.pEve,
    channelError: DEFAULT_PRESET.channelError,
    checkFraction: DEFAULT_PRESET.checkFraction,
    eveStrategy: DEFAULT_PRESET.eveStrategy,
    seed: 20261223,
  });
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);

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
    setActivePresetId(null);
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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/90 bg-slate-950/90 backdrop-blur sticky top-0 z-20">
        <div className="mx-auto max-w-[1600px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center font-mono text-sm font-bold text-sky-300">
              Q
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-100">
                BB84 QKD Lab
              </h1>
              <p className="text-[11px] text-slate-400">
                Quantum Key Distribution Simulator &amp; Post-Processing Workbench
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
            <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1">
              Seed: <span className="text-sky-300">{params.seed}</span>
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] p-4 grid grid-cols-1 xl:grid-cols-[290px_minmax(0,1fr)_340px] gap-4 items-start">
        <ControlsPanel
          params={params}
          activePresetId={activePresetId}
          onChange={handleParamsChange}
          onApplyPreset={handleApplyPreset}
          onRandomizeSeed={handleRandomizeSeed}
        />
        <ProtocolTimeline session={result.session} />
        <ResultsPanel result={result} />
      </main>
    </div>
  );
}
