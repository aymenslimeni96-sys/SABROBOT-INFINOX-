import crypto from 'node:crypto';
import net from 'node:net';
import { db } from './db.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS cloud_host_tokens (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    token_preview TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER,
    expires_at INTEGER,
    revoked INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS cloud_deployment_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    provider_type TEXT NOT NULL,
    region TEXT NOT NULL,
    server_status TEXT NOT NULL,
    endpoint_url TEXT,
    auto_restart INTEGER DEFAULT 1,
    max_memory_mb INTEGER DEFAULT 512,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cloud_deployment_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL,
    source TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_cloud_deployment_logs_created_at
    ON cloud_deployment_logs(created_at DESC);
`);

const safeConfigAlterColumns = [
  `ALTER TABLE cloud_deployment_config ADD COLUMN connection_status TEXT NOT NULL DEFAULT 'disconnected'`,
  `ALTER TABLE cloud_deployment_config ADD COLUMN last_connected_at INTEGER`,
  `ALTER TABLE cloud_deployment_config ADD COLUMN last_check_at INTEGER`,
  `ALTER TABLE cloud_deployment_config ADD COLUMN last_error TEXT`,
  `ALTER TABLE cloud_deployment_config ADD COLUMN remote_uptime_seconds INTEGER`,
  `ALTER TABLE cloud_deployment_config ADD COLUMN remote_server_version TEXT`,
  `ALTER TABLE cloud_deployment_config ADD COLUMN active_token_id TEXT`,
];

for (const sql of safeConfigAlterColumns) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
  }
}

// Seed default row safely with bound parameter (db.exec does not bind parameters)
db.prepare(`
  INSERT OR IGNORE INTO cloud_deployment_config (
    id, provider_type, region, server_status, endpoint_url,
    auto_restart, max_memory_mb, connection_status, updated_at
  ) VALUES (
    1, 'railway_docker', 'europe-west', 'stopped', '',
    1, 512, 'disconnected', ?
  )
`).run(Date.now());

export const HOST_TOKEN_PREFIX = 'sbr_host_';
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';
export type ServerStatus = 'running' | 'standby' | 'error' | 'stopped';
export type ProviderType = 'railway_docker' | 'render_node' | 'aws_ecs' | 'custom_vps';
export type DeploymentLogLevel = 'info' | 'success' | 'warn' | 'error';

const ALLOWED_PROVIDERS = new Set<string>(['railway_docker', 'render_node', 'aws_ecs', 'custom_vps']);
const ALLOWED_SERVER_STATUSES = new Set<string>(['running', 'standby', 'error', 'stopped']);

export interface HostTokenRecord {
  id: string;
  name: string;
  tokenPreview: string;
  createdAt: number;
  lastUsedAt: number | null;
  expiresAt: number | null;
  revoked: boolean;
}

export interface DeploymentConfig {
  providerType: ProviderType;
  region: string;
  serverStatus: ServerStatus;
  endpointUrl: string;
  autoRestart: boolean;
  maxMemoryMb: number;
  connectionStatus: ConnectionStatus;
  lastConnectedAt: number | null;
  lastCheckAt: number | null;
  lastError: string | null;
  remoteUptimeSeconds: number | null;
  remoteServerVersion: string | null;
  activeTokenId: string | null;
  updatedAt: number;
}

export interface DeploymentLogRecord {
  id: number;
  level: DeploymentLogLevel;
  source: string;
  message: string;
  createdAt: number;
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function sha256Hex(value: string): string {
  return sha256Buffer(value).toString('hex');
}

function redactSecrets(text: string): string {
  return text
    .replace(/sbr_host_[A-Za-z0-9_-]{8,}/gi, 'sbr_host_[REDACTED]')
    .replace(/sab_host_[A-Za-z0-9_-]{8,}/gi, 'sab_host_[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{16,}/gi, 'Bearer [REDACTED]');
}

function makeRawHostToken(): string {
  return `${HOST_TOKEN_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
}

function makeTokenPreview(rawToken: string): string {
  return `${rawToken.slice(0, 14)}...${rawToken.slice(-6)}`;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true;
  }
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isPrivateOrReservedIpv4(mapped);
  }
  return false;
}

