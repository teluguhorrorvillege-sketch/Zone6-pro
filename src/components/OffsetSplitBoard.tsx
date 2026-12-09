import React from 'react';
import {
  formatSignedOffset,
  getPocketColor,
  LiveAnalysisResult,
  SidePrediction,
} from '../types/roulette';

interface OffsetSplitBoardProps {
  analysis: LiveAnalysisResult | null;
}

function pocketMiniClass(num: number): string {
  const c = getPocketColor(num);
  if (c === 'green') return 'bg-emerald-600 text-white';
  if (c === 'red') return 'bg-red-600 text-white';
  return 'bg-slate-800 text-slate-100';
}

export const OffsetSplitBoard: React.FC<OffsetSplitBoardProps> = ({ analysis }) => {
  const recentSet = new Set<number>(analysis?.lastSixSpins.map((s) => s.number) ?? []);

  const renderSideOffsetMap = (
    sidePred: SidePrediction,
    isProbable: boolean,
    coreColorClass: string,
    nbrColorClass: string,
    headerAccent: string
  ) => {
    const coreSet = new Set<number>(sidePred.coreNumbers3);
    const n9Set = new Set<number>(sidePred.numbers9);

    return (
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className={`text-sm font-bold ${headerAccent} whitespace-nowrap`}>
              {sidePred.sideLabel}
            </h3>
            <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
              3 Targets × n1 = 9 Nos
            </span>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
            {isProbable ? (
              <strong className="text-amber-400">Next Probable Side</strong>
            ) : (
              `${sidePred.recentHitsInSide} hits / last 6`
            )}
          </span>
        </div>

        {/* 3 Target Triplets with n1 (±1 neighbor) */}
        <div className="grid grid-cols-3 gap-2">
          {sidePred.targets3.map((t, idx) => (
            <div
              key={`${sidePred.side}-${t.core}`}
              className="rounded-lg bg-[#080C12] border border-slate-800 p-2.5 text-center space-y-1.5"
            >
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>T{idx + 1}</span>
                <span>{t.reasonTag}</span>
              </div>
              <div className="flex items-center justify-center gap-1 font-mono tabular-nums">
                <span
                  className={`w-6 h-6 rounded text-[11px] font-bold flex items-center justify-center border border-slate-700 ${pocketMiniClass(
                    t.leftNeighbor
                  )}`}
                >
                  {t.leftNeighbor}
                </span>
                <span
                  className={`w-8 h-8 rounded-md text-xs font-extrabold flex items-center justify-center border-2 ${coreColorClass} ${pocketMiniClass(
                    t.core
                  )}`}
                >
                  {t.core}
                </span>
                <span
                  className={`w-6 h-6 rounded text-[11px] font-bold flex items-center justify-center border border-slate-700 ${pocketMiniClass(
                    t.rightNeighbor
                  )}`}
                >
                  {t.rightNeighbor}
                </span>
              </div>
              <div className="text-[10px] font-mono tabular-nums text-slate-400">
                {t.core} with n1 ({t.triplet.join('·')})
              </div>
            </div>
          ))}
        </div>

        {/* Full 18-offset ruler for this side (1..18) showing exactly which 9 pockets are covered */}
        <div className="grid grid-cols-6 sm:grid-cols-9 gap-1">
          {sidePred.all18Numbers.map((pocketNum, i) => {
            const off = sidePred.all18Offsets[i];
            const isCore = coreSet.has(pocketNum);
            const isNbr = n9Set.has(pocketNum) && !isCore;
            const isRecentHit = recentSet.has(pocketNum);

            return (
              <div
                key={`${sidePred.side}-off-${off}`}
                className={`rounded-md py-1 px-0.5 text-center font-mono tabular-nums border ${
                  isCore
                    ? `bg-slate-900 ${coreColorClass}`
                    : isNbr
                    ? `bg-slate-900/70 ${nbrColorClass}`
                    : 'bg-[#080C12] border-slate-800/80 opacity-60'
                }`}
              >
                <div className="text-[9px] text-slate-400 leading-none mb-1">
                  {formatSignedOffset(off)}
                </div>
                <div
                  className={`mx-auto w-6 h-6 rounded text-[11px] font-bold flex items-center justify-center ${pocketMiniClass(
                    pocketNum
                  )}`}
                >
                  {pocketNum}
                </div>
                <div className="text-[8px] mt-0.5 leading-none font-semibold">
                  {isCore ? (
                    <span className="text-amber-300">CORE</span>
                  ) : isNbr ? (
                    <span className="text-slate-300">n1</span>
                  ) : isRecentHit ? (
                    <span className="text-emerald-400">hit</span>
                  ) : (
                    <span className="text-slate-600">·</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section
      id="offset-map"
      className="rounded-xl bg-[#0F1622] border border-slate-800 p-4 sm:p-5 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100 tracking-tight">
            −18 / +18 Offset Distance Map (Left 9 + Right 9)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {analysis
              ? `Ref #${analysis.refNumber} · Predicted jump distance ${formatSignedOffset(
                  analysis.distanceMetrics.predictedSignedDistance
                )} · 3 non-overlapping n1 centers on each side = 18 unique pockets`
              : 'Tap any spin result (example: 0) to view the Left (−1..−18) 9 numbers and Right (+1..+18) 9 numbers'}
          </p>
        </div>
      </div>

      {!analysis ? (
        <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-800 rounded-lg">
          Tap <span className="font-mono text-emerald-400">0</span> or any spin result above to calculate −18 / +18 offsets with Left 9 (`−` side) and Right 9 (`+` side).
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {renderSideOffsetMap(
            analysis.minusSide,
            analysis.probableSide === 'MINUS',
            'border-sky-400',
            'border-sky-700/70',
            'text-sky-400'
          )}
          {renderSideOffsetMap(
            analysis.plusSide,
            analysis.probableSide === 'PLUS',
            'border-emerald-400',
            'border-emerald-700/70',
            'text-emerald-400'
          )}
        </div>
      )}
    </section>
  );
};
