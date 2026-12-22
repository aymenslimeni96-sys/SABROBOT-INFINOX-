import {
  addAuditLog,
  db,
  getProtectionConfig,
  upsertProtectionConfig,
} from './db.ts';
import {
  discordBotFetch,
  getBotToken,
  type DiscordChannel,
  type DiscordGuildDetail,
  type DiscordRole,
} from './discordApi.ts';
import { getBotRuntimeStatus } from './discordBot.ts';
import {
  activateEmergencyLockdown,
  deactivateEmergencyLockdown,
  notifyGuildOwnerAndLogs,
} from './protectionService.ts';
import { generateWithResilience, isGeminiConfigured } from './gemini.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS autopilot_configs (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL DEFAULT 'assist',
    anti_raid_auto INTEGER NOT NULL DEFAULT 1,
    anti_spam_auto INTEGER NOT NULL DEFAULT 1,
    anti_nuke_auto INTEGER NOT NULL DEFAULT 1,
    auto_slowmode_enabled INTEGER NOT NULL DEFAULT 0,
    auto_slowmode_seconds INTEGER NOT NULL DEFAULT 10,
    alert_channel_id TEXT NOT NULL DEFAULT '',
    notify_owner_dm INTEGER NOT NULL DEFAULT 1,
    report_frequency TEXT NOT NULL DEFAULT 'daily',
    last_ingested_incident_id INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS autopilot_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    name TEXT NOT NULL,
    rule_type TEXT NOT NULL,
    threshold INTEGER NOT NULL,
    window_seconds INTEGER NOT NULL,
    action_type TEXT NOT NULL,
    requires_confirmation INTEGER NOT NULL DEFAULT 1,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_triggered_at INTEGER,
    trigger_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_autopilot_rules_guild ON autopilot_rules(guild_id);

  CREATE TABLE IF NOT EXISTS autopilot_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    severity TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    actor_id TEXT,
    actor_name TEXT,
    target_id TEXT,
    target_name TEXT,
    source TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    ai_analysis_json TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_autopilot_events_guild_time
    ON autopilot_events(guild_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS autopilot_proposals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    event_id INTEGER,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    action_type TEXT NOT NULL,
    target_channel_id TEXT,
    target_channel_name TEXT,
    params_json TEXT NOT NULL DEFAULT '{}',
    risk_level TEXT NOT NULL DEFAULT 'sensitive',
    requires_confirmation INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'pending',
    result_message TEXT,
    requested_by TEXT NOT NULL,
    executed_by TEXT,
    created_at INTEGER NOT NULL,
    executed_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_autopilot_proposals_guild_status
    ON autopilot_proposals(guild_id, status, created_at DESC);

  CREATE TABLE IF NOT EXISTS autopilot_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    period TEXT NOT NULL,
    window_start INTEGER NOT NULL,
    window_end INTEGER NOT NULL,
    summary_json TEXT NOT NULL,
    ai_summary_text TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_autopilot_reports_guild_time
    ON autopilot_reports(guild_id, created_at DESC);
`);

export type AutopilotMode = 'assist' | 'balanced' | 'strict';
export type AutopilotReportFrequency = 'daily' | 'weekly' | 'both' | 'off';
export type AutopilotRuleType =
  | 'raid_spike'
  | 'spam_burst'
  | 'nuke_deletes'
  | 'ban_surge'
  | 'role_tamper'
  | 'bot_offline'
  | 'high_ping';
export type AutopilotRuleAction =
  | 'alert_only'
  | 'enable_slowmode'
  | 'recommend_lockdown'
  | 'dm_owner';
export type AutopilotSeverity = 'critical' | 'high' | 'medium' | 'low';
export type AutopilotCategory =
  | 'raid'
  | 'spam'
  | 'nuke'
  | 'moderation'
  | 'member'
  | 'bot_health'
  | 'action'
  | 'rule';
export type AutopilotProposalAction =
  | 'enable_slowmode'
  | 'disable_slowmode'
  | 'lock_channel'
  | 'unlock_channel'
  | 'emergency_lockdown'
  | 'emergency_unlock';
export type AutopilotRiskLevel = 'safe' | 'sensitive' | 'critical';

const VALID_MODES = new Set<string>(['assist', 'balanced', 'strict']);
const VALID_REPORT_FREQS = new Set<string>(['daily', 'weekly', 'both', 'off']);
const VALID_RULE_TYPES = new Set<string>([
  'raid_spike',
  'spam_burst',
  'nuke_deletes',
  'ban_surge',
  'role_tamper',
  'bot_offline',
  'high_ping',
]);
const VALID_RULE_ACTIONS = new Set<string>([
  'alert_only',
  'enable_slowmode',
  'recommend_lockdown',
  'dm_owner',
]);
const VALID_SEVERITIES = new Set<string>(['critical', 'high', 'medium', 'low']);
const VALID_CATEGORIES = new Set<string>([
  'raid',
  'spam',
  'nuke',
  'moderation',
  'member',
  'bot_health',
  'action',
  'rule',
]);
const VALID_PROPOSAL_ACTIONS = new Set<string>([
  'enable_slowmode',
  'disable_slowmode',
  'lock_channel',
  'unlock_channel',
  'emergency_lockdown',
  'emergency_unlock',
]);

export interface AutopilotConfig {
  guild_id: string;
  enabled: number;
  mode: AutopilotMode;
  anti_raid_auto: number;
  anti_spam_auto: number;
  anti_nuke_auto: number;
  auto_slowmode_enabled: number;
  auto_slowmode_seconds: number;
  alert_channel_id: string;
  notify_owner_dm: number;
  report_frequency: AutopilotReportFrequency;
  last_ingested_incident_id: number;
  updated_at: number;
}

export interface AutopilotRuleRecord {
  id: number;
  guild_id: string;
  name: string;
  rule_type: AutopilotRuleType;
  threshold: number;
  window_seconds: number;
  action_type: AutopilotRuleAction;
  requires_confirmation: number;
  enabled: number;
  last_triggered_at: number | null;
  trigger_count: number;
  created_at: number;
  updated_at: number;
}

export interface AutopilotEventRecord {
  id: number;
  guild_id: string;
  severity: AutopilotSeverity;
  category: AutopilotCategory;
  title: string;
  description: string;
  actor_id: string | null;
  actor_name: string | null;
  target_id: string | null;
  target_name: string | null;
  source: string;
  status: 'open' | 'mitigated' | 'dismissed';
  ai_analysis_json: string | null;
  created_at: number;
}

export interface AutopilotProposalRecord {
  id: number;
  guild_id: string;
  event_id: number | null;
  title: string;
  description: string;
  action_type: AutopilotProposalAction;
  target_channel_id: string | null;
  target_channel_name: string | null;
  params_json: string;
  risk_level: AutopilotRiskLevel;
  requires_confirmation: number;
  status: 'pending' | 'executed' | 'failed' | 'rejected';
  result_message: string | null;
  requested_by: string;
  executed_by: string | null;
  created_at: number;
  executed_at: number | null;
}

export interface AutopilotReportSummary {
  period: 'daily' | 'weekly';
  windowStart: number;
  windowEnd: number;
  totalEvents: number;
  criticalEvents: number;
  highEvents: number;
  raidEvents: number;
  spamEvents: number;
  nukeEvents: number;
  securityIncidentsCount: number;
  auditActionsCount: number;
  proposalsExecuted: number;
  proposalsFailed: number;
  proposalsPending: number;
  messagesCount: number;
  joinsCount: number;
  commandsCount: number;
  botOnlineAtReport: boolean;
  botPingMs: number | null;
}

export interface AutopilotReportRecord {
  id: number;
  guild_id: string;
  period: 'daily' | 'weekly';
  window_start: number;
  window_end: number;
  summary_json: string;
  ai_summary_text: string | null;
  created_at: number;
}

export interface AutopilotAiAnalysis {
  threatLevel: 'low' | 'medium' | 'high' | 'critical';
  summaryAr: string;
  summaryEn: string;
  rootCauseAr: string;
  rootCauseEn: string;
  recommendedActions: Array<{
    title: string;
    description: string;
    actionType: AutopilotProposalAction;
    riskLevel: AutopilotRiskLevel;
    slowmodeSeconds?: number;
    targetChannelId?: string;
    targetChannelName?: string;
  }>;
}

const DEFAULT_RULES: Array<{
  name: string;
  rule_type: AutopilotRuleType;
  threshold: number;
  window_seconds: number;
  action_type: AutopilotRuleAction;
  requires_confirmation: number;
}> = [
  {
    name: 'كشف هجمات الدخول الجماعي (Raid Detection)',
    rule_type: 'raid_spike',
    threshold: 8,
    window_seconds: 30,
    action_type: 'recommend_lockdown',
    requires_confirmation: 1,
  },
  {
    name: 'حماية من السبام المتكرر (Spam Burst)',
    rule_type: 'spam_burst',
    threshold: 6,
    window_seconds: 10,
    action_type: 'enable_slowmode',
    requires_confirmation: 0,
  },
  {
    name: 'كشف حذف القنوات أو الرتب (Anti-Nuke)',
    rule_type: 'nuke_deletes',
    threshold: 2,
    window_seconds: 60,
    action_type: 'recommend_lockdown',
    requires_confirmation: 1,
  },
  {
    name: 'رصد موجة حظر غير طبيعية (Ban Surge)',
    rule_type: 'ban_surge',
    threshold: 3,
    window_seconds: 60,
    action_type: 'dm_owner',
    requires_confirmation: 1,
  },
  {
    name: 'تنبيه انقطاع البوت أو ارتفاع الـ Ping',
    rule_type: 'bot_offline',
    threshold: 1,
    window_seconds: 60,
    action_type: 'alert_only',
    requires_confirmation: 0,
  },
];

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(min, Math.min(max, Math.round(val)));
  }
  return fallback;
}

function getActionRisk(actionType: AutopilotProposalAction): {
  riskLevel: AutopilotRiskLevel;
  requiresConfirmation: number;
} {
  if (actionType === 'emergency_lockdown' || actionType === 'emergency_unlock') {
    return { riskLevel: 'critical', requiresConfirmation: 1 };
  }
  if (actionType === 'lock_channel' || actionType === 'unlock_channel') {
    return { riskLevel: 'sensitive', requiresConfirmation: 1 };
  }
  return { riskLevel: 'safe', requiresConfirmation: 0 };
}

function seedDefaultRulesIfEmpty(guildId: string): void {
  const cntRow = db
    .prepare('SELECT COUNT(*) as cnt FROM autopilot_rules WHERE guild_id = ?')
    .get(guildId) as { cnt: number };
  if (cntRow.cnt > 0) return;

  const now = Date.now();
  const insert = db.prepare(`
    INSERT INTO autopilot_rules (
      guild_id, name, rule_type, threshold, window_seconds,
      action_type, requires_confirmation, enabled, trigger_count,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
  `);

  for (const r of DEFAULT_RULES) {
    insert.run(
      guildId,
      r.name,
      r.rule_type,
      r.threshold,
      r.window_seconds,
      r.action_type,
      r.requires_confirmation,
      now,
      now,
    );
  }
}

export function getAutopilotConfig(guildId: string): AutopilotConfig {
  const row = db
    .prepare('SELECT * FROM autopilot_configs WHERE guild_id = ?')
    .get(guildId) as AutopilotConfig | undefined;
  if (row) {
    seedDefaultRulesIfEmpty(guildId);
    return row;
  }

  const prot = getProtectionConfig(guildId);
  const maxIncidentRow = db
    .prepare('SELECT COALESCE(MAX(id), 0) as max_id FROM security_incidents WHERE guild_id = ?')
    .get(guildId) as { max_id: number } | undefined;

  const defaults: AutopilotConfig = {
    guild_id: guildId,
    enabled: 0,
    mode: 'assist',
    anti_raid_auto: prot.anti_raid_enabled === 1 ? 1 : 0,
    anti_spam_auto: prot.anti_spam_enabled === 1 ? 1 : 0,
    anti_nuke_auto: prot.anti_nuke_enabled === 1 ? 1 : 0,
    auto_slowmode_enabled: 0,
    auto_slowmode_seconds: 10,
    alert_channel_id: '',
    notify_owner_dm: prot.notify_owner_dm === 1 ? 1 : 0,
    report_frequency: 'daily',
    last_ingested_incident_id: maxIncidentRow?.max_id || 0,
    updated_at: Date.now(),
  };

  db.prepare(`
    INSERT INTO autopilot_configs (
      guild_id, enabled, mode, anti_raid_auto, anti_spam_auto, anti_nuke_auto,
      auto_slowmode_enabled, auto_slowmode_seconds, alert_channel_id,
      notify_owner_dm, report_frequency, last_ingested_incident_id, updated_at
    ) VALUES (
      @guild_id, @enabled, @mode, @anti_raid_auto, @anti_spam_auto, @anti_nuke_auto,
      @auto_slowmode_enabled, @auto_slowmode_seconds, @alert_channel_id,
      @notify_owner_dm, @report_frequency, @last_ingested_incident_id, @updated_at
    )
  `).run(defaults);

  seedDefaultRulesIfEmpty(guildId);
  return defaults;
}

export function updateAutopilotConfig(
  guildId: string,
  patch: Partial<{
    enabled: boolean;
    mode: string;
    anti_raid_auto: boolean;
    anti_spam_auto: boolean;
    anti_nuke_auto: boolean;
    auto_slowmode_enabled: boolean;
    auto_slowmode_seconds: number;
    alert_channel_id: string;
    notify_owner_dm: boolean;
    report_frequency: string;
  }>,
  actor?: { userId: string; username: string },
): AutopilotConfig {
  const current = getAutopilotConfig(guildId);
  const next: AutopilotConfig = {
    ...current,
    enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : current.enabled,
    mode: patch.mode && VALID_MODES.has(patch.mode) ? (patch.mode as AutopilotMode) : current.mode,
    anti_raid_auto:
      patch.anti_raid_auto !== undefined ? (patch.anti_raid_auto ? 1 : 0) : current.anti_raid_auto,
    anti_spam_auto:
      patch.anti_spam_auto !== undefined ? (patch.anti_spam_auto ? 1 : 0) : current.anti_spam_auto,
    anti_nuke_auto:
      patch.anti_nuke_auto !== undefined ? (patch.anti_nuke_auto ? 1 : 0) : current.anti_nuke_auto,
    auto_slowmode_enabled:
      patch.auto_slowmode_enabled !== undefined
        ? patch.auto_slowmode_enabled
          ? 1
          : 0
        : current.auto_slowmode_enabled,
    auto_slowmode_seconds: clampInt(
      patch.auto_slowmode_seconds,
      0,
      21600,
      current.auto_slowmode_seconds,
    ),
    alert_channel_id:
      typeof patch.alert_channel_id === 'string'
        ? patch.alert_channel_id.trim().slice(0, 30)
        : current.alert_channel_id,
    notify_owner_dm:
      patch.notify_owner_dm !== undefined ? (patch.notify_owner_dm ? 1 : 0) : current.notify_owner_dm,
    report_frequency:
      patch.report_frequency && VALID_REPORT_FREQS.has(patch.report_frequency)
        ? (patch.report_frequency as AutopilotReportFrequency)
        : current.report_frequency,
    updated_at: Date.now(),
  };

  db.prepare(`
    UPDATE autopilot_configs SET
      enabled = @enabled,
      mode = @mode,
      anti_raid_auto = @anti_raid_auto,
      anti_spam_auto = @anti_spam_auto,
      anti_nuke_auto = @anti_nuke_auto,
      auto_slowmode_enabled = @auto_slowmode_enabled,
      auto_slowmode_seconds = @auto_slowmode_seconds,
      alert_channel_id = @alert_channel_id,
      notify_owner_dm = @notify_owner_dm,
      report_frequency = @report_frequency,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);

  // Sync matching protection toggles cleanly so existing bot handlers honor them
  const protPatch: Record<string, number> = {};
  if (patch.anti_raid_auto !== undefined) protPatch['anti_raid_enabled'] = next.anti_raid_auto;
  if (patch.anti_spam_auto !== undefined) protPatch['anti_spam_enabled'] = next.anti_spam_auto;
  if (patch.anti_nuke_auto !== undefined) protPatch['anti_nuke_enabled'] = next.anti_nuke_auto;
  if (patch.notify_owner_dm !== undefined) protPatch['notify_owner_dm'] = next.notify_owner_dm;
  if (Object.keys(protPatch).length > 0) {
    upsertProtectionConfig(guildId, protPatch);
  }

  if (actor) {
    recordAutopilotEvent({
      guild_id: guildId,
      severity: 'low',
      category: 'rule',
      title: 'تحديث إعدادات AI Autopilot',
      description: `الوضع: ${next.mode} · الحالة: ${next.enabled ? 'مفعّل' : 'متوقف'} · Anti-Raid: ${next.anti_raid_auto ? 'ON' : 'OFF'} · Anti-Spam: ${next.anti_spam_auto ? 'ON' : 'OFF'} · Anti-Nuke: ${next.anti_nuke_auto ? 'ON' : 'OFF'}`,
      actor_id: actor.userId,
      actor_name: actor.username,
      source: 'admin_confirmed',
      status: 'mitigated',
    });
  }

  return next;
}

