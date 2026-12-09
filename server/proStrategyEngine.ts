import {
  EUROPEAN_WHEEL,
  formatSignedOffset,
  getWheelIndex,
  signedWheelOffset,
} from '../src/types/roulette.ts';
import type {
  AnalysisFilterMode,
  BetCoverageMode,
  DistanceMetrics,
  GameModeId,
  LiveAnalysisResult,
  ModeEvidence,
  N1TargetTriplet,
  OffsetBand,
  PlaySignalStatus,
  ProSniperPocket,
  SidePrediction,
  SpinRecord,
  TableRegime,
  WheelSectorId,
  WheelSide,
} from '../src/types/roulette.ts';

const VOISINS_SET = new Set<number>([
  22, 18, 29, 7, 28, 12, 35, 3, 26, 0, 32, 15, 19, 4, 21, 2, 25,
]);
const TIERS_SET = new Set<number>([
  27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33,
]);

const MIRROR_FACE_MAP: Record<number, number> = {
  6: 9,
  9: 6,
  12: 21,
  21: 12,
  13: 31,
  31: 13,
  16: 19,
  19: 16,
  23: 32,
  32: 23,
  26: 29,
  29: 26,
  0: 10,
  10: 0,
  5: 0,
};

type SubAlgoId =
  | 'PATTERN'
  | 'KALMAN'
  | 'MARKOV'
  | 'PARITY'
  | 'NEIGHBOUR'
  | 'SLEEPER'
  | 'TERMINAL'
  | 'FACES';

function getWheelSector(n: number): WheelSectorId {
  if (VOISINS_SET.has(n)) return 'VOISINS';
  if (TIERS_SET.has(n)) return 'TIERS';
  return 'ORPHELINS';
}

function pocketAtOffset(refNumber: number, offset: number): number {
  const idx = getWheelIndex(refNumber);
  if (idx === -1) return 0;
  const targetIdx = (((idx + offset) % 37) + 37) % 37;
  return EUROPEAN_WHEEL[targetIdx];
}

function getOffsetBand(absOffset: number): OffsetBand {
  if (absOffset <= 6) return 'NEAR';
  if (absOffset <= 12) return 'MID';
  return 'FAR';
}

function getTerminalFamily(terminal: number): number[] {
  const family: number[] = [];
  for (let n = terminal; n <= 36; n += 10) {
    family.push(n);
  }
  return family;
}

function getDozen(n: number): 0 | 1 | 2 | 3 {
  if (n === 0) return 0;
  if (n <= 12) return 1;
  if (n <= 24) return 2;
  return 3;
}

function circularWheelDist(idxA: number, idxB: number): number {
  const d = Math.abs(idxA - idxB);
  return Math.min(d, 37 - d);
}

function pickOptimalThreeCenters(
  offsetScores: Record<number, number>
): [number, number, number] {
  let bestTriple: [number, number, number] = [3, 9, 15];
  let bestTotal = -Infinity;

  for (let a = 2; a <= 11; a++) {
    for (let b = a + 3; b <= 14; b++) {
      for (let c = b + 3; c <= 17; c++) {
        const n1Mass = (k: number) =>
          (offsetScores[k - 1] ?? 0) * 0.96 +
          (offsetScores[k] ?? 0) * 1.04 +
          (offsetScores[k + 1] ?? 0) * 0.96;

        const flatTiebreak =
          ((a <= 6 ? 0.01 : 0) +
            (b >= 7 && b <= 12 ? 0.01 : 0) +
            (c >= 13 ? 0.01 : 0)) *
          0.1;

        const total = n1Mass(a) + n1Mass(b) + n1Mass(c) + flatTiebreak;
        if (total > bestTotal) {
          bestTotal = total;
          bestTriple = [a, b, c];
        }
      }
    }
  }

  return bestTriple;
}

function buildSidePrediction(
  refNumber: number,
  side: WheelSide,
  centerMagnitudes: [number, number, number],
  offsetScores: Record<number, number>,
  reasonTags: [string, string, string],
  recentNums: number[]
): SidePrediction {
  const sign = side === 'PLUS' ? 1 : -1;
  const recentSet = new Set(recentNums);

  const all18Offsets = Array.from({ length: 18 }, (_, i) => sign * (i + 1));
  const all18Numbers = all18Offsets.map((off) => pocketAtOffset(refNumber, off));
  const recentHitsInSide = all18Numbers.reduce(
    (sum, n) => sum + (recentSet.has(n) ? 1 : 0),
    0
  );

  const triplets = centerMagnitudes.map((mag, idx): N1TargetTriplet => {
    const coreOffset = sign * mag;
    const leftOffset = coreOffset - 1;
    const rightOffset = coreOffset + 1;
    const leftNeighbor = pocketAtOffset(refNumber, leftOffset);
    const core = pocketAtOffset(refNumber, coreOffset);
    const rightNeighbor = pocketAtOffset(refNumber, rightOffset);

    return {
      side,
      core,
      leftNeighbor,
      rightNeighbor,
      triplet: [leftNeighbor, core, rightNeighbor],
      coreOffset,
      offsets: [leftOffset, coreOffset, rightOffset],
      band: getOffsetBand(mag),
      reasonTag: reasonTags[idx],
    };
  }) as [N1TargetTriplet, N1TargetTriplet, N1TargetTriplet];

  const coreNumbers3 = [
    triplets[0].core,
    triplets[1].core,
    triplets[2].core,
  ] as [number, number, number];

  const numbers9 = triplets.flatMap((t) => t.triplet);
  const totalScore = centerMagnitudes.reduce(
    (acc, mag) =>
      acc +
      (offsetScores[mag - 1] ?? 0) * 0.96 +
      (offsetScores[mag] ?? 0) * 1.04 +
      (offsetScores[mag + 1] ?? 0) * 0.96,
    0
  );

  return {
    side,
    sideLabel: side === 'MINUS' ? 'Left (− Side)' : 'Right (+ Side)',
    targets3: triplets,
    coreNumbers3,
    numbers9,
    totalScore,
    recentHitsInSide,
    all18Offsets,
    all18Numbers,
  };
}

function computeHotWheelSummary(allNums: number[]): {
  wheelGravitySector: WheelSectorId;
  hotTerminal: number;
  hotPocketsTop3: number[];
  overduePocketsTop3: number[];
} {
  const recent = allNums.slice(-14);
  const sectorScores: Record<WheelSectorId, number> = {
    VOISINS: 0,
    TIERS: 0,
    ORPHELINS: 0,
  };
  const termScores = new Array<number>(10).fill(0);
  const pocketHeat = new Array<number>(37).fill(0);
  const lastSeenGap = new Array<number>(37).fill(allNums.length + 5);

  allNums.forEach((n, idx) => {
    lastSeenGap[n] = allNums.length - 1 - idx;
  });

  recent.forEach((n, idx) => {
    const w = Math.pow(1.22, idx);
    sectorScores[getWheelSector(n)] += w;
    termScores[n % 10] += w;
    const nIdx = getWheelIndex(n);
    for (let p = 0; p <= 36; p++) {
      const pIdx = getWheelIndex(p);
      const d = circularWheelDist(nIdx, pIdx);
      pocketHeat[p] += Math.exp(-(d * d) / 4.2) * w;
    }
  });

  const normSector: Record<WheelSectorId, number> = {
    VOISINS: sectorScores.VOISINS / 17,
    TIERS: sectorScores.TIERS / 12,
    ORPHELINS: sectorScores.ORPHELINS / 8,
  };
  const wheelGravitySector = (['VOISINS', 'TIERS', 'ORPHELINS'] as WheelSectorId[]).reduce(
    (best, sec) => (normSector[sec] > normSector[best] ? sec : best)
  );

  let hotTerminal = recent[recent.length - 1] % 10;
  let bestT = -1;
  for (let t = 0; t < 10; t++) {
    if (termScores[t] > bestT) {
      bestT = termScores[t];
      hotTerminal = t;
    }
  }

  const hotPocketsTop3 = Array.from({ length: 37 }, (_, p) => p)
    .sort((a, b) => pocketHeat[b] - pocketHeat[a])
    .slice(0, 3);

  const overduePocketsTop3 = Array.from({ length: 37 }, (_, p) => p)
    .sort((a, b) => lastSeenGap[b] - lastSeenGap[a])
    .slice(0, 3);

  return { wheelGravitySector, hotTerminal, hotPocketsTop3, overduePocketsTop3 };
}

