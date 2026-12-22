import crypto from 'node:crypto';
import { addAuditLog, db } from './db.ts';
import {
  discordBotFetchRateLimited,
  getBotToken,
  type DiscordChannel,
  type DiscordGuildDetail,
  type DiscordRole,
  type DiscordUser,
} from './discordApi.ts';
import { isValidSnowflake } from '../shared/urlSafety.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS secret_owner_sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS server_reset_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    guild_name TEXT NOT NULL DEFAULT '',
    executor_id TEXT NOT NULL,
    executor_username TEXT NOT NULL,
    status TEXT NOT NULL,
    channels_total INTEGER NOT NULL DEFAULT 0,
    channels_deleted INTEGER NOT NULL DEFAULT 0,
    channels_failed INTEGER NOT NULL DEFAULT 0,
    roles_total INTEGER NOT NULL DEFAULT 0,
    roles_deleted INTEGER NOT NULL DEFAULT 0,
    roles_skipped_protected INTEGER NOT NULL DEFAULT 0,
    roles_failed INTEGER NOT NULL DEFAULT 0,
    error_summary TEXT NOT NULL DEFAULT '',
    details_json TEXT NOT NULL DEFAULT '{}',
    started_at INTEGER NOT NULL,
    completed_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_server_reset_logs_guild ON server_reset_logs(guild_id, completed_at DESC);