export function listAutopilotRules(guildId: string): AutopilotRuleRecord[] {
  seedDefaultRulesIfEmpty(guildId);
  return db
    .prepare('SELECT * FROM autopilot_rules WHERE guild_id = ? ORDER BY id ASC')
    .all(guildId) as AutopilotRuleRecord[];
}

export function createAutopilotRule(
  guildId: string,
  input: {
    name?: string;
    rule_type?: string;
    threshold?: number;
    window_seconds?: number;
    action_type?: string;
    requires_confirmation?: boolean;
    enabled?: boolean;
  },
): AutopilotRuleRecord {
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '';
  if (!name) throw new Error('اسم القاعدة مطلوب.');
  const ruleType =
    input.rule_type && VALID_RULE_TYPES.has(input.rule_type)
      ? (input.rule_type as AutopilotRuleType)
      : 'spam_burst';
  const actionType =
    input.action_type && VALID_RULE_ACTIONS.has(input.action_type)
      ? (input.action_type as AutopilotRuleAction)
      : 'alert_only';
  const threshold = clampInt(input.threshold, 1, 1000, 5);
  const windowSeconds = clampInt(input.window_seconds, 5, 3600, 60);
  // Force confirmation on lockdown recommendations
  const requiresConfirmation =
    actionType === 'recommend_lockdown'
      ? 1
      : input.requires_confirmation !== undefined
        ? input.requires_confirmation
          ? 1
          : 0
        : 1;
  const enabled = input.enabled !== undefined ? (input.enabled ? 1 : 0) : 1;
  const now = Date.now();

  const info = db
    .prepare(`
      INSERT INTO autopilot_rules (
        guild_id, name, rule_type, threshold, window_seconds,
        action_type, requires_confirmation, enabled, trigger_count,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `)
    .run(guildId, name, ruleType, threshold, windowSeconds, actionType, requiresConfirmation, enabled, now, now);

  return db
    .prepare('SELECT * FROM autopilot_rules WHERE id = ?')
    .get(info.lastInsertRowid) as AutopilotRuleRecord;
}

