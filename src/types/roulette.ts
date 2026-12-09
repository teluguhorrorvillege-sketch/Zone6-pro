export const EUROPEAN_WHEEL: readonly number[] = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

export const RED_NUMBERS = new Set<number>([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export const OWNER_CONTACT = {
  whatsappNumber: '9182032435',
  whatsappDisplay: '+91 91820 32435',
  whatsappUrl:
    'https://wa.me/919182032435?text=Hi%2C%20I%20want%20to%20buy%20a%20Zone%206%20Pro%20Online%20Access%20Key',
  telegramHandle: '@Rouletteproo',
  telegramUrl: 'https://t.me/Rouletteproo',
} as const;

export type PlanCode = '15M' | '30M' | '1H' | '24H' | '3D' | '7D' | '30D';

export interface PlanOption {
  code: PlanCode;
  label: string;
  shortLabel: string;
  durationMs: number;
  badgeText: string;
}

export const PLAN_CATALOG: readonly PlanOption[] = [
  { code: '15M', label: '15 Minutes', shortLabel: '15 Min', durationMs: 15 * 60 * 1000, badgeText: 'Trial' },
  { code: '30M', label: '30 Minutes', shortLabel: '30 Min', durationMs: 30 * 60 * 1000, badgeText: 'Quick' },
  { code: '1H', label: '1 Hour', shortLabel: '1 Hr', durationMs: 60 * 60 * 1000, badgeText: 'Session' },
  { code: '24H', label: '24 Hours', shortLabel: '24 Hr', durationMs: 24 * 60 * 60 * 1000, badgeText: '1 Day' },
  { code: '3D', label: '3 Days', shortLabel: '3 Days', durationMs: 3 * 24 * 60 * 60 * 1000, badgeText: 'Weekend' },
  { code: '7D', label: '7 Days', shortLabel: '7 Days', durationMs: 7 * 24 * 60 * 60 * 1000, badgeText: 'Popular' },
  { code: '30D', label: '30 Days', shortLabel: '30 Days', durationMs: 30 * 24 * 60 * 60 * 1000, badgeText: 'VIP' },
];

export type GameModeId =
  | 'ENSEMBLE'
  | 'PATTERN'
  | 'KALMAN'
  | 'MARKOV'
  | 'PARITY'
  | 'NEIGHBOUR'
  | 'SLEEPER'
  | 'TERMINAL'
  | 'FACES';
export type AnalysisFilterMode = 'AUTO' | GameModeId;
export type WheelSide = 'MINUS' | 'PLUS';
export type OffsetBand = 'NEAR' | 'MID' | 'FAR';
export type BetCoverageMode = 'BOTH_18' | 'TOP_SIDE_9';
export type PlaySignalStatus = 'STRONG_PLAY' | 'PLAY' | 'WAIT_RELOCK';
export type WheelSectorId = 'VOISINS' | 'TIERS' | 'ORPHELINS';
export type TableRegime = 'LOCKED' | 'ADAPTING' | 'CHOPPY';

export interface N1TargetTriplet {
  side: WheelSide;
  core: number;
  leftNeighbor: number;
  rightNeighbor: number;
  triplet: [number, number, number];
  coreOffset: number;
  offsets: [number, number, number];
  band: OffsetBand;
  reasonTag: string;
}

export interface SidePrediction {
  side: WheelSide;
  sideLabel: string;
  targets3: [N1TargetTriplet, N1TargetTriplet, N1TargetTriplet];
  coreNumbers3: [number, number, number];
  numbers9: number[];
  totalScore: number;
  recentHitsInSide: number;
  all18Offsets: number[];
  all18Numbers: number[];
}

export interface ProSniperPocket {
  pocket: number;
  side: WheelSide;
  offset: number;
  votes: number;
  lift: number;
  leftNeighbor: number;
  rightNeighbor: number;
}

export interface DistanceMetrics {
  jumpOffsets: number[];
  lastJump: number | null;
  sameDirParityJump: number | null;
  avgAbsDistance: number;
  predictedAbsDistance: number;
  predictedSignedDistance: number;
  kalmanVelocity: number;
  kalmanDrift: number;
  minusJumpCount: number;
  plusJumpCount: number;
  distanceTrend: string;
  dominantBand: OffsetBand;
  volatilityScore: number;
  wheelGravitySector: WheelSectorId;
  hotTerminal: number;
  hotPocketsTop3: number[];
  overduePocketsTop3: number[];
}

export interface ModeEvidence {
  mode: GameModeId;
  label: string;
  score: number;
  backtestHits: number;
  backtestTotal: number;
  hitLastSpin: boolean;
  hitsLabel: string;
  reason: string;
  probableSide: WheelSide;
  minusSide: SidePrediction;
  plusSide: SidePrediction;
  allTargets6: number[];
  allNumbers18: number[];
}

export interface SpinRecord {
  spinNo: number;
  number: number;
  offsetFromPrev: number | null;
  offsetLabel: string;
  terminal: number;
  outcome: 'BASE' | 'WIN' | 'MISS' | 'OBSERVED';
  virtualHit?: boolean;
  hitSide: 'MINUS_9' | 'PLUS_9' | 'NONE';
  plDelta: number;
  predictedMode: GameModeId | null;
  coverageUsed: BetCoverageMode;
  activeBetNumbers: number[];
}

export interface LiveAnalysisResult {
  refNumber: number;
  prevNumber: number | null;
  windowSize: number;
  lastSixSpins: SpinRecord[];
  distanceMetrics: DistanceMetrics;
  modeEvidences: ModeEvidence[];
  autoDetectedMode: GameModeId;
  activeMode: GameModeId;
  activeEvidence: ModeEvidence;
  probableSide: WheelSide;
  minusSide: SidePrediction;
  plusSide: SidePrediction;
  allTargetCenters6: number[];
  allNumbers18: number[];
  activeBetNumbers: number[];
  activeTargetCenters: number[];
  coverageMode: BetCoverageMode;
  signalStatus: PlaySignalStatus;
  signalHeadline: string;
  signalDetail: string;
  antiMissActive: boolean;
  coldFlipActive: boolean;
  ensembleBacktestRate: number;
  ensembleBacktestHits: number;
  ensembleBacktestTotal: number;
  leadAlgorithmLabel: string;
  confidencePct: number;
  tableRegime: TableRegime;
  predictedPocketsRanked: number[];
  proSnipers: ProSniperPocket[];
  modelAgreementPct: number;
  minusEdgePct: number;
  plusEdgePct: number;
  proGrade: 'S+' | 'A' | 'B' | 'C';
}

export interface ClientSessionInfo {
  token: string;
  keyId: string;
  plan: PlanCode;
  planLabel: string;
  clientName: string;
  deviceId: string;
  activatedAt: number;
  expiresAt: number;
}

export interface OnlineKeyRecordView {
  id: string;
  key: string;
  plan: PlanCode;
  planLabel: string;
  durationMs: number;
  clientName: string;
  createdAt: number;
  activatedAt: number | null;
  expiresAt: number | null;
  deviceId: string | null;
  revoked: boolean;
  status: 'UNUSED' | 'ACTIVE' | 'EXPIRED' | 'REVOKED';
}

export function getPocketColor(n: number): 'green' | 'red' | 'black' {
  if (n === 0) return 'green';
  return RED_NUMBERS.has(n) ? 'red' : 'black';
}

export function getWheelIndex(n: number): number {
  return EUROPEAN_WHEEL.indexOf(n);
}

export function signedWheelOffset(fromNum: number, toNum: number): number {
  const fromIdx = getWheelIndex(fromNum);
  const toIdx = getWheelIndex(toNum);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return 0;
  const cw = (toIdx - fromIdx + 37) % 37;
  return cw <= 18 ? cw : -(37 - cw);
}

export function formatSignedOffset(offset: number | null): string {
  if (offset === null) return 'START';
  if (offset === 0) return '0';
  return offset > 0 ? `+${offset}` : `${offset}`;
}

export function formatRemainingTime(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  if (d > 0) return `${d}d ${pad(h)}h ${pad(m)}m`;
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}
