import {
  AuditLogEvent,
  EmbedBuilder,
  PermissionFlagsBits,
  type Guild,
  type GuildBasedChannel,
  type GuildMember,
  type Role,
  type TextChannel,
} from 'discord.js';
import { addAuditLog, db, getProtectionConfig, upsertProtectionConfig } from './db.ts';
import { addSecurityIncident } from './dbExtra.ts';
import { recordAutopilotEvent } from './aiAutopilot.ts';
import { activateEmergencyLockdown, notifyGuildOwnerAndLogs } from './protectionService.ts';

// ==========================================
// Database Schema for Real Anti-Nuke & Anti-Abuse
// ==========================================

db.exec(`
  CREATE TABLE IF NOT EXISTS anti_nuke_policies (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    window_seconds INTEGER NOT NULL DEFAULT 60,
    max_channel_deletes INTEGER NOT NULL DEFAULT 2,
    max_channel_creates INTEGER NOT NULL DEFAULT 3,
    max_role_deletes INTEGER NOT NULL DEFAULT 2,
    max_role_creates INTEGER NOT NULL DEFAULT 3,
    max_role_perm_edits INTEGER NOT NULL DEFAULT 2,
    max_bans INTEGER NOT NULL DEFAULT 3,
    max_kicks INTEGER NOT NULL DEFAULT 3,
    max_admin_abuse_score INTEGER NOT NULL DEFAULT 5,
    restore_deleted_channels INTEGER NOT NULL DEFAULT 1,
    restore_deleted_roles INTEGER NOT NULL DEFAULT 1,
    revert_dangerous_role_perms INTEGER NOT NULL DEFAULT 1,
    delete_spam_channels INTEGER NOT NULL DEFAULT 0,
    punish_action TEXT NOT NULL DEFAULT 'strip_and_timeout',
    timeout_minutes INTEGER NOT NULL DEFAULT 60,
    spam_max_messages INTEGER NOT NULL DEFAULT 5,
    spam_window_seconds INTEGER NOT NULL DEFAULT 5,
    spam_link_burst_max INTEGER NOT NULL DEFAULT 3,
    spam_punish_action TEXT NOT NULL DEFAULT 'delete_and_timeout',
    trusted_user_ids TEXT NOT NULL DEFAULT '',
    trusted_bot_ids TEXT NOT NULL DEFAULT '',
    trusted_hard_cap_multiplier INTEGER NOT NULL DEFAULT 3,
    auto_lockdown_on_nuke INTEGER NOT NULL DEFAULT 1,
    notify_owner_dm INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS anti_nuke_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    actor_id TEXT,
    actor_name TEXT NOT NULL,
    actor_confirmed INTEGER NOT NULL DEFAULT 0,
    target_type TEXT NOT NULL,
    target_id TEXT,
    target_name TEXT NOT NULL,
    risk_score INTEGER NOT NULL DEFAULT 0,
    evidence_json TEXT NOT NULL DEFAULT '{}',
    action_taken TEXT NOT NULL,
    restored INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open',
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_anti_nuke_events_guild_time
    ON anti_nuke_events(guild_id, created_at DESC);
`);

export type AntiNukePunishAction =
  | 'strip_roles'
  | 'strip_and_timeout'
  | 'kick'
  | 'ban'
  | 'alert_only';

export type AntiSpamPunishAction =
  | 'delete'
  | 'delete_and_timeout'
  | 'strip_and_timeout';

export type AntiNukeEventType =
  | 'channel_delete'
  | 'channel_create'
  | 'role_delete'
  | 'role_create'
  | 'role_perm_edit'
  | 'mass_ban'
  | 'mass_kick'
  | 'admin_abuse'
  | 'spam'
  | 'link_spam'
  | 'nuke_burst'
  | 'trusted_cap_exceeded';

export type AntiNukeSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface AntiNukePolicy {
  guild_id: string;
  enabled: number;
  window_seconds: number;
  max_channel_deletes: number;
  max_channel_creates: number;
  max_role_deletes: number;
  max_role_creates: number;
  max_role_perm_edits: number;
  max_bans: number;
  max_kicks: number;
  max_admin_abuse_score: number;
  restore_deleted_channels: number;
  restore_deleted_roles: number;
  revert_dangerous_role_perms: number;
  delete_spam_channels: number;
  punish_action: AntiNukePunishAction;
  timeout_minutes: number;
  spam_max_messages: number;
  spam_window_seconds: number;
  spam_link_burst_max: number;
  spam_punish_action: AntiSpamPunishAction;
  trusted_user_ids: string;
  trusted_bot_ids: string;
  trusted_hard_cap_multiplier: number;
  auto_lockdown_on_nuke: number;
  notify_owner_dm: number;
  updated_at: number;
}

export interface AntiNukeEventRecord {
  id: number;
  guild_id: string;
  event_type: AntiNukeEventType;
  severity: AntiNukeSeverity;
  actor_id: string | null;
  actor_name: string;
  actor_confirmed: number;
  target_type: string;
  target_id: string | null;
  target_name: string;
  risk_score: number;
  evidence_json: string;
  action_taken: string;
  restored: number;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: number;
}

export interface AuditExecutorResult {
  actorId: string | null;
  actorName: string;
  auditEntryId: string | null;
  confirmed: boolean;
  reason?: string;
}

export interface TrustEvaluation {
  level: 'self' | 'owner' | 'trusted' | 'normal';
  exempt: boolean;
  multiplier: number;
}

export interface PunishmentResult {
  punished: boolean;
  method: string;
  rolesRemoved: number;
  details: string;
  skippedReason?: string;
}

const VALID_PUNISH_ACTIONS = new Set<string>([
  'strip_roles',
  'strip_and_timeout',
  'kick',
  'ban',
  'alert_only',
]);
const VALID_SPAM_ACTIONS = new Set<string>([
  'delete',
  'delete_and_timeout',
  'strip_and_timeout',
]);

export const DANGEROUS_PERMISSION_BITS: ReadonlyArray<{ bit: bigint; label: string }> = [
  { bit: PermissionFlagsBits.Administrator, label: 'Administrator' },
  { bit: PermissionFlagsBits.ManageGuild, label: 'ManageGuild' },
  { bit: PermissionFlagsBits.ManageRoles, label: 'ManageRoles' },
  { bit: PermissionFlagsBits.ManageChannels, label: 'ManageChannels' },
  { bit: PermissionFlagsBits.BanMembers, label: 'BanMembers' },
  { bit: PermissionFlagsBits.KickMembers, label: 'KickMembers' },
  { bit: PermissionFlagsBits.ManageWebhooks, label: 'ManageWebhooks' },
  { bit: PermissionFlagsBits.ModerateMembers, label: 'ModerateMembers' },
  { bit: PermissionFlagsBits.MentionEveryone, label: 'MentionEveryone' },
];