export function updateAutopilotRule(
  guildId: string,
  ruleId: number,
  patch: Partial<{
    name: string;
    rule_type: string;
    threshold: number;
    window_seconds: number;
    action_type: string;
    requires_confirmation: boolean;
    enabled: boolean;
  }>,
): AutopilotRuleRecord | null {
  const existing = db
    .prepare('SELECT * FROM autopilot_rules WHERE id = ? AND guild_id = ?')
    .get(ruleId, guildId) as AutopilotRuleRecord | undefined;
  if (!existing) return null;

  const actionType =
    patch.action_type && VALID_RULE_ACTIONS.has(patch.action_type)
      ? (patch.action_type as AutopilotRuleAction)
      : existing.action_type;
  const next: AutopilotRuleRecord = {
    ...existing,
    name:
      typeof patch.name === 'string' && patch.name.trim()
        ? patch.name.trim().slice(0, 120)
        : existing.name,
    rule_type:
      patch.rule_type && VALID_RULE_TYPES.has(patch.rule_type)
        ? (patch.rule_type as AutopilotRuleType)
        : existing.rule_type,
    threshold: clampInt(patch.threshold, 1, 1000, existing.threshold),
    window_seconds: clampInt(patch.window_seconds, 5, 3600, existing.window_seconds),
    action_type: actionType,
    requires_confirmation:
      actionType === 'recommend_lockdown'
        ? 1
        : patch.requires_confirmation !== undefined
          ? patch.requires_confirmation
            ? 1
            : 0
          : existing.requires_confirmation,
    enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing.enabled,
    updated_at: Date.now(),
  };

  db.prepare(`
    UPDATE autopilot_rules SET
      name = @name,
      rule_type = @rule_type,
      threshold = @threshold,
      window_seconds = @window_seconds,
      action_type = @action_type,
      requires_confirmation = @requires_confirmation,
      enabled = @enabled,
      updated_at = @updated_at
    WHERE id = @id AND guild_id = @guild_id
  `).run(next);

  return next;
}

