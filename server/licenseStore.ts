import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PLAN_CATALOG } from '../src/types/roulette.ts';
import type { OnlineKeyRecordView, PlanCode } from '../src/types/roulette.ts';

interface StoredKeyRecord {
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
}

interface StoredAdminHash {
  salt: string;
  hash: string;
  claimedAt: number;
}

interface ServerStoreSchema {
  adminHash: StoredAdminHash | null;
  keys: StoredKeyRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'server-store.json');

// Signing secret from server-only env var with secure in-memory random fallback
const RUNTIME_SIGNING_SECRET: string =
  process.env.LICENSE_SECRET && process.env.LICENSE_SECRET.trim().length >= 16
    ? process.env.LICENSE_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

let storeCache: ServerStoreSchema | null = null;

function loadStore(): ServerStoreSchema {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerStoreSchema>;
      storeCache = {
        adminHash: parsed.adminHash ?? null,
        keys: Array.isArray(parsed.keys) ? parsed.keys : [],
      };
      return storeCache;
    }
  } catch {
    // Fallback to clean empty store on corrupted file
  }
  storeCache = { adminHash: null, keys: [] };
  return storeCache;
}

function saveStore(store: ServerStoreSchema): void {
  storeCache = store;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = path.resolve(DATA_DIR, `server-store.${process.pid}.tmp`);
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // Keep operating cleanly in memory if filesystem is read-only
  }
}

function hmacHex(payload: string): string {
  return crypto
    .createHmac('sha256', RUNTIME_SIGNING_SECRET)
    .update(payload)
    .digest('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getAdminAuthStatus(): {
  configured: boolean;
  source: 'env' | 'claimed' | 'unclaimed';
} {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    return { configured: true, source: 'env' };
  }
  const store = loadStore();
  if (store.adminHash) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'unclaimed' };
}

