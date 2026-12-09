import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  AnalysisFilterMode,
  BetCoverageMode,
  LiveAnalysisResult,
  SpinRecord,
} from '../types/roulette';
import {
  downloadProHtmlReport,
  downloadSessionCSV,
  downloadSessionJSON,
  SessionBackupPayload,
} from '../engine/exportUtils';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface DownloadHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  spins: SpinRecord[];
  analysis: LiveAnalysisResult | null;
  totals: { wins: number; misses: number; hitRate: number; netPL: number };
  baseUnit: number;
  filterMode: AnalysisFilterMode;
  coverageMode: BetCoverageMode;
  autoShield: boolean;
  onImportSession: (payload: SessionBackupPayload) => void;
}

export const DownloadHubModal: React.FC<DownloadHubModalProps> = ({
  isOpen,
  onClose,
  spins,
  analysis,
  totals,
  baseUnit,
  filterMode,
  coverageMode,
  autoShield,
  onImportSession,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [showInstallHelp, setShowInstallHelp] = useState<boolean>(false);

  if (!isOpen) return null;

  const notify = (msg: string) => {
    setErrorMsg('');
    setStatusMsg(msg);
  };

  const handleDownloadHtml = () => {
    downloadProHtmlReport(spins, analysis, totals, baseUnit);
    notify('Pro HTML Report downloaded.');
  };

  const handleDownloadCsv = () => {
    downloadSessionCSV(spins);
    notify(`Exported ${spins.length} spins to CSV.`);
  };

  const handleDownloadJson = () => {
    downloadSessionJSON({
      version: 2,
      exportedAt: new Date().toISOString(),
      baseUnit,
      filterMode,
      coverageMode,
      autoShield,
      spins,
    });
    notify('Session JSON backup downloaded.');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<SessionBackupPayload>;
        if (!Array.isArray(parsed.spins)) {
          setErrorMsg('Invalid backup file: missing spins list.');
          return;
        }
        onImportSession({
          version: parsed.version ?? 2,
          exportedAt: parsed.exportedAt ?? new Date().toISOString(),
          baseUnit: typeof parsed.baseUnit === 'number' ? parsed.baseUnit : baseUnit,
          filterMode: parsed.filterMode ?? filterMode,
          coverageMode: parsed.coverageMode ?? coverageMode,
          autoShield: typeof parsed.autoShield === 'boolean' ? parsed.autoShield : autoShield,
          spins: parsed.spins,
        });
        notify(`Restored ${parsed.spins.length} spins from backup.`);
      } catch {
        setErrorMsg('Could not read JSON backup file.');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleInstallApp = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) notify('App installed to your device.');
    } else {
      setShowInstallHelp((prev) => !prev);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Download and Export Center"
    >
      <div className="bg-[#0F1622] border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">
              Download & Offline Center
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Save Pro prediction reports, export Excel CSV, backup sessions, or install the app.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close download modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {/* 1. Download Standalone Pro HTML Report */}
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="tap-press w-full text-left p-3.5 rounded-xl bg-[#080C12] hover:bg-slate-900 border border-amber-500/40 flex items-center justify-between gap-3 cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                <FileCode2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-100">
                  Pro Prediction Report (.html)
                </div>
                <div className="text-xs text-slate-400 truncate">
                  Offline file with Left 9, Right 9, Top 3 Snipers & 8-Model scoreboard
                </div>
              </div>
            </div>
            <Download className="w-4 h-4 text-amber-400 shrink-0" />
          </button>

          {/* 2. Download CSV */}
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="tap-press w-full text-left p-3.5 rounded-xl bg-[#080C12] hover:bg-slate-900 border border-slate-800 flex items-center justify-between gap-3 cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-100">
                  Spin History Sheet (.csv)
                </div>
                <div className="text-xs text-slate-400 truncate">
                  {spins.length} spin{spins.length === 1 ? '' : 's'} with distances, outcomes & P/L for Excel
                </div>
              </div>
            </div>
            <Download className="w-4 h-4 text-emerald-400 shrink-0" />
          </button>

          {/* 3. JSON Backup + Restore */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadJson}
              className="tap-press p-3 rounded-xl bg-[#080C12] hover:bg-slate-900 border border-slate-800 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
            >
              <FileJson className="w-4 h-4 text-sky-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100">Backup (.json)</div>
                <div className="text-[11px] text-slate-400 truncate">Save session</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="tap-press p-3 rounded-xl bg-[#080C12] hover:bg-slate-900 border border-slate-800 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
            >
              <Upload className="w-4 h-4 text-slate-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100">Restore (.json)</div>
                <div className="text-[11px] text-slate-400 truncate">Load backup</div>
              </div>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {/* 4. Install App (PWA) */}
          {!isInstalled && (
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <button
                type="button"
                onClick={handleInstallApp}
                className="tap-press w-full p-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Smartphone className="w-4 h-4" />
                <span>
                  {isInstallable
                    ? 'Install Zone 6 Pro App on Device'
                    : isIOS
                    ? 'Install on iPhone / iPad (Guide)'
                    : 'Install App to Home Screen (Offline PWA)'}
                </span>
              </button>

              {showInstallHelp && (
                <div className="rounded-lg bg-[#080C12] border border-slate-800 p-3 text-xs text-slate-300 space-y-1">
                  {isIOS ? (
                    <>
                      <div className="font-bold text-amber-300">iOS Safari Install Steps:</div>
                      <div>1. Open the shared app URL in Safari.</div>
                      <div>2. Tap the <strong>Share</strong> icon and choose <strong>Add to Home Screen</strong>.</div>
                    </>
                  ) : (
                    <>
                      <div className="font-bold text-amber-300">Android / Chrome Install Steps:</div>
                      <div>1. Open the app URL directly in Chrome/Edge.</div>
                      <div>2. Tap the browser menu (⋮) → <strong>Install App</strong> or <strong>Add to Home screen</strong>.</div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {statusMsg && (
          <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium bg-emerald-950/30 border border-emerald-500/40 rounded-lg px-3 py-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="text-xs text-rose-400 font-medium bg-rose-950/30 border border-rose-500/40 rounded-lg px-3 py-2">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
};
