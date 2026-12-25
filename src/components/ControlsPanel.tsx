import type { EveStrategy } from '../lib/eve';
import { SCENARIO_PRESETS, formatPercent, type ScenarioPreset } from '../lib/stats';

export interface SimulatorParams {
  numQubits: number;
  pEve: number;
  channelError: number;
  checkFraction: number;
  eveStrategy: EveStrategy;
  seed: number;
}

interface ControlsPanelProps {
  params: SimulatorParams;
  activePresetId: string | null;
  onChange: (next: SimulatorParams) => void;
  onApplyPreset: (preset: ScenarioPreset) => void;
  onRandomizeSeed: () => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function ControlsPanel({
  params,
  activePresetId,
  onChange,
  onApplyPreset,
  onRandomizeSeed,
}: ControlsPanelProps) {
  const update = <K extends keyof SimulatorParams>(key: K, value: SimulatorParams[K]) => {
    onChange({ ...params, [key]: value });
  };

  return (
    <aside className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-5">
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Scenario Presets
        </h2>
        <div className="mt-2.5 flex flex-col gap-1.5">
          {SCENARIO_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onApplyPreset(preset)}
                className={`w-full text-left rounded-lg border px-3 py-2 transition-colors ${
                  active
                    ? 'border-sky-400/70 bg-sky-500/15 text-sky-100'
                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600 hover:bg-slate-800/70'
                }`}
              >
                <div className="text-sm font-medium">{preset.label}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{preset.description}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-px bg-slate-800" />

      <div className="flex flex-col gap-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Protocol Parameters
        </h2>

        {/* N (qubits) */}
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">Qubits transmitted (N)</span>
            <input
              type="number"
              min={32}
              max={4096}
              step={1}
              value={params.numQubits}
              onChange={(e) => {
                const raw = Number.parseInt(e.target.value, 10);
                if (!Number.isNaN(raw)) {
                  update('numQubits', clamp(raw, 32, 4096));
                }
              }}
              aria-label="Number of qubits"
              className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-right font-mono text-xs text-sky-300 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <input
            type="range"
            min={32}
            max={4096}
            step={32}
            value={params.numQubits}
            onChange={(e) => update('numQubits', Number(e.target.value))}
            className="w-full accent-sky-400"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>32</span>
            <span>1024</span>
            <span>2048</span>
            <span>4096</span>
          </div>
        </label>

        {/* pEve */}
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">Eve intercept (pEve)</span>
            <span className="font-mono text-violet-300">{formatPercent(params.pEve, 0)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={params.pEve}
            onChange={(e) => update('pEve', Number(e.target.value))}
            className="w-full accent-violet-400"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>0%</span>
            <span>50%</span>
            <span>100%</span>
          </div>
        </label>

        {/* Channel error e */}
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">Channel error (e)</span>
            <span className="font-mono text-amber-300">
              {formatPercent(params.channelError, 1)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={0.1}
            step={0.005}
            value={params.channelError}
            onChange={(e) => update('channelError', Number(e.target.value))}
            className="w-full accent-amber-400"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>0%</span>
            <span>5%</span>
            <span>10%</span>
          </div>
        </label>

        {/* Check fraction */}
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">Check fraction (k/sifted)</span>
            <span className="font-mono text-teal-300">
              {formatPercent(params.checkFraction, 0)}
            </span>
          </div>
          <input
            type="range"
            min={0.05}
            max={0.5}
            step={0.01}
            value={params.checkFraction}
            onChange={(e) => update('checkFraction', Number(e.target.value))}
            className="w-full accent-teal-400"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>5%</span>
            <span>25%</span>
            <span>50%</span>
          </div>
        </label>

        {/* Eve Strategy */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-200">Eve strategy</span>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { value: 'intercept-resend-random', label: 'Random Z/X' },
                { value: 'fixed-Z', label: 'Fixed Z' },
              ] as const
            ).map((opt) => {
              const selected = params.eveStrategy === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => update('eveStrategy', opt.value)}
                  className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-violet-400/70 bg-violet-500/20 text-violet-100'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Seed */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="seed-input" className="text-xs font-medium text-slate-200">
            PRNG seed (mulberry32)
          </label>
          <div className="flex gap-2">
            <input
              id="seed-input"
              type="number"
              value={params.seed}
              onChange={(e) => {
                const raw = Number.parseInt(e.target.value, 10);
                if (!Number.isNaN(raw)) {
                  update('seed', raw | 0);
                }
              }}
              className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={onRandomizeSeed}
              className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              Randomize
            </button>
          </div>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500 mt-auto pt-2 border-t border-slate-800/80">
        Simplified channel noise flips Bob&apos;s measurement bit with probability{' '}
        <span className="font-mono text-slate-400">e</span>. All randomness is
        seeded; identical parameters + seed reproduce the exact session.
      </p>
    </aside>
  );
}
