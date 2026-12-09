import React from 'react';
import { Eye, Play, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import {
  formatSignedOffset,
  getPocketColor,
  RED_NUMBERS,
  SpinRecord,
} from '../types/roulette';

interface RouletteKeypadProps {
  spins: SpinRecord[];
  observeOnly: boolean;
  onToggleObserveOnly: (observe: boolean) => void;
  onTapNumber: (num: number) => void;
  onUndo: () => void;
  onRequestReset: () => void;
  onRunDemoSix: () => void;
}

const KEYPAD_NUMBERS: number[] = (() => {
  const arr: number[] = [];
  for (let col = 0; col < 12; col++) {
    arr.push(3 * col + 3);
    arr.push(3 * col + 2);
    arr.push(3 * col + 1);
  }
  return arr;
})();

function pocketBadgeClasses(num: number): string {
  const c = getPocketColor(num);
  if (c === 'green') return 'bg-emerald-600 text-white border-emerald-400/50';
  if (c === 'red') return 'bg-red-600 text-white border-red-400/40';
  return 'bg-slate-800 text-slate-100 border-slate-600/80';
}

export const RouletteKeypad: React.FC<RouletteKeypadProps> = ({
  spins,
  observeOnly,
  onToggleObserveOnly,
  onTapNumber,
  onUndo,
  onRequestReset,
  onRunDemoSix,
}) => {
  const lastSix = spins.slice(-6).reverse();
  const latest = spins.length > 0 ? spins[spins.length - 1] : null;

  return (
    <section
      id="keypad"
      className="rounded-xl bg-[#0F1622] border border-slate-800 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-base font-bold text-slate-100 tracking-tight whitespace-nowrap">
            Tap Spin Result (0–36)
          </h2>
          {latest !== null && (
            <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
              Last: <strong className="text-amber-400 font-bold">#{latest.number}</strong> · T{latest.terminal}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Bet Live vs Observe (₹0) Streak Shield Toggle */}
          <div className="flex items-center gap-1 p-0.5 bg-[#080C12] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => onToggleObserveOnly(false)}
              className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                !observeOnly
                  ? 'bg-emerald-600 text-white font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Play className="w-3 h-3" />
              <span>Bet Live</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleObserveOnly(true)}
              className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                observeOnly
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Observe ₹0</span>
            </button>
          </div>

          {spins.length === 0 && (
            <button
              type="button"
              onClick={onRunDemoSix}
              className="tap-press min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Sample 6</span>
            </button>
          )}
          <button
            type="button"
            onClick={onUndo}
            disabled={spins.length === 0}
            className="tap-press min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={onRequestReset}
            disabled={spins.length === 0}
            className="tap-press min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-950/70 disabled:opacity-40 disabled:pointer-events-none border border-slate-700 hover:border-rose-700/70 text-xs font-semibold text-rose-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {observeOnly && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>
            <strong>Observe Mode (₹0 stake)</strong> — logging spin results into the 6-algorithm engine without risking balance.
          </span>
          <button
            type="button"
            onClick={() => onToggleObserveOnly(false)}
            className="text-amber-300 underline font-semibold whitespace-nowrap cursor-pointer"
          >
            Resume Bet
          </button>
        </div>
      )}

      {/* European 0 + 12x3 table grid */}
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[540px] flex items-stretch gap-1.5">
          <button
            type="button"
            onClick={() => onTapNumber(0)}
            className="tap-press w-12 shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/50 font-mono text-base font-extrabold text-white flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
            aria-label="Tap roulette result 0"
          >
            0
          </button>

          <div className="flex-1 grid grid-cols-12 grid-rows-3 grid-flow-col gap-1.5">
            {KEYPAD_NUMBERS.map((num) => {
              const isRed = RED_NUMBERS.has(num);
              const isLatest = latest?.number === num;
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => onTapNumber(num)}
                  className={`tap-press min-h-[44px] rounded-lg font-mono tabular-nums text-sm font-bold border flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    isRed
                      ? 'bg-red-600 hover:bg-red-500 border-red-400/40 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-600/80 text-slate-100'
                  } ${isLatest ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-[#0F1622]' : ''}`}
                  aria-label={`Tap roulette result ${num}`}
                >
                  {num}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Last 6 Results Stream */}
      <div className="mt-3.5 pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
          Last 6 Live Window ({Math.min(spins.length, 6)}/6)
        </span>
        {lastSix.length === 0 ? (
          <p className="text-xs text-slate-500">
            Tap any spin result above (for example, 0) to start live −18 / +18 offset analysis.
          </p>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto py-0.5">
            {lastSix.map((spin, idx) => (
              <div
                key={spin.spinNo}
                className="inline-flex items-center gap-1.5 shrink-0 font-mono tabular-nums"
              >
                <div className="flex flex-col items-center">
                  <span
                    className={`w-8 h-8 rounded-md text-xs font-extrabold flex items-center justify-center border ${pocketBadgeClasses(
                      spin.number
                    )} ${idx === 0 ? 'ring-2 ring-amber-400' : ''}`}
                  >
                    {spin.number}
                  </span>
                  <span
                    className={`text-[10px] mt-0.5 font-semibold ${
                      spin.offsetFromPrev === null
                        ? 'text-slate-500'
                        : spin.offsetFromPrev > 0
                        ? 'text-emerald-400'
                        : spin.offsetFromPrev < 0
                        ? 'text-sky-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {formatSignedOffset(spin.offsetFromPrev)}
                  </span>
                </div>
                {idx < lastSix.length - 1 && (
                  <span className="text-slate-600 text-xs mb-3" aria-hidden="true">
                    ←
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