function estimateKalmanJump(jumps: number[]): {
  velocity: number;
  drift: number;
  projectedAbs: number;
} {
  if (jumps.length === 0) {
    return { velocity: 9, drift: 0, projectedAbs: 9 };
  }
  const absJ = jumps.map((j) => Math.abs(j));
  let x = absJ[0];
  let v = 0;
  const alpha = 0.52;
  const beta = 0.22;

  for (let i = 1; i < absJ.length; i++) {
    const xPred = x + v;
    const residual = absJ[i] - xPred;
    x = xPred + alpha * residual;
    v = v + beta * residual;
  }

  const projectedAbs = Math.max(2, Math.min(17, Math.round(x + v * 0.65)));
  return {
    velocity: Math.round(x * 10) / 10,
    drift: Math.round(v * 10) / 10,
    projectedAbs,
  };
}

function calculateDistanceMetrics(allNums: number[]): DistanceMetrics {
  const windowNums = allNums.slice(-6);
  const { wheelGravitySector, hotTerminal, hotPocketsTop3, overduePocketsTop3 } =
    computeHotWheelSummary(allNums);

  const jumpOffsets: number[] = [];
  for (let i = 1; i < windowNums.length; i++) {
    jumpOffsets.push(signedWheelOffset(windowNums[i - 1], windowNums[i]));
  }

  const allJumps12: number[] = [];
  const w13 = allNums.slice(-13);
  for (let i = 1; i < w13.length; i++) {
    allJumps12.push(signedWheelOffset(w13[i - 1], w13[i]));
  }
  const kalman = estimateKalmanJump(allJumps12);

  if (jumpOffsets.length === 0) {
    return {
      jumpOffsets: [],
      lastJump: null,
      sameDirParityJump: null,
      avgAbsDistance: 9,
      predictedAbsDistance: 9,
      predictedSignedDistance: 9,
      kalmanVelocity: 9,
      kalmanDrift: 0,
      minusJumpCount: 0,
      plusJumpCount: 0,
      distanceTrend: 'Baseline 3-split (±3, ±9, ±15)',
      dominantBand: 'MID',
      volatilityScore: 50,
      wheelGravitySector,
      hotTerminal,
      hotPocketsTop3,
      overduePocketsTop3,
    };
  }

  const absDists = jumpOffsets.map((j) => Math.abs(j));
  const lastJump = jumpOffsets[jumpOffsets.length - 1];
  const sameDirParityJump =
    jumpOffsets.length >= 2 ? jumpOffsets[jumpOffsets.length - 2] : null;
  const minusJumpCount = jumpOffsets.filter((j) => j < 0).length;
  const plusJumpCount = jumpOffsets.filter((j) => j > 0).length;

  let wSum = 0;
  let wTot = 0;
  absDists.forEach((d, idx) => {
    const w = Math.pow(1.45, idx);
    wSum += d * w;
    wTot += w;
  });
  const avgAbsDistance = Math.round(wSum / Math.max(1, wTot));

  const variance =
    absDists.reduce((acc, d) => acc + Math.pow(d - avgAbsDistance, 2), 0) /
    Math.max(1, absDists.length);
  const volatilityScore = Math.min(100, Math.round((Math.sqrt(variance) / 6.5) * 100));

  let predictedAbsDistance = kalman.projectedAbs;
  let distanceTrend = `Kalman velocity ${kalman.velocity} (drift ${
    kalman.drift >= 0 ? '+' : ''
  }${kalman.drift})`;

  if (absDists.length >= 3) {
    const d1 = absDists[absDists.length - 3];
    const d2 = absDists[absDists.length - 2];
    const d3 = absDists[absDists.length - 1];

    if (Math.abs(d3 - d1) <= 3 && Math.abs(d3 - d2) >= 4) {
      predictedAbsDistance = d2;
      distanceTrend = `2-spin CW/CCW cycle (${d1} ↔ ${d2})`;
    } else if (Math.abs(d3 - d2) <= 2 && Math.abs(d2 - d1) <= 2) {
      predictedAbsDistance = Math.round((d2 + d3) / 2);
      distanceTrend = `Locked jump distance (~${predictedAbsDistance} pockets)`;
    } else if (d2 > d1 && d3 > d2) {
      predictedAbsDistance = Math.min(17, Math.max(2, Math.round(d3 + (d3 - d2) * 0.42)));
      distanceTrend = `Expanding jump (${d1} → ${d2} → ${d3})`;
    } else if (d2 < d1 && d3 < d2) {
      predictedAbsDistance = Math.max(2, Math.min(17, Math.round(d3 - (d2 - d3) * 0.42)));
      distanceTrend = `Tightening jump (${d1} → ${d2} → ${d3})`;
    } else {
      predictedAbsDistance = Math.round(avgAbsDistance * 0.55 + kalman.projectedAbs * 0.45);
      distanceTrend = `Kalman ${kalman.velocity} (${kalman.drift >= 0 ? '+' : ''}${kalman.drift}/spin) · last ${formatSignedOffset(lastJump)}`;
    }
  } else {
    predictedAbsDistance = Math.max(2, Math.min(17, avgAbsDistance || 9));
    distanceTrend = `Last jump ${formatSignedOffset(lastJump)} · mean ${avgAbsDistance}`;
  }

  const bandCounts: Record<OffsetBand, number> = { NEAR: 0, MID: 0, FAR: 0 };
  absDists.forEach((d) => {
    bandCounts[getOffsetBand(d)] += 1;
  });
  const dominantBand = (['NEAR', 'MID', 'FAR'] as OffsetBand[]).reduce((best, b) =>
    bandCounts[b] > bandCounts[best] ? b : best
  );

  let alternations = 0;
  for (let i = 1; i < jumpOffsets.length; i++) {
    if (
      (jumpOffsets[i - 1] > 0 && jumpOffsets[i] < 0) ||
      (jumpOffsets[i - 1] < 0 && jumpOffsets[i] > 0)
    ) {
      alternations += 1;
    }
  }
  const altRatio = jumpOffsets.length >= 2 ? alternations / (jumpOffsets.length - 1) : 0;
  let predictedSign = plusJumpCount >= minusJumpCount ? 1 : -1;
  if (jumpOffsets.length >= 3 && altRatio >= 0.68) {
    predictedSign = lastJump >= 0 ? -1 : 1;
  }

  return {
    jumpOffsets,
    lastJump,
    sameDirParityJump,
    avgAbsDistance,
    predictedAbsDistance: Math.max(2, Math.min(17, predictedAbsDistance)),
    predictedSignedDistance: predictedSign * Math.max(2, Math.min(17, predictedAbsDistance)),
    kalmanVelocity: kalman.velocity,
    kalmanDrift: kalman.drift,
    minusJumpCount,
    plusJumpCount,
    distanceTrend,
    dominantBand,
    volatilityScore,
    wheelGravitySector,
    hotTerminal,
    hotPocketsTop3,
    overduePocketsTop3,
  };
}

