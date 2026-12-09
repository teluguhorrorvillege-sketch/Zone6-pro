import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crosshair,
  Download,
  Eye,
  Gamepad2,
  History,
  Loader2,
  Lock,
  MessageCircle,
  PauseCircle,
  Send,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  AnalysisFilterMode,
  BetCoverageMode,
  ClientSessionInfo,
  formatRemainingTime,
  formatSignedOffset,
  getPocketColor,
  LiveAnalysisResult,
  OWNER_CONTACT,
  SidePrediction,
  signedWheelOffset,
  SpinRecord,
} from './types/roulette';
import { SessionBackupPayload } from './engine/exportUtils';
import { EuropeanWheelSvg } from './components/EuropeanWheelSvg';
import { RouletteKeypad } from './components/RouletteKeypad';
import { OffsetSplitBoard } from './components/OffsetSplitBoard';
import { LiveAnalysisPanel } from './components/LiveAnalysisPanel';
import { DownloadHubModal } from './components/DownloadHubModal';
import { ClientLockScreen } from './components/ClientLockScreen';
import { OwnerKeyGenerator } from './components/OwnerKeyGenerator';

const SESSION_STORAGE_KEY = 'zone6_n1_9plus9_session_v5';
const DEVICE_ID_STORAGE_KEY = 'zone6_android_device_id_v1';
const UNIT_PRESETS = [10, 20, 50, 100] as const;

type MobileTab = 'PLAY' | 'PRO_AI' | 'WHEEL' | 'HISTORY';

interface FeedbackBannerState {
  type: 'WIN' | 'MISS' | 'OBSERVED_HIT' | 'OBSERVED_MISS';
  title: string;
  subtitle: string;
}