export const ADMIN_ABUSE_WEIGHTS: Record<string, number> = {
  channel_delete: 3,
  role_delete: 3,
  role_perm_edit: 3,
  mass_ban: 2,
  mass_kick: 1.5,
  channel_create: 1,
  role_create: 1,
  spam: 0.5,
};

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(min, Math.min(max, Math.round(val)));
  }
  return fallback;
}

export function parseIdList(csv: string | undefined | null): string[] {
  if (!csv) return [];
  const seen = new Set<string>();
  for (const part of csv.split(/[\s,;]+/)) {
    const clean = part.trim();
    if (/^\d{15,22}$/.test(clean)) seen.add(clean);
  }
  return Array.from(seen);
}

function normalizeIdCsv(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  return parseIdList(raw).join(', ');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ==========================================
// Policy CRUD (Per-Guild Configurable Thresholds)
// ==========================================

export function getAntiNukePolicy(guildId: string): AntiNukePolicy {
  const existing = db
    .prepare('SELECT * FROM anti_nuke_policies WHERE guild_id = ?')
    .get(guildId) as AntiNukePolicy | undefined;
  if (existing) return existing;

  const prot = getProtectionConfig(guildId);
  const defaults: AntiNukePolicy = {
    guild_id: guildId,
    enabled: prot.anti_nuke_enabled === 1 || prot.anti_hackers_enabled === 1 ? 1 : 1,
    window_seconds: 60,
    max_channel_deletes: Math.max(1, prot.anti_nuke_max_deletes || 2),
    max_channel_creates: 3,
    max_role_deletes: Math.max(1, prot.anti_nuke_max_deletes || 2),
    max_role_creates: 3,
    max_role_perm_edits: 2,
    max_bans: Math.max(1, prot.anti_nuke_max_bans || 3),
    max_kicks: 3,
    max_admin_abuse_score: 5,
    restore_deleted_channels: prot.anti_hackers_restore_channels === 0 ? 0 : 1,
    restore_deleted_roles: 1,
    revert_dangerous_role_perms: 1,
    delete_spam_channels: 0,
    punish_action: 'strip_and_timeout',
    timeout_minutes: 60,
    spam_max_messages: Math.max(2, prot.spam_max_messages || 5),
    spam_window_seconds: Math.max(2, prot.spam_window_seconds || 5),
    spam_link_burst_max: 3,
    spam_punish_action: 'delete_and_timeout',
    trusted_user_ids: normalizeIdCsv(prot.whitelist_user_ids, ''),
    trusted_bot_ids: '',
    trusted_hard_cap_multiplier: 3,
    auto_lockdown_on_nuke: prot.auto_lockdown_on_nuke === 1 ? 1 : 1,
    notify_owner_dm: prot.notify_owner_dm === 0 ? 0 : 1,
    updated_at: Date.now(),
  };

  db.prepare(`
    INSERT INTO anti_nuke_policies (
      guild_id, enabled, window_seconds,
      max_channel_deletes, max_channel_creates,
      max_role_deletes, max_role_creates, max_role_perm_edits,
      max_bans, max_kicks, max_admin_abuse_score,
      restore_deleted_channels, restore_deleted_roles, revert_dangerous_role_perms, delete_spam_channels,
      punish_action, timeout_minutes,
      spam_max_messages, spam_window_seconds, spam_link_burst_max, spam_punish_action,
      trusted_user_ids, trusted_bot_ids, trusted_hard_cap_multiplier,
      auto_lockdown_on_nuke, notify_owner_dm, updated_at
    ) VALUES (
      @guild_id, @enabled, @window_seconds,
      @max_channel_deletes, @max_channel_creates,
      @max_role_deletes, @max_role_creates, @max_role_perm_edits,
      @max_bans, @max_kicks, @max_admin_abuse_score,
      @restore_deleted_channels, @restore_deleted_roles, @revert_dangerous_role_perms, @delete_spam_channels,
      @punish_action, @timeout_minutes,
      @spam_max_messages, @spam_window_seconds, @spam_link_burst_max, @spam_punish_action,
      @trusted_user_ids, @trusted_bot_ids, @trusted_hard_cap_multiplier,
      @auto_lockdown_on_nuke, @notify_owner_dm, @updated_at
    )
  `).run(defaults);

  return defaults;
}

export function updateAntiNukePolicy(
  guildId: string,
  patch: Partial<Record<keyof Omit<AntiNukePolicy, 'guild_id' | 'updated_at'>, unknown>>,
): AntiNukePolicy {
  const cur = getAntiNukePolicy(guildId);
  const toBit = (val: unknown, fallback: number) =>
    val === undefined ? fallback : val === true || val === 1 || val === '1' ? 1 : 0;

  const next: AntiNukePolicy = {
    ...cur,
    enabled: toBit(patch.enabled, cur.enabled),
    window_seconds: clampInt(patch.window_seconds, 10, 600, cur.window_seconds),
    max_channel_deletes: clampInt(patch.max_channel_deletes, 1, 50, cur.max_channel_deletes),
    max_channel_creates: clampInt(patch.max_channel_creates, 1, 50, cur.max_channel_creates),
    max_role_deletes: clampInt(patch.max_role_deletes, 1, 50, cur.max_role_deletes),
    max_role_creates: clampInt(patch.max_role_creates, 1, 50, cur.max_role_creates),
    max_role_perm_edits: clampInt(patch.max_role_perm_edits, 1, 50, cur.max_role_perm_edits),
    max_bans: clampInt(patch.max_bans, 1, 50, cur.max_bans),
    max_kicks: clampInt(patch.max_kicks, 1, 50, cur.max_kicks),
    max_admin_abuse_score: clampInt(patch.max_admin_abuse_score, 2, 40, cur.max_admin_abuse_score),
    restore_deleted_channels: toBit(patch.restore_deleted_channels, cur.restore_deleted_channels),
    restore_deleted_roles: toBit(patch.restore_deleted_roles, cur.restore_deleted_roles),
    revert_dangerous_role_perms: toBit(patch.revert_dangerous_role_perms, cur.revert_dangerous_role_perms),
    delete_spam_channels: toBit(patch.delete_spam_channels, cur.delete_spam_channels),
    punish_action:
      typeof patch.punish_action === 'string' && VALID_PUNISH_ACTIONS.has(patch.punish_action)
        ? (patch.punish_action as AntiNukePunishAction)
        : cur.punish_action,
    timeout_minutes: clampInt(patch.timeout_minutes, 1, 40320, cur.timeout_minutes),
    spam_max_messages: clampInt(patch.spam_max_messages, 2, 50, cur.spam_max_messages),
    spam_window_seconds: clampInt(patch.spam_window_seconds, 2, 60, cur.spam_window_seconds),
    spam_link_burst_max: clampInt(patch.spam_link_burst_max, 1, 20, cur.spam_link_burst_max),
    spam_punish_action:
      typeof patch.spam_punish_action === 'string' && VALID_SPAM_ACTIONS.has(patch.spam_punish_action)
        ? (patch.spam_punish_action as AntiSpamPunishAction)
        : cur.spam_punish_action,
    trusted_user_ids: normalizeIdCsv(patch.trusted_user_ids, cur.trusted_user_ids),
    trusted_bot_ids: normalizeIdCsv(patch.trusted_bot_ids, cur.trusted_bot_ids),
    trusted_hard_cap_multiplier: clampInt(
      patch.trusted_hard_cap_multiplier,
      2,
      10,
      cur.trusted_hard_cap_multiplier,
    ),
    auto_lockdown_on_nuke: toBit(patch.auto_lockdown_on_nuke, cur.auto_lockdown_on_nuke),
    notify_owner_dm: toBit(patch.notify_owner_dm, cur.notify_owner_dm),
    updated_at: Date.now(),
  };

  db.prepare(`
    UPDATE anti_nuke_policies SET
      enabled = @enabled,
      window_seconds = @window_seconds,
      max_channel_deletes = @max_channel_deletes,
      max_channel_creates = @max_channel_creates,
      max_role_deletes = @max_role_deletes,
      max_role_creates = @max_role_creates,
      max_role_perm_edits = @max_role_perm_edits,
      max_bans = @max_bans,
      max_kicks = @max_kicks,
      max_admin_abuse_score = @max_admin_abuse_score,
      restore_deleted_channels = @restore_deleted_channels,
      restore_deleted_roles = @restore_deleted_roles,
      revert_dangerous_role_perms = @revert_dangerous_role_perms,
      delete_spam_channels = @delete_spam_channels,
      punish_action = @punish_action,
      timeout_minutes = @timeout_minutes,
      spam_max_messages = @spam_max_messages,
      spam_window_seconds = @spam_window_seconds,
      spam_link_burst_max = @spam_link_burst_max,
      spam_punish_action = @spam_punish_action,
      trusted_user_ids = @trusted_user_ids,
      trusted_bot_ids = @trusted_bot_ids,
      trusted_hard_cap_multiplier = @trusted_hard_cap_multiplier,
      auto_lockdown_on_nuke = @auto_lockdown_on_nuke,
      notify_owner_dm = @notify_owner_dm,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);

  // Keep legacy protection_configs aligned so all existing screens stay synchronized
  upsertProtectionConfig(guildId, {
    anti_nuke_enabled: next.enabled,
    anti_nuke_max_bans: next.max_bans,
    anti_nuke_max_deletes: next.max_channel_deletes,
    anti_hackers_restore_channels: next.restore_deleted_channels,
    auto_lockdown_on_nuke: next.auto_lockdown_on_nuke,
    notify_owner_dm: next.notify_owner_dm,
    whitelist_user_ids: next.trusted_user_ids,
    spam_max_messages: next.spam_max_messages,
    spam_window_seconds: next.spam_window_seconds,
  });

  return next;
}

// ==========================================
// Forensic Event Logging (Unified)
// ==========================================

export function recordAntiNukeEvent(input: {
  guild_id: string;
  event_type: AntiNukeEventType;
  severity: AntiNukeSeverity;
  actor_id: string | null;
  actor_name: string;
  actor_confirmed: boolean;
  target_type: 'channel' | 'role' | 'member' | 'guild' | 'message';
  target_id: string | null;
  target_name: string;
  risk_score: number;
  evidence?: Record<string, unknown>;
  action_taken: string;
  restored?: boolean;
}): AntiNukeEventRecord {
  const created_at = Date.now();
  const info = db
    .prepare(`
      INSERT INTO anti_nuke_events (
        guild_id, event_type, severity,
        actor_id, actor_name, actor_confirmed,
        target_type, target_id, target_name,
        risk_score, evidence_json, action_taken,
        restored, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
    `)
    .run(
      input.guild_id,
      input.event_type,
      input.severity,
      input.actor_id,
      input.actor_name.slice(0, 120),
      input.actor_confirmed ? 1 : 0,
      input.target_type,
      input.target_id,
      input.target_name.slice(0, 120),
      Math.max(0, Math.round(input.risk_score)),
      JSON.stringify(input.evidence || {}),
      input.action_taken.slice(0, 500),
      input.restored ? 1 : 0,
      created_at,
    );

  // Bound per-guild forensic storage cleanly
  db.prepare(`
    DELETE FROM anti_nuke_events
    WHERE guild_id = ?
      AND id NOT IN (
        SELECT id FROM anti_nuke_events WHERE guild_id = ? ORDER BY id DESC LIMIT 500
      )
  `).run(input.guild_id, input.guild_id);

  // Mirror high/critical events into existing unified logs
  if (input.severity === 'critical' || input.severity === 'high') {
    try {
      addSecurityIncident({
        guild_id: input.guild_id,
        severity: input.severity === 'critical' ? 'critical' : 'warning',
        event_type: input.event_type,
        actor_id: input.actor_id,
        actor_name: input.actor_name,
        target_id: input.target_id,
        target_name: input.target_name,
        details: `[Risk ${Math.round(input.risk_score)}] ${input.actor_confirmed ? 'فاعل مؤكد' : 'فاعل غير مؤكد'} — ${input.action_taken}`,
        action_taken: input.action_taken,
      });
    } catch {
      // Non-fatal mirror
    }
    try {
      recordAutopilotEvent({
        guild_id: input.guild_id,
        severity: input.severity,
        category:
          input.event_type === 'spam' || input.event_type === 'link_spam'
            ? 'spam'
            : input.event_type === 'admin_abuse' || input.event_type === 'mass_ban' || input.event_type === 'mass_kick'
              ? 'moderation'
              : 'nuke',
        title: `${input.event_type} · ${input.target_name}`,
        description: `${input.actor_name} (${input.actor_id || 'unknown'}) — ${input.action_taken}`,
        actor_id: input.actor_id,
        actor_name: input.actor_name,
        target_id: input.target_id,
        target_name: input.target_name,
        source: 'discord_gateway',
        status: 'open',
      });
    } catch {
      // Non-fatal mirror
    }
  }

  return db
    .prepare('SELECT * FROM anti_nuke_events WHERE id = ?')
    .get(info.lastInsertRowid) as AntiNukeEventRecord;
}

export function listAntiNukeEvents(
  guildId: string,
  options?: { limit?: number; event_type?: string; severity?: string; actor_id?: string },
): AntiNukeEventRecord[] {
  const limit = clampInt(options?.limit, 1, 200, 60);
  let sql = 'SELECT * FROM anti_nuke_events WHERE guild_id = ?';
  const params: unknown[] = [guildId];
  if (options?.event_type && options.event_type !== 'all') {
    sql += ' AND event_type = ?';
    params.push(options.event_type);
  }
  if (options?.severity && options.severity !== 'all') {
    sql += ' AND severity = ?';
    params.push(options.severity);
  }
  if (options?.actor_id && /^\d{15,22}$/.test(options.actor_id)) {
    sql += ' AND actor_id = ?';
    params.push(options.actor_id);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params) as AntiNukeEventRecord[];
}

export function updateAntiNukeEventStatus(
  guildId: string,
  eventId: number,
  status: 'open' | 'resolved' | 'dismissed',
): AntiNukeEventRecord | null {
  const res = db
    .prepare('UPDATE anti_nuke_events SET status = ? WHERE id = ? AND guild_id = ?')
    .run(status, eventId, guildId);
  if (res.changes === 0) return null;
  return db
    .prepare('SELECT * FROM anti_nuke_events WHERE id = ?')
    .get(eventId) as AntiNukeEventRecord;
}

// ==========================================
// Deterministic Pure Security Evaluators (Unit-Testable)
// ==========================================

export function evaluateActorTrust(params: {
  actorId: string | null;
  guildOwnerId: string;
  botUserId?: string | null;
  policy: Pick<
    AntiNukePolicy,
    'trusted_user_ids' | 'trusted_bot_ids' | 'trusted_hard_cap_multiplier'
  >;
}): TrustEvaluation {
  if (!params.actorId) {
    return { level: 'normal', exempt: false, multiplier: 1 };
  }
  if (params.botUserId && params.actorId === params.botUserId) {
    return { level: 'self', exempt: true, multiplier: Number.POSITIVE_INFINITY };
  }
  if (params.actorId === params.guildOwnerId) {
    return { level: 'owner', exempt: true, multiplier: Number.POSITIVE_INFINITY };
  }
  const trustedUsers = new Set(parseIdList(params.policy.trusted_user_ids));
  const trustedBots = new Set(parseIdList(params.policy.trusted_bot_ids));
  if (trustedUsers.has(params.actorId) || trustedBots.has(params.actorId)) {
    // CRITICAL SECURITY: Trusted users/bots NEVER get unlimited bypass!
    return {
      level: 'trusted',
      exempt: false,
      multiplier: Math.max(2, params.policy.trusted_hard_cap_multiplier || 3),
    };
  }
  return { level: 'normal', exempt: false, multiplier: 1 };
}

export function detectDangerousPermissionsAdded(
  oldPermsBitfield: bigint,
  newPermsBitfield: bigint,
): string[] {
  const added: string[] = [];
  for (const flag of DANGEROUS_PERMISSION_BITS) {
    const hadBefore = (oldPermsBitfield & flag.bit) === flag.bit;
    const hasAfter = (newPermsBitfield & flag.bit) === flag.bit;
    if (!hadBefore && hasAfter) added.push(flag.label);
  }
  return added;
}

interface TrackerState {
  windows: Map<string, number[]>;
  abuseScores: Map<string, Array<{ ts: number; weight: number; eventType: string }>>;
  spamContent: Map<string, Array<{ ts: number; contentHash: string; hasLink: boolean }>>;
  restoreBucket: Map<string, number[]>;
  consumedAuditIds: Set<string>;
}

const stateGlobal = globalThis as typeof globalThis & {
  __sabrobotAntiNukeState?: TrackerState;
};

const trackerState: TrackerState = (stateGlobal.__sabrobotAntiNukeState ??= {
  windows: new Map(),
  abuseScores: new Map(),
  spamContent: new Map(),
  restoreBucket: new Map(),
  consumedAuditIds: new Set(),
});

export function resetAntiNukeTrackers(): void {
  trackerState.windows.clear();
  trackerState.abuseScores.clear();
  trackerState.spamContent.clear();
  trackerState.restoreBucket.clear();
  trackerState.consumedAuditIds.clear();
}

export function recordSlidingHit(
  key: string,
  windowMs: number,
  now = Date.now(),
): number {
  const existing = (trackerState.windows.get(key) || []).filter((ts) => now - ts <= windowMs);
  existing.push(now);
  trackerState.windows.set(key, existing);
  return existing.length;
}

export function recordAdminAbuseHit(
  guildId: string,
  actorId: string,
  eventType: string,
  windowMs: number,
  now = Date.now(),
): { totalScore: number; breakdown: Record<string, number> } {
  const weight = ADMIN_ABUSE_WEIGHTS[eventType] ?? 1;
  const key = `${guildId}:${actorId}`;
  const entries = (trackerState.abuseScores.get(key) || []).filter((e) => now - e.ts <= windowMs);
  entries.push({ ts: now, weight, eventType });
  trackerState.abuseScores.set(key, entries);

  const breakdown: Record<string, number> = {};
  let totalScore = 0;
  for (const e of entries) {
    totalScore += e.weight;
    breakdown[e.eventType] = (breakdown[e.eventType] || 0) + 1;
  }
  return { totalScore: Math.round(totalScore * 10) / 10, breakdown };
}

export function canConsumeRestoreSlot(guildId: string, maxPer10s = 5, now = Date.now()): boolean {
  const hits = (trackerState.restoreBucket.get(guildId) || []).filter((ts) => now - ts <= 10_000);
  if (hits.length >= maxPer10s) {
    trackerState.restoreBucket.set(guildId, hits);
    return false;
  }
  hits.push(now);
  trackerState.restoreBucket.set(guildId, hits);
  return true;
}

export interface SpamEvaluationResult {
  triggered: boolean;
  reason: 'rate_burst' | 'duplicate_messages' | 'link_burst' | null;
  count: number;
  hasLink: boolean;
  recommendedPenalty: AntiSpamPunishAction;
}

export function evaluateMessageSpam(params: {
  guildId: string;
  userId: string;
  content: string;
  policy: Pick<
    AntiNukePolicy,
    'spam_max_messages' | 'spam_window_seconds' | 'spam_link_burst_max' | 'spam_punish_action'
  >;
  now?: number;
}): SpamEvaluationResult {
  const now = params.now ?? Date.now();
  const windowMs = Math.max(2, params.policy.spam_window_seconds) * 1000;
  const key = `${params.guildId}:${params.userId}`;
  const normalized = params.content.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
  const hasLink = /https?:\/\/[^\s]+|discord\.gg\/[^\s]+/i.test(params.content);

  const entries = (trackerState.spamContent.get(key) || []).filter((e) => now - e.ts <= windowMs);
  entries.push({ ts: now, contentHash: normalized, hasLink });
  trackerState.spamContent.set(key, entries);

  const linkCount = entries.filter((e) => e.hasLink).length;
  if (hasLink && linkCount >= params.policy.spam_link_burst_max) {
    return {
      triggered: true,
      reason: 'link_burst',
      count: linkCount,
      hasLink: true,
      recommendedPenalty: params.policy.spam_punish_action,
    };
  }

  const dupCount = normalized
    ? entries.filter((e) => e.contentHash === normalized).length
    : 0;
  if (dupCount >= Math.max(3, Math.ceil(params.policy.spam_max_messages * 0.7))) {
    return {
      triggered: true,
      reason: 'duplicate_messages',
      count: dupCount,
      hasLink,
      recommendedPenalty: params.policy.spam_punish_action,
    };
  }

  if (entries.length > params.policy.spam_max_messages) {
    return {
      triggered: true,
      reason: 'rate_burst',
      count: entries.length,
      hasLink,
      recommendedPenalty: params.policy.spam_punish_action,
    };
  }

  return {
    triggered: false,
    reason: null,
    count: entries.length,
    hasLink,
    recommendedPenalty: 'delete',
  };
}

// ==========================================
// Audit Log Executor Resolver (With Retry & Anti-Mismatch)
// ==========================================

export async function resolveAuditExecutorWithRetry(
  guild: Guild,
  auditType: AuditLogEvent,
  targetId?: string,
): Promise<AuditExecutorResult> {
  const botMe = guild.members.me;
  if (botMe && !botMe.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
    return {
      actorId: null,
      actorName: 'غير مؤكد (نقص صلاحية ViewAuditLog)',
      auditEntryId: null,
      confirmed: false,
      reason: 'MISSING_VIEW_AUDIT_LOG',
    };
  }

  const delays = [0, 400, 900];
  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (delays[attempt] > 0) await sleep(delays[attempt]);
    try {
      const logs = await guild.fetchAuditLogs({ limit: 6, type: auditType });
      const entry = logs.entries.find((e) => {
        if (trackerState.consumedAuditIds.has(e.id)) return false;
        const ageMs = Date.now() - e.createdTimestamp;
        if (ageMs > 25_000) return false;
        if (targetId && e.target && 'id' in e.target) {
          return e.target.id === targetId;
        }
        return ageMs < 8_000;
      });

      if (entry?.executor) {
        trackerState.consumedAuditIds.add(entry.id);
        if (trackerState.consumedAuditIds.size > 1500) {
          const first = trackerState.consumedAuditIds.values().next().value;
          if (first) trackerState.consumedAuditIds.delete(first);
        }
        return {
          actorId: entry.executor.id,
          actorName: entry.executor.username || entry.executor.tag || entry.executor.id,
          auditEntryId: entry.id,
          confirmed: true,
        };
      }
    } catch (err) {
      if (attempt === delays.length - 1) {
        return {
          actorId: null,
          actorName: 'غير مؤكد (تعذر جلب Audit Log)',
          auditEntryId: null,
          confirmed: false,
          reason: err instanceof Error ? err.message : 'AUDIT_LOG_ERROR',
        };
      }
    }
  }

  return {
    actorId: null,
    actorName: 'غير مؤكد (تأخر Audit Log)',
    auditEntryId: null,
    confirmed: false,
    reason: 'AUDIT_LOG_DELAYED_OR_NO_MATCH',
  };
}

// ==========================================
// Permission-Aware Punishment Engine
// ==========================================

export async function applyAntiNukePunishment(params: {
  guild: Guild;
  actorId: string | null;
  actorConfirmed: boolean;
  policy: AntiNukePolicy;
  reason: string;
}): Promise<PunishmentResult> {
  if (!params.actorConfirmed || !params.actorId) {
    return {
      punished: false,
      method: 'none',
      rolesRemoved: 0,
      details: 'لم يتم العقاب لأن الفاعل غير مؤكد في Discord Audit Log (منع العقاب بالتخمين).',
      skippedReason: 'UNCONFIRMED_ACTOR',
    };
  }
  if (params.actorId === params.guild.ownerId) {
    return {
      punished: false,
      method: 'none',
      rolesRemoved: 0,
      details: 'تم التخطي: الفاعل هو مالك السيرفر.',
      skippedReason: 'GUILD_OWNER',
    };
  }
  if (params.policy.punish_action === 'alert_only') {
    return {
      punished: false,
      method: 'alert_only',
      rolesRemoved: 0,
      details: 'وضع السياسة مضبوط على التنبيه فقط (Alert Only).',
    };
  }

  const botMember = params.guild.members.me;
  if (!botMember) {
    return {
      punished: false,
      method: 'none',
      rolesRemoved: 0,
      details: 'تعذر قراءة صلاحيات البوت داخل السيرفر.',
      skippedReason: 'BOT_MEMBER_MISSING',
    };
  }

  let target: GuildMember | null = null;
  try {
    target = await params.guild.members.fetch(params.actorId);
  } catch {
    return {
      punished: false,
      method: 'none',
      rolesRemoved: 0,
      details: 'المخالف غادر السيرفر أو تعذر العثور عليه.',
      skippedReason: 'MEMBER_NOT_FOUND',
    };
  }

  const botHighest = botMember.roles.highest.position;
  if (target.roles.highest.position >= botHighest) {
    return {
      punished: false,
      method: 'none',
      rolesRemoved: 0,
      details: 'لا يمكن معاقبة المخالف لأن رتبته مساوية أو أعلى من رتبة البوت.',
      skippedReason: 'ROLE_HIERARCHY',
    };
  }

  let rolesRemoved = 0;
  const actionsDone: string[] = [];

  // Strip removable non-managed roles below bot's highest role
  if (
    params.policy.punish_action === 'strip_roles' ||
    params.policy.punish_action === 'strip_and_timeout'
  ) {
    if (botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      const removable = target.roles.cache.filter(
        (r) => r.id !== params.guild.id && !r.managed && r.position < botHighest,
      );
      if (removable.size > 0) {
        try {
          await target.roles.remove(removable, `SABROBOT Anti-Nuke: ${params.reason}`);
          rolesRemoved = removable.size;
          actionsDone.push(`سحب ${rolesRemoved} رتبة`);
        } catch (err) {
          actionsDone.push(`تعذر سحب الرتب (${err instanceof Error ? err.message : 'خطأ'})`);
        }
      }
    } else {
      actionsDone.push('نقص صلاحية ManageRoles لسحب الرتب');
    }
  }

  if (params.policy.punish_action === 'strip_and_timeout') {
    if (botMember.permissions.has(PermissionFlagsBits.ModerateMembers) && target.moderatable) {
      try {
        const timeoutMs = Math.min(28 * 24 * 60, params.policy.timeout_minutes) * 60 * 1000;
        await target.timeout(timeoutMs, `SABROBOT Anti-Nuke: ${params.reason}`);
        actionsDone.push(`تايم آوت ${params.policy.timeout_minutes} دقيقة`);
      } catch {
        actionsDone.push('تعذر تطبيق التايم آوت');
      }
    }
  } else if (params.policy.punish_action === 'kick') {
    if (botMember.permissions.has(PermissionFlagsBits.KickMembers) && target.kickable) {
      try {
        await target.kick(`SABROBOT Anti-Nuke: ${params.reason}`);
        actionsDone.push('طرد المخالف (Kick)');
      } catch {
        actionsDone.push('تعذر طرد المخالف');
      }
    } else {
      actionsDone.push('نقص صلاحية KickMembers');
    }
  } else if (params.policy.punish_action === 'ban') {
    if (botMember.permissions.has(PermissionFlagsBits.BanMembers) && target.bannable) {
      try {
        await target.ban({ reason: `SABROBOT Anti-Nuke: ${params.reason}` });
        actionsDone.push('حظر المخالف (Ban)');
      } catch {
        actionsDone.push('تعذر حظر المخالف');
      }
    } else {
      actionsDone.push('نقص صلاحية BanMembers');
    }
  }

  return {
    punished: actionsDone.length > 0 && !actionsDone.every((a) => a.startsWith('نقص') || a.startsWith('تعذر')),
    method: params.policy.punish_action,
    rolesRemoved,
    details: actionsDone.join(' + ') || 'تم توثيق المخالفة دون إجراء تنفيذي متاح.',
  };
}

// ==========================================
// Real Channel & Role Restore (Rate-Limit Aware)
// ==========================================

export async function safeRestoreDeletedChannel(
  guild: Guild,
  channel: GuildBasedChannel,
): Promise<{ restored: boolean; detail: string }> {
  if (!canConsumeRestoreSlot(guild.id, 5)) {
    return { restored: false, detail: 'تم تأجيل الاستعادة لحماية حدود Discord API Rate Limit.' };
  }
  const botMe = guild.members.me;
  if (!botMe || !botMe.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return { restored: false, detail: 'نقص صلاحية ManageChannels للاستعادة.' };
  }
  if (channel.isThread()) {
    return { restored: false, detail: 'لا يدعم Discord إعادة إنشاء Thread بنفس المعرّف.' };
  }
  try {
    const parent = 'parentId' in channel && channel.parentId ? channel.parentId : undefined;
    const position = 'position' in channel && typeof channel.position === 'number' ? channel.position : undefined;
    const topic = 'topic' in channel && typeof channel.topic === 'string' && channel.topic ? channel.topic : undefined;
    const nsfw = 'nsfw' in channel && typeof channel.nsfw === 'boolean' ? channel.nsfw : undefined;
    const rateLimitPerUser =
      'rateLimitPerUser' in channel && typeof channel.rateLimitPerUser === 'number'
        ? channel.rateLimitPerUser
        : undefined;
    const permissionOverwrites =
      'permissionOverwrites' in channel && channel.permissionOverwrites?.cache
        ? Array.from(channel.permissionOverwrites.cache.values()).map((po) => ({
            id: po.id,
            type: po.type,
            allow: po.allow.bitfield,
            deny: po.deny.bitfield,
          }))
        : [];

    const restoredChannel = await guild.channels.create({
      name: channel.name,
      type: channel.type as Parameters<typeof guild.channels.create>[0]['type'],
      parent,
      position,
      topic,
      nsfw,
      rateLimitPerUser,
      permissionOverwrites,
      reason: 'SABROBOT Anti-Nuke: Auto-restore deleted channel',
    } as Parameters<typeof guild.channels.create>[0]);

    if (restoredChannel.isTextBased()) {
      await (restoredChannel as TextChannel)
        .send({
          embeds: [
            new EmbedBuilder()
              .setColor(0xd4a13a)
              .setTitle('SABROBOT Anti-Nuke — استعادة تلقائية للقناة')
              .setDescription(`تمت إعادة إنشاء القناة **#${channel.name}** بعد تأكيد حذف غير مصرح به.`)
              .setTimestamp(),
          ],
        })
        .catch(() => {});
    }
    return { restored: true, detail: `تمت استعادة القناة #${channel.name}` };
  } catch (err) {
    return {
      restored: false,
      detail: `تعذرت استعادة القناة: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`,
    };
  }
}

