import React from 'react';
import {
  AnalysisFilterMode,
  formatSignedOffset,
  GameModeId,
  getPocketColor,
  LiveAnalysisResult,
} from '../types/roulette';

interface LiveAnalysisPanelProps {
  analysis: LiveAnalysisResult | null;
  filterMode: AnalysisFilterMode;
  onChangeFilterMode: (mode: AnalysisFilterMode) => void;
}

const MODE_TABS: { id: AnalysisFilterMode; label: string }[] = [
  { id: 'AUTO', label: 'Pro AI' },
  { id: 'PATTERN', label: 'Pattern' },
  { id: 'KALMAN', label: 'Kalman' },
  { id: 'MARKOV', label: 'Markov' },
  { id: 'PARITY', label: 'CW/CCW' },
  { id: 'NEIGHBOUR', label: 'Gravity' },
  { id: 'SLEEPER', label: 'Rebound' },
  { id: 'TERMINAL', label: 'Terminal' },
  { id: 'FACES', label: 'Faces' },
];

function pocketChipClass(n: number): string {
  const c = getPocketColor(n);
  if (c === 'green') return 'bg-emerald-600 text-white border-emerald-400/50';
  if (c === 'red') return 'bg-red-600 text-white border-red-400/40';
  return 'bg-slate-800 text-slate-100 border-slate-600';
}

export const LiveAnalysisPanel: React.FC<LiveAnalysisPanelProps> = ({
  analysis,
  filterMode,
  onChangeFilterMode,
}) => {
  const dm = analysis?.distanceMetrics ?? null;

  return (
    <section
      id="live-analysis"
      className="rounded-xl bg-[#0F1622] border border-slate-800 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100 tracking-tight">
            Pro 8-Model Meta-Predictor
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {analysis
              ? `18-spin Bayesian backtest · Convergence ${analysis.modelAgreementPct}% · ${analysis.tableRegime}`
              : 'Pattern, Kalman Drift, Markov, CW/CCW, Gravity, Rebound, Terminal & Faces'}
          </p>
        </div>
        {analysis && (
          <span className="text-xs font-mono tabular-nums text-emerald-400 font-bold whitespace-nowrap">
            Ensemble {analysis.ensembleBacktestHits}/{analysis.ensembleBacktestTotal} ({analysis.ensembleBacktestRate}%)
          </span>
        )}
      </div>

      {/* Live Kalman Drift, Sector Gravity & Top 6 Prime Pockets */}
      {dm && analysis && (
        <div className="rounded-lg bg-[#080C12] border border-slate-800 p-3 space-y-2.5 font-mono tabular-nums text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <div className="text-[11px] text-slate-400 font-sans">Kalman Drift</div>
              <div className="text-sm font-extrabold text-amber-300 mt-0.5">
                {dm.kalmanVelocity} ({dm.kalmanDrift >= 0 ? '+' : ''}{dm.kalmanDrift})
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 font-sans">Wheel Gravity</div>
              <div className="text-sm font-bold text-emerald-400 mt-0.5">
                {dm.wheelGravitySector} · T{dm.hotTerminal}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 font-sans">Pro Grade</div>
              <div
                className={`text-sm font-extrabold mt-0.5 ${
                  analysis.proGrade === 'S+' || analysis.proGrade === 'A'
                    ? 'text-emerald-400'
                    : analysis.proGrade === 'B'
                    ? 'text-amber-300'
                    : 'text-rose-400'
                }`}
              >
                {analysis.proGrade} · {analysis.confidencePct}%
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-sans text-slate-400">
              Top 6 Prime Pockets:
            </span>
            <div className="flex items-center gap-1">
              {analysis.predictedPocketsRanked.map((p) => (
                <span
                  key={`top-p-${p}`}
                  className={`w-6 h-6 rounded text-[11px] font-extrabold flex items-center justify-center border ${pocketChipClass(
                    p
                  )}`}
                >
                  {p}
                </span>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-sans text-slate-400">{dm.distanceTrend}</span>
            <span className="text-slate-300">
              Jumps:{' '}
              {dm.jumpOffsets.length > 0
                ? dm.jumpOffsets.map((j) => formatSignedOffset(j)).join(' · ')
                : '—'}
            </span>
          </div>
        </div>
      )}

      {/* Algorithm Switcher */}
      <div className="flex items-center gap-1 p-1 bg-[#080C12] border border-slate-800 rounded-lg overflow-x-auto">
        {MODE_TABS.map((tab) => {
          const isSelected = filterMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeFilterMode(tab.id)}
              className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {!analysis ? (
        <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg">
          Enter 1 to 6 spin results to see causal walk-forward hit rates across all 8 Pro models and the Bayesian Meta-Ensemble.
        </div>
      ) : (
        <div className="divide-y divide-slate-800/80">
          {analysis.modeEvidences.map((ev) => {
            const isActive = analysis.activeMode === ev.mode;
            const isEnsemble = ev.mode === 'ENSEMBLE';

            return (
              <button
                key={ev.mode}
                type="button"
                onClick={() =>
                  onChangeFilterMode(
                    isEnsemble
                      ? 'AUTO'
                      : filterMode === ev.mode
                      ? 'AUTO'
                      : (ev.mode as GameModeId)
                  )
                }
                className={`w-full text-left py-2.5 px-2.5 -mx-2.5 rounded-lg transition-colors cursor-pointer ${
                  isActive ? 'bg-slate-800/75' : 'hover:bg-slate-800/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`text-sm font-bold truncate ${
                        isActive ? 'text-amber-400' : 'text-slate-200'
                      }`}
                    >
                      {ev.label}
                    </span>
                    {isEnsemble ? (
                      <span className="text-[11px] font-mono font-semibold text-emerald-400 whitespace-nowrap">
                        · 8-Model
                      </span>
                    ) : ev.hitLastSpin && ev.backtestTotal > 0 ? (
                      <span className="text-[11px] font-mono font-semibold text-emerald-400 whitespace-nowrap">
                        · Hit Last
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 font-mono tabular-nums text-xs shrink-0">
                    <span className="text-slate-400">{ev.hitsLabel}</span>
                    <span
                      className={`font-bold ${
                        isActive ? 'text-amber-300' : 'text-slate-300'
                      }`}
                    >
                      {ev.score}%
                    </span>
                  </div>
                </div>

                <div className="mt-1.5 h-1.5 w-full bg-[#080C12] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      isActive ? 'bg-amber-400' : 'bg-slate-600'
                    }`}
                    style={{ width: `${ev.score}%` }}
                  />
                </div>

                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">{ev.reason}</span>
                  <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    <span className="text-sky-400">−[{ev.minusSide.coreNumbers3.join(',')}]</span>
                    {' · '}
                    <span className="text-emerald-400">+[{ev.plusSide.coreNumbers3.join(',')}]</span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