export function deleteAutopilotRule(guildId: string, ruleId: number): boolean {
  const res = db
    .prepare('DELETE FROM autopilot_rules WHERE id = ? AND guild_id = ?')
    .run(ruleId, guildId);
  return res.changes > 0;
}

export function recordAutopilotEvent(entry: {
  guild_id: string;
  severity: AutopilotSeverity;
  category: AutopilotCategory;
  title: string;
  description: string;
  actor_id?: string | null;
  actor_name?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  source: string;
  status?: 'open' | 'mitigated' | 'dismissed';
}): AutopilotEventRecord {
  const severity = VALID_SEVERITIES.has(entry.severity) ? entry.severity : 'medium';
  const category = VALID_CATEGORIES.has(entry.category) ? entry.category : 'moderation';
  const created_at = Date.now();

  const info = db
    .prepare(`
      INSERT INTO autopilot_events (
        guild_id, severity, category, title, description,
        actor_id, actor_name, target_id, target_name,
        source, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      entry.guild_id,
      severity,
      category,
      entry.title.slice(0, 160),
      entry.description.slice(0, 1000),
      entry.actor_id ?? null,
      entry.actor_name ?? null,
      entry.target_id ?? null,
      entry.target_name ?? null,
      entry.source.slice(0, 40),
      entry.status ?? 'open',
      created_at,
    );

  // Keep per-guild event log bounded
  db.prepare(`
    DELETE FROM autopilot_events
    WHERE guild_id = ?
      AND id NOT IN (
        SELECT id FROM autopilot_events WHERE guild_id = ? ORDER BY id DESC LIMIT 400
      )
  `).run(entry.guild_id, entry.guild_id);

  return db
    .prepare('SELECT * FROM autopilot_events WHERE id = ?')
    .get(info.lastInsertRowid) as AutopilotEventRecord;
}

export function listAutopilotEvents(
  guildId: string,
  options?: { limit?: number; category?: string; severity?: string },
): AutopilotEventRecord[] {
  const limit = clampInt(options?.limit, 1, 200, 60);
  let sql = 'SELECT * FROM autopilot_events WHERE guild_id = ?';
  const params: unknown[] = [guildId];

  if (options?.category && VALID_CATEGORIES.has(options.category)) {
    sql += ' AND category = ?';
    params.push(options.category);
  }
  if (options?.severity && VALID_SEVERITIES.has(options.severity)) {
    sql += ' AND severity = ?';
    params.push(options.severity);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);

  return db.prepare(sql).all(...params) as AutopilotEventRecord[];
}

export function updateAutopilotEventStatus(
  guildId: string,
  eventId: number,
  status: 'open' | 'mitigated' | 'dismissed',
): AutopilotEventRecord | null {
  if (status !== 'open' && status !== 'mitigated' && status !== 'dismissed') return null;
  const res = db
    .prepare('UPDATE autopilot_events SET status = ? WHERE id = ? AND guild_id = ?')
    .run(status, eventId, guildId);
  if (res.changes === 0) return null;
  return db
    .prepare('SELECT * FROM autopilot_events WHERE id = ?')
    .get(eventId) as AutopilotEventRecord;
}

export function createAutopilotProposal(input: {
  guild_id: string;
  event_id?: number | null;
  title: string;
  description: string;
  action_type: AutopilotProposalAction;
  target_channel_id?: string | null;
  target_channel_name?: string | null;
  params?: Record<string, unknown>;
  requested_by: string;
}): AutopilotProposalRecord {
  if (!VALID_PROPOSAL_ACTIONS.has(input.action_type)) {
    throw new Error('نوع الإجراء غير مدعوم.');
  }
  const { riskLevel, requiresConfirmation } = getActionRisk(input.action_type);
  const info = db
    .prepare(`
      INSERT INTO autopilot_proposals (
        guild_id, event_id, title, description, action_type,
        target_channel_id, target_channel_name, params_json,
        risk_level, requires_confirmation, status, requested_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `)
    .run(
      input.guild_id,
      input.event_id ?? null,
      input.title.slice(0, 160),
      input.description.slice(0, 800),
      input.action_type,
      input.target_channel_id ?? null,
      input.target_channel_name ?? null,
      JSON.stringify(input.params || {}),
      riskLevel,
      requiresConfirmation,
      input.requested_by.slice(0, 80),
      Date.now(),
    );

  return db
    .prepare('SELECT * FROM autopilot_proposals WHERE id = ?')
    .get(info.lastInsertRowid) as AutopilotProposalRecord;
}

export function listAutopilotProposals(guildId: string, limit = 40): AutopilotProposalRecord[] {
  return db
    .prepare('SELECT * FROM autopilot_proposals WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(guildId, clampInt(limit, 1, 100, 40)) as AutopilotProposalRecord[];
}

export function rejectAutopilotProposal(
  guildId: string,
  proposalId: number,
  actorName: string,
): AutopilotProposalRecord | null {
  const res = db
    .prepare(
      `UPDATE autopilot_proposals
       SET status = 'rejected', executed_by = ?, executed_at = ?, result_message = ?
       WHERE id = ? AND guild_id = ? AND status = 'pending'`,
    )
    .run(actorName, Date.now(), 'تم رفض الإجراء من قبل المدير.', proposalId, guildId);
  if (res.changes === 0) return null;
  return db
    .prepare('SELECT * FROM autopilot_proposals WHERE id = ?')
    .get(proposalId) as AutopilotProposalRecord;
}

/**
 * Executes a real Discord API action only when permissions allow and explicit
 * confirmation is provided for sensitive/critical actions. Never reports success
 * before Discord API confirms.
 */
export async function executeAutopilotProposal(
  guildId: string,
  proposalId: number,
  actor: { userId: string; username: string },
  confirmed: boolean,
): Promise<{ ok: boolean; proposal: AutopilotProposalRecord; message: string }> {
  const proposal = db
    .prepare('SELECT * FROM autopilot_proposals WHERE id = ? AND guild_id = ?')
    .get(proposalId, guildId) as AutopilotProposalRecord | undefined;

  if (!proposal) {
    throw new Error('الاقتراح غير موجود في هذا السيرفر.');
  }
  if (proposal.status !== 'pending') {
    throw new Error(`تم التعامل مع هذا الإجراء مسبقاً (${proposal.status}).`);
  }
  if (proposal.requires_confirmation === 1 && !confirmed) {
    throw new Error('يتطلب هذا الإجراء الحساس تأكيداً صريحاً من المدير قبل التنفيذ.');
  }
  if (!getBotToken()) {
    throw new Error('DISCORD_BOT_TOKEN غير مضبوط — لا يمكن تنفيذ الإجراء في Discord.');
  }

  let params: Record<string, unknown> = {};
  try {
    params = JSON.parse(proposal.params_json || '{}') as Record<string, unknown>;
  } catch {
    params = {};
  }

  const SEND_MESSAGES_BIT = 0x800n;
  let resultMessage = '';

  try {
    switch (proposal.action_type) {
      case 'emergency_lockdown': {
        const res = await activateEmergencyLockdown(
          guildId,
          actor.userId,
          actor.username,
          proposal.title,
        );
        resultMessage = res.alreadyLocked
          ? 'السيرفر مقفل طارئاً بالفعل.'
          : `تم تأكيد قفل ${res.lockedChannelsCount} قناة عامة عبر Discord API.`;
        break;
      }
      case 'emergency_unlock': {
        const res = await deactivateEmergencyLockdown(guildId, actor.userId, actor.username);
        resultMessage = `تم تأكيد فك قفل ${res.unlockedChannelsCount} قناة عبر Discord API.`;
        break;
      }
      case 'enable_slowmode': {
        const channelId = proposal.target_channel_id;
        if (!channelId) throw new Error('يجب تحديد القناة المستهدفة لتفعيل Slowmode.');
        const seconds = clampInt(params['seconds'], 1, 21600, 10);
        await discordBotFetch(`/channels/${channelId}`, {
          method: 'PATCH',
          body: JSON.stringify({ rate_limit_per_user: seconds }),
        });
        resultMessage = `تم تأكيد تفعيل Slowmode (${seconds}s) في القناة عبر Discord API.`;
        break;
      }
      case 'disable_slowmode': {
        const channelId = proposal.target_channel_id;
        if (!channelId) throw new Error('يجب تحديد القناة المستهدفة لإلغاء Slowmode.');
        await discordBotFetch(`/channels/${channelId}`, {
          method: 'PATCH',
          body: JSON.stringify({ rate_limit_per_user: 0 }),
        });
        resultMessage = 'تم تأكيد إيقاف Slowmode في القناة عبر Discord API.';
        break;
      }
      case 'lock_channel': {
        const channelId = proposal.target_channel_id;
        if (!channelId) throw new Error('يجب تحديد القناة المستهدفة لقفلها.');
        const ch = await discordBotFetch<DiscordChannel>(`/channels/${channelId}`);
        const ow = (ch.permission_overwrites || []).find((o) => o.id === guildId && o.type === 0);
        const nextAllow = (BigInt(ow?.allow || '0') & ~SEND_MESSAGES_BIT).toString();
        const nextDeny = (BigInt(ow?.deny || '0') | SEND_MESSAGES_BIT).toString();
        await discordBotFetch(`/channels/${channelId}/permissions/${guildId}`, {
          method: 'PUT',
          body: JSON.stringify({ type: 0, allow: nextAllow, deny: nextDeny }),
        });
        resultMessage = `تم تأكيد قفل القناة #${ch.name} عبر Discord API.`;
        break;
      }
      case 'unlock_channel': {
        const channelId = proposal.target_channel_id;
        if (!channelId) throw new Error('يجب تحديد القناة المستهدفة لفتحها.');
        const ch = await discordBotFetch<DiscordChannel>(`/channels/${channelId}`);
        const ow = (ch.permission_overwrites || []).find((o) => o.id === guildId && o.type === 0);
        const nextAllow = BigInt(ow?.allow || '0').toString();
        const nextDeny = (BigInt(ow?.deny || '0') & ~SEND_MESSAGES_BIT).toString();
        await discordBotFetch(`/channels/${channelId}/permissions/${guildId}`, {
          method: 'PUT',
          body: JSON.stringify({ type: 0, allow: nextAllow, deny: nextDeny }),
        });
        resultMessage = `تم تأكيد فتح القناة #${ch.name} عبر Discord API.`;
        break;
      }
      default:
        throw new Error('إجراء غير معروف.');
    }

    const now = Date.now();
    db.prepare(
      `UPDATE autopilot_proposals
       SET status = 'executed', executed_by = ?, executed_at = ?, result_message = ?
       WHERE id = ? AND guild_id = ?`,
    ).run(actor.username, now, resultMessage, proposalId, guildId);

    if (proposal.event_id) {
      updateAutopilotEventStatus(guildId, proposal.event_id, 'mitigated');
    }

    recordAutopilotEvent({
      guild_id: guildId,
      severity: proposal.risk_level === 'critical' ? 'high' : 'low',
      category: 'action',
      title: `تم تنفيذ: ${proposal.title}`,
      description: resultMessage,
      actor_id: actor.userId,
      actor_name: actor.username,
      target_id: proposal.target_channel_id,
      target_name: proposal.target_channel_name,
      source: 'admin_confirmed',
      status: 'mitigated',
    });

    addAuditLog({
      guild_id: guildId,
      category: 'protection',
      action: `AI Autopilot: ${proposal.title}`,
      actor_id: actor.userId,
      actor_name: actor.username,
      target_id: proposal.target_channel_id,
      target_name: proposal.target_channel_name || proposal.action_type,
      details: resultMessage,
      source: 'dashboard',
    });

    const updated = db
      .prepare('SELECT * FROM autopilot_proposals WHERE id = ?')
      .get(proposalId) as AutopilotProposalRecord;
    return { ok: true, proposal: updated, message: resultMessage };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'فشل الاتصال بـ Discord API.';
    const now = Date.now();
    db.prepare(
      `UPDATE autopilot_proposals
       SET status = 'failed', executed_by = ?, executed_at = ?, result_message = ?
       WHERE id = ? AND guild_id = ?`,
    ).run(actor.username, now, errMsg.slice(0, 400), proposalId, guildId);

    recordAutopilotEvent({
      guild_id: guildId,
      severity: 'high',
      category: 'action',
      title: `فشل تنفيذ: ${proposal.title}`,
      description: errMsg,
      actor_id: actor.userId,
      actor_name: actor.username,
      target_id: proposal.target_channel_id,
      target_name: proposal.target_channel_name,
      source: 'discord_api',
      status: 'open',
    });

    const updated = db
      .prepare('SELECT * FROM autopilot_proposals WHERE id = ?')
      .get(proposalId) as AutopilotProposalRecord;
    return { ok: false, proposal: updated, message: errMsg };
  }
}

