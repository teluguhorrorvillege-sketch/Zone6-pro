import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  claimFirstRunAdminPasscode,
  deleteOnlineKey,
  generateOnlineKey,
  getAdminAuthStatus,
  getPlanOption,
  issueSignedToken,
  listOnlineKeys,
  resetKeyDeviceBinding,
  revokeOnlineKey,
  unlockClientWithKey,
  validateActiveClientToken,
  verifyAdminPasscode,
  verifySignedToken,
} from './server/licenseStore.ts';
import { runServerProPrediction } from './server/proStrategyEngine.ts';
import type {
  AnalysisFilterMode,
  BetCoverageMode,
  PlanCode,
  SpinRecord,
} from './src/types/roulette.ts';

const PORT = 3000;
const VALID_FILTERS = new Set<string>([
  'AUTO',
  'ENSEMBLE',
  'PATTERN',
  'KALMAN',
  'MARKOV',
  'PARITY',
  'NEIGHBOUR',
  'SLEEPER',
  'TERMINAL',
  'FACES',
]);
const VALID_COVERAGES = new Set<string>(['BOTH_18', 'TOP_SIDE_9']);

// Simple in-memory IP rate limiter for auth endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, bucket: string, maxRequests: number, windowMs: number): boolean {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const tok = authHeader.slice(7).trim();
  return tok.length > 0 && tok.length < 1024 ? tok : null;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Owner authentication required.' });
    return;
  }
  const payload = verifySignedToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(401).json({ error: 'Owner session expired. Sign in again.' });
    return;
  }
  next();
}

function requireClientSession(req: Request, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Online license key required.' });
    return;
  }
  const check = validateActiveClientToken(token);
  if (!check.valid) {
    res.status(401).json({ error: check.reason, code: 'LICENSE_INVALID' });
    return;
  }
  (req as Request & { clientLicense?: typeof check.record }).clientLicense = check.record;
  next();
}