interface ScorePair {
  minusScores: Record<number, number>;
  plusScores: Record<number, number>;
  reason: string;
  tagPrefix: string;
}

function initOffsetScores(): {
  minusScores: Record<number, number>;
  plusScores: Record<number, number>;
} {
  const minusScores: Record<number, number> = {};
  const plusScores: Record<number, number> = {};
  for (let k = 1; k <= 18; k++) {
    minusScores[k] = 1.0;
    plusScores[k] = 1.0;
  }
  return { minusScores, plusScores };
}

function scoreSubAlgorithm(algo: SubAlgoId, historyNums: number[]): ScorePair {
  const window6 = historyNums.slice(-6);
  const window10 = historyNums.slice(-10);
  const window24 = historyNums.slice(-24);
  const refNumber = historyNums[historyNums.length - 1];
  const metrics = calculateDistanceMetrics(historyNums);
  const jumps6 = metrics.jumpOffsets;

  const { minusScores, plusScores } = initOffsetScores();

  if (algo === 'PATTERN') {
    const jumps8: number[] = [];
    const w9 = historyNums.slice(-9);
    for (let i = 1; i < w9.length; i++) {
      jumps8.push(signedWheelOffset(w9[i - 1], w9[i]));
    }
    const lastAbs = metrics.lastJump !== null ? Math.abs(metrics.lastJump) : 9;
    const predAbs = metrics.predictedAbsDistance;
    const predSign = metrics.predictedSignedDistance >= 0 ? 1 : -1;

    for (let k = 1; k <= 18; k++) {
      const gPred = Math.exp(-Math.pow(k - predAbs, 2) / 4.8) * 32;
      const gLast = Math.exp(-Math.pow(k - lastAbs, 2) / 4.2) * 18;
      if (predSign < 0) {
        minusScores[k] += gPred * 1.25 + gLast;
        plusScores[k] += gPred * 0.78 + gLast;
      } else {
        plusScores[k] += gPred * 1.25 + gLast;
        minusScores[k] += gPred * 0.78 + gLast;
      }

      jumps8.forEach((j, idx) => {
        const w = Math.pow(1.4, idx);
        const absJ = Math.abs(j);
        const sharp = Math.exp(-Math.pow(k - absJ, 2) / 2.6) * 14 * w;
        const soft = Math.exp(-Math.pow(k - absJ, 2) / 7.5) * 6 * w;
        if (j < 0) {
          minusScores[k] += sharp + soft;
          plusScores[k] += soft * 0.55;
        } else if (j > 0) {
          plusScores[k] += sharp + soft;
          minusScores[k] += soft * 0.55;
        } else {
          minusScores[k] += Math.exp(-Math.pow(k - 1, 2) / 2.5) * 12 * w;
          plusScores[k] += Math.exp(-Math.pow(k - 1, 2) / 2.5) * 12 * w;
        }
      });
    }

    return {
      minusScores,
      plusScores,
      reason: `${metrics.distanceTrend}`,
      tagPrefix: 'Pat',
    };
  }

  if (algo === 'KALMAN') {
    const jumps16: number[] = [];
    const w17 = historyNums.slice(-17);
    for (let i = 1; i < w17.length; i++) {
      jumps16.push(signedWheelOffset(w17[i - 1], w17[i]));
    }

    const sameDirStream: number[] = [];
    const oppDirStream: number[] = [];
    for (let i = 0; i < jumps16.length; i++) {
      const stepsFromNext = jumps16.length - i;
      if (stepsFromNext % 2 === 0) sameDirStream.push(jumps16[i]);
      else oppDirStream.push(jumps16[i]);
    }

    const kOverall = estimateKalmanJump(jumps16);
    const kSameDir = estimateKalmanJump(sameDirStream.length >= 2 ? sameDirStream : jumps16);
    const kOppDir = estimateKalmanJump(oppDirStream.length >= 2 ? oppDirStream : jumps16);

    let signedVel = 0;
    sameDirStream.slice(-4).forEach((j, idx) => {
      signedVel += j * Math.pow(1.35, idx);
    });
    const preferPlus = signedVel >= 0;

    for (let k = 1; k <= 18; k++) {
      const pSame = Math.exp(-Math.pow(k - kSameDir.projectedAbs, 2) / 3.2) * 38;
      const pAll = Math.exp(-Math.pow(k - kOverall.projectedAbs, 2) / 4.4) * 26;
      const pOpp = Math.exp(-Math.pow(k - kOppDir.projectedAbs, 2) / 5.5) * 14;

      if (preferPlus) {
        plusScores[k] += pSame * 1.28 + pAll + pOpp * 0.6;
        minusScores[k] += pSame * 0.72 + pAll + pOpp;
      } else {
        minusScores[k] += pSame * 1.28 + pAll + pOpp * 0.6;
        plusScores[k] += pSame * 0.72 + pAll + pOpp;
      }
    }

    return {
      minusScores,
      plusScores,
      reason: `Kalman drift ${kSameDir.velocity} (${kSameDir.drift >= 0 ? '+' : ''}${kSameDir.drift}) → target ${preferPlus ? '+' : '−'}${kSameDir.projectedAbs}`,
      tagPrefix: 'Klm',
    };
  }

  if (algo === 'MARKOV') {
    const allJumps: number[] = [];
    for (let i = 1; i < window24.length; i++) {
      allJumps.push(signedWheelOffset(window24[i - 1], window24[i]));
    }
    const lastJ = allJumps.length > 0 ? allJumps[allJumps.length - 1] : 0;
    const currBand = getOffsetBand(Math.abs(lastJ));
    const currSign = lastJ >= 0 ? 1 : -1;
    const currSector = getWheelSector(refNumber);

    const exactMatched: { jump: number; weight: number }[] = [];
    const bandMatched: { jump: number; weight: number }[] = [];
    for (let i = 0; i < allJumps.length - 1; i++) {
      const recW = Math.pow(1.18, i);
      const b = getOffsetBand(Math.abs(allJumps[i]));
      const s = allJumps[i] >= 0 ? 1 : -1;
      if (b === currBand && s === currSign) {
        exactMatched.push({ jump: allJumps[i + 1], weight: recW * 1.45 });
      } else if (b === currBand) {
        bandMatched.push({ jump: allJumps[i + 1], weight: recW * 0.85 });
      }
    }

    const sectorNextCounts: Record<WheelSectorId, number> = {
      VOISINS: 0.2,
      TIERS: 0.2,
      ORPHELINS: 0.2,
    };
    for (let i = 0; i < window24.length - 1; i++) {
      if (getWheelSector(window24[i]) === currSector) {
        sectorNextCounts[getWheelSector(window24[i + 1])] += Math.pow(1.16, i);
      }
    }
    const hotNextSector = (['VOISINS', 'TIERS', 'ORPHELINS'] as WheelSectorId[]).reduce(
      (best, sec) => (sectorNextCounts[sec] > sectorNextCounts[best] ? sec : best)
    );

    const combinedMatches = [...exactMatched, ...bandMatched];
    for (let k = 1; k <= 18; k++) {
      combinedMatches.forEach(({ jump, weight }) => {
        const absNJ = Math.abs(jump);
        const boost = Math.exp(-Math.pow(k - absNJ, 2) / 3.4) * 24 * weight;
        if (jump < 0) {
          minusScores[k] += boost;
          plusScores[k] += boost * 0.28;
        } else if (jump > 0) {
          plusScores[k] += boost;
          minusScores[k] += boost * 0.28;
        } else if (k <= 2) {
          minusScores[k] += 18 * weight;
          plusScores[k] += 18 * weight;
        }
      });

      const mCore = pocketAtOffset(refNumber, -k);
      const pCore = pocketAtOffset(refNumber, k);
      if (getWheelSector(mCore) === hotNextSector) minusScores[k] += 16;
      if (getWheelSector(pCore) === hotNextSector) plusScores[k] += 16;
    }

    const lastMatched = exactMatched[exactMatched.length - 1] ?? bandMatched[bandMatched.length - 1];
    return {
      minusScores,
      plusScores,
      reason: lastMatched
        ? `${currSign > 0 ? '+' : '−'}${currBand} state → ${formatSignedOffset(lastMatched.jump)} · ${hotNextSector}`
        : `Sector Markov ${currSector} → ${hotNextSector}`,
      tagPrefix: 'Mkv',
    };
  }

  if (algo === 'PARITY') {
    const allJumps: number[] = [];
    const w12 = historyNums.slice(-12);
    for (let i = 1; i < w12.length; i++) {
      allJumps.push(signedWheelOffset(w12[i - 1], w12[i]));
    }

    const sameDir2Step: number[] = [];
    const oppDir1Step: number[] = [];
    for (let idx = allJumps.length - 1; idx >= 0; idx--) {
      const stepsBack = allJumps.length - idx;
      if (stepsBack % 2 === 0) sameDir2Step.push(allJumps[idx]);
      else oppDir1Step.push(allJumps[idx]);
    }

    let parityConsistency = 0;
    let streakConsistency = 0;
    for (let i = 2; i < allJumps.length; i++) {
      if (Math.abs(Math.abs(allJumps[i]) - Math.abs(allJumps[i - 2])) <= 4) {
        parityConsistency += 1;
      }
      if (Math.abs(Math.abs(allJumps[i]) - Math.abs(allJumps[i - 1])) <= 4) {
        streakConsistency += 1;
      }
    }
    const use2StepPrimary = parityConsistency >= streakConsistency;

    for (let k = 1; k <= 18; k++) {
      sameDir2Step.forEach((j, i) => {
        const w = Math.pow(0.7, i) * (use2StepPrimary ? 1.3 : 0.7);
        const absJ = Math.abs(j);
        const boost = Math.exp(-Math.pow(k - absJ, 2) / 3.6) * 38 * w;
        if (j < 0) {
          minusScores[k] += boost;
          plusScores[k] += boost * 0.35;
        } else if (j > 0) {
          plusScores[k] += boost;
          minusScores[k] += boost * 0.35;
        }
      });

      oppDir1Step.slice(0, 3).forEach((j, i) => {
        const w = Math.pow(0.68, i) * (use2StepPrimary ? 0.55 : 1.25);
        const absJ = Math.abs(j);
        const boost = Math.exp(-Math.pow(k - absJ, 2) / 4.2) * 32 * w;
        if (j < 0) {
          minusScores[k] += boost;
          plusScores[k] += boost * 0.45;
        } else if (j > 0) {
          plusScores[k] += boost;
          minusScores[k] += boost * 0.45;
        }
      });
    }

    const leadJ = use2StepPrimary ? sameDir2Step[0] : oppDir1Step[0];
    return {
      minusScores,
      plusScores,
      reason:
        leadJ !== undefined
          ? `${use2StepPrimary ? '2-step CW/CCW (t−2)' : '1-step Momentum (t−1)'} locked at ${formatSignedOffset(leadJ)}`
          : 'Tracking CW/CCW dealer spin cycle',
      tagPrefix: 'Dir',
    };
  }

  if (algo === 'NEIGHBOUR') {
    const w20 = historyNums.slice(-20);
    const pocketDensity = new Array<number>(37).fill(0);
    const sectorWeight: Record<WheelSectorId, number> = {
      VOISINS: 0,
      TIERS: 0,
      ORPHELINS: 0,
    };

    w20.forEach((histNum, i) => {
      const recencyW = Math.pow(1.26, i);
      const hIdx = getWheelIndex(histNum);
      sectorWeight[getWheelSector(histNum)] += recencyW;

      for (let p = 0; p <= 36; p++) {
        const pIdx = getWheelIndex(p);
        const d = circularWheelDist(pIdx, hIdx);
        const sharp = Math.exp(-(d * d) / 2.2) * 20;
        const arc = Math.exp(-(d * d) / 7.2) * 9;
        pocketDensity[p] += (sharp + arc) * recencyW;
      }
    });

    const normSec: Record<WheelSectorId, number> = {
      VOISINS: sectorWeight.VOISINS / 17,
      TIERS: sectorWeight.TIERS / 12,
      ORPHELINS: sectorWeight.ORPHELINS / 8,
    };
    const hotSector = (['VOISINS', 'TIERS', 'ORPHELINS'] as WheelSectorId[]).reduce(
      (best, sec) => (normSec[sec] > normSec[best] ? sec : best)
    );

    for (let k = 1; k <= 18; k++) {
      const mPocket = pocketAtOffset(refNumber, -k);
      const pPocket = pocketAtOffset(refNumber, k);

      minusScores[k] += pocketDensity[mPocket];
      plusScores[k] += pocketDensity[pPocket];

      if (getWheelSector(mPocket) === hotSector) minusScores[k] += 18;
      if (getWheelSector(pPocket) === hotSector) plusScores[k] += 18;
    }

    return {
      minusScores,
      plusScores,
      reason: `Physical Wheel Gravity · ${hotSector} hot pockets (${metrics.hotPocketsTop3.join(', ')})`,
      tagPrefix: 'Sec',
    };
  }

  if (algo === 'SLEEPER') {
    const w18 = historyNums.slice(-18);
    const freq = new Array<number>(37).fill(0);
    const lastGap = new Array<number>(37).fill(w18.length + 4);
    w18.forEach((n, idx) => {
      freq[n] += 1;
      lastGap[n] = w18.length - 1 - idx;
    });

    const bandRecentCount: Record<OffsetBand, number> = { NEAR: 0, MID: 0, FAR: 0 };
    const w9 = historyNums.slice(-9);
    for (let i = 1; i < w9.length; i++) {
      bandRecentCount[getOffsetBand(Math.abs(signedWheelOffset(w9[i - 1], w9[i])))] += 1;
    }
    const dueBand = (['NEAR', 'MID', 'FAR'] as OffsetBand[]).reduce((least, b) =>
      bandRecentCount[b] < bandRecentCount[least] ? b : least
    );

    const sideReboundBoostMinus = metrics.plusJumpCount >= metrics.minusJumpCount + 2 ? 16 : 0;
    const sideReboundBoostPlus = metrics.minusJumpCount >= metrics.plusJumpCount + 2 ? 16 : 0;

    for (let k = 1; k <= 18; k++) {
      const mPocket = pocketAtOffset(refNumber, -k);
      const pPocket = pocketAtOffset(refNumber, k);
      const band = getOffsetBand(k);

      if (band === dueBand) {
        minusScores[k] += 22;
        plusScores[k] += 22;
      }
      minusScores[k] += sideReboundBoostMinus;
      plusScores[k] += sideReboundBoostPlus;

      if (freq[mPocket] >= 2) minusScores[k] += 28 + freq[mPocket] * 8;
      else if (lastGap[mPocket] >= 12) minusScores[k] += 16;

      if (freq[pPocket] >= 2) plusScores[k] += 28 + freq[pPocket] * 8;
      else if (lastGap[pPocket] >= 12) plusScores[k] += 16;
    }

    const repeaters = Array.from({ length: 37 }, (_, p) => p)
      .filter((p) => freq[p] >= 2)
      .slice(0, 3);

    return {
      minusScores,
      plusScores,
      reason:
        repeaters.length > 0
          ? `Due ${dueBand} rebound + Law-of-3 repeaters (${repeaters.join(', ')})`
          : `Due ${dueBand} band mean-reversion · cold pockets (${metrics.overduePocketsTop3.join(', ')})`,
      tagPrefix: 'Rev',
    };
  }

  if (algo === 'TERMINAL') {
    const termWeights = new Map<number, number>();
    const dozenWeights: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };

    window10.forEach((n, idx) => {
      const w = Math.pow(1.28, idx);
      const t = n % 10;
      termWeights.set(t, (termWeights.get(t) ?? 0) + w);
      dozenWeights[getDozen(n)] += w;
    });

    let hotT = refNumber % 10;
    let bestW = -1;
    termWeights.forEach((w, t) => {
      if (w > bestW) {
        bestW = w;
        hotT = t;
      }
    });

    const hotDozen = ([1, 2, 3] as const).reduce((best, d) =>
      dozenWeights[d] > dozenWeights[best] ? d : best
    );

    const hotFamily = new Set(getTerminalFamily(hotT));
    const adjFamily = new Set([
      ...getTerminalFamily((hotT + 1) % 10),
      ...getTerminalFamily((hotT + 9) % 10),
    ]);

    for (let k = 1; k <= 18; k++) {
      const mPocket = pocketAtOffset(refNumber, -k);
      const pPocket = pocketAtOffset(refNumber, k);

      if (hotFamily.has(mPocket)) minusScores[k] += 48;
      else if (adjFamily.has(mPocket)) minusScores[k] += 20;
      if (getDozen(mPocket) === hotDozen) minusScores[k] += 12;

      if (hotFamily.has(pPocket)) plusScores[k] += 48;
      else if (adjFamily.has(pPocket)) plusScores[k] += 20;
      if (getDozen(pPocket) === hotDozen) plusScores[k] += 12;
    }

    return {
      minusScores,
      plusScores,
      reason: `Terminal T${hotT} (${getTerminalFamily(hotT).join(',')}) + Dozen D${hotDozen}`,
      tagPrefix: `T${hotT}`,
    };
  }

  const mirrorOfLast = MIRROR_FACE_MAP[refNumber];
  const compOfLast = refNumber > 0 ? 36 - refNumber : 0;
  const recentMirrors = new Set<number>(
    window6
      .map((n) => MIRROR_FACE_MAP[n])
      .filter((m): m is number => m !== undefined)
  );

  const farRatio =
    jumps6.length > 0
      ? jumps6.filter((j) => Math.abs(j) >= 11).length / jumps6.length
      : 0.5;

  for (let k = 1; k <= 18; k++) {
    if (k >= 11) {
      const farBoost = (k - 10) * (4.2 + farRatio * 5.0);
      minusScores[k] += farBoost;
      plusScores[k] += farBoost;
    }
    const mCore = pocketAtOffset(refNumber, -k);
    const pCore = pocketAtOffset(refNumber, k);

    if (mirrorOfLast !== undefined && mCore === mirrorOfLast) minusScores[k] += 54;
    else if (recentMirrors.has(mCore)) minusScores[k] += 22;
    if (mCore === compOfLast) minusScores[k] += 20;

    if (mirrorOfLast !== undefined && pCore === mirrorOfLast) plusScores[k] += 54;
    else if (recentMirrors.has(pCore)) plusScores[k] += 22;
    if (pCore === compOfLast) plusScores[k] += 20;
  }

  return {
    minusScores,
    plusScores,
    reason: `Opposite ±18 rebound (${Math.round(farRatio * 100)}%)${
      mirrorOfLast !== undefined ? ` · mirror #${mirrorOfLast}` : ''
    }`,
    tagPrefix: 'Face',
  };
}

function normalizeScoreMap(scores: Record<number, number>): Record<number, number> {
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let k = 1; k <= 18; k++) {
    const v = scores[k] ?? 0;
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }
  const span = Math.max(0.01, maxVal - minVal);
  const out: Record<number, number> = {};
  for (let k = 1; k <= 18; k++) {
    out[k] = (((scores[k] ?? 0) - minVal) / span) * 100;
  }
  return out;
}

const SUB_ALGOS: SubAlgoId[] = [
  'PATTERN',
  'KALMAN',
  'MARKOV',
  'PARITY',
  'NEIGHBOUR',
  'SLEEPER',
  'TERMINAL',
  'FACES',
];

const ALGO_LABELS: Record<SubAlgoId, string> = {
  PATTERN: 'Pattern Distance',
  KALMAN: 'Kalman Drift',
  MARKOV: 'Markov Sequence',
  PARITY: 'CW/CCW Cycle',
  NEIGHBOUR: 'Wheel Gravity',
  SLEEPER: 'Rebound / Law-3',
  TERMINAL: 'Terminal & Dozen',
  FACES: 'Faces / ±18',
};

interface BacktestStat {
  hits: number;
  total: number;
  weightedScore: number;
  recent4Hits: number;
  recent4Total: number;
  hitLastSpin: boolean;
  hitSecondLastSpin: boolean;
}

function build18SetFromCenters(
  refNum: number,
  mCenters: [number, number, number],
  pCenters: [number, number, number]
): Set<number> {
  const s = new Set<number>();
  mCenters.forEach((mag) => {
    s.add(pocketAtOffset(refNum, -(mag - 1)));
    s.add(pocketAtOffset(refNum, -mag));
    s.add(pocketAtOffset(refNum, -(mag + 1)));
  });
  pCenters.forEach((mag) => {
    s.add(pocketAtOffset(refNum, mag - 1));
    s.add(pocketAtOffset(refNum, mag));
    s.add(pocketAtOffset(refNum, mag + 1));
  });
  return s;
}

function runWalkForwardBacktest(allNumbers: number[]): {
  subStats: Record<SubAlgoId, BacktestStat>;
  ensembleHits: number;
  ensembleTotal: number;
  ensembleRate: number;
} {
  const subStats = {} as Record<SubAlgoId, BacktestStat>;
  SUB_ALGOS.forEach((a) => {
    subStats[a] = {
      hits: 0,
      total: 0,
      weightedScore: 52,
      recent4Hits: 0,
      recent4Total: 0,
      hitLastSpin: false,
      hitSecondLastSpin: false,
    };
  });

  if (allNumbers.length < 2) {
    return { subStats, ensembleHits: 0, ensembleTotal: 0, ensembleRate: 60 };
  }

  const totalTransitions = allNumbers.length - 1;
  const evalCount = Math.min(18, totalTransitions);
  const startIdx = allNumbers.length - 1 - evalCount;

  const decayWHits: Record<SubAlgoId, number> = {
    PATTERN: 2.2,
    KALMAN: 2.2,
    MARKOV: 2.2,
    PARITY: 2.2,
    NEIGHBOUR: 2.2,
    SLEEPER: 2.1,
    TERMINAL: 2.0,
    FACES: 2.0,
  };
  const decayWTotal: Record<SubAlgoId, number> = {
    PATTERN: 4.2,
    KALMAN: 4.2,
    MARKOV: 4.3,
    PARITY: 4.3,
    NEIGHBOUR: 4.2,
    SLEEPER: 4.2,
    TERMINAL: 4.1,
    FACES: 4.1,
  };

  let ensembleHits = 0;
  let ensDecayHits = 2.2;
  let ensDecayTotal = 4.2;

  const subRawHits = {} as Record<SubAlgoId, number>;
  const recent4Hits = {} as Record<SubAlgoId, number>;
  const subHitLast = {} as Record<SubAlgoId, boolean>;
  const subHitSecondLast = {} as Record<SubAlgoId, boolean>;
  SUB_ALGOS.forEach((a) => {
    subRawHits[a] = 0;
    recent4Hits[a] = 0;
    subHitLast[a] = false;
    subHitSecondLast[a] = false;
  });
  let recent4Total = 0;

  for (let step = 0; step < evalCount; step++) {
    const endSlice = startIdx + step + 1;
    const prefix = allNumbers.slice(0, endSlice);
    const actualNext = allNumbers[endSlice];
    const refNum = prefix[prefix.length - 1];
    const isRecent4 = step >= evalCount - 4;
    if (isRecent4) recent4Total += 1;

    const stepScores = {} as Record<SubAlgoId, ScorePair>;
    const ensM: Record<number, number> = {};
    const ensP: Record<number, number> = {};
    for (let k = 1; k <= 18; k++) {
      ensM[k] = 0;
      ensP[k] = 0;
    }

    SUB_ALGOS.forEach((algo) => {
      const sp = scoreSubAlgorithm(algo, prefix);
      stepScores[algo] = sp;
      const acc = decayWHits[algo] / decayWTotal[algo];
      const softW = Math.exp(6.2 * (acc - 0.5));

      const nm = normalizeScoreMap(sp.minusScores);
      const np = normalizeScoreMap(sp.plusScores);
      for (let k = 1; k <= 18; k++) {
        ensM[k] += nm[k] * softW;
        ensP[k] += np[k] * softW;
      }
    });

    const ensMC = pickOptimalThreeCenters(ensM);
    const ensPC = pickOptimalThreeCenters(ensP);
    const ens18 = build18SetFromCenters(refNum, ensMC, ensPC);
    const ensHit = ens18.has(actualNext);

    ensDecayHits = ensDecayHits * 0.85 + (ensHit ? 1 : 0);
    ensDecayTotal = ensDecayTotal * 0.85 + 1;
    if (ensHit) ensembleHits += 1;

    SUB_ALGOS.forEach((algo) => {
      const sp = stepScores[algo];
      const mc = pickOptimalThreeCenters(sp.minusScores);
      const pc = pickOptimalThreeCenters(sp.plusScores);
      const pred18 = build18SetFromCenters(refNum, mc, pc);
      const hit = pred18.has(actualNext);

      decayWHits[algo] = decayWHits[algo] * 0.85 + (hit ? 1 : 0);
      decayWTotal[algo] = decayWTotal[algo] * 0.85 + 1;

      if (hit) {
        subRawHits[algo] += 1;
        if (isRecent4) recent4Hits[algo] += 1;
      }
      if (step === evalCount - 1) subHitLast[algo] = hit;
      if (step === evalCount - 2) subHitSecondLast[algo] = hit;
    });
  }

  SUB_ALGOS.forEach((algo) => {
    const pct = Math.round((decayWHits[algo] / decayWTotal[algo]) * 100);
    subStats[algo] = {
      hits: subRawHits[algo],
      total: evalCount,
      weightedScore: Math.max(15, Math.min(96, pct)),
      recent4Hits: recent4Hits[algo],
      recent4Total,
      hitLastSpin: subHitLast[algo],
      hitSecondLastSpin: subHitSecondLast[algo],
    };
  });

  const ensembleRate = Math.round((ensDecayHits / ensDecayTotal) * 100);

  return {
    subStats,
    ensembleHits,
    ensembleTotal: evalCount,
    ensembleRate: Math.max(15, Math.min(96, ensembleRate)),
  };
}

/**
 * SERVER-ONLY PRO 8-MODEL STRATEGY ENGINE.
 * Executed strictly on the Node.js server behind authenticated license checks.
 */
export function runServerProPrediction(
  spins: SpinRecord[],
  filterMode: AnalysisFilterMode = 'AUTO',
  coverageMode: BetCoverageMode = 'BOTH_18'
): LiveAnalysisResult | null {
  if (!spins.length) return null;

  const allNums = spins.map((s) => s.number);
  const lastSixSpins = spins.slice(-6);
  const lastSixNums = lastSixSpins.map((s) => s.number);
  const refNumber = allNums[allNums.length - 1];
  const prevNumber = allNums.length >= 2 ? allNums[allNums.length - 2] : null;
  const metrics = calculateDistanceMetrics(allNums);

  let consecutiveMisses = 0;
  for (let i = spins.length - 1; i >= 0; i--) {
    const s = spins[i];
    if (s.outcome === 'MISS') consecutiveMisses += 1;
    else if (s.outcome === 'WIN') break;
    else if (s.outcome === 'OBSERVED' && s.virtualHit) break;
  }

  const { subStats, ensembleHits, ensembleTotal, ensembleRate } =
    runWalkForwardBacktest(allNums);

  const subScorePairs = {} as Record<SubAlgoId, ScorePair>;
  const pocketVotes = new Array<number>(37).fill(0);

  const subEvidences: ModeEvidence[] = SUB_ALGOS.map((algo) => {
    const sp = scoreSubAlgorithm(algo, allNums);
    subScorePairs[algo] = sp;
    const bt = subStats[algo];

    const mCenters = pickOptimalThreeCenters(sp.minusScores);
    const pCenters = pickOptimalThreeCenters(sp.plusScores);

    const minusSide = buildSidePrediction(
      refNumber,
      'MINUS',
      mCenters,
      sp.minusScores,
      [
        `${sp.tagPrefix} −${mCenters[0]}`,
        `${sp.tagPrefix} −${mCenters[1]}`,
        `${sp.tagPrefix} −${mCenters[2]}`,
      ],
      lastSixNums
    );
    const plusSide = buildSidePrediction(
      refNumber,
      'PLUS',
      pCenters,
      sp.plusScores,
      [
        `${sp.tagPrefix} +${pCenters[0]}`,
        `${sp.tagPrefix} +${pCenters[1]}`,
        `${sp.tagPrefix} +${pCenters[2]}`,
      ],
      lastSixNums
    );

    const covered18 = new Set<number>([...minusSide.numbers9, ...plusSide.numbers9]);
    covered18.forEach((p) => {
      pocketVotes[p] += 1;
    });

    const probableSide: WheelSide =
      plusSide.totalScore >= minusSide.totalScore ? 'PLUS' : 'MINUS';

    return {
      mode: algo,
      label: ALGO_LABELS[algo],
      score: bt.total === 0 ? (algo === 'PATTERN' || algo === 'KALMAN' ? 58 : 50) : bt.weightedScore,
      backtestHits: bt.hits,
      backtestTotal: bt.total,
      hitLastSpin: bt.hitLastSpin,
      hitsLabel: bt.total === 0 ? 'Baseline' : `${bt.hits}/${bt.total}`,
      reason: sp.reason,
      probableSide,
      minusSide,
      plusSide,
      allTargets6: [...minusSide.coreNumbers3, ...plusSide.coreNumbers3],
      allNumbers18: [...minusSide.numbers9, ...plusSide.numbers9],
    };
  });

  const ensembleMinus: Record<number, number> = {};
  const ensemblePlus: Record<number, number> = {};
  for (let k = 1; k <= 18; k++) {
    ensembleMinus[k] = 0;
    ensemblePlus[k] = 0;
  }

  const antiMissActive = consecutiveMisses >= 1 && spins.length >= 2;
  const coldFlipActive = consecutiveMisses >= 2 && spins.length >= 3;
  let totalAlgoWeight = 0;

  SUB_ALGOS.forEach((algo) => {
    const bt = subStats[algo];
    const bayesianAcc = bt.total === 0 ? 0.52 : bt.weightedScore / 100;
    const momentumAcc =
      bt.recent4Total > 0 ? bt.recent4Hits / bt.recent4Total : bayesianAcc;
    const blendedAcc = bayesianAcc * 0.6 + momentumAcc * 0.4;

    let weight = Math.exp(6.2 * (blendedAcc - 0.5));

    if (antiMissActive) {
      if (bt.hitLastSpin) weight *= 2.65;
      else if (coldFlipActive && bt.hitSecondLastSpin) weight *= 1.55;
      else if (coldFlipActive) weight *= 0.52;

      if (coldFlipActive && (algo === 'NEIGHBOUR' || algo === 'SLEEPER')) {
        weight *= 1.45;
      }
    }

    totalAlgoWeight += weight;

    const normM = normalizeScoreMap(subScorePairs[algo].minusScores);
    const normP = normalizeScoreMap(subScorePairs[algo].plusScores);

    for (let k = 1; k <= 18; k++) {
      ensembleMinus[k] += normM[k] * weight;
      ensemblePlus[k] += normP[k] * weight;
    }
  });

  for (let k = 1; k <= 18; k++) {
    ensembleMinus[k] /= Math.max(0.01, totalAlgoWeight);
    ensemblePlus[k] /= Math.max(0.01, totalAlgoWeight);
  }

  if (antiMissActive) {
    const lastSpin = spins[spins.length - 1];
    const lastActualAbs =
      lastSpin.offsetFromPrev !== null ? Math.abs(lastSpin.offsetFromPrev) : null;

    if (lastActualAbs !== null && lastActualAbs >= 1) {
      for (let k = 1; k <= 18; k++) {
        const snapBoost =
          Math.exp(-Math.pow(k - lastActualAbs, 2) / 3.0) * (14 + consecutiveMisses * 7);
        ensembleMinus[k] += snapBoost;
        ensemblePlus[k] += snapBoost;
      }
    }

    if (coldFlipActive) {
      const recentMissed1 = new Set<number>(spins[spins.length - 2]?.activeBetNumbers ?? []);
      const recentMissed2 = new Set<number>(spins[spins.length - 3]?.activeBetNumbers ?? []);

      for (let k = 1; k <= 18; k++) {
        const mPocket = pocketAtOffset(refNumber, -k);
        const pPocket = pocketAtOffset(refNumber, k);

        let mMult = 1.0;
        let pMult = 1.0;
        if (recentMissed1.has(mPocket)) mMult *= 0.68;
        if (recentMissed2.has(mPocket)) mMult *= 0.82;
        if (recentMissed1.has(pPocket)) pMult *= 0.68;
        if (recentMissed2.has(pPocket)) pMult *= 0.82;

        if (!recentMissed1.has(mPocket) && getWheelSector(mPocket) === metrics.wheelGravitySector) {
          mMult *= 1.18;
        }
        if (!recentMissed1.has(pPocket) && getWheelSector(pPocket) === metrics.wheelGravitySector) {
          pMult *= 1.18;
        }

        ensembleMinus[k] *= mMult;
        ensemblePlus[k] *= pMult;
      }
    }
  }

  const ensMinusCenters = pickOptimalThreeCenters(ensembleMinus);
  const ensPlusCenters = pickOptimalThreeCenters(ensemblePlus);

  const ensMinusSide = buildSidePrediction(
    refNumber,
    'MINUS',
    ensMinusCenters,
    ensembleMinus,
    [
      `PRO −${ensMinusCenters[0]}`,
      `PRO −${ensMinusCenters[1]}`,
      `PRO −${ensMinusCenters[2]}`,
    ],
    lastSixNums
  );
  const ensPlusSide = buildSidePrediction(
    refNumber,
    'PLUS',
    ensPlusCenters,
    ensemblePlus,
    [
      `PRO +${ensPlusCenters[0]}`,
      `PRO +${ensPlusCenters[1]}`,
      `PRO +${ensPlusCenters[2]}`,
    ],
    lastSixNums
  );

  const bestSub = subEvidences.reduce((best, curr) =>
    curr.score > best.score ? curr : best
  );

  const ensProbableSide: WheelSide =
    ensPlusSide.totalScore >= ensMinusSide.totalScore ? 'PLUS' : 'MINUS';

  const ensembleEvidence: ModeEvidence = {
    mode: 'ENSEMBLE',
    label: 'Pro Meta-Ensemble',
    score: ensembleTotal === 0 ? 60 : ensembleRate,
    backtestHits: ensembleHits,
    backtestTotal: ensembleTotal,
    hitLastSpin:
      spins[spins.length - 1]?.outcome === 'WIN' ||
      Boolean(spins[spins.length - 1]?.virtualHit),
    hitsLabel:
      ensembleTotal === 0 ? '8-Model Fusion' : `${ensembleHits}/${ensembleTotal}`,
    reason: coldFlipActive
      ? `Phase-lock escape (M${consecutiveMisses}) · ${metrics.wheelGravitySector} + ${bestSub.label}`
      : antiMissActive
      ? `Miss-winner pivot · promoted ${bestSub.label} (${bestSub.hitsLabel})`
      : `Bayesian 8-model fusion · led by ${bestSub.label} (${bestSub.hitsLabel})`,
    probableSide: ensProbableSide,
    minusSide: ensMinusSide,
    plusSide: ensPlusSide,
    allTargets6: [...ensMinusSide.coreNumbers3, ...ensPlusSide.coreNumbers3],
    allNumbers18: [...ensMinusSide.numbers9, ...ensPlusSide.numbers9],
  };

  const modeEvidences: ModeEvidence[] = [ensembleEvidence, ...subEvidences];
  const autoDetectedMode: GameModeId = 'ENSEMBLE';
  const activeMode: GameModeId = filterMode === 'AUTO' ? autoDetectedMode : filterMode;
  const activeEvidence =
    modeEvidences.find((m) => m.mode === activeMode) ?? ensembleEvidence;

  const activeBetNumbers =
    coverageMode === 'BOTH_18'
      ? activeEvidence.allNumbers18
      : activeEvidence.probableSide === 'MINUS'
      ? activeEvidence.minusSide.numbers9
      : activeEvidence.plusSide.numbers9;

  const activeTargetCenters =
    coverageMode === 'BOTH_18'
      ? activeEvidence.allTargets6
      : activeEvidence.probableSide === 'MINUS'
      ? [...activeEvidence.minusSide.coreNumbers3]
      : [...activeEvidence.plusSide.coreNumbers3];

  const rankedCandidates: {
    pocket: number;
    side: WheelSide;
    offset: number;
    score: number;
    votes: number;
  }[] = [];
  let sumScore = 0;

  for (let k = 1; k <= 18; k++) {
    const mP = pocketAtOffset(refNumber, -k);
    const pP = pocketAtOffset(refNumber, k);
    const mS = ensembleMinus[k] + pocketVotes[mP] * 4.5;
    const pS = ensemblePlus[k] + pocketVotes[pP] * 4.5;
    sumScore += mS + pS;
    rankedCandidates.push({
      pocket: mP,
      side: 'MINUS',
      offset: -k,
      score: mS,
      votes: pocketVotes[mP],
    });
    rankedCandidates.push({
      pocket: pP,
      side: 'PLUS',
      offset: k,
      score: pS,
      votes: pocketVotes[pP],
    });
  }

  const avgPocketScore = Math.max(0.01, sumScore / 36);
  const sortedCandidates = [...rankedCandidates].sort((a, b) => b.score - a.score);
  const predictedPocketsRanked = sortedCandidates.slice(0, 6).map((x) => x.pocket);

  const proSnipers: ProSniperPocket[] = [];
  for (const cand of sortedCandidates) {
    if (proSnipers.length >= 3) break;
    const cIdx = getWheelIndex(cand.pocket);
    const tooClose = proSnipers.some(
      (existing) => circularWheelDist(getWheelIndex(existing.pocket), cIdx) < 3
    );
    if (!tooClose) {
      proSnipers.push({
        pocket: cand.pocket,
        side: cand.side,
        offset: cand.offset,
        votes: cand.votes,
        lift: Math.round((cand.score / avgPocketScore) * 10) / 10,
        leftNeighbor: pocketAtOffset(cand.pocket, -1),
        rightNeighbor: pocketAtOffset(cand.pocket, 1),
      });
    }
  }

  const avgVotesInActive =
    activeBetNumbers.length > 0
      ? activeBetNumbers.reduce((acc, p) => acc + pocketVotes[p], 0) / activeBetNumbers.length
      : 4;
  const modelAgreementPct = Math.max(
    35,
    Math.min(98, Math.round((avgVotesInActive / SUB_ALGOS.length) * 100))
  );

  const sideScoreSum = Math.max(
    0.01,
    activeEvidence.minusSide.totalScore + activeEvidence.plusSide.totalScore
  );
  const minusEdgePct = Math.round((activeEvidence.minusSide.totalScore / sideScoreSum) * 100);
  const plusEdgePct = 100 - minusEdgePct;

  const hitModelsCount = subEvidences.filter((m) => m.hitLastSpin).length;
  const consensusBonus = ensembleTotal > 0 ? (hitModelsCount - 3.5) * 3.5 : 0;
  const rawConf =
    Math.max(ensembleRate, bestSub.score) * 0.72 +
    modelAgreementPct * 0.28 +
    consensusBonus -
    (metrics.volatilityScore > 72 ? 6 : 0) -
    consecutiveMisses * 6;
  const confidencePct = Math.max(24, Math.min(96, Math.round(rawConf)));

  const proGrade: 'S+' | 'A' | 'B' | 'C' =
    consecutiveMisses >= 2 || confidencePct < 46
      ? 'C'
      : confidencePct >= 72 && modelAgreementPct >= 62 && consecutiveMisses === 0
      ? 'S+'
      : confidencePct >= 58
      ? 'A'
      : 'B';

  let tableRegime: TableRegime = 'ADAPTING';
  if (
    consecutiveMisses >= 2 ||
    (ensembleTotal >= 5 && Math.max(ensembleRate, bestSub.score) < 44)
  ) {
    tableRegime = 'CHOPPY';
  } else if (
    ensembleTotal >= 3 &&
    Math.max(ensembleRate, bestSub.score) >= 60 &&
    consecutiveMisses === 0
  ) {
    tableRegime = 'LOCKED';
  }

  let signalStatus: PlaySignalStatus = 'PLAY';
  let signalHeadline = `PLAY · Grade ${proGrade} · ${confidencePct}% Conf`;
  let signalDetail = `Led by ${bestSub.label} (${bestSub.hitsLabel}) · ${modelAgreementPct}% 8-model convergence · ${metrics.wheelGravitySector}`;

  const lastWasVirtualWin =
    spins[spins.length - 1]?.outcome === 'OBSERVED' && spins[spins.length - 1]?.virtualHit;

  if (consecutiveMisses >= 2) {
    signalStatus = 'WAIT_RELOCK';
    signalHeadline =
      consecutiveMisses >= 3
        ? `STOP LOSS GUARD · ${consecutiveMisses} Misses — Observe ₹0`
        : `STREAK SHIELD · 2 Misses — Observe Next Spin (₹0)`;
    signalDetail = `Phase-lock escape active (${metrics.wheelGravitySector} + T${metrics.hotTerminal}). Observe 1 spin at ₹0 until virtual hit confirms.`;
  } else if (ensembleTotal >= 5 && Math.max(ensembleRate, bestSub.score) < 43) {
    signalStatus = 'WAIT_RELOCK';
    signalHeadline = `WAIT · Choppy Wheel (Grade C · ${confidencePct}%)`;
    signalDetail = `Ensemble ${ensembleHits}/${ensembleTotal}, best model ${bestSub.hitsLabel}. Use Observe (₹0) until pattern re-locks.`;
  } else if (lastWasVirtualWin) {
    signalStatus = 'STRONG_PLAY';
    signalHeadline = `RE-LOCKED · Grade ${proGrade} · Virtual Hit Confirmed`;
    signalDetail = `Observed spin landed inside predicted zone · ${bestSub.label} active (${bestSub.hitsLabel})`;
  } else if (tableRegime === 'LOCKED' || proGrade === 'S+') {
    signalStatus = 'STRONG_PLAY';
    signalHeadline = `STRONG PLAY · Grade ${proGrade} · ${bestSub.label} Locked`;
    signalDetail = `Ensemble ${ensembleHits}/${ensembleTotal} · ${modelAgreementPct}% convergence · Snipers: ${proSnipers
      .map((s) => `#${s.pocket}`)
      .join(', ')}`;
  } else if (antiMissActive) {
    signalStatus = 'PLAY';
    signalHeadline = `PLAY · Grade ${proGrade} · Miss-Winner Pivot`;
    signalDetail = `Promoted ${hitModelsCount}/8 hitting models · snapped to ${formatSignedOffset(
      metrics.lastJump
    )}`;
  }

  return {
    refNumber,
    prevNumber,
    windowSize: lastSixSpins.length,
    lastSixSpins,
    distanceMetrics: metrics,
    modeEvidences,
    autoDetectedMode,
    activeMode,
    activeEvidence,
    probableSide: activeEvidence.probableSide,
    minusSide: activeEvidence.minusSide,
    plusSide: activeEvidence.plusSide,
    allTargetCenters6: activeEvidence.allTargets6,
    allNumbers18: activeEvidence.allNumbers18,
    activeBetNumbers,
    activeTargetCenters,
    coverageMode,
    signalStatus,
    signalHeadline,
    signalDetail,
    antiMissActive,
    coldFlipActive,
    ensembleBacktestRate: ensembleRate,
    ensembleBacktestHits: ensembleHits,
    ensembleBacktestTotal: ensembleTotal,
    leadAlgorithmLabel: bestSub.label,
    confidencePct,
    tableRegime,
    predictedPocketsRanked,
    proSnipers,
    modelAgreementPct,
    minusEdgePct,
    plusEdgePct,
    proGrade,
  };
}