interface RawDiscordAuditLog {
  audit_log_entries?: Array<{
    id: string;
    action_type: number;
    user_id?: string | null;
    target_id?: string | null;
    reason?: string | null;
  }>;
  users?: Array<{ id: string; username: string }>;
}

const AUDIT_ACTION_LABELS: Record<number, { category: AutopilotCategory; severity: AutopilotSeverity; label: string }> = {
  10: { category: 'nuke', severity: 'medium', label: 'إنشاء قناة' },
  12: { category: 'nuke', severity: 'high', label: 'حذف قناة' },
  13: { category: 'moderation', severity: 'medium', label: 'تعديل صلاحيات قناة' },
  20: { category: 'moderation', severity: 'medium', label: 'طرد عضو (Kick)' },
  22: { category: 'moderation', severity: 'high', label: 'حظر عضو (Ban)' },
  24: { category: 'moderation', severity: 'medium', label: 'تحديث صلاحيات عضو' },
  30: { category: 'nuke', severity: 'medium', label: 'إنشاء رتبة' },
  32: { category: 'nuke', severity: 'high', label: 'حذف رتبة' },
  31: { category: 'moderation', severity: 'medium', label: 'تعديل رتبة' },
};

/**
 * Ingests any new real rows from `security_incidents` for this guild so existing
 * bot Anti-Raid / Anti-Spam / Anti-Nuke detections flow directly into Autopilot.
 */