export async function safeRestoreDeletedRole(
  guild: Guild,
  role: Role,
): Promise<{ restored: boolean; detail: string }> {
  if (role.managed) {
    return { restored: false, detail: 'رتبة مُدارة من تكامل/بوت ولا يمكن استعادتها يدوياً.' };
  }
  if (!canConsumeRestoreSlot(guild.id, 5)) {
    return { restored: false, detail: 'تم تأجيل الاستعادة لحماية حدود Discord API Rate Limit.' };
  }
  const botMe = guild.members.me;
  if (!botMe || !botMe.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return { restored: false, detail: 'نقص صلاحية ManageRoles للاستعادة.' };
  }
  try {
    const created = await guild.roles.create({
      name: role.name,
      color: role.color,
      hoist: role.hoist,
      mentionable: role.mentionable,
      permissions: role.permissions.bitfield,
      reason: 'SABROBOT Anti-Nuke: Auto-restore deleted role',
    });
    return { restored: true, detail: `تمت استعادة الرتبة @${created.name}` };
  } catch (err) {
    return {
      restored: false,
      detail: `تعذرت استعادة الرتبة: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`,
    };
  }
}

// ==========================================
// Real Gateway Event Handlers (Called from discordBot.ts)
// ==========================================

async function checkAndEnforceThresholds(params: {
  guild: Guild;
  eventType: AntiNukeEventType;
  targetType: 'channel' | 'role' | 'member' | 'guild';
  targetId: string;
  targetName: string;
  exec: AuditExecutorResult;
  threshold: number;
  policy: AntiNukePolicy;
  restored?: boolean;
  restoreDetail?: string;
  extraEvidence?: Record<string, unknown>;
  onBurstExtra?: () => Promise<string | null>;
}): Promise<void> {
  const { guild, eventType, exec, policy } = params;
  const trust = evaluateActorTrust({
    actorId: exec.actorId,
    guildOwnerId: guild.ownerId,
    botUserId: guild.client.user?.id,
    policy,
  });

  if (trust.exempt) return;

  const windowMs = policy.window_seconds * 1000;
  const actorKey = exec.confirmed && exec.actorId ? `${guild.id}:${eventType}:${exec.actorId}` : `${guild.id}:${eventType}:unknown`;
  const guildKey = `${guild.id}:${eventType}:__guild__`;

  const actorHits = recordSlidingHit(actorKey, windowMs);
  const guildHits = recordSlidingHit(guildKey, windowMs);
  const effectiveThreshold = params.threshold * trust.multiplier;

  let abuseResult = { totalScore: 0, breakdown: {} as Record<string, number> };
  if (exec.confirmed && exec.actorId) {
    abuseResult = recordAdminAbuseHit(guild.id, exec.actorId, eventType, windowMs);
  }

  const exceededOwnCap = actorHits >= effectiveThreshold || guildHits >= effectiveThreshold * 2;
  const exceededAbuseScore =
    exec.confirmed && abuseResult.totalScore >= policy.max_admin_abuse_score * trust.multiplier;
  const trustedCapBroken = trust.level === 'trusted' && (exceededOwnCap || exceededAbuseScore);

  const actionParts: string[] = [];
  if (params.restoreDetail) actionParts.push(params.restoreDetail);

  let punished = false;
  if (exceededOwnCap || exceededAbuseScore) {
    if (params.onBurstExtra) {
      const extra = await params.onBurstExtra().catch(() => null);
      if (extra) actionParts.push(extra);
    }

    const punishRes = await applyAntiNukePunishment({
      guild,
      actorId: exec.actorId,
      actorConfirmed: exec.confirmed,
      policy,
      reason: trustedCapBroken
        ? `تجاوز الحد الأعلى للحساب الموثوق (${eventType})`
        : `${eventType} (${actorHits}/${effectiveThreshold})`,
    });
    punished = punishRes.punished;
    actionParts.push(punishRes.details);

    if (
      policy.auto_lockdown_on_nuke === 1 &&
      (eventType === 'channel_delete' ||
        eventType === 'role_delete' ||
        eventType === 'mass_ban' ||
        eventType === 'role_perm_edit' ||
        trustedCapBroken)
    ) {
      try {
        const lockRes = await activateEmergencyLockdown(
          guild.id,
          'bot_auto',
          'SABROBOT Anti-Nuke',
          `رصد ${eventType} (${actorHits}/${effectiveThreshold})`,
        );
        actionParts.push(
          lockRes.lockedChannelsCount > 0
            ? `قفل طارئ تلقائي (${lockRes.lockedChannelsCount} قناة)`
            : 'تفعيل إنذار Nuke وتنبيه المالك',
        );
      } catch {
        actionParts.push('تعذر القفل الطارئ التلقائي — تم إرسال التنبيه');
      }
    }

    await notifyGuildOwnerAndLogs(
      guild.id,
      trustedCapBroken
        ? 'تحذير حرج: حساب موثوق تجاوز الحد الأعلى للحماية!'
        : `درع Anti-Nuke — رصد ${eventType}`,
      `المنفذ: **${exec.actorName}** ${exec.actorId ? `(<@${exec.actorId}>)` : ''}\n` +
        `حالة التحقق: **${exec.confirmed ? 'مؤكد عبر Audit Log' : 'غير مؤكد (تأخر Audit Log)'}**\n` +
        `الهدف: **${params.targetName}**\n` +
        `العدد داخل نافذة ${policy.window_seconds}ث: **${actorHits} / ${effectiveThreshold}**\n` +
        `نقاط إساءة الصلاحيات: **${abuseResult.totalScore}**\n` +
        `الإجراء: **${actionParts.join(' · ') || 'توثيق وتنبيه'}**`,
      '#9F1239',
      policy.notify_owner_dm === 1,
    );
  } else {
    actionParts.push(
      exec.confirmed
        ? `رصد ومراقبة (${actorHits}/${effectiveThreshold} · نقاط ${abuseResult.totalScore})`
        : 'فاعل غير مؤكد — توثيق الحادثة دون عقاب',
    );
  }

  const finalEventType: AntiNukeEventType = trustedCapBroken
    ? 'trusted_cap_exceeded'
    : exceededAbuseScore && !exceededOwnCap
      ? 'admin_abuse'
      : eventType;

  const severity: AntiNukeSeverity =
    trustedCapBroken || exceededOwnCap || exceededAbuseScore
      ? 'critical'
      : eventType === 'channel_delete' || eventType === 'role_delete' || eventType === 'role_perm_edit'
        ? 'high'
        : 'medium';

  recordAntiNukeEvent({
    guild_id: guild.id,
    event_type: finalEventType,
    severity,
    actor_id: exec.actorId,
    actor_name: exec.actorName,
    actor_confirmed: exec.confirmed,
    target_type: params.targetType,
    target_id: params.targetId,
    target_name: params.targetName,
    risk_score: Math.max(abuseResult.totalScore * 10, (actorHits / Math.max(1, effectiveThreshold)) * 100),
    evidence: {
      auditEntryId: exec.auditEntryId,
      auditReason: exec.reason,
      trustLevel: trust.level,
      actorHits,
      guildHits,
      effectiveThreshold,
      windowSeconds: policy.window_seconds,
      abuseScore: abuseResult.totalScore,
      abuseBreakdown: abuseResult.breakdown,
      punished,
      ...(params.extraEvidence || {}),
    },
    action_taken: actionParts.join(' · '),
    restored: params.restored,
  });

  addAuditLog({
    guild_id: guild.id,
    category: 'protection',
    action: `Anti-Nuke: ${finalEventType}`,
    actor_id: exec.actorId,
    actor_name: exec.actorName,
    target_id: params.targetId,
    target_name: params.targetName,
    details: actionParts.join(' · '),
    source: 'bot',
  });
}

