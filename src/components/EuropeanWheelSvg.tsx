import React from 'react';
import {
  EUROPEAN_WHEEL,
  formatSignedOffset,
  LiveAnalysisResult,
  RED_NUMBERS,
  signedWheelOffset,
} from '../types/roulette';

interface EuropeanWheelSvgProps {
  analysis: LiveAnalysisResult | null;
  onSelectPocket: (num: number) => void;
}

export const EuropeanWheelSvg: React.FC<EuropeanWheelSvgProps> = ({
  analysis,
  onSelectPocket,
}) => {
  const cx = 160;
  const cy = 160;
  const rOuterArc = 152;
  const rOut = 142;
  const rIn = 96;
  const rTxt = 120;
  const step = 360 / 37;

  const refNum = analysis?.refNumber ?? null;
  const prevNum = analysis?.prevNumber ?? null;
  const minusCoreSet = new Set<number>(analysis?.minusSide.coreNumbers3 ?? []);
  const minus9Set = new Set<number>(analysis?.minusSide.numbers9 ?? []);
  const plusCoreSet = new Set<number>(analysis?.plusSide.coreNumbers3 ?? []);
  const plus9Set = new Set<number>(analysis?.plusSide.numbers9 ?? []);
  const activeBetSet = new Set<number>(analysis?.activeBetNumbers ?? []);

  // Compute subtle curved jump vector from previous spin -> latest spin on the fixed wheel
  let jumpVectorPath: string | null = null;
  let jumpVectorColor = '#F59E0B';
  if (prevNum !== null && refNum !== null && prevNum !== refNum) {
    const pIdx = EUROPEAN_WHEEL.indexOf(prevNum);
    const cIdx = EUROPEAN_WHEEL.indexOf(refNum);
    const aPrev = ((pIdx * step + 90) * Math.PI) / 180;
    const aCurr = ((cIdx * step + 90) * Math.PI) / 180;
    const rVec = 82;
    const x1 = cx + rVec * Math.cos(aPrev);
    const y1 = cy + rVec * Math.sin(aPrev);
    const x2 = cx + rVec * Math.cos(aCurr);
    const y2 = cy + rVec * Math.sin(aCurr);
    jumpVectorPath = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx} ${cy} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    const signedJ = signedWheelOffset(prevNum, refNum);
    jumpVectorColor = signedJ >= 0 ? '#34D399' : '#38BDF8';
  }

  return (
    <div className="flex flex-col items-center">
      <div className="w-full max-w-[310px] aspect-square">
        <svg
          viewBox="0 0 320 320"
          className="w-full h-full select-none"
          role="img"
          aria-label="Fixed stick-on European roulette wheel with 0 permanently locked at bottom, Left minus-side 9 and Right plus-side 9 targets"
        >
          <defs>
            <marker
              id="jumpArrowHead"
              markerWidth="6"
              markerHeight="6"
              refX="4"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 6 3, 0 6" fill={jumpVectorColor} />
            </marker>
          </defs>

          <circle cx={cx} cy={cy} r="156" fill="#080C12" stroke="#1E293B" strokeWidth="1.5" />

          {/* FIXED STICK-ON WHEEL: idx 0 (Zero) permanently locked at +90 deg (6 o'clock / Bottom) */}
          {EUROPEAN_WHEEL.map((num, idx) => {
            const startDeg = idx * step + 90 - step / 2;
            const endDeg = (idx + 1) * step + 90 - step / 2;
            const midDeg = idx * step + 90;

            const a1 = (startDeg * Math.PI) / 180;
            const a2 = (endDeg * Math.PI) / 180;
            const aMid = (midDeg * Math.PI) / 180;

            const offset = refNum !== null ? signedWheelOffset(refNum, num) : 0;
            const isLast = refNum === num;
            const isPrev = prevNum === num && prevNum !== refNum;
            const isMinusCore = minusCoreSet.has(num);
            const isMinusNbr = minus9Set.has(num) && !isMinusCore;
            const isPlusCore = plusCoreSet.has(num);
            const isPlusNbr = plus9Set.has(num) && !isPlusCore;
            const isActiveBet = activeBetSet.has(num);

            let arcColor = '#334155';
            if (refNum !== null) {
              if (offset === 0) arcColor = '#F59E0B';
              else if (offset < 0) arcColor = '#0EA5E9';
              else arcColor = '#10B981';
            }

            const ax1 = cx + rOuterArc * Math.cos(a1);
            const ay1 = cy + rOuterArc * Math.sin(a1);
            const ax2 = cx + rOuterArc * Math.cos(a2);
            const ay2 = cy + rOuterArc * Math.sin(a2);

            const x1o = cx + rOut * Math.cos(a1);
            const y1o = cy + rOut * Math.sin(a1);
            const x2o = cx + rOut * Math.cos(a2);
            const y2o = cy + rOut * Math.sin(a2);
            const x1i = cx + rIn * Math.cos(a2);
            const y1i = cy + rIn * Math.sin(a2);
            const x2i = cx + rIn * Math.cos(a1);
            const y2i = cy + rIn * Math.sin(a1);

            let fill = num === 0 ? '#047857' : RED_NUMBERS.has(num) ? '#991B1B' : '#1E293B';
            let textFill = '#F8FAFC';

            if (isMinusCore) {
              fill = isActiveBet ? '#38BDF8' : '#0369A1';
              textFill = isActiveBet ? '#080C12' : '#E0F2FE';
            } else if (isMinusNbr) {
              fill = isActiveBet ? '#0284C7' : '#0C4A6E';
              textFill = '#F0F9FF';
            } else if (isPlusCore) {
              fill = isActiveBet ? '#34D399' : '#047857';
              textFill = isActiveBet ? '#080C12' : '#ECFDF5';
            } else if (isPlusNbr) {
              fill = isActiveBet ? '#059669' : '#064E3B';
              textFill = '#ECFDF5';
            }

            const pocketPath = `M ${x1o.toFixed(1)} ${y1o.toFixed(1)} A ${rOut} ${rOut} 0 0 1 ${x2o.toFixed(1)} ${y2o.toFixed(1)} L ${x1i.toFixed(1)} ${y1i.toFixed(1)} A ${rIn} ${rIn} 0 0 0 ${x2i.toFixed(1)} ${y2i.toFixed(1)} Z`;
            const arcPath = `M ${ax1.toFixed(1)} ${ay1.toFixed(1)} A ${rOuterArc} ${rOuterArc} 0 0 1 ${ax2.toFixed(1)} ${ay2.toFixed(1)}`;

            const tx = cx + rTxt * Math.cos(aMid);
            const ty = cy + rTxt * Math.sin(aMid);
            // Fixed stick-on wheel: 0 at bottom (idx=0) sits strictly upright (0 deg)
            const rot = (idx * step) % 360;

            const isZoneDivider =
              refNum !== null &&
              (offset === 6 || offset === 12 || offset === 18 || offset === -6 || offset === -12);

            return (
              <g
                key={num}
                onClick={() => onSelectPocket(num)}
                className="cursor-pointer group"
              >
                <path
                  d={arcPath}
                  fill="none"
                  stroke={arcColor}
                  strokeWidth={isActiveBet ? '4' : '2'}
                  strokeOpacity={isActiveBet ? '1' : '0.42'}
                />
                <path
                  d={pocketPath}
                  fill={fill}
                  stroke={isLast ? '#F59E0B' : '#080C12'}
                  strokeWidth={isLast ? '2.4' : '1'}
                  className="transition-opacity duration-150 group-hover:opacity-85"
                />
                {isZoneDivider && (
                  <line
                    x1={(cx + rIn * Math.cos(a2)).toFixed(1)}
                    y1={(cy + rIn * Math.sin(a2)).toFixed(1)}
                    x2={(cx + (rOuterArc + 2) * Math.cos(a2)).toFixed(1)}
                    y2={(cy + (rOuterArc + 2) * Math.sin(a2)).toFixed(1)}
                    stroke="#64748B"
                    strokeWidth="1.1"
                    strokeDasharray="2 2"
                  />
                )}
                {isPrev && (
                  <circle
                    cx={(cx + 88 * Math.cos(aMid)).toFixed(1)}
                    cy={(cy + 88 * Math.sin(aMid)).toFixed(1)}
                    r="2.8"
                    fill="#94A3B8"
                  />
                )}
                {isLast && (
                  <circle
                    cx={(cx + 88 * Math.cos(aMid)).toFixed(1)}
                    cy={(cy + 88 * Math.sin(aMid)).toFixed(1)}
                    r="4.2"
                    fill="#F59E0B"
                  />
                )}
                <text
                  x={tx.toFixed(1)}
                  y={ty.toFixed(1)}
                  fill={textFill}
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="10"
                  fontWeight={isMinusCore || isPlusCore || isLast || num === 0 ? '800' : '600'}
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${rot.toFixed(1)}, ${tx.toFixed(1)}, ${ty.toFixed(1)})`}
                >
                  {num}
                </text>
              </g>
            );
          })}

          {/* Inner hub + Jump Vector curve */}
          <circle cx={cx} cy={cy} r="72" fill="#0F1622" stroke="#1E293B" strokeWidth="1.5" />
          {jumpVectorPath && (
            <path
              d={jumpVectorPath}
              fill="none"
              stroke={jumpVectorColor}
              strokeWidth="1.6"
              strokeDasharray="3 3"
              strokeOpacity="0.65"
              markerEnd="url(#jumpArrowHead)"
            />
          )}

          <text
            x={cx}
            y={cy - 22}
            fill="#94A3B8"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9.6"
            fontWeight="600"
            textAnchor="middle"
          >
            {analysis
              ? `Ref #${analysis.refNumber} · Dist ${formatSignedOffset(
                  analysis.distanceMetrics.predictedSignedDistance
                )}`
              : 'Stick-On Wheel · 0 Bottom'}
          </text>
          <text
            x={cx}
            y={cy - 1}
            fill="#F8FAFC"
            fontFamily="Outfit, sans-serif"
            fontSize="13.5"
            fontWeight="700"
            textAnchor="middle"
          >
            {analysis ? analysis.activeEvidence.label : 'Tap Spin'}
          </text>
          <text
            x={cx}
            y={cy + 18}
            fill={
              analysis?.signalStatus === 'WAIT_RELOCK'
                ? '#FB7185'
                : analysis?.signalStatus === 'STRONG_PLAY'
                ? '#34D399'
                : '#F59E0B'
            }
            fontFamily="JetBrains Mono, monospace"
            fontSize="10.2"
            fontWeight="700"
            textAnchor="middle"
          >
            {analysis
              ? analysis.signalStatus === 'WAIT_RELOCK'
                ? 'WAIT · OBSERVE ₹0'
                : analysis.coverageMode === 'BOTH_18'
                ? 'Left 9 + Right 9'
                : analysis.probableSide === 'MINUS'
                ? 'Left (−) 9 Active'
                : 'Right (+) 9 Active'
              : '−9 Left · +9 Right'}
          </text>

          {/* Bottom fixed 0 anchor indicator */}
          <polygon points="160,231 155,223 165,223" fill="#10B981" />
        </svg>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block" />
          <span>Left (−) 3×n1 = 9</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" />
          <span>Right (+) 3×n1 = 9</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" />
          <span>Last Spin</span>
        </span>
      </div>
    </div>
  );
};
