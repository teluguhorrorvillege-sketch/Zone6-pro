import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  RefreshCw,
  Send,
  Shield,
  Smartphone,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  formatRemainingTime,
  OnlineKeyRecordView,
  OWNER_CONTACT,
  PLAN_CATALOG,
  PlanCode,
} from '../types/roulette';

interface OwnerKeyGeneratorProps {
  onBackToClient: () => void;
}

export const OwnerKeyGenerator: React.FC<OwnerKeyGeneratorProps> = ({
  onBackToClient,
}) => {
  const [authStatus, setAuthStatus] = useState<{
    loaded: boolean;
    configured: boolean;
    source: 'env' | 'claimed' | 'unclaimed';
  }>({ loaded: false, configured: false, source: 'unclaimed' });

  // Owner session token held strictly in React memory (never persisted to localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Key generator state
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>('24H');
  const [clientName, setClientName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [latestKey, setLatestKey] = useState<OnlineKeyRecordView | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Registry state
  const [keys, setKeys] = useState<OnlineKeyRecordView[]>([]);
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'ACTIVE' | 'UNUSED' | 'ENDED'>('ALL');
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/status')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setAuthStatus({
          loaded: true,
          configured: Boolean(data.configured),
          source: data.source ?? 'unclaimed',
        });
      })
      .catch(() => {
        if (active) setAuthStatus({ loaded: true, configured: false, source: 'unclaimed' });
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchKeys = useCallback(async (token: string) => {
    setLoadingKeys(true);
    setActionError('');
    try {
      const res = await fetch('/api/admin/keys', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setAdminToken(null);
        setAuthError('Owner session expired. Please sign in again.');
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.keys)) {
        setKeys(data.keys);
      }
    } catch {
      setActionError('Failed to load online key list.');
    } finally {
      setLoadingKeys(false);
    }
  }, []);

  useEffect(() => {
    if (adminToken) {
      fetchKeys(adminToken);
    }
  }, [adminToken, fetchKeys]);

  const handleFirstRunSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passcode.trim().length < 6) {
      setAuthError('Choose a passcode with at least 6 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Could not claim owner passcode.');
        return;
      }
      setAdminToken(data.token);
      setAuthStatus({ loaded: true, configured: true, source: 'claimed' });
      setPasscode('');
      setConfirmPasscode('');
    } catch {
      setAuthError('Network error while setting up owner passcode.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) {
      setAuthError('Enter your owner passcode.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Incorrect owner passcode.');
        return;
      }
      setAdminToken(data.token);
      setPasscode('');
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGenerateKey = async () => {
    if (!adminToken) return;
    setGenerating(true);
    setActionError('');
    try {
      const res = await fetch('/api/admin/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          plan: selectedPlan,
          clientName: clientName.trim() || 'Client',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'Failed to generate key.');
        return;
      }
      setLatestKey(data.key);
      setClientName('');
      await fetchKeys(adminToken);
    } catch {
      setActionError('Failed to connect to key server.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRevoke = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/keys/${id}/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) await fetchKeys(adminToken);
  };

  const handleResetDevice = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/keys/${id}/reset-device`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) await fetchKeys(adminToken);
  };

  const handleDelete = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/keys/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) await fetchKeys(adminToken);
  };

  const clientAppUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const buildShareText = (rec: OnlineKeyRecordView) =>
    `Zone 6 Pro Online Access Key\nPlan: ${rec.planLabel}\nKey: ${rec.key}\nApp Link: ${clientAppUrl}\nSupport: WhatsApp ${OWNER_CONTACT.whatsappNumber} | Telegram ${OWNER_CONTACT.telegramHandle}`;

  const filteredKeys = keys.filter((k) => {
    const liveExpired = k.expiresAt !== null && nowTick >= k.expiresAt;
    const status = k.revoked ? 'REVOKED' : k.activatedAt === null ? 'UNUSED' : liveExpired ? 'EXPIRED' : 'ACTIVE';
    if (filterStatus === 'ALL') return true;
    if (filterStatus === 'ACTIVE') return status === 'ACTIVE';
    if (filterStatus === 'UNUSED') return status === 'UNUSED';
    return status === 'REVOKED' || status === 'EXPIRED';
  });

  // Unauthenticated Owner Gate
  if (!adminToken) {
    return (
      <div className="min-h-screen bg-[#080C12] text-slate-100 flex flex-col items-center justify-center px-4 py-8">
        <div className="w-full max-w-sm space-y-5">
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-amber-500/60">
              <img
                src="/logo-z6.jpg"
                alt="Zone 6 Pro Owner"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <div className="text-xs font-mono font-bold text-amber-400">
                OWNER ONLY · PRIVATE SERVER PORTAL
              </div>
              <h1 className="font-display text-xl font-extrabold text-white mt-0.5">
                Online Key Generator
              </h1>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0F1622] border border-slate-800 p-5 space-y-4">
            {!authStatus.loaded ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking server security status...</span>
              </div>
            ) : !authStatus.configured ? (
              <form onSubmit={handleFirstRunSetup} className="space-y-3">
                <div className="rounded-lg bg-amber-950/35 border border-amber-500/40 p-3 text-xs text-amber-200">
                  First-run Owner Setup: Create your private server passcode now to lock the Key Generator.
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    New Owner Passcode (min 6 chars)
                  </label>
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter private passcode"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080C12] border border-slate-700 focus:border-amber-500 focus:outline-none text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Confirm Passcode
                  </label>
                  <input
                    type="password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080C12] border border-slate-700 focus:border-amber-500 focus:outline-none text-sm text-white"
                  />
                </div>
                {authError && (
                  <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-2">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={authLoading}
                  className="tap-press w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer"
                >
                  {authLoading ? 'Claiming...' : 'Set Owner Passcode & Open Generator'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Owner Passcode
                  </label>
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter owner passcode"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080C12] border border-slate-700 focus:border-amber-500 focus:outline-none text-sm text-white"
                  />
                </div>
                {authError && (
                  <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-2">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={authLoading}
                  className="tap-press w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer"
                >
                  {authLoading ? 'Signing In...' : 'Sign In to Key Generator'}
                </button>
              </form>
            )}
          </div>

          <button
            type="button"
            onClick={onBackToClient}
            className="w-full py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Client App</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080C12] text-slate-100 pb-12">
      <header className="sticky top-0 z-40 h-14 bg-[#080C12]/95 backdrop-blur-md border-b border-slate-800">
        <div className="max-w-5xl mx-auto h-full px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo-z6.jpg"
              alt="Z6"
              className="w-8 h-8 rounded-lg border border-amber-500/50 object-cover shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-white truncate">
                Owner Key Generator
              </div>
              <div className="text-[10px] font-mono text-emerald-400 truncate">
                Server Protected · Live Key Control
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToClient}
              className="tap-press min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Client App</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminToken(null)}
              className="tap-press min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/40 text-xs font-semibold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        {/* Generate New Online Key */}
        <section className="rounded-2xl bg-[#0F1622] border border-amber-500/40 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">
                Generate New Online Access Key
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Countdown starts automatically the moment the client activates the key on their Android device.
              </p>
            </div>
            <span className="text-xs font-mono text-amber-300 font-bold">
              Single-Device Lock Enabled
            </span>
          </div>

          {/* All 7 Plans */}
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
            {PLAN_CATALOG.map((p) => {
              const active = selectedPlan === p.code;
              return (
                <button
                  key={p.code}
                  type="button"
                  onClick={() => setSelectedPlan(p.code)}
                  className={`tap-press rounded-xl p-2.5 border text-center cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-500 border-amber-400 text-slate-950'
                      : 'bg-[#080C12] border-slate-800 text-slate-200 hover:border-slate-600'
                  }`}
                >
                  <div className="text-sm font-extrabold font-mono">{p.shortLabel}</div>
                  <div
                    className={`text-[10px] font-semibold mt-0.5 ${
                      active ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {p.badgeText}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Client Name or Phone (optional, e.g. Ramesh)"
              maxLength={40}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#080C12] border border-slate-700 focus:border-amber-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={handleGenerateKey}
              disabled={generating}
              className="tap-press min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              <span>Generate {PLAN_CATALOG.find((p) => p.code === selectedPlan)?.shortLabel} Key</span>
            </button>
          </div>

          {actionError && (
            <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-2">
              {actionError}
            </div>
          )}

          {/* Freshly Generated Key Result + WhatsApp/Telegram Share */}
          {latestKey && (
            <div className="rounded-xl bg-[#080C12] border border-emerald-500/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-400">
                  KEY GENERATED ONLINE · {latestKey.planLabel.toUpperCase()} ({latestKey.clientName})
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Status: UNUSED (Starts on Client Activation)
                </span>
              </div>

              <div className="p-3 rounded-lg bg-[#0F1622] border border-slate-700 font-mono text-sm sm:text-base font-extrabold text-amber-300 tracking-wider text-center select-all break-all">
                {latestKey.key}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('latest', latestKey.key)}
                  className="tap-press min-h-[40px] px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedId === 'latest' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'latest' ? 'Key Copied!' : 'Copy Key'}</span>
                </button>

                <a
                  href={`https://wa.me/?text=${encodeURIComponent(buildShareText(latestKey))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tap-press min-h-[40px] px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Send on WhatsApp</span>
                </a>

                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(
                    clientAppUrl
                  )}&text=${encodeURIComponent(buildShareText(latestKey))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tap-press min-h-[40px] px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send on Telegram</span>
                </a>
              </div>
            </div>
          )}
        </section>

        {/* Active Online Keys Registry */}
        <section className="rounded-2xl bg-[#0F1622] border border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">
                Online Keys Registry ({keys.length})
              </h2>
              <p className="text-xs text-slate-400">
                Revoke any client instantly or reset their device lock if they change phones.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#080C12] border border-slate-800 rounded-lg text-xs">
                {(['ALL', 'ACTIVE', 'UNUSED', 'ENDED'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilterStatus(tab)}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      filterStatus === tab
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab === 'ALL'
                      ? 'All'
                      : tab === 'ACTIVE'
                      ? 'Active'
                      : tab === 'UNUSED'
                      ? 'Unused'
                      : 'Ended'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => fetchKeys(adminToken)}
                disabled={loadingKeys}
                className="p-2 rounded-lg bg-[#080C12] border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Refresh keys"
              >
                <RefreshCw className={`w-4 h-4 ${loadingKeys ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredKeys.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                No keys found in this category. Generate your first online key above.
              </div>
            ) : (
              filteredKeys.map((rec) => {
                const remMs = rec.expiresAt !== null ? rec.expiresAt - nowTick : null;
                const liveStatus = rec.revoked
                  ? 'REVOKED'
                  : rec.activatedAt === null
                  ? 'UNUSED'
                  : remMs !== null && remMs <= 0
                  ? 'EXPIRED'
                  : 'ACTIVE';

                return (
                  <div
                    key={rec.id}
                    className="rounded-xl bg-[#080C12] border border-slate-800 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs sm:text-sm font-extrabold text-amber-300 break-all">
                          {rec.key}
                        </span>
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                            liveStatus === 'ACTIVE'
                              ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/40'
                              : liveStatus === 'UNUSED'
                              ? 'bg-sky-950 text-sky-400 border border-sky-500/40'
                              : 'bg-rose-950 text-rose-400 border border-rose-500/40'
                          }`}
                        >
                          {liveStatus}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-mono">
                        <span className="text-slate-200 font-sans font-semibold">
                          {rec.clientName}
                        </span>
                        <span>Plan: {rec.planLabel}</span>
                        {liveStatus === 'ACTIVE' && remMs !== null && (
                          <span className="text-emerald-400 font-bold">
                            Left: {formatRemainingTime(remMs)}
                          </span>
                        )}
                        {rec.deviceId && (
                          <span className="text-slate-400">Device: {rec.deviceId}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(rec.id, rec.key)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === rec.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === rec.id ? 'Copied' : 'Copy'}</span>
                      </button>

                      {rec.deviceId && !rec.revoked && (
                        <button
                          type="button"
                          onClick={() => handleResetDevice(rec.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                          title="Allow client to unlock on a new phone"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Reset Device</span>
                        </button>
                      )}

                      {!rec.revoked && (
                        <button
                          type="button"
                          onClick={() => handleRevoke(rec.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/40 text-xs font-bold text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Revoke</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDelete(rec.id)}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-rose-400 cursor-pointer"
                        aria-label="Delete key record"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Client APK Distribution Guide (Owner Reference) */}
        <section className="rounded-2xl bg-[#0F1622] border border-slate-800 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Smartphone className="w-4 h-4 text-amber-400" />
            <span>Client Android App & APK Packaging Setup</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-300">
            <div className="rounded-xl bg-[#080C12] border border-slate-800 p-3.5 space-y-1.5">
              <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                <span>Client APK Link (Give to Clients)</span>
              </div>
              <div className="font-mono text-[11px] text-amber-300 break-all">
                {clientAppUrl}/
              </div>
              <p className="text-slate-400">
                Clients install this URL as an Android App (Chrome → Install App) or you can package this exact URL into a signed <strong className="text-slate-200">.apk</strong> using PWABuilder (Android TWA). Clients never see the Key Generator or strategy algorithm.
              </p>
            </div>
            <div className="rounded-xl bg-[#080C12] border border-slate-800 p-3.5 space-y-1.5">
              <div className="font-bold text-amber-400 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Owner Key Generator URL (Keep Private)</span>
              </div>
              <div className="font-mono text-[11px] text-sky-300 break-all">
                {clientAppUrl}/owner-keygen
              </div>
              <p className="text-slate-400">
                Bookmark this private URL on your phone/PC. You can also access it privately from the client lock screen by tapping the Z6 logo 7 times rapidly.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