export async function handleChannelDeleteSecurity(
  guild: Guild,
  channel: GuildBasedChannel,
): Promise<void> {
  const policy = getAntiNukePolicy(guild.id);
  if (policy.enabled !== 1) return;

  const exec = await resolveAuditExecutorWithRetry(guild, AuditLogEvent.ChannelDelete, channel.id);
  const trust = evaluateActorTrust({
    actorId: exec.actorId,
    guildOwnerId: guild.ownerId,
    botUserId: guild.client.user?.id,
    policy,
  });
  if (trust.exempt) return;

  let restored = false;
  let restoreDetail: string | undefined;
  if (policy.restore_deleted_channels === 1 && exec.confirmed) {
    const res = await safeRestoreDeletedChannel(guild, channel);
    restored = res.restored;
    restoreDetail = res.detail;
  } else if (policy.restore_deleted_channels === 1 && !exec.confirmed) {
    restoreDetail = 'تأجلت الاستعادة التلقائية لعدم تأكيد الفاعل بعد.';
  }

  await checkAndEnforceThresholds({
    guild,
    eventType: 'channel_delete',
    targetType: 'channel',
    targetId: channel.id,
    targetName: `#${channel.name}`,
    exec,
    threshold: policy.max_channel_deletes,
    policy,
    restored,
    restoreDetail,
  });
}