export function validateCloudEndpointUrl(rawUrl: unknown): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: 'رابط الخادم السحابي غير صالح.' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'يرجى إدخال رابط الخادم السحابي الحقيقي (HTTPS).' };
  }
  if (trimmed.length > 300) {
    return { ok: false, error: 'رابط الخادم السحابي طويل جداً.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'صيغة رابط الخادم السحابي غير صحيحة.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'يجب أن يبدأ الرابط بـ https:// أو http://.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'لا يُسمح بتضمين بيانات دخول داخل الرابط.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { ok: false, error: 'اسم النطاق في الرابط مفقود.' };
  }
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, error: 'يُمنع الاتصال بعناوين محلية أو داخلية (localhost / internal).' };
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4 && isPrivateOrReservedIpv4(host)) {
    return { ok: false, error: 'يُمنع الاتصال بعناوين IP خاصة أو محجوزة.' };
  }
  if (ipVersion === 6 && isPrivateOrReservedIpv6(host)) {
    return { ok: false, error: 'يُمنع الاتصال بعناوين IPv6 خاصة أو محلية.' };
  }

  const normalized = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  return { ok: true, url: normalized };
}

export function addDeploymentLog(
  level: DeploymentLogLevel,
  source: string,
  message: string,
): DeploymentLogRecord {
  const safeLevel: DeploymentLogLevel =
    level === 'info' || level === 'success' || level === 'warn' || level === 'error' ? level : 'info';
  const safeSource = redactSecrets(String(source || 'system').trim()).slice(0, 40) || 'system';
  const safeMessage = redactSecrets(String(message || '').trim()).slice(0, 600);
  const createdAt = Date.now();

  const info = db.prepare(`
    INSERT INTO cloud_deployment_logs (level, source, message, created_at)
    VALUES (?, ?, ?, ?)
  `).run(safeLevel, safeSource, safeMessage, createdAt);

  // Keep table bounded to last 300 entries
  db.prepare(`
    DELETE FROM cloud_deployment_logs
    WHERE id NOT IN (
      SELECT id FROM cloud_deployment_logs ORDER BY id DESC LIMIT 300
    )
  `).run();

  return {
    id: Number(info.lastInsertRowid),
    level: safeLevel,
    source: safeSource,
    message: safeMessage,
    createdAt,
  };
}

