import {
  AnalysisFilterMode,
  BetCoverageMode,
  formatSignedOffset,
  LiveAnalysisResult,
  SpinRecord,
} from '../types/roulette';

export interface SessionBackupPayload {
  version: number;
  exportedAt: string;
  baseUnit: number;
  filterMode: AnalysisFilterMode;
  coverageMode: BetCoverageMode;
  autoShield: boolean;
  spins: SpinRecord[];
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function timestampSlug(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(
    d.getHours()
  )}${pad(d.getMinutes())}`;
}

export function downloadSessionCSV(spins: SpinRecord[]): void {
  const headers = [
    'SpinNo',
    'Number',
    'OffsetFromPrev',
    'Terminal',
    'Outcome',
    'VirtualHit',
    'HitSide',
    'PL_INR',
    'PredictedMode',
    'CoverageMode',
    'PredictedBetNumbers',
  ];
  const rows = spins.map((s) =>
    [
      s.spinNo,
      s.number,
      s.offsetLabel,
      `T${s.terminal}`,
      s.outcome,
      s.virtualHit === undefined ? '' : s.virtualHit ? 'YES' : 'NO',
      s.hitSide,
      s.plDelta,
      s.predictedMode ?? 'BASE',
      s.coverageUsed,
      `"${s.activeBetNumbers.join(' ')}"`,
    ].join(',')
  );

  const csv = [headers.join(','), ...rows].join('\n');
  triggerFileDownload(
    `zone6_pro_spins_${timestampSlug()}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function downloadSessionJSON(payload: SessionBackupPayload): void {
  const json = JSON.stringify(payload, null, 2);
  triggerFileDownload(
    `zone6_pro_backup_${timestampSlug()}.json`,
    json,
    'application/json;charset=utf-8;'
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadProHtmlReport(
  spins: SpinRecord[],
  analysis: LiveAnalysisResult | null,
  totals: { wins: number; misses: number; hitRate: number; netPL: number },
  baseUnit: number
): void {
  const generated = new Date().toLocaleString();
  const snipersHtml = analysis
    ? analysis.proSnipers
        .map(
          (s, idx) => `
          <div class="card">
            <div class="muted">SNIPER #${idx + 1} · ${s.votes}/8 MODELS (${s.lift}x)</div>
            <div class="big">#${s.pocket}</div>
            <div class="mono">n1: ${s.leftNeighbor} · <strong>${s.pocket}</strong> · ${s.rightNeighbor} (${formatSignedOffset(s.offset)})</div>
          </div>`
        )
        .join('')
    : '<div class="muted">No spins recorded yet.</div>';

  const modelsHtml = analysis
    ? analysis.modeEvidences
        .map(
          (m) => `
          <tr>
            <td><strong>${escapeHtml(m.label)}</strong></td>
            <td class="mono">${escapeHtml(m.hitsLabel)}</td>
            <td class="mono">${m.score}%</td>
            <td class="mono">-[${m.minusSide.coreNumbers3.join(',')}] · +[${m.plusSide.coreNumbers3.join(',')}]</td>
            <td>${escapeHtml(m.reason)}</td>
          </tr>`
        )
        .join('')
    : '';

  const spinsHtml = [...spins]
    .reverse()
    .map(
      (s) => `
      <tr>
        <td class="mono">#${s.spinNo}</td>
        <td class="mono"><strong>${s.number}</strong></td>
        <td class="mono">${escapeHtml(s.offsetLabel)}</td>
        <td>${escapeHtml(s.outcome)}${s.outcome === 'OBSERVED' ? (s.virtualHit ? ' (HIT)' : ' (MISS)') : ''}</td>
        <td>${escapeHtml(s.hitSide)}</td>
        <td class="mono">${s.plDelta > 0 ? `+₹${s.plDelta}` : s.plDelta < 0 ? `-₹${Math.abs(s.plDelta)}` : '₹0'}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Zone 6 Pro Prediction Report</title>
<style>
  body { background:#080C12; color:#F8FAFC; font-family:system-ui,-apple-system,sans-serif; margin:0; padding:24px; line-height:1.45; }
  .wrap { max-width:960px; margin:0 auto; }
  h1 { margin:0 0 4px; font-size:22px; color:#F59E0B; }
  h2 { margin:24px 0 10px; font-size:15px; color:#E2E8F0; border-bottom:1px solid #1E293B; padding-bottom:6px; }
  .muted { color:#94A3B8; font-size:12px; }
  .mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; margin-top:12px; }
  .card { background:#0F1622; border:1px solid #1E293B; border-radius:10px; padding:12px 14px; }
  .big { font-size:24px; font-weight:800; margin:4px 0; color:#34D399; }
  .sky { color:#38BDF8; }
  .em { color:#34D399; }
  table { width:100%; border-collapse:collapse; background:#0F1622; border:1px solid #1E293B; border-radius:10px; overflow:hidden; font-size:12px; }
  th, td { padding:8px 10px; border-bottom:1px solid #1E293B; text-align:left; }
  th { background:#111B2B; color:#94A3B8; }
</style>
</head>
<body>
<div class="wrap">
  <h1>Zone 6 · Pro 8-Model Prediction Report</h1>
  <div class="muted">Generated ${escapeHtml(generated)} · Base Unit ₹${baseUnit} · Spins: ${spins.length} · Hit Rate: ${totals.wins}W/${totals.misses}M (${totals.hitRate}%) · Net P/L: ${totals.netPL >= 0 ? `+₹${totals.netPL}` : `-₹${Math.abs(totals.netPL)}`}</div>

  ${
    analysis
      ? `
  <h2>Active Pro Call (Ref #${analysis.refNumber} · Grade ${analysis.proGrade} · ${analysis.confidencePct}% Confidence)</h2>
  <div class="grid">
    <div class="card">
      <div class="muted">SIGNAL STATUS</div>
      <div class="mono" style="font-weight:700;margin-top:6px;">${escapeHtml(analysis.signalHeadline)}</div>
      <div class="muted" style="margin-top:4px;">${escapeHtml(analysis.signalDetail)}</div>
    </div>
    <div class="card">
      <div class="muted sky">LEFT (− SIDE) 3 × n1 = 9 NOS (${analysis.minusEdgePct}% EDGE)</div>
      <div class="mono" style="font-weight:700;margin-top:6px;">Cores: ${analysis.minusSide.coreNumbers3.join(', ')}</div>
      <div class="mono muted" style="margin-top:4px;">9 Nos: ${analysis.minusSide.numbers9.join(' · ')}</div>
    </div>
    <div class="card">
      <div class="muted em">RIGHT (+ SIDE) 3 × n1 = 9 NOS (${analysis.plusEdgePct}% EDGE)</div>
      <div class="mono" style="font-weight:700;margin-top:6px;">Cores: ${analysis.plusSide.coreNumbers3.join(', ')}</div>
      <div class="mono muted" style="margin-top:4px;">9 Nos: ${analysis.plusSide.numbers9.join(' · ')}</div>
    </div>
  </div>

  <h2>Top 3 Pro Sniper Pockets (8-Model Consensus)</h2>
  <div class="grid">${snipersHtml}</div>

  <h2>8-Model Causal Walk-Forward Scoreboard</h2>
  <table>
    <thead><tr><th>Model</th><th>Hits</th><th>Score</th><th>Cores (− / +)</th><th>Signal Detail</th></tr></thead>
    <tbody>${modelsHtml}</tbody>
  </table>
  `
      : ''
  }

  <h2>Full Spin History (${spins.length} Spins)</h2>
  <table>
    <thead><tr><th>#</th><th>Number</th><th>Dist</th><th>Outcome</th><th>Zone</th><th>P/L</th></tr></thead>
    <tbody>${spinsHtml || '<tr><td colspan="6" class="muted">No spins recorded.</td></tr>'}</tbody>
  </table>
</div>
</body>
</html>`;

  triggerFileDownload(
    `zone6_pro_report_${timestampSlug()}.html`,
    html,
    'text/html;charset=utf-8;'
  );
}
