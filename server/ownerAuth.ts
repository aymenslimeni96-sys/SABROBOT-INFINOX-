import crypto from 'node:crypto';
import { db } from './db.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS owner_auth_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    password_hash TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS owner_sessions (
    token TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
`);

export const OWNER_COOKIE_NAME = 'sabrobot_owner_session';
const OWNER_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 8;
const LOGIN_LOCKOUT_MS = 2 * 60 * 1000;

// Salted scrypt hash for initial owner access (no plaintext password stored in source)
const INITIAL_OWNER_PASSWORD_HASH =
  '4ec2fecb6223c7e31d03793ee0d43513:07c100672f86ee3e8583c1ad861f649dfd807b319a289c3ef53f368e1e7de82487039a75a3e75a9e81ed15e8af428afca5e45959656a7e0b06bf3b6cb5c95b76';

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function hashOwnerPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

function verifyOwnerPasswordHash(password: string, stored: string): boolean {
  const [saltHex, keyHex] = stored.split(':');
  if (!saltHex || !keyHex) return false;
  try {
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(keyHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function getActiveOwnerPasswordHash(): string {
  const row = db
    .prepare('SELECT password_hash FROM owner_auth_config WHERE id = 1')
    .get() as { password_hash: string } | undefined;
  if (row?.password_hash) {
    return row.password_hash;
  }
  db.prepare(
    'INSERT OR IGNORE INTO owner_auth_config (id, password_hash, updated_at) VALUES (1, ?, ?)',
  ).run(INITIAL_OWNER_PASSWORD_HASH, Date.now());
  return INITIAL_OWNER_PASSWORD_HASH;
}

export function verifyOwnerPassword(password: string): boolean {
  const clean = password.trim();
  if (!clean) return false;
  return verifyOwnerPasswordHash(clean, getActiveOwnerPasswordHash());
}

export function changeOwnerPassword(
  currentPassword: string,
  newPassword: string,
): { ok: boolean; error?: string } {
  if (!verifyOwnerPassword(currentPassword)) {
    return { ok: false, error: 'كلمة سر المالك الحالية غير صحيحة.' };
  }
  const cleanNew = newPassword.trim();
  if (cleanNew.length < 4 || cleanNew.length > 128) {
    return { ok: false, error: 'يجب أن تتكون كلمة السر الجديدة من 4 إلى 128 حرفاً أو رقماً.' };
  }
  const hash = hashOwnerPassword(cleanNew);
  db.prepare(
    `INSERT INTO owner_auth_config (id, password_hash, updated_at)
     VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       password_hash = excluded.password_hash,
       updated_at = excluded.updated_at`,
  ).run(hash, Date.now());
  return { ok: true };
}

export function createOwnerSession(): string {
  const now = Date.now();
  db.prepare('DELETE FROM owner_sessions WHERE expires_at <= ?').run(now);
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare(
    'INSERT INTO owner_sessions (token, created_at, expires_at) VALUES (?, ?, ?)',
  ).run(token, now, now + OWNER_SESSION_TTL_MS);
  return token;
}

export function isOwnerSessionValid(token: string | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const row = db
    .prepare('SELECT expires_at FROM owner_sessions WHERE token = ?')
    .get(token) as { expires_at: number } | undefined;
  if (!row) return false;
  if (row.expires_at <= Date.now()) {
    db.prepare('DELETE FROM owner_sessions WHERE token = ?').run(token);
    return false;
  }
  return true;
}

export function deleteOwnerSession(token: string | undefined): void {
  if (!token) return;
  db.prepare('DELETE FROM owner_sessions WHERE token = ?').run(token);
}

export function isOwnerLoginRateLimited(clientKey: string): { blocked: boolean; retryAfterSec: number } {
  const entry = loginAttempts.get(clientKey);
  if (!entry) return { blocked: false, retryAfterSec: 0 };
  if (entry.resetAt <= Date.now()) {
    loginAttempts.delete(clientKey);
    return { blocked: false, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return { blocked: true, retryAfterSec: Math.ceil((entry.resetAt - Date.now()) / 1000) };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordFailedOwnerLogin(clientKey: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(clientKey, { count: 1, resetAt: now + LOGIN_LOCKOUT_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedOwnerLogin(clientKey: string): void {
  loginAttempts.delete(clientKey);
}