export async function handleChannelCreateSecurity(
  guild: Guild,
  channel: GuildBasedChannel,
): Promise<void> {
  const policy = getAntiNukePolicy(guild.id);
  if (policy.enabled !== 1) return;

  const exec = await resolveAuditExecutorWithRetry(guild, AuditLogEvent.ChannelCreate, channel.id);
  await checkAndEnforceThresholds({
    guild,
    eventType: 'channel_create',
    targetType: 'channel',
    targetId: channel.id,
    targetName: `#${channel.name}`,
    exec,
    threshold: policy.max_channel_creates,
    policy,
    onBurstExtra: async () => {
      if (policy.delete_spam_channels === 1 && guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
        await channel.delete('SABROBOT Anti-Nuke: Spam channel creation cleanup').catch(() => {});
        return `تم حذف قناة السبام #${channel.name}`;
      }
      return null;
    },
  });
}

export async function handleRoleDeleteSecurity(guild: Guild, role: Role): Promise<void> {
  const policy = getAntiNukePolicy(guild.id);
  if (policy.enabled !== 1) return;

  const exec = await resolveAuditExecutorWithRetry(guild, AuditLogEvent.RoleDelete, role.id);
  const trust = evaluateActorTrust({
    actorId: exec.actorId,
    guildOwnerId: guild.ownerId,
    botUserId: guild.client.user?.id,
    policy,
  });
  if (trust.exempt) return;

  let restored = false;
  let restoreDetail: string | undefined;
  if (policy.restore_deleted_roles === 1 && exec.confirmed) {
    const res = await safeRestoreDeletedRole(guild, role);
    restored = res.restored;
    restoreDetail = res.detail;
  }

  await checkAndEnforceThresholds({
    guild,
    eventType: 'role_delete',
    targetType: 'role',
    targetId: role.id,
    targetName: `@${role.name}`,
    exec,
    threshold: policy.max_role_deletes,
    policy,
    restored,
    restoreDetail,
  });
}