export function listDeploymentLogs(limit = 60): DeploymentLogRecord[] {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = db.prepare(`
    SELECT id, level, source, message, created_at
    FROM cloud_deployment_logs
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit) as Array<{
    id: number;
    level: DeploymentLogLevel;
    source: string;
    message: string;
    created_at: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    level: r.level,
    source: r.source,
    message: r.message,
    createdAt: r.created_at,
  }));
}

export function clearDeploymentLogs(): void {
  db.prepare('DELETE FROM cloud_deployment_logs').run();
  addDeploymentLog('info', 'dashboard', 'Deployment logs cleared by administrator.');
}

export function generateHostToken(name: string): { tokenId: string; rawToken: string; preview: string } {
  const cleanName = name.trim().slice(0, 50);
  const tokenId = `tok_${crypto.randomBytes(8).toString('hex')}`;
  const rawToken = makeRawHostToken();
  const preview = makeTokenPreview(rawToken);
  const tokenHash = sha256Hex(rawToken);
  const now = Date.now();

  db.prepare(`
    INSERT INTO cloud_host_tokens (id, name, token_hash, token_preview, created_at, revoked)
    VALUES (?, ?, ?, ?, ?, 0)
  `).run(tokenId, cleanName, tokenHash, preview, now);

  addDeploymentLog('info', 'tokens', `Created new Host Token "${cleanName}" (${preview}).`);
  return { tokenId, rawToken, preview };
}

export function regenerateHostToken(
  tokenId: string,
): { tokenId: string; name: string; rawToken: string; preview: string } | null {
  const existing = db.prepare(`
    SELECT id, name FROM cloud_host_tokens WHERE id = ?
  `).get(tokenId) as { id: string; name: string } | undefined;

  if (!existing) return null;

  const rawToken = makeRawHostToken();
  const preview = makeTokenPreview(rawToken);
  const tokenHash = sha256Hex(rawToken);

  db.prepare(`
    UPDATE cloud_host_tokens
    SET token_hash = ?, token_preview = ?, last_used_at = NULL, revoked = 0
    WHERE id = ?
  `).run(tokenHash, preview, tokenId);

  const cfg = getDeploymentConfig();
  if (cfg.activeTokenId === tokenId) {
    updateConnectionState({
      connectionStatus: 'disconnected',
      serverStatus: 'stopped',
      activeTokenId: null,
      lastError: 'Active token was regenerated. Please reconnect with the new token.',
    });
  }

  addDeploymentLog('warn', 'tokens', `Regenerated Host Token "${existing.name}" (${preview}). Previous secret invalidated.`);
  return { tokenId: existing.id, name: existing.name, rawToken, preview };
}

export function listHostTokens(): HostTokenRecord[] {
  const rows = db.prepare(`
    SELECT id, name, token_preview, created_at, last_used_at, expires_at, revoked
    FROM cloud_host_tokens
    ORDER BY created_at DESC
  `).all() as Array<{
    id: string;
    name: string;
    token_preview: string;
    created_at: number;
    last_used_at: number | null;
    expires_at: number | null;
    revoked: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    tokenPreview: r.token_preview,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
    expiresAt: r.expires_at,
    revoked: Boolean(r.revoked),
  }));
}

export function revokeHostToken(tokenId: string): boolean {
  const existing = db.prepare(`SELECT id, name FROM cloud_host_tokens WHERE id = ?`).get(tokenId) as
    | { id: string; name: string }
    | undefined;
  if (!existing) return false;

  const res = db.prepare(`UPDATE cloud_host_tokens SET revoked = 1 WHERE id = ?`).run(tokenId);
  if (res.changes > 0) {
    const cfg = getDeploymentConfig();
    if (cfg.activeTokenId === tokenId) {
      updateConnectionState({
        connectionStatus: 'disconnected',
        serverStatus: 'stopped',
        activeTokenId: null,
        lastError: 'Active Host Token was revoked.',
      });
    }
    addDeploymentLog('warn', 'tokens', `Revoked Host Token "${existing.name}".`);
    return true;
  }
  return false;
}

export function isEnvHostTokenConfigured(): boolean {
  const envToken = (process.env['SABROBOT_HOST_TOKEN'] || '').trim();
  return envToken.length >= 16;
}

export function verifyHostToken(rawToken: string): { valid: boolean; tokenId?: string; name?: string } {
  if (!rawToken || typeof rawToken !== 'string') return { valid: false };
  const clean = rawToken.trim();
  if (!clean.startsWith(HOST_TOKEN_PREFIX) || clean.length < 24 || clean.length > 200) {
    return { valid: false };
  }

  const incomingHashBuf = sha256Buffer(clean);

  // Check optional standalone environment token first using constant-time comparison
  const envToken = (process.env['SABROBOT_HOST_TOKEN'] || '').trim();
  if (envToken && envToken.startsWith(HOST_TOKEN_PREFIX)) {
    const envHashBuf = sha256Buffer(envToken);
    if (
      envHashBuf.length === incomingHashBuf.length &&
      crypto.timingSafeEqual(envHashBuf, incomingHashBuf)
    ) {
      return { valid: true, tokenId: 'env_token', name: 'ENV: SABROBOT_HOST_TOKEN' };
    }
  }

  // Constant-time comparison against stored active token hashes
  const now = Date.now();
  const rows = db.prepare(`
    SELECT id, name, token_hash, expires_at
    FROM cloud_host_tokens
    WHERE revoked = 0
  `).all() as Array<{ id: string; name: string; token_hash: string; expires_at: number | null }>;

  let matched: { id: string; name: string } | null = null;
  for (const row of rows) {
    if (row.expires_at && row.expires_at < now) continue;
    const storedBuf = Buffer.from(row.token_hash, 'hex');
    if (
      storedBuf.length === incomingHashBuf.length &&
      crypto.timingSafeEqual(storedBuf, incomingHashBuf)
    ) {
      matched = { id: row.id, name: row.name };
    }
  }

  if (!matched) return { valid: false };

  db.prepare(`UPDATE cloud_host_tokens SET last_used_at = ? WHERE id = ?`).run(now, matched.id);
  return { valid: true, tokenId: matched.id, name: matched.name };
}

export function getDeploymentConfig(): DeploymentConfig {
  const row = db.prepare(`
    SELECT
      provider_type, region, server_status, endpoint_url,
      auto_restart, max_memory_mb,
      connection_status, last_connected_at, last_check_at,
      last_error, remote_uptime_seconds, remote_server_version,
      active_token_id, updated_at
    FROM cloud_deployment_config
    WHERE id = 1
  `).get() as {
    provider_type: string;
    region: string;
    server_status: string;
    endpoint_url: string | null;
    auto_restart: number;
    max_memory_mb: number;
    connection_status: string | null;
    last_connected_at: number | null;
    last_check_at: number | null;
    last_error: string | null;
    remote_uptime_seconds: number | null;
    remote_server_version: string | null;
    active_token_id: string | null;
    updated_at: number;
  } | undefined;

  if (!row) {
    return {
      providerType: 'railway_docker',
      region: 'europe-west',
      serverStatus: 'stopped',
      endpointUrl: '',
      autoRestart: true,
      maxMemoryMb: 512,
      connectionStatus: 'disconnected',
      lastConnectedAt: null,
      lastCheckAt: null,
      lastError: null,
      remoteUptimeSeconds: null,
      remoteServerVersion: null,
      activeTokenId: null,
      updatedAt: Date.now(),
    };
  }

  const connStatus: ConnectionStatus =
    row.connection_status === 'connecting' ||
    row.connection_status === 'connected' ||
    row.connection_status === 'error'
      ? row.connection_status
      : 'disconnected';

  return {
    providerType: (ALLOWED_PROVIDERS.has(row.provider_type) ? row.provider_type : 'railway_docker') as ProviderType,
    region: row.region || 'europe-west',
    serverStatus: (ALLOWED_SERVER_STATUSES.has(row.server_status) ? row.server_status : 'stopped') as ServerStatus,
    endpointUrl: row.endpoint_url || '',
    autoRestart: Boolean(row.auto_restart),
    maxMemoryMb: row.max_memory_mb || 512,
    connectionStatus: connStatus,
    lastConnectedAt: row.last_connected_at ?? null,
    lastCheckAt: row.last_check_at ?? null,
    lastError: row.last_error ?? null,
    remoteUptimeSeconds: row.remote_uptime_seconds ?? null,
    remoteServerVersion: row.remote_server_version ?? null,
    activeTokenId: row.active_token_id ?? null,
    updatedAt: row.updated_at,
  };
}

export function updateDeploymentConfig(params: {
  providerType?: string;
  region?: string;
  serverStatus?: string;
  endpointUrl?: string;
  autoRestart?: boolean;
  maxMemoryMb?: number;
}): DeploymentConfig {
  const current = getDeploymentConfig();
  const nextProvider =
    params.providerType && ALLOWED_PROVIDERS.has(params.providerType)
      ? (params.providerType as ProviderType)
      : current.providerType;
  const nextRegion =
    typeof params.region === 'string' && params.region.trim()
      ? params.region.trim().slice(0, 60)
      : current.region;
  const nextServerStatus =
    params.serverStatus && ALLOWED_SERVER_STATUSES.has(params.serverStatus)
      ? (params.serverStatus as ServerStatus)
      : current.serverStatus;
  const nextEndpointUrl =
    params.endpointUrl !== undefined ? params.endpointUrl.trim().slice(0, 300) : current.endpointUrl;
  const nextAutoRestart = params.autoRestart !== undefined ? Boolean(params.autoRestart) : current.autoRestart;
  const nextMaxMemoryMb =
    typeof params.maxMemoryMb === 'number' && Number.isFinite(params.maxMemoryMb)
      ? Math.max(128, Math.min(16384, Math.round(params.maxMemoryMb)))
      : current.maxMemoryMb;
  const updatedAt = Date.now();

  db.prepare(`
    UPDATE cloud_deployment_config
    SET provider_type = ?, region = ?, server_status = ?, endpoint_url = ?,
        auto_restart = ?, max_memory_mb = ?, updated_at = ?
    WHERE id = 1
  `).run(
    nextProvider,
    nextRegion,
    nextServerStatus,
    nextEndpointUrl,
    nextAutoRestart ? 1 : 0,
    nextMaxMemoryMb,
    updatedAt,
  );

  return getDeploymentConfig();
}

export function updateConnectionState(patch: {
  connectionStatus?: ConnectionStatus;
  serverStatus?: ServerStatus;
  endpointUrl?: string;
  lastConnectedAt?: number | null;
  lastCheckAt?: number | null;
  lastError?: string | null;
  remoteUptimeSeconds?: number | null;
  remoteServerVersion?: string | null;
  activeTokenId?: string | null;
}): DeploymentConfig {
  const current = getDeploymentConfig();
  const updatedAt = Date.now();

  db.prepare(`
    UPDATE cloud_deployment_config
    SET
      connection_status = ?,
      server_status = ?,
      endpoint_url = ?,
      last_connected_at = ?,
      last_check_at = ?,
      last_error = ?,
      remote_uptime_seconds = ?,
      remote_server_version = ?,
      active_token_id = ?,
      updated_at = ?
    WHERE id = 1
  `).run(
    patch.connectionStatus ?? current.connectionStatus,
    patch.serverStatus ?? current.serverStatus,
    patch.endpointUrl !== undefined ? patch.endpointUrl : current.endpointUrl,
    patch.lastConnectedAt !== undefined ? patch.lastConnectedAt : current.lastConnectedAt,
    patch.lastCheckAt !== undefined ? patch.lastCheckAt : current.lastCheckAt,
    patch.lastError !== undefined ? (patch.lastError ? redactSecrets(patch.lastError).slice(0, 400) : null) : current.lastError,
    patch.remoteUptimeSeconds !== undefined ? patch.remoteUptimeSeconds : current.remoteUptimeSeconds,
    patch.remoteServerVersion !== undefined ? patch.remoteServerVersion : current.remoteServerVersion,
    patch.activeTokenId !== undefined ? patch.activeTokenId : current.activeTokenId,
    updatedAt,
  );

  return getDeploymentConfig();
}