export function ingestNewSecurityIncidents(guildId: string): number {
  const cfg = getAutopilotConfig(guildId);
  const rows = db
    .prepare(
      `SELECT id, severity, event_type, actor_id, actor_name, target_id, target_name, details, action_taken, created_at
       FROM security_incidents
       WHERE guild_id = ? AND id > ?
       ORDER BY id ASC
       LIMIT 50`,
    )
    .all(guildId, cfg.last_ingested_incident_id) as Array<{
    id: number;
    severity: string;
    event_type: string;
    actor_id: string | null;
    actor_name: string;
    target_id: string | null;
    target_name: string;
    details: string;
    action_taken: string;
    created_at: number;
  }>;

  if (rows.length === 0) return 0;

  let maxId = cfg.last_ingested_incident_id;
  for (const row of rows) {
    maxId = Math.max(maxId, row.id);
    const typeLower = (row.event_type || '').toLowerCase();
    const category: AutopilotCategory = typeLower.includes('raid')
      ? 'raid'
      : typeLower.includes('spam')
        ? 'spam'
        : typeLower.includes('nuke') || typeLower.includes('delete') || typeLower.includes('hack')
          ? 'nuke'
          : 'moderation';
    const severity: AutopilotSeverity =
      row.severity === 'critical'
        ? 'critical'
        : row.severity === 'high'
          ? 'high'
          : row.severity === 'low'
            ? 'low'
            : 'medium';

    recordAutopilotEvent({
      guild_id: guildId,
      severity,
      category,
      title: `حادثة أمنية: ${row.target_name || row.event_type}`,
      description: `${row.details}${row.action_taken ? ` · الإجراء: ${row.action_taken}` : ''}`,
      actor_id: row.actor_id,
      actor_name: row.actor_name,
      target_id: row.target_id,
      target_name: row.target_name,
      source: 'discord_gateway',
      status: row.action_taken ? 'mitigated' : 'open',
    });

    if (severity === 'critical' && cfg.enabled === 1 && category === 'nuke') {
      db.prepare(
        `UPDATE autopilot_rules SET trigger_count = trigger_count + 1, last_triggered_at = ?
         WHERE guild_id = ? AND rule_type = 'nuke_deletes' AND enabled = 1`,
      ).run(Date.now(), guildId);
    }
  }

  db.prepare('UPDATE autopilot_configs SET last_ingested_incident_id = ? WHERE guild_id = ?').run(
    maxId,
    guildId,
  );
  return rows.length;
}

/**
 * Performs a real live security scan via Discord REST API. Never fabricates data:
 * reports exact bot token / permission / audit log availability.
 */
export async function runLiveSecurityScan(guildId: string): Promise<{
  discordReachable: boolean;
  auditLogAccessible: boolean;
  guildName: string | null;
  memberCount: number | null;
  channelsCount: number;
  rolesCount: number;
  recentAdminActionsCount: number;
  incidentsIngested: number;
  error: string | null;
  scannedAt: number;
  channels: Array<{ id: string; name: string; type: number; rate_limit_per_user?: number }>;
}> {
  const incidentsIngested = ingestNewSecurityIncidents(guildId);
  const scannedAt = Date.now();

  if (!getBotToken()) {
    return {
      discordReachable: false,
      auditLogAccessible: false,
      guildName: null,
      memberCount: null,
      channelsCount: 0,
      rolesCount: 0,
      recentAdminActionsCount: 0,
      incidentsIngested,
      error: 'DISCORD_BOT_TOKEN غير مضبوط على الخادم.',
      scannedAt,
      channels: [],
    };
  }

  try {
    const [detail, channels, roles] = await Promise.all([
      discordBotFetch<DiscordGuildDetail>(`/guilds/${guildId}?with_counts=true`),
      discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`),
      discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`),
    ]);

    let auditLogAccessible = false;
    let recentAdminActionsCount = 0;

    try {
      const auditData = await discordBotFetch<RawDiscordAuditLog>(
        `/guilds/${guildId}/audit-logs?limit=15`,
      );
      auditLogAccessible = true;
      const entries = auditData.audit_log_entries || [];
      const userMap = new Map<string, string>(
        (auditData.users || []).map((u) => [u.id, u.username]),
      );

      let deletesInWindow = 0;
      let bansInWindow = 0;

      for (const entry of entries) {
        const meta = AUDIT_ACTION_LABELS[entry.action_type];
        if (!meta) continue;
        recentAdminActionsCount += 1;
        if (entry.action_type === 12 || entry.action_type === 32) deletesInWindow += 1;
        if (entry.action_type === 22) bansInWindow += 1;

        // Avoid duplicating the same Discord audit entry
        const existing = db
          .prepare(
            `SELECT id FROM autopilot_events WHERE guild_id = ? AND target_id = ? AND source = 'discord_api' LIMIT 1`,
          )
          .get(guildId, entry.id) as { id: number } | undefined;

        if (!existing) {
          recordAutopilotEvent({
            guild_id: guildId,
            severity: meta.severity,
            category: meta.category,
            title: meta.label,
            description: entry.reason ? `السبب: ${entry.reason}` : `رُصد من Discord Audit Log (${entry.id}).`,
            actor_id: entry.user_id || null,
            actor_name: entry.user_id ? userMap.get(entry.user_id) || entry.user_id : 'غير معروف',
            target_id: entry.id,
            target_name: entry.target_id || null,
            source: 'discord_api',
            status: 'open',
          });
        }
      }

      if (deletesInWindow >= 3 || bansInWindow >= 3) {
        const ev = recordAutopilotEvent({
          guild_id: guildId,
          severity: 'critical',
          category: 'nuke',
          title: deletesInWindow >= 3 ? 'تحذير: موجة حذف قنوات/رتب محتملة' : 'تحذير: موجة حظر غير طبيعية',
          description: `تم رصد ${deletesInWindow} عملية حذف و ${bansInWindow} عملية حظر في آخر 15 سجل تدقيق.`,
          source: 'autopilot_engine',
          status: 'open',
        });
        createAutopilotProposal({
          guild_id: guildId,
          event_id: ev.id,
          title: 'تفعيل القفل الطارئ للسيرفر لحين المراجعة',
          description: 'اقتراح آلي لحماية السيرفر بعد رصد نشاط إداري مكثف في سجل التدقيق.',
          action_type: 'emergency_lockdown',
          requested_by: 'AI Autopilot',
        });
      }
    } catch {
      auditLogAccessible = false;
    }

    return {
      discordReachable: true,
      auditLogAccessible,
      guildName: detail.name || null,
      memberCount: typeof detail.approximate_member_count === 'number' ? detail.approximate_member_count : null,
      channelsCount: channels.length,
      rolesCount: roles.length,
      recentAdminActionsCount,
      incidentsIngested,
      error: auditLogAccessible ? null : 'تعذر قراءة Discord Audit Log (يتطلب صلاحية VIEW_AUDIT_LOG للبوت).',
      scannedAt,
      channels: channels
        .filter((c) => c.type === 0 || c.type === 5)
        .map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type,
          rate_limit_per_user: c.rate_limit_per_user,
        })),
    };
  } catch (err) {
    return {
      discordReachable: false,
      auditLogAccessible: false,
      guildName: null,
      memberCount: null,
      channelsCount: 0,
      rolesCount: 0,
      recentAdminActionsCount: 0,
      incidentsIngested,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بـ Discord API.',
      scannedAt,
      channels: [],
    };
  }
}

