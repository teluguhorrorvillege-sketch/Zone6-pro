import React, { useRef, useState } from 'react';
import {
  KeyRound,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  ClientSessionInfo,
  OWNER_CONTACT,
  PLAN_CATALOG,
} from '../types/roulette';

interface ClientLockScreenProps {
  deviceId: string;
  initialMessage?: string;
  onUnlocked: (session: ClientSessionInfo) => void;
  onOpenOwnerPortal: () => void;
}

export const ClientLockScreen: React.FC<ClientLockScreenProps> = ({
  deviceId,
  initialMessage = '',
  onUnlocked,
  onOpenOwnerPortal,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialMessage);
  const logoTapsRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });

  // Hidden owner gesture: 7 rapid taps on the Z6 Pro emblem opens Owner Key Generator
  const handleLogoTap = () => {
    const now = Date.now();
    if (now - logoTapsRef.current.lastTs > 1600) {
      logoTapsRef.current = { count: 1, lastTs: now };
      return;
    }
    const nextCount = logoTapsRef.current.count + 1;
    logoTapsRef.current = { count: nextCount, lastTs: now };
    if (nextCount >= 7) {
      logoTapsRef.current = { count: 0, lastTs: 0 };
      onOpenOwnerPortal();
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = keyInput.trim().toUpperCase();
    if (!cleanKey) {
      setErrorMsg('Please enter your online access key.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/auth/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: cleanKey, deviceId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not verify key on server.');
        return;
      }
      onUnlocked({
        token: data.token,
        keyId: data.keyId,
        plan: data.plan,
        planLabel: data.planLabel,
        clientName: data.clientName,
        deviceId: data.deviceId,
        activatedAt: data.activatedAt,
        expiresAt: data.expiresAt,
      });
    } catch {
      setErrorMsg('Cannot reach online license server. Check your internet connection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080C12] text-slate-100 flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Emblem Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <button
            type="button"
            onClick={handleLogoTap}
            className="w-24 h-24 rounded-3xl overflow-hidden border-2 border-amber-500/60 shadow-[0_0_40px_rgba(245,158,11,0.2)] cursor-pointer focus:outline-none"
            aria-label="Zone 6 Pro Emblem"
          >
            <img
              src="/logo-z6.jpg"
              alt="Zone 6 Pro Logo"
              className="w-full h-full object-cover"
            />
          </button>

          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
              Zone 6 Pro
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Cloud-Protected 8-Model European Roulette Predictor
            </p>
          </div>
        </div>

        {/* Online Activation Card */}
        <div className="rounded-2xl bg-[#0F1622] border border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Online Server Activation</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
              <Smartphone className="w-3.5 h-3.5 text-slate-500" />
              <span>{deviceId}</span>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="space-y-3">
            <div>
              <label
                htmlFor="online-license-key"
                className="block text-xs font-semibold text-slate-300 mb-1.5"
              >
                Enter Online Access Password / Key
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="online-license-key"
                  type="text"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
                  placeholder="Z6P-24H-XXXXXXXX-XXXXXXXXXX"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-[#080C12] border border-slate-700 focus:border-amber-500 focus:outline-none font-mono text-xs sm:text-sm text-white placeholder:text-slate-600 tracking-wide"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg bg-rose-950/50 border border-rose-500/50 px-3 py-2 text-xs text-rose-200 font-medium">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="tap-press w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Online...</span>
                </>
              ) : (
                <span>Unlock Pro Predictor</span>
              )}
            </button>
          </form>

          {/* Supported Duration Tiers */}
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-[11px] font-semibold text-slate-400">
              Available Online Key Plans (Single-Device Lock)
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 font-mono text-[11px]">
              {PLAN_CATALOG.map((p) => (
                <div
                  key={p.code}
                  className="rounded-lg bg-[#080C12] border border-slate-800 py-1.5 px-1 text-center"
                >
                  <div className="font-bold text-amber-300">{p.shortLabel}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Contact Owner Card: WhatsApp + Telegram */}
        <div className="rounded-2xl bg-[#0F1622] border border-slate-800 p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-300 text-center">
            Need an Online Access Key? Contact Owner Directly
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={OWNER_CONTACT.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-press min-h-[44px] px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <div className="text-left leading-tight">
                <div>WhatsApp</div>
                <div className="text-[10px] font-mono opacity-90">
                  {OWNER_CONTACT.whatsappNumber}
                </div>
              </div>
            </a>

            <a
              href={OWNER_CONTACT.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-press min-h-[44px] px-3 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4 shrink-0" />
              <div className="text-left leading-tight">
                <div>Telegram</div>
                <div className="text-[10px] font-mono opacity-90">
                  {OWNER_CONTACT.telegramHandle}
                </div>
              </div>
            </a>
          </div>
        </div>

        <p className="text-[11px] text-center text-slate-500">
          All predictions run securely on the live cloud server. Strategy code is never stored on client devices.
        </p>
      </div>
    </div>
  );
};