`);

export const SECRET_OWNER_COOKIE_NAME = 'sabrobot_secret_zone';
const SECRET_ZONE_TTL_MS = 30 * 60 * 1000;
const MAX_SECRET_ATTEMPTS = 5;
const SECRET_LOCKOUT_MS = 5 * 60 * 1000;

const secretAttemptTracker = new Map<string, { count: number; resetAt: number }>();

function sha256Equal(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function isDiscordOwnerConfigured(): boolean {
  const configured = process.env['DISCORD_OWNER_ID']?.trim() || '';
  return isValidSnowflake(configured);
}

export function isOwnerSecretKeyConfigured(): boolean {
  const secret = process.env['OWNER_SECRET_KEY']?.trim() || '';
  return secret.length > 0;
}

export function isVerifiedDiscordOwner(userId: string | undefined | null): boolean {
  const configured = process.env['DISCORD_OWNER_ID']?.trim() || '';
  if (!isValidSnowflake(configured) || !userId || !isValidSnowflake(userId)) {
    return false;
  }
  return sha256Equal(userId.trim(), configured);
}

export function verifyOwnerSecretKey(candidate: string): boolean {
  const secret = process.env['OWNER_SECRET_KEY']?.trim() || '';
  const cleanCandidate = candidate.trim();
  if (!secret || !cleanCandidate) return false;
  return sha256Equal(cleanCandidate, secret);
}

export function isSecretAttemptRateLimited(key: string): { blocked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = secretAttemptTracker.get(key);
  if (!entry) return { blocked: false, retryAfterSec: 0 };
  if (entry.resetAt <= now) {
    secretAttemptTracker.delete(key);
    return { blocked: false, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_SECRET_ATTEMPTS) {
    return { blocked: true, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordFailedSecretAttempt(key: string): void {
  const now = Date.now();
  const entry = secretAttemptTracker.get(key);
  if (!entry || entry.resetAt <= now) {
    secretAttemptTracker.set(key, { count: 1, resetAt: now + SECRET_LOCKOUT_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedSecretAttempts(key: string): void {
  secretAttemptTracker.delete(key);
}

export function createSecretZoneSession(userId: string): { token: string; expiresAt: number } {
  const now = Date.now();
  db.prepare('DELETE FROM secret_owner_sessions WHERE expires_at <= ? OR user_id = ?').run(now, userId);
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = now + SECRET_ZONE_TTL_MS;
  db.prepare(
    'INSERT INTO secret_owner_sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  ).run(token, userId, now, expiresAt);
  return { token, expiresAt };
}

export function getSecretZoneSession(
  token: string | undefined,
  userId: string,
): { valid: boolean; expiresAt: number | null } {
  if (!token || typeof token !== 'string' || !isVerifiedDiscordOwner(userId)) {
    return { valid: false, expiresAt: null };
  }
  const row = db
    .prepare('SELECT user_id, expires_at FROM secret_owner_sessions WHERE token = ?')
    .get(token) as { user_id: string; expires_at: number } | undefined;
  if (!row) return { valid: false, expiresAt: null };
  if (row.expires_at <= Date.now() || !sha256Equal(row.user_id, userId)) {
    db.prepare('DELETE FROM secret_owner_sessions WHERE token = ?').run(token);
    return { valid: false, expiresAt: null };
  }
  return { valid: true, expiresAt: row.expires_at };
}

export function deleteSecretZoneSession(token: string | undefined): void {
  if (!token) return;
  db.prepare('DELETE FROM secret_owner_sessions WHERE token = ?').run(token);
}

export interface ServerResetLogRecord {
  id: number;
  guild_id: string;
  guild_name: string;
  executor_id: string;
  executor_username: string;
  status: string;
  channels_total: number;
  channels_deleted: number;
  channels_failed: number;
  roles_total: number;
  roles_deleted: number;
  roles_skipped_protected: number;
  roles_failed: number;
  error_summary: string;
  details_json: string;
  started_at: number;
  completed_at: number;
}

export function listServerResetLogs(guildId: string): ServerResetLogRecord[] {
  return db
    .prepare('SELECT * FROM server_reset_logs WHERE guild_id = ? ORDER BY completed_at DESC LIMIT 30')
    .all(guildId) as ServerResetLogRecord[];
}

export function insertServerResetLog(record: Omit<ServerResetLogRecord, 'id'>): ServerResetLogRecord {
  const info = db
    .prepare(
      `INSERT INTO server_reset_logs (
        guild_id, guild_name, executor_id, executor_username, status,
        channels_total, channels_deleted, channels_failed,
        roles_total, roles_deleted, roles_skipped_protected, roles_failed,
        error_summary, details_json, started_at, completed_at
      ) VALUES (
        @guild_id, @guild_name, @executor_id, @executor_username, @status,
        @channels_total, @channels_deleted, @channels_failed,
        @roles_total, @roles_deleted, @roles_skipped_protected, @roles_failed,
        @error_summary, @details_json, @started_at, @completed_at
      )`,
    )
    .run(record);
  return db.prepare('SELECT * FROM server_reset_logs WHERE id = ?').get(info.lastInsertRowid) as ServerResetLogRecord;
}

interface DiscordMemberRaw {
  user?: DiscordUser;
  roles: string[];
}

export interface GuildResetPreflight {
  guildId: string;
  guildName: string;
  guildOwnerId: string | null;
  botConfigured: boolean;
  ownerIdConfigured: boolean;
  secretKeyConfigured: boolean;
  isBotInGuild: boolean;
  isServerOwner: boolean;
  botTag: string | null;
  botHasAdministrator: boolean;
  botCanManageChannels: boolean;
  botCanManageRoles: boolean;
  botHighestRolePosition: number;
  channelsTotal: number;
  categoriesCount: number;
  nonCategoryChannelsCount: number;
  rolesTotal: number;
  deletableRolesCount: number;
  protectedRolesCount: number;
  ready: boolean;
  blockers: string[];
  deletableChannels: DiscordChannel[];
  deletableRoles: DiscordRole[];
  protectedRoles: Array<{ id: string; name: string; reason: string }>;
}

const PERM_ADMINISTRATOR = 0x8n;
const PERM_MANAGE_CHANNELS = 0x10n;
const PERM_MANAGE_ROLES = 0x10000000n;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function inspectGuildResetPreflight(
  guildId: string,
  executorId: string,
): Promise<GuildResetPreflight> {
  const botConfigured = Boolean(getBotToken());
  const ownerIdConfigured = isDiscordOwnerConfigured();
  const secretKeyConfigured = isOwnerSecretKeyConfigured();
  const blockers: string[] = [];

  if (!ownerIdConfigured) {
    blockers.push('متغير البيئة DISCORD_OWNER_ID غير مضبوط في أسرار الخادم.');
  }
  if (!secretKeyConfigured) {
    blockers.push('متغير البيئة OWNER_SECRET_KEY غير مضبوط في أسرار الخادم.');
  }
  if (!botConfigured) {
    blockers.push('متغير البيئة DISCORD_BOT_TOKEN غير مضبوط، ولا يمكن تنفيذ الحذف عبر Discord بدونه.');
    return {
      guildId,
      guildName: guildId,
      guildOwnerId: null,
      botConfigured: false,
      ownerIdConfigured,
      secretKeyConfigured,
      isBotInGuild: false,
      isServerOwner: false,
      botTag: null,
      botHasAdministrator: false,
      botCanManageChannels: false,
      botCanManageRoles: false,
      botHighestRolePosition: 0,
      channelsTotal: 0,
      categoriesCount: 0,
      nonCategoryChannelsCount: 0,
      rolesTotal: 0,
      deletableRolesCount: 0,
      protectedRolesCount: 0,
      ready: false,
      blockers,
      deletableChannels: [],
      deletableRoles: [],
      protectedRoles: [],
    };
  }

  let guildDetail: DiscordGuildDetail;
  let botSelf: DiscordUser;
  let botMember: DiscordMemberRaw;
  let allRoles: DiscordRole[];
  let allChannels: DiscordChannel[];

  try {
    botSelf = await discordBotFetchRateLimited<DiscordUser>('/users/@me');
    guildDetail = await discordBotFetchRateLimited<DiscordGuildDetail>(`/guilds/${guildId}`);
    [botMember, allRoles, allChannels] = await Promise.all([
      discordBotFetchRateLimited<DiscordMemberRaw>(`/guilds/${guildId}/members/${botSelf.id}`),
      discordBotFetchRateLimited<DiscordRole[]>(`/guilds/${guildId}/roles`),
      discordBotFetchRateLimited<DiscordChannel[]>(`/guilds/${guildId}/channels`),
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'تعذر الوصول إلى بيانات السيرفر عبر Discord API.';
    blockers.push(`تعذر فحص السيرفر أو البوت في Discord: ${msg}`);
    return {
      guildId,
      guildName: guildId,
      guildOwnerId: null,
      botConfigured: true,
      ownerIdConfigured,
      secretKeyConfigured,
      isBotInGuild: false,
      isServerOwner: false,
      botTag: null,
      botHasAdministrator: false,
      botCanManageChannels: false,
      botCanManageRoles: false,
      botHighestRolePosition: 0,
      channelsTotal: 0,
      categoriesCount: 0,
      nonCategoryChannelsCount: 0,
      rolesTotal: 0,
      deletableRolesCount: 0,
      protectedRolesCount: 0,
      ready: false,
      blockers,
      deletableChannels: [],
      deletableRoles: [],
      protectedRoles: [],
    };
  }

  const isServerOwner = guildDetail.owner_id === executorId;
  if (!isServerOwner) {
    blockers.push('حساب Discord الحالي ليس هو المالك الفعلي لهذا السيرفر (Server Owner).');
  }

  const botRoleIds = new Set([guildId, ...(Array.isArray(botMember.roles) ? botMember.roles : [])]);
  const botRoles = allRoles.filter((r) => botRoleIds.has(r.id));
  let combinedPerms = 0n;
  let botHighestRolePosition = 0;

  for (const r of botRoles) {
    try {
      combinedPerms |= BigInt(r.permissions || '0');
    } catch {
      // ignore invalid permission bitset
    }
    if (r.id !== guildId && r.position > botHighestRolePosition) {
      botHighestRolePosition = r.position;
    }
  }

  const botHasAdministrator = (combinedPerms & PERM_ADMINISTRATOR) === PERM_ADMINISTRATOR;
  const botCanManageChannels = botHasAdministrator || (combinedPerms & PERM_MANAGE_CHANNELS) === PERM_MANAGE_CHANNELS;
  const botCanManageRoles = botHasAdministrator || (combinedPerms & PERM_MANAGE_ROLES) === PERM_MANAGE_ROLES;

  if (!botCanManageChannels) {
    blockers.push('البوت يفتقر إلى صلاحية Manage Channels (أو Administrator) في هذا السيرفر.');
  }
  if (!botCanManageRoles) {
    blockers.push('البوت يفتقر إلى صلاحية Manage Roles (أو Administrator) في هذا السيرفر.');
  }

  const categories = allChannels.filter((c) => c.type === 4);
  const nonCategories = allChannels.filter((c) => c.type !== 4);

  const deletableRoles: DiscordRole[] = [];
  const protectedRoles: Array<{ id: string; name: string; reason: string }> = [];

  for (const role of allRoles) {
    if (role.id === guildId || role.name === '@everyone') {
      protectedRoles.push({ id: role.id, name: '@everyone', reason: 'الرتبة الافتراضية للسيرفر (@everyone)' });
      continue;
    }
    if (role.managed) {
      protectedRoles.push({ id: role.id, name: role.name, reason: 'رتبة نظام/بوت مُدارة تلقائياً من Discord' });
      continue;
    }
    if (role.position >= botHighestRolePosition) {
      protectedRoles.push({ id: role.id, name: role.name, reason: 'أعلى من أو مساوية لأعلى رتبة يملكها البوت' });
      continue;
    }
    deletableRoles.push(role);
  }

  return {
    guildId,
    guildName: guildDetail.name,
    guildOwnerId: guildDetail.owner_id,
    botConfigured: true,
    ownerIdConfigured,
    secretKeyConfigured,
    isBotInGuild: true,
    isServerOwner,
    botTag: botSelf.username,
    botHasAdministrator,
    botCanManageChannels,
    botCanManageRoles,
    botHighestRolePosition,
    channelsTotal: allChannels.length,
    categoriesCount: categories.length,
    nonCategoryChannelsCount: nonCategories.length,
    rolesTotal: allRoles.length,
    deletableRolesCount: deletableRoles.length,
    protectedRolesCount: protectedRoles.length,
    ready: blockers.length === 0,
    blockers,
    deletableChannels: [...nonCategories, ...categories],
    deletableRoles: deletableRoles.sort((a, b) => a.position - b.position),
    protectedRoles,
  };
}

export interface ServerResetExecutionResult {
  log: ServerResetLogRecord;
  channelsDeleted: number;
  channelsFailed: number;
  rolesDeleted: number;
  rolesSkippedProtected: number;
  rolesFailed: number;
  failedChannelDetails: Array<{ id: string; name: string; reason: string }>;
  failedRoleDetails: Array<{ id: string; name: string; reason: string }>;
}

export async function executeServerReset(
  guildId: string,
  executorId: string,
  executorUsername: string,
): Promise<ServerResetExecutionResult> {
  const startedAt = Date.now();
  const preflight = await inspectGuildResetPreflight(guildId, executorId);

  if (!isVerifiedDiscordOwner(executorId) || !preflight.isServerOwner || !preflight.ready) {
    const reason = preflight.blockers[0] || 'تعذر التحقق من الصلاحيات المطلوبة لتنفيذ SERVER RESET.';
    const failedLog = insertServerResetLog({
      guild_id: guildId,
      guild_name: preflight.guildName,
      executor_id: executorId,
      executor_username: executorUsername,
      status: 'denied',
      channels_total: preflight.channelsTotal,
      channels_deleted: 0,
      channels_failed: 0,
      roles_total: preflight.rolesTotal,
      roles_deleted: 0,
      roles_skipped_protected: preflight.protectedRolesCount,
      roles_failed: 0,
      error_summary: reason,
      details_json: JSON.stringify({ blockers: preflight.blockers }),
      started_at: startedAt,
      completed_at: Date.now(),
    });
    addAuditLog({
      guild_id: guildId,
      category: 'owner_secret',
      action: 'رفض تنفيذ SERVER RESET',
      actor_id: executorId,
      actor_name: executorUsername,
      target_id: guildId,
      target_name: preflight.guildName,
      details: reason,
      source: 'owner_secret_zone',
    });
    throw new Error(reason || `تعذر التنفيذ (${failedLog.id})`);
  }

  let channelsDeleted = 0;
  let channelsFailed = 0;
  let rolesDeleted = 0;
  let rolesFailed = 0;
  const failedChannelDetails: Array<{ id: string; name: string; reason: string }> = [];
  const failedRoleDetails: Array<{ id: string; name: string; reason: string }> = [];

  // 1. Delete non-category channels first, then categories
  for (const ch of preflight.deletableChannels) {
    try {
      await discordBotFetchRateLimited(`/channels/${ch.id}`, {
        method: 'DELETE',
        headers: {
          'X-Audit-Log-Reason': encodeURIComponent(`SABROBOT OWNER SECRET ZONE SERVER RESET by ${executorId}`),
        },
      });
      channelsDeleted += 1;
    } catch (err) {
      channelsFailed += 1;
      failedChannelDetails.push({
        id: ch.id,
        name: ch.name,
        reason: err instanceof Error ? err.message : 'فشل حذف القناة',
      });
    }
    await sleep(220);
  }

  // 2. Delete custom roles allowed by hierarchy & Discord permissions
  for (const role of preflight.deletableRoles) {
    try {
      await discordBotFetchRateLimited(`/guilds/${guildId}/roles/${role.id}`, {
        method: 'DELETE',
        headers: {
          'X-Audit-Log-Reason': encodeURIComponent(`SABROBOT OWNER SECRET ZONE SERVER RESET by ${executorId}`),
        },
      });
      rolesDeleted += 1;
    } catch (err) {
      rolesFailed += 1;
      failedRoleDetails.push({
        id: role.id,
        name: role.name,
        reason: err instanceof Error ? err.message : 'فشل حذف الرتبة',
      });
    }
    await sleep(220);
  }

  const completedAt = Date.now();
  const hasFailures = channelsFailed > 0 || rolesFailed > 0;
  const nothingSucceeded = channelsDeleted === 0 && rolesDeleted === 0 && (preflight.channelsTotal > 0 || preflight.deletableRolesCount > 0);
  const status = nothingSucceeded ? 'failed' : hasFailures ? 'partial' : 'completed';

  const errorSummary = hasFailures
    ? `تعذر حذف ${channelsFailed} قناة و ${rolesFailed} رتبة بسبب قيود Discord أو الحماية.`
    : '';

  const log = insertServerResetLog({
    guild_id: guildId,
    guild_name: preflight.guildName,
    executor_id: executorId,
    executor_username: executorUsername,
    status,
    channels_total: preflight.channelsTotal,
    channels_deleted: channelsDeleted,
    channels_failed: channelsFailed,
    roles_total: preflight.rolesTotal,
    roles_deleted: rolesDeleted,
    roles_skipped_protected: preflight.protectedRolesCount,
    roles_failed: rolesFailed,
    error_summary: errorSummary,
    details_json: JSON.stringify({
      failedChannelDetails,
      failedRoleDetails,
      protectedRolesCount: preflight.protectedRolesCount,
    }),
    started_at: startedAt,
    completed_at: completedAt,
  });

  addAuditLog({
    guild_id: guildId,
    category: 'owner_secret',
    action: 'تنفيذ SERVER RESET',
    actor_id: executorId,
    actor_name: executorUsername,
    target_id: guildId,
    target_name: preflight.guildName,
    details: `الحالة: ${status} · قنوات محذوفة: ${channelsDeleted}/${preflight.channelsTotal} · رتب محذوفة: ${rolesDeleted}/${preflight.deletableRolesCount} (مستثنى محمي: ${preflight.protectedRolesCount})`,
    source: 'owner_secret_zone',
  });

  return {
    log,
    channelsDeleted,
    channelsFailed,
    rolesDeleted,
    rolesSkippedProtected: preflight.protectedRolesCount,
    rolesFailed,
    failedChannelDetails,
    failedRoleDetails,
  };
}