export async function handleRoleCreateSecurity(guild: Guild, role: Role): Promise<void> {
  const policy = getAntiNukePolicy(guild.id);
  if (policy.enabled !== 1) return;

  const exec = await resolveAuditExecutorWithRetry(guild, AuditLogEvent.RoleCreate, role.id);
  await checkAndEnforceThresholds({
    guild,
    eventType: 'role_create',
    targetType: 'role',
    targetId: role.id,
    targetName: `@${role.name}`,
    exec,
    threshold: policy.max_role_creates,
    policy,
  });
}

export async function handleRoleUpdateSecurity(
  guild: Guild,
  oldRole: Role,
  newRole: Role,
): Promise<void> {
  const policy = getAntiNukePolicy(guild.id);
  if (policy.enabled !== 1) return;

  const added = detectDangerousPermissionsAdded(oldRole.permissions.bitfield, newRole.permissions.bitfield);
  if (added.length === 0) return;

  const exec = await resolveAuditExecutorWithRetry(guild, AuditLogEvent.RoleUpdate, newRole.id);
  const trust = evaluateActorTrust({
    actorId: exec.actorId,
    guildOwnerId: guild.ownerId,
    botUserId: guild.client.user?.id,
    policy,
  });
  if (trust.exempt) return;

  let restored = false;
  let restoreDetail: string | undefined;
  const botMe = guild.members.me;
  if (
    policy.revert_dangerous_role_perms === 1 &&
    exec.confirmed &&
    botMe?.permissions.has(PermissionFlagsBits.ManageRoles) &&
    newRole.position < botMe.roles.highest.position
  ) {
    try {
      await newRole.setPermissions(oldRole.permissions, 'SABROBOT Anti-Nuke: Revert unauthorized dangerous permissions');
      restored = true;
      restoreDetail = `تم التراجع عن صلاحيات خطيرة (${added.join(', ')})`;
    } catch {
      restoreDetail = `تعذر التراجع عن الصلاحيات (${added.join(', ')})`;
    }
  }

  await checkAndEnforceThresholds({
    guild,
    eventType: 'role_perm_edit',
    targetType: 'role',
    targetId: newRole.id,
    targetName: `@${newRole.name}`,
    exec,
    threshold: policy.max_role_perm_edits,
    policy,
    restored,
    restoreDetail,
    extraEvidence: { addedPermissions: added },
  });
}