function sanitizeIncomingSpins(raw: unknown): SpinRecord[] | null {
  if (!Array.isArray(raw) || raw.length > 250) return null;
  const cleaned: SpinRecord[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    const num = obj.number;
    if (typeof num !== 'number' || !Number.isInteger(num) || num < 0 || num > 36) {
      return null;
    }
    const outcome =
      obj.outcome === 'WIN' ||
      obj.outcome === 'MISS' ||
      obj.outcome === 'OBSERVED' ||
      obj.outcome === 'BASE'
        ? obj.outcome
        : 'BASE';
    const hitSide =
      obj.hitSide === 'MINUS_9' || obj.hitSide === 'PLUS_9' || obj.hitSide === 'NONE'
        ? obj.hitSide
        : 'NONE';
    const activeBetNumbers = Array.isArray(obj.activeBetNumbers)
      ? obj.activeBetNumbers
          .filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 36)
          .slice(0, 18)
      : [];

    cleaned.push({
      spinNo: typeof obj.spinNo === 'number' ? obj.spinNo : i + 1,
      number: num,
      offsetFromPrev:
        typeof obj.offsetFromPrev === 'number' && Math.abs(obj.offsetFromPrev) <= 18
          ? obj.offsetFromPrev
          : null,
      offsetLabel: typeof obj.offsetLabel === 'string' ? obj.offsetLabel.slice(0, 12) : 'START',
      terminal: num % 10,
      outcome,
      virtualHit: typeof obj.virtualHit === 'boolean' ? obj.virtualHit : undefined,
      hitSide,
      plDelta: typeof obj.plDelta === 'number' && Number.isFinite(obj.plDelta) ? obj.plDelta : 0,
      predictedMode: null,
      coverageUsed: obj.coverageUsed === 'TOP_SIDE_9' ? 'TOP_SIDE_9' : 'BOTH_18',
      activeBetNumbers,
    });
  }
  return cleaned;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '96kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverNow: Date.now() });
  });

  // -------------------- CLIENT ONLINE LICENSE & PROTECTED PREDICTION --------------------

  app.post('/api/auth/unlock', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip, 'unlock', 20, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many unlock attempts. Please wait a few minutes.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const key = typeof body?.key === 'string' ? body.key.trim() : '';
    const deviceId = typeof body?.deviceId === 'string' ? body.deviceId.trim() : '';

    if (!key || key.length > 80) {
      res.status(400).json({ error: 'Please enter a valid access key.' });
      return;
    }
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(deviceId)) {
      res.status(400).json({ error: 'Invalid device identifier.' });
      return;
    }

    const result = unlockClientWithKey(key, deviceId);
    if (!result.ok) {
      res.status(403).json({ error: result.error });
      return;
    }

    res.json({
      token: result.token,
      keyId: result.record.id,
      plan: result.record.plan,
      planLabel: result.record.planLabel,
      clientName: result.record.clientName,
      deviceId: result.record.deviceId,
      activatedAt: result.record.activatedAt,
      expiresAt: result.record.expiresAt,
      serverNow: Date.now(),
    });
  });

  app.get('/api/auth/session', requireClientSession, (req, res) => {
    const rec = (req as Request & { clientLicense?: ReturnType<typeof listOnlineKeys>[number] })
      .clientLicense;
    if (!rec) {
      res.status(401).json({ error: 'Invalid session.' });
      return;
    }
    res.json({
      active: true,
      keyId: rec.id,
      plan: rec.plan,
      planLabel: rec.planLabel,
      clientName: rec.clientName,
      expiresAt: rec.expiresAt,
      serverNow: Date.now(),
    });
  });

  app.post('/api/predict', requireClientSession, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const spins = sanitizeIncomingSpins(body?.spins);
    if (!spins) {
      res.status(400).json({ error: 'Invalid spins payload.' });
      return;
    }
    const filterMode: AnalysisFilterMode =
      typeof body?.filterMode === 'string' && VALID_FILTERS.has(body.filterMode)
        ? (body.filterMode as AnalysisFilterMode)
        : 'AUTO';
    const coverageMode: BetCoverageMode =
      typeof body?.coverageMode === 'string' && VALID_COVERAGES.has(body.coverageMode)
        ? (body.coverageMode as BetCoverageMode)
        : 'BOTH_18';

    const analysis = runServerProPrediction(spins, filterMode, coverageMode);
    const rec = (req as Request & { clientLicense?: ReturnType<typeof listOnlineKeys>[number] })
      .clientLicense;

    res.json({
      analysis,
      expiresAt: rec?.expiresAt ?? null,
      serverNow: Date.now(),
    });
  });

  // -------------------- OWNER KEY GENERATOR ADMIN ROUTES --------------------

  app.get('/api/admin/status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  app.post('/api/admin/setup', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip, 'admin-setup', 10, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many setup attempts.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    const result = claimFirstRunAdminPasscode(passcode);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const token = issueSignedToken({
      role: 'admin',
      sub: 'owner',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.json({ token, expiresInMs: 12 * 60 * 60 * 1000 });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip, 'admin-login', 10, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many login attempts. Wait 5 minutes.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    if (!verifyAdminPasscode(passcode)) {
      res.status(401).json({ error: 'Incorrect owner passcode.' });
      return;
    }
    const token = issueSignedToken({
      role: 'admin',
      sub: 'owner',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.json({ token, expiresInMs: 12 * 60 * 60 * 1000 });
  });

  app.get('/api/admin/keys', requireAdmin, (_req, res) => {
    res.json({ keys: listOnlineKeys(), serverNow: Date.now() });
  });

  app.post('/api/admin/keys', requireAdmin, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const planCode = typeof body?.plan === 'string' ? body.plan.trim().toUpperCase() : '';
    const clientName = typeof body?.clientName === 'string' ? body.clientName : '';
    if (!getPlanOption(planCode)) {
      res.status(400).json({ error: 'Unsupported duration plan.' });
      return;
    }
    const created = generateOnlineKey(planCode as PlanCode, clientName);
    res.status(201).json({ key: created });
  });

  app.post('/api/admin/keys/:id/revoke', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!/^[A-F0-9]{8}$/.test(id)) {
      res.status(400).json({ error: 'Invalid key ID.' });
      return;
    }
    const updated = revokeOnlineKey(id);
    if (!updated) {
      res.status(404).json({ error: 'Key not found.' });
      return;
    }
    res.json({ key: updated });
  });

  app.post('/api/admin/keys/:id/reset-device', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!/^[A-F0-9]{8}$/.test(id)) {
      res.status(400).json({ error: 'Invalid key ID.' });
      return;
    }
    const updated = resetKeyDeviceBinding(id);
    if (!updated) {
      res.status(404).json({ error: 'Key not found.' });
      return;
    }
    res.json({ key: updated });
  });

  app.delete('/api/admin/keys/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!/^[A-F0-9]{8}$/.test(id)) {
      res.status(400).json({ error: 'Invalid key ID.' });
      return;
    }
    const deleted = deleteOnlineKey(id);
    if (!deleted) {
      res.status(404).json({ error: 'Key not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------- VITE DEV / PRODUCTION STATIC SERVING --------------------

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');
  const publicDir = path.resolve(process.cwd(), 'public');

  app.get('/manifest.webmanifest', (_req, res) => {
    const prodManifest = path.resolve(distDir, 'manifest.webmanifest');
    const devManifest = path.resolve(publicDir, 'manifest.webmanifest');
    const filePath = isProd && fs.existsSync(prodManifest) ? prodManifest : devManifest;
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(filePath);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zone 6 Pro Online Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