interface PersistedSession {
  spins: SpinRecord[];
  baseUnit: number;
  filterMode: AnalysisFilterMode;
  coverageMode: BetCoverageMode;
  autoShield?: boolean;
}

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const rnd =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()
        : Math.random().toString(36).slice(2, 12).toUpperCase();
    const fresh = `Z6-${rnd}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return 'Z6-MOBILE01';
  }
}

function loadSession(): PersistedSession {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedSession>;
      if (Array.isArray(parsed.spins)) {
        return {
          spins: parsed.spins,
          baseUnit: typeof parsed.baseUnit === 'number' ? parsed.baseUnit : 10,
          filterMode: parsed.filterMode ?? 'AUTO',
          coverageMode: parsed.coverageMode ?? 'BOTH_18',
          autoShield: typeof parsed.autoShield === 'boolean' ? parsed.autoShield : true,
        };
      }
    }
  } catch {
    // ignore storage read errors
  }
  return {
    spins: [],
    baseUnit: 10,
    filterMode: 'AUTO',
    coverageMode: 'BOTH_18',
    autoShield: true,
  };
}

function pocketBadgeClasses(num: number): string {
  const c = getPocketColor(num);
  if (c === 'green') return 'bg-emerald-600 text-white border-emerald-400/50';
  if (c === 'red') return 'bg-red-600 text-white border-red-400/40';
  return 'bg-slate-800 text-slate-100 border-slate-600/80';
}

export default function App() {
  const [routeMode, setRouteMode] = useState<'CLIENT' | 'OWNER'>(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/owner-keygen')
      ? 'OWNER'
      : 'CLIENT'
  );

  // Client online license session held strictly in React memory
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [clientSession, setClientSession] = useState<ClientSessionInfo | null>(null);
  const [lockReason, setLockReason] = useState<string>('');
  const [remainingText, setRemainingText] = useState<string>('');

  const initial = useMemo(() => loadSession(), []);
  const [spins, setSpins] = useState<SpinRecord[]>(initial.spins);
  const [baseUnit, setBaseUnit] = useState<number>(initial.baseUnit);
  const [filterMode, setFilterMode] = useState<AnalysisFilterMode>(initial.filterMode);
  const [coverageMode, setCoverageMode] = useState<BetCoverageMode>(initial.coverageMode);
  const [autoShield, setAutoShield] = useState<boolean>(initial.autoShield ?? true);
  const [observeOnly, setObserveOnly] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('PLAY');

  // Server-computed Pro 8-Model Analysis (never computed on client!)
  const [analysis, setAnalysis] = useState<LiveAnalysisResult | null>(null);
  const [predicting, setPredicting] = useState<boolean>(false);

  const [banner, setBanner] = useState<FeedbackBannerState | null>(null);
  const [copiedMode, setCopiedMode] = useState<'NONE' | 'TARGETS' | 'ALL'>('NONE');
  const [logFilter, setLogFilter] = useState<'ALL' | 'WIN' | 'MISS'>('ALL');
  const [showResetModal, setShowResetModal] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);

  // Sync browser back/forward navigation cleanly without page reload
  useEffect(() => {
    const onPopState = () => {
      setRouteMode(
        window.location.pathname.startsWith('/owner-keygen') ? 'OWNER' : 'CLIENT'
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateRoute = (target: 'CLIENT' | 'OWNER') => {
    const nextPath = target === 'OWNER' ? '/owner-keygen' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRouteMode(target);
  };

  useEffect(() => {
    try {
      const payload: PersistedSession = {
        spins,
        baseUnit,
        filterMode,
        coverageMode,
        autoShield,
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [spins, baseUnit, filterMode, coverageMode, autoShield]);

  // Live countdown timer + periodic online revocation heartbeat
  useEffect(() => {
    if (!clientSession) {
      setRemainingText('');
      return;
    }

    const tick = () => {
      const rem = clientSession.expiresAt - Date.now();
      if (rem <= 0) {
        setClientSession(null);
        setAnalysis(null);
        setLockReason('Your online access key has expired. Contact owner for a new key.');
      } else {
        setRemainingText(`${clientSession.plan} · ${formatRemainingTime(rem)}`);
      }
    };
    tick();
    const timerId = window.setInterval(tick, 1000);

    const heartbeatId = window.setInterval(async () => {
      try {
        const res = await fetch('/api/auth/session', {
          headers: { Authorization: `Bearer ${clientSession.token}` },
        });
        if (res.status === 401) {
          const data = await res.json().catch(() => ({}));
          setClientSession(null);
          setAnalysis(null);
          setLockReason(data.error || 'Access key revoked or expired online.');
        }
      } catch {
        // tolerate brief mobile signal drop
      }
    }, 45000);

    return () => {
      window.clearInterval(timerId);
      window.clearInterval(heartbeatId);
    };
  }, [clientSession]);

  // Request Pro 8-Model prediction from the protected online server
  const requestServerPrediction = useCallback(
    async (
      spinList: SpinRecord[],
      fMode: AnalysisFilterMode,
      cMode: BetCoverageMode,
      token: string
    ): Promise<LiveAnalysisResult | null> => {
      if (spinList.length === 0) {
        setAnalysis(null);
        return null;
      }
      setPredicting(true);
      try {
        const res = await fetch('/api/predict', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            spins: spinList,
            filterMode: fMode,
            coverageMode: cMode,
          }),
        });
        if (res.status === 401) {
          const data = await res.json().catch(() => ({}));
          setClientSession(null);
          setAnalysis(null);
          setLockReason(data.error || 'Access key expired or revoked online.');
          return null;
        }
        const data = await res.json();
        const nextAnalysis = (data.analysis ?? null) as LiveAnalysisResult | null;
        setAnalysis(nextAnalysis);
        return nextAnalysis;
      } catch {
        return null;
      } finally {
        setPredicting(false);
      }
    },
    []
  );

  // Re-fetch from server whenever client unlocks or changes mode/coverage/spins
  useEffect(() => {
    if (!clientSession) return;
    requestServerPrediction(spins, filterMode, coverageMode, clientSession.token);
  }, [clientSession, spins, filterMode, coverageMode, requestServerPrediction]);

  const totals = useMemo(() => {
    let wins = 0;
    let misses = 0;
    let lossStreak = 0;
    let netPL = 0;

    for (const s of spins) {
      if (s.outcome === 'WIN') {
        wins += 1;
        lossStreak = 0;
        netPL += s.plDelta;
      } else if (s.outcome === 'MISS') {
        misses += 1;
        lossStreak += 1;
        netPL += s.plDelta;
      } else if (s.outcome === 'OBSERVED' && s.virtualHit) {
        lossStreak = 0;
      }
    }
    const settled = wins + misses;
    const hitRate = settled > 0 ? Math.round((wins / settled) * 100) : 0;
    return { wins, misses, lossStreak, netPL, hitRate };
  }, [spins]);

  const activeCount = coverageMode === 'BOTH_18' ? 18 : 9;
  const stakePerSpin = baseUnit * activeCount;
  const winProfitPerSpin = baseUnit * (36 - activeCount);
  const maxThreeStopLoss = stakePerSpin * 3;

  const handleTapNumber = async (num: number) => {
    if (!clientSession || !Number.isInteger(num) || num < 0 || num > 36) return;

    const prevSpin = spins.length > 0 ? spins[spins.length - 1] : null;
    const offsetFromPrev = prevSpin ? signedWheelOffset(prevSpin.number, num) : null;
    const offsetLabel = formatSignedOffset(offsetFromPrev);

    let outcome: 'BASE' | 'WIN' | 'MISS' | 'OBSERVED' = 'BASE';
    let virtualHit: boolean | undefined;
    let hitSide: 'MINUS_9' | 'PLUS_9' | 'NONE' = 'NONE';
    let plDelta = 0;
    let predictedMode = analysis?.activeMode ?? null;

    if (prevSpin && analysis && analysis.activeBetNumbers.length > 0) {
      const inMinus9 = analysis.minusSide.numbers9.includes(num);
      const inPlus9 = analysis.plusSide.numbers9.includes(num);
      if (inMinus9) hitSide = 'MINUS_9';
      else if (inPlus9) hitSide = 'PLUS_9';

      const hit = analysis.activeBetNumbers.includes(num);
      const sideText = inMinus9 ? 'Left (−) 9' : 'Right (+) 9';

      if (observeOnly) {
        outcome = 'OBSERVED';
        virtualHit = hit;
        plDelta = 0;
        if (hit) {
          setObserveOnly(false);
          setBanner({
            type: 'OBSERVED_HIT',
            title: `VIRTUAL HIT CONFIRMED (#${num} · ₹0 Stake)`,
            subtitle: `Landed in ${sideText} — pattern re-locked. Switched back to Bet Live.`,
          });
        } else {
          setBanner({
            type: 'OBSERVED_MISS',
            title: `SAVED LOSS · OBSERVED MISS (#${num} · ₹0 Stake)`,
            subtitle: `Dist ${offsetLabel} skipped safely — cloud engine recalibrating.`,
          });
        }
      } else {
        const betStake = baseUnit * analysis.activeBetNumbers.length;
        const betProfit = baseUnit * (36 - analysis.activeBetNumbers.length);

        if (hit) {
          outcome = 'WIN';
          plDelta = betProfit;
          setBanner({
            type: 'WIN',
            title: `WIN +₹${betProfit.toLocaleString('en-IN')}`,
            subtitle: `Hit #${num} inside ${sideText} (${analysis.activeEvidence.label} · Dist ${offsetLabel})`,
          });
        } else {
          outcome = 'MISS';
          plDelta = -betStake;
          const nextStreak = totals.lossStreak + 1;
          const triggeredShield = autoShield && nextStreak >= 2;
          if (triggeredShield) {
            setObserveOnly(true);
          }
          setBanner({
            type: 'MISS',
            title: triggeredShield
              ? `MISS ${nextStreak} · AUTO-SHIELD ENGAGED (OBSERVE ₹0) (−₹${betStake.toLocaleString('en-IN')})`
              : nextStreak >= 3
              ? `MISS 3 · SWITCH TO OBSERVE ₹0 (−₹${betStake.toLocaleString('en-IN')})`
              : `MISS −₹${betStake.toLocaleString('en-IN')}`,
            subtitle: triggeredShield
              ? `Result #${num} (${offsetLabel}) · Next spins set to ₹0 until cloud pattern re-locks`
              : `Result #${num} (Dist ${offsetLabel}) · Miss ${nextStreak}/3`,
          });
        }
      }
    } else {
      predictedMode = null;
      setBanner(null);
    }

    const newRecord: SpinRecord = {
      spinNo: spins.length + 1,
      number: num,
      offsetFromPrev,
      offsetLabel,
      terminal: num % 10,
      outcome,
      virtualHit,
      hitSide,
      plDelta,
      predictedMode,
      coverageUsed: coverageMode,
      activeBetNumbers: analysis?.activeBetNumbers ?? [],
    };

    setSpins((prev) => [...prev, newRecord]);
  };

  const handleRunDemoSix = async () => {
    if (!clientSession) return;
    const demoNumbers = [0, 35, 17, 22, 6, 12];
    const built: SpinRecord[] = demoNumbers.map((num, idx) => {
      const prev = idx > 0 ? demoNumbers[idx - 1] : null;
      const off = prev !== null ? signedWheelOffset(prev, num) : null;
      return {
        spinNo: idx + 1,
        number: num,
        offsetFromPrev: off,
        offsetLabel: formatSignedOffset(off),
        terminal: num % 10,
        outcome: idx === 0 ? 'BASE' : 'OBSERVED',
        virtualHit: idx > 0 ? true : undefined,
        hitSide: 'NONE',
        plDelta: 0,
        predictedMode: null,
        coverageUsed: coverageMode,
        activeBetNumbers: [],
      };
    });
    setObserveOnly(false);
    setBanner(null);
    setSpins(built);
  };

  const handleUndo = () => {
    if (!spins.length) return;
    setSpins((prev) => prev.slice(0, -1));
    setBanner(null);
  };

  const handleConfirmReset = () => {
    setSpins([]);
    setAnalysis(null);
    setObserveOnly(false);
    setBanner(null);
    setShowResetModal(false);
  };

  const handleImportSession = (payload: SessionBackupPayload) => {
    setSpins(payload.spins);
    setBaseUnit(payload.baseUnit);
    setFilterMode(payload.filterMode);
    setCoverageMode(payload.coverageMode);
    setAutoShield(payload.autoShield);
    setObserveOnly(false);
    setBanner(null);
  };

  const handleCopy = async (mode: 'TARGETS' | 'ALL') => {
    if (!analysis) return;
    const text =
      mode === 'TARGETS'
        ? `Left (−) n1: ${analysis.minusSide.coreNumbers3.join(', ')} | Right (+) n1: ${analysis.plusSide.coreNumbers3.join(', ')}`
        : analysis.activeBetNumbers.join(', ');
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode('NONE'), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  const filteredLog = useMemo(() => {
    const rev = [...spins].reverse();
    if (logFilter === 'ALL') return rev;
    return rev.filter((s) => s.outcome === logFilter);
  }, [spins, logFilter]);

  // Route 1: Dedicated Owner Key Generator Portal (/owner-keygen)
  if (routeMode === 'OWNER') {
    return <OwnerKeyGenerator onBackToClient={() => navigateRoute('CLIENT')} />;
  }

  // Route 2: Strict Online Client Lock Screen (No strategy accessible until server unlocks)
  if (!clientSession) {
    return (
      <ClientLockScreen
        deviceId={deviceId}
        initialMessage={lockReason}
        onUnlocked={(session) => {
          setLockReason('');
          setClientSession(session);
        }}
        onOpenOwnerPortal={() => navigateRoute('OWNER')}
      />
    );
  }

  const renderSideTargetCard = (
    sidePred: SidePrediction,
    isProbable: boolean,
    isActiveInBet: boolean,
    accentBorder: string,
    accentText: string
  ) => (
    <div
      className={`rounded-lg bg-[#080C12] border p-3.5 space-y-3 transition-opacity ${
        isActiveInBet ? accentBorder : 'border-slate-800 opacity-60'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`text-sm font-bold ${accentText} whitespace-nowrap`}>
            {sidePred.sideLabel}
          </span>
          <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
            3 × n1 = 9 Nos
          </span>
        </div>
        {isProbable && (
          <span className="text-[11px] font-mono font-bold text-amber-400 whitespace-nowrap">
            Probable Side
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {sidePred.targets3.map((t) => (
          <div
            key={`${sidePred.side}-card-${t.core}`}
            className="rounded-md bg-[#0F1622] border border-slate-800/90 p-2 text-center space-y-1.5"
          >
            <div className="text-[10px] font-mono text-slate-400">
              {formatSignedOffset(t.coreOffset)} · {t.band}
            </div>
            <div className="flex items-center justify-center">
              <span
                className={`w-10 h-10 rounded-lg font-mono tabular-nums text-base font-extrabold flex items-center justify-center border-2 ${accentBorder} ${pocketBadgeClasses(
                  t.core
                )}`}
              >
                {t.core}
              </span>
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-300 font-semibold">
              n1: {t.leftNeighbor} · <span className={accentText}>{t.core}</span> · {t.rightNeighbor}
            </div>
          </div>
        ))}
      </div>

      <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
        <span className="text-slate-400 font-sans">9 Numbers:</span>
        <span className="text-slate-200 font-semibold">
          {sidePred.numbers9.join(' · ')}
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080C12] text-slate-100 pb-24 md:pb-12">
      {/* ANDROID MOBILE & DESKTOP TOP APP BAR */}
      <header className="sticky top-0 z-40 h-14 bg-[#080C12]/95 backdrop-blur-md border-b border-slate-800/90">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo-z6.jpg"
              alt="Zone 6 Pro"
              className="w-8 h-8 rounded-lg border border-amber-500/50 object-cover shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-extrabold tracking-tight text-white truncate">
                Zone 6 Pro
              </div>
              <div className="text-[10px] font-mono text-emerald-400 truncate">
                {remainingText || `${clientSession.planLabel} Active`}
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a href="#keypad" className="hover:text-slate-100 transition-colors whitespace-nowrap">
              Keypad
            </a>
            <a href="#targets" className="hover:text-slate-100 transition-colors whitespace-nowrap">
              −9 / +9 Targets
            </a>
            <a href="#offset-map" className="hover:text-slate-100 transition-colors whitespace-nowrap">
              Offset Map
            </a>
            <a href="#spin-log" className="hover:text-slate-100 transition-colors whitespace-nowrap">
              Spin Log
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDownloadOpen(true)}
              className="tap-press min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setClientSession(null);
                setAnalysis(null);
                setLockReason('');
              }}
              className="tap-press min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              title="Lock App"
            >
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 pt-4 sm:pt-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT 7 COLUMNS: KEYPAD + FOCAL ANCHOR (VISIBLE ON DESKTOP OR MOBILE 'PLAY' TAB) */}
          <div
            className={`lg:col-span-7 space-y-4 sm:space-y-5 ${
              mobileTab === 'PLAY' ? 'block' : 'hidden md:block'
            }`}
          >
            <RouletteKeypad
              spins={spins}
              observeOnly={observeOnly}
              onToggleObserveOnly={setObserveOnly}
              onTapNumber={handleTapNumber}
              onUndo={handleUndo}
              onRequestReset={() => setShowResetModal(true)}
              onRunDemoSix={handleRunDemoSix}
            />

            {/* WIN / MISS / OBSERVED FEEDBACK BANNER */}
            {banner && (
              <div
                className={`rounded-xl px-4 py-3 border flex items-center gap-3 ${
                  banner.type === 'WIN' || banner.type === 'OBSERVED_HIT'
                    ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-100'
                    : banner.type === 'OBSERVED_MISS'
                    ? 'bg-amber-950/35 border-amber-500/50 text-amber-100'
                    : 'bg-rose-950/40 border-rose-500/50 text-rose-100'
                }`}
              >
                {banner.type === 'WIN' || banner.type === 'OBSERVED_HIT' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : banner.type === 'OBSERVED_MISS' ? (
                  <Eye className="w-5 h-5 text-amber-400 shrink-0" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div
                    className={`font-mono tabular-nums text-sm font-extrabold ${
                      banner.type === 'WIN' || banner.type === 'OBSERVED_HIT'
                        ? 'text-emerald-300'
                        : banner.type === 'OBSERVED_MISS'
                        ? 'text-amber-300'
                        : 'text-rose-300'
                    }`}
                  >
                    {banner.title}
                  </div>
                  <div className="text-xs text-slate-300 truncate">{banner.subtitle}</div>
                </div>
              </div>
            )}

            {/* PRIMARY FOCAL ANCHOR: CLOUD-COMPUTED PRO 8-MODEL TARGETS */}
            <section
              id="targets"
              className="rounded-xl bg-[#0F1622] border border-amber-500/40 p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-mono text-amber-400 font-semibold flex items-center gap-2">
                    <span>
                      {analysis
                        ? `${analysis.activeEvidence.label} · Lead ${analysis.leadAlgorithmLabel} · Ref #${analysis.refNumber}`
                        : 'Left (−) 3×n1 (9 Nos) + Right (+) 3×n1 (9 Nos) = 18 Nos'}
                    </span>
                    {predicting && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />}
                  </div>
                  <h1 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight mt-0.5">
                    6 Targets with n1 · Left 9 & Right 9
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoShield((prev) => !prev)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                      autoShield
                        ? 'bg-emerald-950/50 border-emerald-500/60 text-emerald-300'
                        : 'bg-[#080C12] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{autoShield ? 'Auto-Shield @2M ON' : 'Auto-Shield OFF'}</span>
                  </button>

                  <div className="flex items-center gap-1 p-1 bg-[#080C12] border border-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setCoverageMode('BOTH_18')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        coverageMode === 'BOTH_18'
                          ? 'bg-amber-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      Both (18)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoverageMode('TOP_SIDE_9')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        coverageMode === 'TOP_SIDE_9'
                          ? 'bg-amber-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      Top Side (9)
                    </button>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-[#080C12] border border-slate-800 rounded-lg">
                    {UNIT_PRESETS.map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => setBaseUnit(unit)}
                        className={`px-2 py-1 rounded-md font-mono tabular-nums text-xs font-bold transition-colors cursor-pointer ${
                          baseUnit === unit
                            ? 'bg-slate-700 text-amber-300'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        ₹{unit}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* PLAY / WAIT SIGNAL DISCIPLINE BAR */}
              {analysis && (
                <div
                  className={`rounded-lg px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-3 text-xs ${
                    analysis.signalStatus === 'WAIT_RELOCK'
                      ? 'bg-rose-950/35 border-rose-500/50 text-rose-200'
                      : analysis.signalStatus === 'STRONG_PLAY'
                      ? 'bg-emerald-950/35 border-emerald-500/50 text-emerald-200'
                      : 'bg-[#080C12] border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    {analysis.signalStatus === 'WAIT_RELOCK' ? (
                      <PauseCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    ) : analysis.signalStatus === 'STRONG_PLAY' ? (
                      <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-mono font-bold">{analysis.signalHeadline}</div>
                      <div className="text-slate-300/90 mt-0.5">{analysis.signalDetail}</div>
                    </div>
                  </div>

                  {analysis.signalStatus === 'WAIT_RELOCK' && !observeOnly && (
                    <button
                      type="button"
                      onClick={() => setObserveOnly(true)}
                      className="tap-press min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Observe Next (₹0)</span>
                    </button>
                  )}
                </div>
              )}

              {!analysis ? (
                <div className="py-8 text-center border border-dashed border-slate-800 rounded-lg space-y-2">
                  <p className="text-sm font-medium text-slate-300">
                    Tap any spin result (0–36) above to fetch live cloud Pro 8-Model predictions.
                  </p>
                  <p className="text-xs text-slate-500">
                    Strategy runs 100% on the online server — returns Left (−) 9, Right (+) 9, and Top 3 Pro Snipers.
                  </p>
                </div>
              ) : (
                <>
                  {/* PRO SNIPER CALLS */}
                  <div className="rounded-lg bg-[#080C12] border border-amber-500/35 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>Pro Sniper Calls (8-Model Consensus)</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums text-[11px]">
                        <span className="text-sky-400 font-semibold">
                          Left − {analysis.minusEdgePct}%
                        </span>
                        <span className="text-slate-600">|</span>
                        <span className="text-emerald-400 font-semibold">
                          Right + {analysis.plusEdgePct}%
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-amber-300 font-bold">
                          Grade {analysis.proGrade}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {analysis.proSnipers.map((s, idx) => (
                        <div
                          key={`sniper-${s.pocket}`}
                          className="rounded-md bg-[#0F1622] border border-slate-800 p-2 flex items-center justify-between gap-1.5"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-md font-mono tabular-nums text-sm font-extrabold flex items-center justify-center border ${
                                s.side === 'MINUS'
                                  ? 'border-sky-400/80'
                                  : 'border-emerald-400/80'
                              } ${pocketBadgeClasses(s.pocket)} shrink-0`}
                            >
                              {s.pocket}
                            </span>
                            <div className="min-w-0 font-mono tabular-nums">
                              <div className="text-[10px] font-bold text-slate-200 truncate">
                                S{idx + 1} · {formatSignedOffset(s.offset)}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                n1: {s.leftNeighbor}·{s.rightNeighbor}
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-[10px] font-bold text-amber-300">
                              {s.votes}/8
                            </div>
                            <div className="text-[9px] text-emerald-400">{s.lift}x</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {renderSideTargetCard(
                      analysis.minusSide,
                      analysis.probableSide === 'MINUS',
                      coverageMode === 'BOTH_18' || analysis.probableSide === 'MINUS',
                      'border-sky-400/80',
                      'text-sky-400'
                    )}
                    {renderSideTargetCard(
                      analysis.plusSide,
                      analysis.probableSide === 'PLUS',
                      coverageMode === 'BOTH_18' || analysis.probableSide === 'PLUS',
                      'border-emerald-400/80',
                      'text-emerald-400'
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-2 font-mono tabular-nums text-xs">
                      <div>
                        <div className="text-slate-400 font-sans">
                          Stake ({activeCount} Nos)
                        </div>
                        <div className="text-sm font-bold text-slate-100 mt-0.5">
                          ₹{stakePerSpin.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400 font-sans">Win Profit</div>
                        <div className="text-sm font-bold text-emerald-400 mt-0.5">
                          +₹{winProfitPerSpin.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400 font-sans">Hit Rate</div>
                        <div className="text-sm font-bold text-slate-100 mt-0.5">
                          {totals.wins}W / {totals.misses}M ({totals.hitRate}%)
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400 font-sans">Session P/L</div>
                        <div
                          className={`text-sm font-extrabold mt-0.5 ${
                            totals.netPL > 0
                              ? 'text-emerald-400'
                              : totals.netPL < 0
                              ? 'text-rose-400'
                              : 'text-slate-200'
                          }`}
                        >
                          {totals.netPL > 0
                            ? `+₹${totals.netPL.toLocaleString('en-IN')}`
                            : totals.netPL < 0
                            ? `−₹${Math.abs(totals.netPL).toLocaleString('en-IN')}`
                            : '₹0'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy('TARGETS')}
                        className="tap-press min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        {copiedMode === 'TARGETS' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedMode === 'TARGETS' ? 'Copied' : 'Copy 6 (n1)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy('ALL')}
                        className="tap-press min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        {copiedMode === 'ALL' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedMode === 'ALL' ? 'Copied' : `Copy ${activeCount} Nos`}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>

          {/* RIGHT 5 COLUMNS: WHEEL + PRO 8-MODEL PANEL */}
          <div className="lg:col-span-5 space-y-5">
            <section
              className={`rounded-xl bg-[#0F1622] border border-slate-800 p-4 sm:p-5 ${
                mobileTab === 'WHEEL' ? 'block' : 'hidden md:block'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-base font-bold text-slate-100 tracking-tight">
                  European Wheel Map
                </h2>
                <span className="text-xs font-mono text-emerald-400">
                  Stick-On · 0 Bottom
                </span>
              </div>
              <EuropeanWheelSvg analysis={analysis} onSelectPocket={handleTapNumber} />
            </section>

            <div className={mobileTab === 'PRO_AI' ? 'block' : 'hidden md:block'}>
              <LiveAnalysisPanel
                analysis={analysis}
                filterMode={filterMode}
                onChangeFilterMode={setFilterMode}
              />
            </div>
          </div>
        </div>

        {/* SECONDARY ROW: OFFSET MAP + RISK GUARD + LOG + SUPPORT */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div
            className={`lg:col-span-7 ${
              mobileTab === 'PRO_AI' ? 'block' : 'hidden md:block'
            }`}
          >
            <OffsetSplitBoard analysis={analysis} />
          </div>

          <div
            className={`lg:col-span-5 space-y-5 ${
              mobileTab === 'HISTORY' ? 'block' : 'hidden md:block'
            }`}
          >
            {/* Flat 3-Stop Risk Guard */}
            <section className="rounded-xl bg-[#0F1622] border border-slate-800 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <h2 className="text-sm font-bold text-slate-100">
                  Flat 3-Stop Risk Guard
                </h2>
                <span className="font-mono tabular-nums text-rose-400 font-bold">
                  3-Miss Max: −₹{maxThreeStopLoss.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                {[1, 2, 3].map((step) => {
                  const hit = totals.lossStreak >= step;
                  return (
                    <div
                      key={step}
                      className={`rounded-lg py-2.5 px-2 text-center border text-xs ${
                        hit
                          ? 'bg-rose-950/60 border-rose-500 text-rose-200 font-bold'
                          : 'bg-[#080C12] border-slate-800 text-slate-400'
                      }`}
                    >
                      <div className="text-[10px]">
                        {step === 3 ? 'MISS 3 · STOP' : `MISS ${step}`}
                      </div>
                      <div className="mt-0.5 font-semibold">
                        −₹{(stakePerSpin * step).toLocaleString('en-IN')}
                      </div>
                    </div>
                  );
                })}
              </div>
              {totals.lossStreak >= 2 && (
                <div className="flex items-center gap-2 text-xs text-amber-300 font-medium pt-1">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {totals.lossStreak >= 3
                      ? 'Stop limit hit — log 1–2 Observe (₹0) spins until virtual hit confirms.'
                      : '2 consecutive misses — Auto-Shield switched to Observe (₹0) until re-lock.'}
                  </span>
                </div>
              )}
            </section>

            {/* Live Spin Log */}
            <section
              id="spin-log"
              className="rounded-xl bg-[#0F1622] border border-slate-800 p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-100 tracking-tight">
                    Live Spin Log
                  </h2>
                  <p className="text-xs text-slate-400 font-mono tabular-nums">
                    {spins.length} spin{spins.length === 1 ? '' : 's'} recorded
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#080C12] border border-slate-800 rounded-lg">
                  {(['ALL', 'WIN', 'MISS'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setLogFilter(tab)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        logFilter === tab
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab === 'ALL' ? 'All' : tab === 'WIN' ? 'Wins' : 'Misses'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-y-auto max-h-72 rounded-lg border border-slate-800 bg-[#080C12]">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-900/95 text-[11px] font-semibold text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-2">Spin</th>
                      <th className="py-2 px-2">Dist</th>
                      <th className="py-2 px-2">Zone Hit</th>
                      <th className="py-2 px-3 text-right">P/L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs font-mono tabular-nums">
                    {filteredLog.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-8 text-center font-sans text-slate-500 text-xs"
                        >
                          {spins.length === 0
                            ? 'No spins recorded yet. Tap a result on the keypad.'
                            : 'No spins match the selected filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredLog.slice(0, 60).map((s) => (
                        <tr
                          key={s.spinNo}
                          className="hover:bg-slate-900/60 transition-colors"
                        >
                          <td className="py-2 px-3 text-slate-400">#{s.spinNo}</td>
                          <td className="py-2 px-2">
                            <span
                              className={`inline-flex w-7 h-7 rounded-md items-center justify-center text-xs font-extrabold border ${pocketBadgeClasses(
                                s.number
                              )}`}
                            >
                              {s.number}
                            </span>
                          </td>
                          <td
                            className={`py-2 px-2 font-bold ${
                              s.offsetFromPrev === null
                                ? 'text-slate-500'
                                : s.offsetFromPrev > 0
                                ? 'text-emerald-400'
                                : s.offsetFromPrev < 0
                                ? 'text-sky-400'
                                : 'text-amber-400'
                            }`}
                          >
                            {s.offsetLabel}
                          </td>
                          <td className="py-2 px-2 font-sans">
                            {s.hitSide === 'MINUS_9' ? (
                              <span className="text-sky-400 font-semibold">Left −9</span>
                            ) : s.hitSide === 'PLUS_9' ? (
                              <span className="text-emerald-400 font-semibold">Right +9</span>
                            ) : s.outcome === 'BASE' ? (
                              <span className="text-slate-500">Ref</span>
                            ) : (
                              <span className="text-slate-500">Out</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-bold">
                            {s.outcome === 'WIN' ? (
                              <span className="text-emerald-400">
                                +₹{s.plDelta.toLocaleString('en-IN')}
                              </span>
                            ) : s.outcome === 'MISS' ? (
                              <span className="text-rose-400">
                                −₹{Math.abs(s.plDelta).toLocaleString('en-IN')}
                              </span>
                            ) : s.outcome === 'OBSERVED' ? (
                              <span
                                className={
                                  s.virtualHit ? 'text-emerald-400' : 'text-amber-400'
                                }
                              >
                                {s.virtualHit ? 'OBS ✓' : 'OBS ₹0'}
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Support Contact Bar: WhatsApp + Telegram */}
            <section className="rounded-xl bg-[#0F1622] border border-slate-800 p-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-300">
                Renew Key or VIP Support
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={OWNER_CONTACT.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tap-press min-h-[40px] px-3 py-2 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WA: {OWNER_CONTACT.whatsappNumber}</span>
                </a>
                <a
                  href={OWNER_CONTACT.telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tap-press min-h-[40px] px-3 py-2 rounded-lg bg-sky-600/90 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{OWNER_CONTACT.telegramHandle}</span>
                </a>
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* NATIVE ANDROID-STYLE BOTTOM NAVIGATION BAR (MOBILE) */}
      <nav
        aria-label="Mobile App Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B111B]/95 backdrop-blur-md border-t border-slate-800 px-2 py-1.5"
      >
        <div className="grid grid-cols-4 gap-1">
          {[
            { id: 'PLAY' as const, label: 'Play', Icon: Gamepad2 },
            { id: 'PRO_AI' as const, label: 'Pro AI', Icon: Activity },
            { id: 'WHEEL' as const, label: 'Wheel', Icon: Compass },
            { id: 'HISTORY' as const, label: 'Log', Icon: History },
          ].map(({ id, label, Icon }) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setMobileTab(id)}
                className={`tap-press min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-500/15 text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* RESET CONFIRMATION MODAL */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#0F1622] border border-slate-700 rounded-2xl max-w-xs w-full p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-white">Reset Session?</h3>
              <p className="text-xs text-slate-400 mt-1">
                Clears all recorded spins, live walk-forward history, streak counter, and flat P/L.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="tap-press px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="tap-press px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DOWNLOAD & OFFLINE EXPORT HUB MODAL */}
      <DownloadHubModal
        isOpen={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        spins={spins}
        analysis={analysis}
        totals={totals}
        baseUnit={baseUnit}
        filterMode={filterMode}
        coverageMode={coverageMode}
        autoShield={autoShield}
        onImportSession={handleImportSession}
      />
    </div>
  );
}