export async function handleMemberBanSecurity(
  guild: Guild,
  bannedUserId: string,
  bannedUsername: string,
): Promise<void> {
  const policy = getAntiNukePolicy(guild.id);
  if (policy.enabled !== 1) return;

  const exec = await resolveAuditExecutorWithRetry(guild, AuditLogEvent.MemberBanAdd, bannedUserId);
  await checkAndEnforceThresholds({
    guild,
    eventType: 'mass_ban',
    targetType: 'member',
    targetId: bannedUserId,
    targetName: bannedUsername,
    exec,
    threshold: policy.max_bans,
    policy,
  });
}

export async function handleMemberKickCheckSecurity(
  guild: Guild,
  removedUserId: string,
  removedUsername: string,
): Promise<void> {
  const policy = getAntiNukePolicy(guild.id);
  if (policy.enabled !== 1) return;

  const exec = await resolveAuditExecutorWithRetry(guild, AuditLogEvent.MemberKick, removedUserId);
  // Only treat as a kick if Audit Log explicitly confirmed a MemberKick entry
  if (!exec.confirmed) return;

  await checkAndEnforceThresholds({
    guild,
    eventType: 'mass_kick',
    targetType: 'member',
    targetId: removedUserId,
    targetName: removedUsername,
    exec,
    threshold: policy.max_kicks,
    policy,
  });
}