/**
 * Analyzes real server security events with Gemini AI and creates safe/sensitive
 * actionable proposals (never auto-executes destructive actions).
 */
export async function analyzeAutopilotWithAi(
  guildId: string,
  eventId?: number,
): Promise<{ analysis: AutopilotAiAnalysis; createdProposals: AutopilotProposalRecord[] }> {
  if (!isGeminiConfigured()) {
    throw new Error('مفتاح GEMINI_API_KEY غير مضبوط. لا يمكن تشغيل التحليل الذكي الآن.');
  }

  const bot = getBotRuntimeStatus();
  const cfg = getAutopilotConfig(guildId);
  const prot = getProtectionConfig(guildId);
  const events = eventId
    ? (db
        .prepare('SELECT * FROM autopilot_events WHERE id = ? AND guild_id = ?')
        .all(eventId, guildId) as AutopilotEventRecord[])
    : listAutopilotEvents(guildId, { limit: 20 });

  const prompt = `
You are SABROBOT AI AUTOPILOT, a real Discord server security analyst.
Analyze the REAL data below and return STRICT JSON ONLY (no markdown fences).
Never invent attacks or fake counts. If events list is empty, report threatLevel "low" honestly and suggest hardening steps only if protection flags are off.

Bot status: online=${bot.online}, ping=${bot.ping ?? 'null'}, error=${bot.error ?? 'none'}
Autopilot mode: ${cfg.mode}, enabled=${cfg.enabled === 1}
Protection flags: anti_raid=${prot.anti_raid_enabled}, anti_spam=${prot.anti_spam_enabled}, anti_links=${prot.anti_links_enabled}, anti_nuke=${prot.anti_nuke_enabled}, emergency_locked=${prot.emergency_locked}
Recent real events (${events.length}):
${events.map((e) => `- [${e.severity}/${e.category}] ${e.title}: ${e.description} (actor=${e.actor_name || 'unknown'}, source=${e.source})`).join('\n') || 'NONE'}

Return JSON with this exact schema:
{
  "threatLevel": "low" | "medium" | "high" | "critical",
  "summaryAr": "concise factual Arabic summary",
  "summaryEn": "concise factual English summary",
  "rootCauseAr": "concise Arabic root cause or current security posture",
  "rootCauseEn": "concise English root cause or current security posture",
  "recommendedActions": [
    {
      "title": "short action title in Arabic",
      "description": "why this helps",
      "actionType": "enable_slowmode" | "disable_slowmode" | "lock_channel" | "unlock_channel" | "emergency_lockdown" | "emergency_unlock",
      "riskLevel": "safe" | "sensitive" | "critical",
      "slowmodeSeconds": 10
    }
  ]
}
Keep recommendedActions to 0-3 truly relevant actions.
`.trim();

  const res = await generateWithResilience((model) => ({
    model,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: { responseMimeType: 'application/json' },
  }));

  const raw = (res.text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  let parsed: AutopilotAiAnalysis;
  try {
    parsed = JSON.parse(raw) as AutopilotAiAnalysis;
  } catch {
    throw new Error('تعذر قراءة مخرجات الذكاء الاصطناعي بصيغة JSON صالحة.');
  }

  if (eventId && events.length > 0) {
    db.prepare('UPDATE autopilot_events SET ai_analysis_json = ? WHERE id = ? AND guild_id = ?').run(
      JSON.stringify(parsed),
      eventId,
      guildId,
    );
  }

  const createdProposals: AutopilotProposalRecord[] = [];
  if (Array.isArray(parsed.recommendedActions)) {
    for (const act of parsed.recommendedActions.slice(0, 3)) {
      if (!act || !VALID_PROPOSAL_ACTIONS.has(act.actionType)) continue;
      // Only create channel-independent lockdown proposals or proposals if a channel is known
      if (
        act.actionType !== 'emergency_lockdown' &&
        act.actionType !== 'emergency_unlock' &&
        !act.targetChannelId
      ) {
        continue;
      }
      const created = createAutopilotProposal({
        guild_id: guildId,
        event_id: eventId ?? null,
        title: String(act.title || act.actionType).slice(0, 140),
        description: String(act.description || parsed.summaryAr || '').slice(0, 500),
        action_type: act.actionType,
        target_channel_id: act.targetChannelId || null,
        target_channel_name: act.targetChannelName || null,
        params: act.slowmodeSeconds ? { seconds: clampInt(act.slowmodeSeconds, 1, 21600, 10) } : {},
        requested_by: 'AI Autopilot Analysis',
      });
      createdProposals.push(created);
    }
  }

  return { analysis: parsed, createdProposals };
}

/**
 * Generates a real factual daily (24h) or weekly (7d) security & activity report
 * strictly from SQLite records.
 */
export async function generateAutopilotReport(
  guildId: string,
  period: 'daily' | 'weekly',
  withAiNarrative = false,
): Promise<AutopilotReportRecord> {
  const now = Date.now();
  const spanMs = period === 'weekly' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const windowStart = now - spanMs;

  const evCounts = db
    .prepare(
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END) as critical,
        SUM(CASE WHEN severity = 'high' THEN 1 ELSE 0 END) as high,
        SUM(CASE WHEN category = 'raid' THEN 1 ELSE 0 END) as raid,
        SUM(CASE WHEN category = 'spam' THEN 1 ELSE 0 END) as spam,
        SUM(CASE WHEN category = 'nuke' THEN 1 ELSE 0 END) as nuke
       FROM autopilot_events
       WHERE guild_id = ? AND created_at >= ?`,
    )
    .get(guildId, windowStart) as {
    total: number;
    critical: number | null;
    high: number | null;
    raid: number | null;
    spam: number | null;
    nuke: number | null;
  };

  const incidentCount = (
    db
      .prepare('SELECT COUNT(*) as cnt FROM security_incidents WHERE guild_id = ? AND created_at >= ?')
      .get(guildId, windowStart) as { cnt: number }
  ).cnt;

  const auditCount = (
    db
      .prepare('SELECT COUNT(*) as cnt FROM audit_logs WHERE guild_id = ? AND created_at >= ?')
      .get(guildId, windowStart) as { cnt: number }
  ).cnt;

  const propCounts = db
    .prepare(
      `SELECT
        SUM(CASE WHEN status = 'executed' THEN 1 ELSE 0 END) as executed,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending
       FROM autopilot_proposals
       WHERE guild_id = ? AND created_at >= ?`,
    )
    .get(guildId, windowStart) as {
    executed: number | null;
    failed: number | null;
    pending: number | null;
  };

  let messagesCount = 0;
  let joinsCount = 0;
  let commandsCount = 0;
  try {
    const startDayKey = new Date(windowStart).toISOString().slice(0, 10);
    const act = db
      .prepare(
        `SELECT
          SUM(messages_count) as messages,
          SUM(joins_count) as joins,
          SUM(commands_count) as commands
         FROM activity_daily
         WHERE guild_id = ? AND day_key >= ?`,
      )
      .get(guildId, startDayKey) as {
      messages: number | null;
      joins: number | null;
      commands: number | null;
    };
    messagesCount = act.messages || 0;
    joinsCount = act.joins || 0;
    commandsCount = act.commands || 0;
  } catch {
    // Table may not have rows yet
  }

  const bot = getBotRuntimeStatus();
  const summary: AutopilotReportSummary = {
    period,
    windowStart,
    windowEnd: now,
    totalEvents: evCounts.total || 0,
    criticalEvents: evCounts.critical || 0,
    highEvents: evCounts.high || 0,
    raidEvents: evCounts.raid || 0,
    spamEvents: evCounts.spam || 0,
    nukeEvents: evCounts.nuke || 0,
    securityIncidentsCount: incidentCount,
    auditActionsCount: auditCount,
    proposalsExecuted: propCounts.executed || 0,
    proposalsFailed: propCounts.failed || 0,
    proposalsPending: propCounts.pending || 0,
    messagesCount,
    joinsCount,
    commandsCount,
    botOnlineAtReport: bot.online,
    botPingMs: bot.ping,
  };

  let aiSummaryText: string | null = null;
  if (withAiNarrative && isGeminiConfigured()) {
    try {
      const prompt = `اكتب ملخصاً أمنياً تنفيذياً موجزاً بالعربية (3 جمل كحد أقصى) استناداً إلى هذه الأرقام الحقيقية فقط دون اختلاق أي بيانات:\n${JSON.stringify(summary)}`;
      const res = await generateWithResilience((model) => ({
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      }));
      aiSummaryText = (res.text || '').trim().slice(0, 1200) || null;
    } catch {
      aiSummaryText = null;
    }
  }

  const info = db
    .prepare(`
      INSERT INTO autopilot_reports (
        guild_id, period, window_start, window_end, summary_json, ai_summary_text, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(guildId, period, windowStart, now, JSON.stringify(summary), aiSummaryText, now);

  return db
    .prepare('SELECT * FROM autopilot_reports WHERE id = ?')
    .get(info.lastInsertRowid) as AutopilotReportRecord;
}

export function listAutopilotReports(guildId: string, limit = 15): AutopilotReportRecord[] {
  return db
    .prepare('SELECT * FROM autopilot_reports WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(guildId, clampInt(limit, 1, 50, 15)) as AutopilotReportRecord[];
}

export function getAutopilotOverview(guildId: string) {
  const config = getAutopilotConfig(guildId);
  ingestNewSecurityIncidents(guildId);

  const rules = listAutopilotRules(guildId);
  const events = listAutopilotEvents(guildId, { limit: 60 });
  const proposals = listAutopilotProposals(guildId, 40);
  const reports = listAutopilotReports(guildId, 12);
  const protection = getProtectionConfig(guildId);
  const botStatus = getBotRuntimeStatus();

  const last24h = Date.now() - 24 * 60 * 60 * 1000;
  const openEvents = events.filter((e) => e.status === 'open').length;
  const critical24h = events.filter((e) => e.severity === 'critical' && e.created_at >= last24h).length;
  const pendingProposals = proposals.filter((p) => p.status === 'pending').length;

  return {
    config,
    botStatus,
    aiConfigured: isGeminiConfigured(),
    emergencyLocked: protection.emergency_locked === 1,
    stats: {
      totalEvents: events.length,
      openEvents,
      critical24h,
      pendingProposals,
      activeRules: rules.filter((r) => r.enabled === 1).length,
      totalRules: rules.length,
      reportsCount: reports.length,
    },
    rules,
    events,
    proposals,
    reports,
    protection: {
      anti_raid_enabled: protection.anti_raid_enabled === 1,
      anti_spam_enabled: protection.anti_spam_enabled === 1,
      anti_links_enabled: protection.anti_links_enabled === 1,
      anti_nuke_enabled: protection.anti_nuke_enabled === 1,
      notify_owner_dm: protection.notify_owner_dm === 1,
      emergency_locked: protection.emergency_locked === 1,
    },
    timestamp: Date.now(),
  };
}

// ==========================================
// Background 24/7 Health & Incident Monitor
// ==========================================

const monitorGlobal = globalThis as typeof globalThis & {
  __sabrobotAutopilotMonitorStarted?: boolean;
  __sabrobotAutopilotLastBotOnline?: boolean | null;
  __sabrobotAutopilotLastHealthAlertAt?: Map<string, number>;
};

export function startAutopilotMonitor(): void {
  if (monitorGlobal.__sabrobotAutopilotMonitorStarted) return;
  monitorGlobal.__sabrobotAutopilotMonitorStarted = true;
  monitorGlobal.__sabrobotAutopilotLastHealthAlertAt ??= new Map<string, number>();

  setInterval(() => {
    try {
      const enabledGuilds = db
        .prepare('SELECT guild_id, notify_owner_dm FROM autopilot_configs WHERE enabled = 1')
        .all() as Array<{ guild_id: string; notify_owner_dm: number }>;

      if (enabledGuilds.length === 0) return;

      const bot = getBotRuntimeStatus();
      const prevOnline = monitorGlobal.__sabrobotAutopilotLastBotOnline;
      monitorGlobal.__sabrobotAutopilotLastBotOnline = bot.online;
      const now = Date.now();

      for (const g of enabledGuilds) {
        ingestNewSecurityIncidents(g.guild_id);

        const lastAlert = monitorGlobal.__sabrobotAutopilotLastHealthAlertAt!.get(g.guild_id) || 0;
        const cooldownMs = 15 * 60 * 1000;

        if (!bot.online && prevOnline !== false && now - lastAlert > cooldownMs) {
          recordAutopilotEvent({
            guild_id: g.guild_id,
            severity: 'critical',
            category: 'bot_health',
            title: 'انقطع اتصال البوت بـ Discord Gateway',
            description: bot.error || 'البوت غير متصل حالياً.',
            source: 'autopilot_engine',
            status: 'open',
          });
          monitorGlobal.__sabrobotAutopilotLastHealthAlertAt!.set(g.guild_id, now);
          if (g.notify_owner_dm === 1) {
            void notifyGuildOwnerAndLogs(
              g.guild_id,
              'تنبيه: انقطاع اتصال SABROBOT',
              bot.error || 'البوت غير متصل بـ Discord Gateway.',
              '#D4A13A',
              true,
            ).catch(() => {});
          }
        } else if (bot.online && typeof bot.ping === 'number' && bot.ping >= 450 && now - lastAlert > cooldownMs) {
          recordAutopilotEvent({
            guild_id: g.guild_id,
            severity: 'medium',
            category: 'bot_health',
            title: `ارتفاع زمن الاستجابة (Ping: ${bot.ping}ms)`,
            description: 'تجاوز زمن استجابة البوت الحد المعتاد (450ms).',
            source: 'autopilot_engine',
            status: 'open',
          });
          monitorGlobal.__sabrobotAutopilotLastHealthAlertAt!.set(g.guild_id, now);
        }
      }
    } catch {
      // Never crash host server from background monitor
    }
  }, 30_000).unref();
}