export function claimFirstRunAdminPasscode(passcode: string): {
  ok: boolean;
  error?: string;
} {
  const status = getAdminAuthStatus();
  if (status.configured) {
    return { ok: false, error: 'Owner passcode is already configured.' };
  }
  const clean = passcode.trim();
  if (clean.length < 6 || clean.length > 64) {
    return { ok: false, error: 'Passcode must be between 6 and 64 characters.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(clean, salt, 64).toString('hex');
  const store = loadStore();
  store.adminHash = { salt, hash, claimedAt: Date.now() };
  saveStore(store);
  return { ok: true };
}

export function verifyAdminPasscode(passcode: string): boolean {
  const clean = passcode.trim();
  if (!clean) return false;
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    return safeEqualStrings(clean, envPass);
  }
  const store = loadStore();
  if (!store.adminHash) return false;
  const derived = crypto.scryptSync(clean, store.adminHash.salt, 64).toString('hex');
  return safeEqualStrings(derived, store.adminHash.hash);
}

interface SignedTokenPayload {
  role: 'admin' | 'client';
  sub: string;
  deviceId?: string;
  exp: number;
}

export function issueSignedToken(payload: SignedTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = hmacHex(`tok:${body}`).slice(0, 32);
  return `${body}.${sig}`;
}

export function verifySignedToken(token: string): SignedTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = hmacHex(`tok:${body}`).slice(0, 32);
  if (!safeEqualStrings(sig, expected)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as SignedTokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getPlanOption(code: string) {
  return PLAN_CATALOG.find((p) => p.code === code) ?? null;
}

export function generateOnlineKey(
  planCode: PlanCode,
  clientNameRaw: string
): OnlineKeyRecordView {
  const plan = getPlanOption(planCode);
  if (!plan) {
    throw new Error('Invalid duration plan.');
  }
  const clientName = clientNameRaw
    .replace(/[^\w\s.-]/g, '')
    .trim()
    .slice(0, 40) || 'Client';

  const id = crypto.randomBytes(4).toString('hex').toUpperCase();
  const nonce = crypto.randomBytes(3).toString('hex').toUpperCase();
  const sig = hmacHex(`key:${plan.code}:${id}:${nonce}`).slice(0, 8).toUpperCase();
  const key = `Z6P-${plan.code}-${id}-${nonce}${sig.slice(0, 4)}`;

  const rec: StoredKeyRecord = {
    id,
    key,
    plan: plan.code,
    planLabel: plan.label,
    durationMs: plan.durationMs,
    clientName,
    createdAt: Date.now(),
    activatedAt: null,
    expiresAt: null,
    deviceId: null,
    revoked: false,
  };

  const store = loadStore();
  store.keys.unshift(rec);
  // Keep registry bounded cleanly at 500 keys max
  if (store.keys.length > 500) {
    store.keys = store.keys.slice(0, 500);
  }
  saveStore(store);

  return toKeyView(rec);
}

function computeStatus(rec: StoredKeyRecord, now: number): OnlineKeyRecordView['status'] {
  if (rec.revoked) return 'REVOKED';
  if (rec.activatedAt === null || rec.expiresAt === null) return 'UNUSED';
  if (now >= rec.expiresAt) return 'EXPIRED';
  return 'ACTIVE';
}

function toKeyView(rec: StoredKeyRecord): OnlineKeyRecordView {
  return {
    ...rec,
    status: computeStatus(rec, Date.now()),
  };
}

export function listOnlineKeys(): OnlineKeyRecordView[] {
  const store = loadStore();
  return store.keys.map(toKeyView);
}

export function revokeOnlineKey(keyId: string): OnlineKeyRecordView | null {
  const store = loadStore();
  const rec = store.keys.find((k) => k.id === keyId);
  if (!rec) return null;
  rec.revoked = true;
  saveStore(store);
  return toKeyView(rec);
}

export function resetKeyDeviceBinding(keyId: string): OnlineKeyRecordView | null {
  const store = loadStore();
  const rec = store.keys.find((k) => k.id === keyId);
  if (!rec) return null;
  rec.deviceId = null;
  saveStore(store);
  return toKeyView(rec);
}

export function deleteOnlineKey(keyId: string): boolean {
  const store = loadStore();
  const prevLen = store.keys.length;
  store.keys = store.keys.filter((k) => k.id !== keyId);
  if (store.keys.length === prevLen) return false;
  saveStore(store);
  return true;
}

export function unlockClientWithKey(
  rawKey: string,
  deviceId: string
):
  | {
      ok: true;
      token: string;
      record: OnlineKeyRecordView;
    }
  | {
      ok: false;
      error: string;
    } {
  const cleanKey = rawKey.trim().toUpperCase();
  if (!/^Z6P-[A-Z0-9]{2,4}-[A-F0-9]{8}-[A-F0-9]{10}$/.test(cleanKey)) {
    return { ok: false, error: 'Invalid online key format.' };
  }

  const store = loadStore();
  const rec = store.keys.find((k) => k.key === cleanKey);
  if (!rec) {
    return { ok: false, error: 'Key not found on online server. Contact Owner.' };
  }

  if (rec.revoked) {
    return { ok: false, error: 'This key has been revoked by the owner.' };
  }

  const now = Date.now();
  if (rec.activatedAt !== null && rec.expiresAt !== null) {
    if (now >= rec.expiresAt) {
      return { ok: false, error: 'This key has expired. Purchase a fresh key.' };
    }
    if (rec.deviceId && rec.deviceId !== deviceId) {
      return {
        ok: false,
        error: 'Key is already locked to another Android/mobile device.',
      };
    }
    if (!rec.deviceId) {
      rec.deviceId = deviceId;
      saveStore(store);
    }
  } else {
    // First-time activation starts the exact online countdown & locks to deviceId
    rec.activatedAt = now;
    rec.expiresAt = now + rec.durationMs;
    rec.deviceId = deviceId;
    saveStore(store);
  }

  const token = issueSignedToken({
    role: 'client',
    sub: rec.id,
    deviceId,
    exp: rec.expiresAt,
  });

  return {
    ok: true,
    token,
    record: toKeyView(rec),
  };
}

export function validateActiveClientToken(
  token: string
): { valid: true; record: OnlineKeyRecordView } | { valid: false; reason: string } {
  const payload = verifySignedToken(token);
  if (!payload || payload.role !== 'client') {
    return { valid: false, reason: 'Session expired or invalid. Please unlock again.' };
  }
  const store = loadStore();
  const rec = store.keys.find((k) => k.id === payload.sub);
  if (!rec) {
    return { valid: false, reason: 'Access key no longer exists on server.' };
  }
  if (rec.revoked) {
    return { valid: false, reason: 'Access key was revoked online by the owner.' };
  }
  if (!rec.expiresAt || Date.now() >= rec.expiresAt) {
    return { valid: false, reason: 'Access key has expired.' };
  }
  if (rec.deviceId && payload.deviceId && rec.deviceId !== payload.deviceId) {
    return { valid: false, reason: 'Device lock changed. Please re-unlock.' };
  }
  return { valid: true, record: toKeyView(rec) };
}
