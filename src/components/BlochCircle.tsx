import type { QubitBlochSnapshot } from '../lib/explainers';

interface BlochCircleProps {
  snapshot: QubitBlochSnapshot;
  eveIntercepted: boolean;
  isError: boolean;
}

const CX = 150;
const CY = 150;
const R = 104;

function toSvg(x: number, z: number): { sx: number; sy: number } {
  return {
    sx: CX + x * R,
    sy: CY - z * R,
  };
}

export function BlochCircle({ snapshot, eveIntercepted, isError }: BlochCircleProps) {
  const before = toSvg(snapshot.beforeEve.x, snapshot.beforeEve.z);
  const after = toSvg(snapshot.afterEve.x, snapshot.afterEve.z);
  const bobPt = toSvg(snapshot.bobOutcome.x, snapshot.bobOutcome.z);

  const bobAxisLine =
    snapshot.bobAxis === 0
      ? { x1: CX, y1: CY - R - 10, x2: CX, y2: CY + R + 10, label: 'Bob: Z axis (+)' }
      : { x1: CX - R - 10, y1: CY, x2: CX + R + 10, y2: CY, label: 'Bob: X axis (×)' };

  // Build a gentle quadratic arc from Alice's state to Eve's collapsed state.
  const midX = (before.sx + after.sx) / 2;
  const midY = (before.sy + after.sy) / 2;
  const dx = midX - CX;
  const dy = midY - CY;
  const ctrlX = CX + dx * 0.45;
  const ctrlY = CY + dy * 0.45;

  return (
    <div className="flex flex-col items-center gap-3">
      <svg
        viewBox="0 0 300 300"
        className="w-full max-w-[300px] h-auto rounded-xl border border-slate-800 bg-slate-950/80"
        role="img"
        aria-label={`Bloch X-Z circle showing state ${snapshot.beforeEveLabel} before Eve, ${snapshot.afterEveLabel} after Eve, and Bob measuring on ${snapshot.bobAxis === 0 ? 'Z' : 'X'} axis`}
      >
        <defs>
          <marker
            id="arrow-alice"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
          </marker>
          <marker
            id="arrow-eve"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#c084fc" />
          </marker>
          <marker
            id="arrow-collapse"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#fb923c" />
          </marker>
        </defs>

        {/* Outer X-Z great circle */}
        <circle
          cx={CX}
          cy={CY}
          r={R}
          fill="#0f172a"
          stroke="#334155"
          strokeWidth={1.5}
        />

        {/* Reference Z & X axes */}
        <line x1={CX} y1={CY - R} x2={CX} y2={CY + R} stroke="#1e293b" strokeWidth={1} />
        <line x1={CX - R} y1={CY} x2={CX + R} y2={CY} stroke="#1e293b" strokeWidth={1} />

        {/* Bob's measurement axis */}
        <line
          x1={bobAxisLine.x1}
          y1={bobAxisLine.y1}
          x2={bobAxisLine.x2}
          y2={bobAxisLine.y2}
          stroke="#f59e0b"
          strokeWidth={2.2}
          strokeDasharray="6 4"
        />

        {/* Collapse transition arc if Eve disturbed the state */}
        {snapshot.eveChangedState && (
          <path
            d={`M ${before.sx} ${before.sy} Q ${ctrlX} ${ctrlY} ${after.sx} ${after.sy}`}
            fill="none"
            stroke="#fb923c"
            strokeWidth={1.8}
            strokeDasharray="4 3"
            markerEnd="url(#arrow-collapse)"
          />
        )}

        {/* Alice's state vector (before Eve) */}
        <line
          x1={CX}
          y1={CY}
          x2={before.sx}
          y2={before.sy}
          stroke="#38bdf8"
          strokeWidth={3}
          markerEnd="url(#arrow-alice)"
        />
        <circle cx={before.sx} cy={before.sy} r={5} fill="#38bdf8" />

        {/* Post-Eve state vector (if Eve changed it) */}
        {snapshot.eveChangedState && (
          <>
            <line
              x1={CX}
              y1={CY}
              x2={after.sx}
              y2={after.sy}
              stroke="#c084fc"
              strokeWidth={3}
              markerEnd="url(#arrow-eve)"
            />
            <circle cx={after.sx} cy={after.sy} r={5} fill="#c084fc" />
          </>
        )}

        {/* Bob's measured outcome marker (hollow diamond) */}
        <g transform={`translate(${bobPt.sx}, ${bobPt.sy}) rotate(45)`}>
          <rect
            x={-6}
            y={-6}
            width={12}
            height={12}
            fill="none"
            stroke={isError ? '#fb923c' : '#2dd4bf'}
            strokeWidth={2.2}
          />
        </g>

        {/* Center origin dot */}
        <circle cx={CX} cy={CY} r={3} fill="#94a3b8" />

        {/* Cardinal BB84 state labels */}
        <text x={CX} y={28} textAnchor="middle" fill="#cbd5e1" fontSize="13" fontFamily="monospace">
          |0⟩ (+Z)
        </text>
        <text x={CX} y={282} textAnchor="middle" fill="#cbd5e1" fontSize="13" fontFamily="monospace">
          |1⟩ (−Z)
        </text>
        <text x={275} y={CY + 4} textAnchor="middle" fill="#cbd5e1" fontSize="13" fontFamily="monospace">
          |+⟩
        </text>
        <text x={25} y={CY + 4} textAnchor="middle" fill="#cbd5e1" fontSize="13" fontFamily="monospace">
          |−⟩
        </text>
      </svg>

      {/* Accessible text summary + legend */}
      <div className="w-full grid grid-cols-2 gap-1.5 text-[11px] text-slate-300">
        <div className="rounded border border-slate-800 bg-slate-950/70 px-2 py-1 flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-sky-400 shrink-0" />
          <span className="truncate">
            Before Eve: <strong className="font-mono text-sky-200">{snapshot.beforeEveLabel}</strong>
          </span>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/70 px-2 py-1 flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-violet-400 shrink-0" />
          <span className="truncate">
            After Eve:{' '}
            <strong className="font-mono text-violet-200">
              {eveIntercepted ? snapshot.afterEveLabel : `${snapshot.beforeEveLabel} (pass)`}
            </strong>
          </span>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/70 px-2 py-1 flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5 bg-amber-400 shrink-0" />
          <span className="truncate">{bobAxisLine.label}</span>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/70 px-2 py-1 flex items-center gap-1.5">
          <span
            className={`inline-block w-2.5 h-2.5 rotate-45 border-2 shrink-0 ${
              isError ? 'border-orange-400' : 'border-teal-400'
            }`}
          />
          <span className="truncate">
            Bob: <strong className="font-mono">{snapshot.bobOutcomeLabel}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
