import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { sanitizeExternalHttpUrl } from '../shared/urlSafety.ts';

export interface DbSession {
  session_id: string;
  user_id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  access_token: string;
  refresh_token: string | null;
  token_expires_at: number | null;
  created_at: number;
  expires_at: number;
}

export interface GuildSettings {
  guild_id: string;
  prefix: string;
  language: string;
  bot_nickname: string;
  activity_type: string;
  activity_text: string;
  mod_log_channel_id: string;
  embed_color: string;
  updated_at: number;
}

export interface WelcomeConfig {
  guild_id: string;
  welcome_enabled: number;
  welcome_channel_id: string;
  welcome_message: string;
  welcome_embed_enabled: number;
  welcome_embed_title: string;
  welcome_embed_image: string;
  leave_enabled: number;
  leave_channel_id: string;
  leave_message: string;
  auto_role_id: string;
  dm_welcome_enabled: number;
  dm_welcome_message: string;
  card_config_json: string;
  updated_at: number;
}

export interface TicketConfig {
  guild_id: string;
  enabled: number;
  category_id: string;
  support_role_id: string;
  log_channel_id: string;
  panel_channel_id: string;
  panel_message_id: string;
  panel_title: string;
  panel_description: string;
  panel_color: string;
  panel_image_url: string;
  button_label: string;
  button_style: string;
  extra_buttons_json: string;
  max_open_per_user: number;
  welcome_ticket_message: string;
  support_can_close: number;
  support_can_claim: number;
  user_can_close: number;
  updated_at: number;
}

export interface TicketRecord {
  id: number;
  guild_id: string;
  channel_id: string | null;
  user_id: string;
  username: string;
  subject: string;
  status: string;
  claimed_by: string | null;
  created_at: number;
  closed_at: number | null;
  transcript: string | null;
}

export interface ProtectionConfig {
  guild_id: string;
  anti_raid_enabled: number;
  raid_join_threshold: number;
  raid_window_seconds: number;
  anti_spam_enabled: number;
  spam_max_messages: number;
  spam_window_seconds: number;
  anti_links_enabled: number;
  allowed_domains: string;
  bad_words_enabled: number;
  bad_words_list: string;
  anti_nuke_enabled: number;
  anti_nuke_max_bans: number;
  anti_nuke_max_deletes: number;
  anti_nuke_role_protection: number;
  notify_owner_dm: number;
  auto_lockdown_on_nuke: number;
  emergency_locked: number;
  emergency_locked_at: number;
  emergency_locked_channels_json: string;
  quarantine_role_id: string;
  whitelist_user_ids: string;
  anti_hackers_enabled: number;
  anti_hackers_restore_channels: number;
  anti_hackers_punish_action: string;
  updated_at: number;
}

export interface LogConfig {
  guild_id: string;
  message_delete_channel_id: string;
  message_edit_channel_id: string;
  member_join_leave_channel_id: string;
  role_update_channel_id: string;
  channel_update_channel_id: string;
  moderation_channel_id: string;
  voice_activity_channel_id: string;
  updated_at: number;
}

export interface RoleAutomationConfig {
  guild_id: string;
  auto_role_enabled: number;
  auto_role_id: string;
  bot_auto_role_id: string;
  reaction_roles_json: string;
  self_assignable_role_ids: string;
  updated_at: number;
}

export interface AnnouncementRecord {
  id: number;
  guild_id: string;
  channel_id: string;
  channel_name: string;
  message_id: string | null;
  title: string | null;
  content: string;
  use_embed: number;
  mention_type: string;
  sent_by_user_id: string;
  sent_by_username: string;
  status: string;
  error_message: string | null;
  created_at: number;
}

export interface AuditLogRecord {
  id: number;
  guild_id: string;
  category: string;
  action: string;
  actor_id: string | null;
  actor_name: string | null;
  target_id: string | null;
  target_name: string | null;
  details: string | null;
  source: string;
  created_at: number;
}

const dataDir = path.resolve(process.env['DATA_DIR'] || process.cwd());
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'sabrobot.db');
export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    session_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    global_name TEXT,
    avatar TEXT,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    token_expires_at INTEGER,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS guild_settings (
    guild_id TEXT PRIMARY KEY,
    prefix TEXT NOT NULL DEFAULT '!',
    language TEXT NOT NULL DEFAULT 'ar',
    bot_nickname TEXT NOT NULL DEFAULT 'SABROBOT',
    activity_type TEXT NOT NULL DEFAULT 'WATCHING',
    activity_text TEXT NOT NULL DEFAULT 'سيرفركم | SABROBOT',
    mod_log_channel_id TEXT NOT NULL DEFAULT '',
    embed_color TEXT NOT NULL DEFAULT '#C9A227',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS welcome_configs (
    guild_id TEXT PRIMARY KEY,
    welcome_enabled INTEGER NOT NULL DEFAULT 0,
    welcome_channel_id TEXT NOT NULL DEFAULT '',
    welcome_message TEXT NOT NULL DEFAULT 'أهلاً بك {user} في سيرفر {server}! أنت العضو رقم {memberCount}.',
    welcome_embed_enabled INTEGER NOT NULL DEFAULT 1,
    welcome_embed_title TEXT NOT NULL DEFAULT 'عضو جديد في السيرفر',
    welcome_embed_image TEXT NOT NULL DEFAULT '',
    leave_enabled INTEGER NOT NULL DEFAULT 0,
    leave_channel_id TEXT NOT NULL DEFAULT '',
    leave_message TEXT NOT NULL DEFAULT 'غادرنا {username}. نتمنى لك التوفيق!',
    auto_role_id TEXT NOT NULL DEFAULT '',
    dm_welcome_enabled INTEGER NOT NULL DEFAULT 0,
    dm_welcome_message TEXT NOT NULL DEFAULT 'مرحباً بك في {server}!',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ticket_configs (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    category_id TEXT NOT NULL DEFAULT '',
    support_role_id TEXT NOT NULL DEFAULT '',
    log_channel_id TEXT NOT NULL DEFAULT '',
    panel_channel_id TEXT NOT NULL DEFAULT '',
    panel_message_id TEXT NOT NULL DEFAULT '',
    panel_title TEXT NOT NULL DEFAULT 'مركز الدعم الفني — SABROBOT',
    panel_description TEXT NOT NULL DEFAULT 'اضغط على الزر أدناه لفتح تذكرة دعم فني خاصة وسيقوم فريق الإدارة بالرد عليك في أقرب وقت.',
    button_label TEXT NOT NULL DEFAULT 'فتح تذكرة جديدة',
    max_open_per_user INTEGER NOT NULL DEFAULT 1,
    welcome_ticket_message TEXT NOT NULL DEFAULT 'مرحباً {user}، تم استلام طلبك. يرجى شرح استفسارك بوضوح.',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    claimed_by TEXT,
    created_at INTEGER NOT NULL,
    closed_at INTEGER,
    transcript TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_tickets_guild ON tickets(guild_id, status, created_at);

  CREATE TABLE IF NOT EXISTS protection_configs (
    guild_id TEXT PRIMARY KEY,
    anti_raid_enabled INTEGER NOT NULL DEFAULT 0,
    raid_join_threshold INTEGER NOT NULL DEFAULT 10,
    raid_window_seconds INTEGER NOT NULL DEFAULT 30,
    anti_spam_enabled INTEGER NOT NULL DEFAULT 0,
    spam_max_messages INTEGER NOT NULL DEFAULT 5,
    spam_window_seconds INTEGER NOT NULL DEFAULT 5,
    anti_links_enabled INTEGER NOT NULL DEFAULT 0,
    allowed_domains TEXT NOT NULL DEFAULT '',
    bad_words_enabled INTEGER NOT NULL DEFAULT 0,
    bad_words_list TEXT NOT NULL DEFAULT '',
    anti_nuke_enabled INTEGER NOT NULL DEFAULT 0,
    anti_nuke_max_bans INTEGER NOT NULL DEFAULT 3,
    anti_nuke_max_deletes INTEGER NOT NULL DEFAULT 2,
    quarantine_role_id TEXT NOT NULL DEFAULT '',
    whitelist_user_ids TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS log_configs (
    guild_id TEXT PRIMARY KEY,
    message_delete_channel_id TEXT NOT NULL DEFAULT '',
    message_edit_channel_id TEXT NOT NULL DEFAULT '',
    member_join_leave_channel_id TEXT NOT NULL DEFAULT '',
    role_update_channel_id TEXT NOT NULL DEFAULT '',
    channel_update_channel_id TEXT NOT NULL DEFAULT '',
    moderation_channel_id TEXT NOT NULL DEFAULT '',
    voice_activity_channel_id TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS role_automation (
    guild_id TEXT PRIMARY KEY,
    auto_role_enabled INTEGER NOT NULL DEFAULT 0,
    auto_role_id TEXT NOT NULL DEFAULT '',
    bot_auto_role_id TEXT NOT NULL DEFAULT '',
    reaction_roles_json TEXT NOT NULL DEFAULT '[]',
    self_assignable_role_ids TEXT NOT NULL DEFAULT '[]',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    message_id TEXT,
    title TEXT,
    content TEXT NOT NULL,
    use_embed INTEGER NOT NULL DEFAULT 1,
    mention_type TEXT NOT NULL DEFAULT 'none',
    sent_by_user_id TEXT NOT NULL,
    sent_by_username TEXT NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_announcements_guild ON announcements(guild_id, created_at);

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    actor_id TEXT,
    actor_name TEXT,
    target_id TEXT,
    target_name TEXT,
    details TEXT,
    source TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_audit_logs_guild ON audit_logs(guild_id, created_at);
  CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY,
    language TEXT NOT NULL DEFAULT 'ar',
    updated_at INTEGER NOT NULL
  );
`);

const safeAlterColumns = [
  `ALTER TABLE welcome_configs ADD COLUMN card_config_json TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE ticket_configs ADD COLUMN panel_color TEXT NOT NULL DEFAULT '#C9A227'`,
  `ALTER TABLE ticket_configs ADD COLUMN panel_image_url TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE ticket_configs ADD COLUMN button_style TEXT NOT NULL DEFAULT 'success'`,
  `ALTER TABLE ticket_configs ADD COLUMN extra_buttons_json TEXT NOT NULL DEFAULT '[]'`,
  `ALTER TABLE ticket_configs ADD COLUMN support_can_close INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE ticket_configs ADD COLUMN support_can_claim INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE ticket_configs ADD COLUMN user_can_close INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE protection_configs ADD COLUMN anti_nuke_role_protection INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE protection_configs ADD COLUMN notify_owner_dm INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE protection_configs ADD COLUMN auto_lockdown_on_nuke INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE protection_configs ADD COLUMN emergency_locked INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE protection_configs ADD COLUMN emergency_locked_at INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE protection_configs ADD COLUMN emergency_locked_channels_json TEXT NOT NULL DEFAULT '[]'`,
  `ALTER TABLE protection_configs ADD COLUMN anti_hackers_enabled INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE protection_configs ADD COLUMN anti_hackers_restore_channels INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE protection_configs ADD COLUMN anti_hackers_punish_action TEXT NOT NULL DEFAULT 'strip_and_timeout'`,
];

for (const sql of safeAlterColumns) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
  }
}

export type SupportedLang = 'ar' | 'fr' | 'zh' | 'pt-BR' | 'vi' | 'en';

function normalizeDbLang(input: string | undefined | null): SupportedLang {
  switch (input) {
    case 'fr':
    case 'zh':
    case 'pt-BR':
    case 'vi':
    case 'en':
    case 'ar':
      return input;
    default:
      return 'ar';
  }
}

export function getSavedUserLanguage(userId: string): SupportedLang | null {
  const row = db
    .prepare('SELECT language FROM user_preferences WHERE user_id = ?')
    .get(userId) as { language: string } | undefined;
  return row?.language ? normalizeDbLang(row.language) : null;
}

export function getUserLanguage(userId: string): SupportedLang {
  return getSavedUserLanguage(userId) ?? 'ar';
}

export function setUserLanguage(userId: string, language: string): SupportedLang {
  const valid = normalizeDbLang(language);
  db.prepare(`
    INSERT INTO user_preferences (user_id, language, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET language = excluded.language, updated_at = excluded.updated_at
  `).run(userId, valid, Date.now());
  return valid;
}

export function saveDbSession(session: DbSession): void {
  db.prepare(`
    INSERT INTO sessions (
      session_id, user_id, username, global_name, avatar,
      access_token, refresh_token, token_expires_at, created_at, expires_at
    ) VALUES (
      @session_id, @user_id, @username, @global_name, @avatar,
      @access_token, @refresh_token, @token_expires_at, @created_at, @expires_at
    )
    ON CONFLICT(session_id) DO UPDATE SET
      access_token = excluded.access_token,
      refresh_token = excluded.refresh_token,
      token_expires_at = excluded.token_expires_at,
      expires_at = excluded.expires_at
  `).run(session);
}

export function getDbSession(sessionId: string | undefined): DbSession | null {
  if (!sessionId) return null;
  const row = db
    .prepare('SELECT * FROM sessions WHERE session_id = ?')
    .get(sessionId) as DbSession | undefined;
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE session_id = ?').run(sessionId);
    return null;
  }
  return row;
}

export function deleteDbSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  db.prepare('DELETE FROM sessions WHERE session_id = ?').run(sessionId);
}

export function getGuildSettings(guildId: string): GuildSettings {
  const existing = db
    .prepare('SELECT * FROM guild_settings WHERE guild_id = ?')
    .get(guildId) as GuildSettings | undefined;
  if (existing) return existing;
  const now = Date.now();
  const defaults: GuildSettings = {
    guild_id: guildId,
    prefix: '!',
    language: 'ar',
    bot_nickname: 'SABROBOT',
    activity_type: 'WATCHING',
    activity_text: 'سيرفركم | SABROBOT',
    mod_log_channel_id: '',
    embed_color: '#C9A227',
    updated_at: now,
  };
  db.prepare(`
    INSERT INTO guild_settings (
      guild_id, prefix, language, bot_nickname, activity_type,
      activity_text, mod_log_channel_id, embed_color, updated_at
    ) VALUES (
      @guild_id, @prefix, @language, @bot_nickname, @activity_type,
      @activity_text, @mod_log_channel_id, @embed_color, @updated_at
    )
  `).run(defaults);
  return defaults;
}

export function upsertGuildSettings(guildId: string, data: Partial<GuildSettings>): GuildSettings {
  const current = getGuildSettings(guildId);
  const next: GuildSettings = {
    ...current,
    prefix: typeof data.prefix === 'string' && data.prefix.trim() ? data.prefix.trim().slice(0, 5) : current.prefix,
    language:
      typeof data.language === 'string' && ['ar', 'fr', 'zh', 'pt-BR', 'vi', 'en'].includes(data.language)
        ? data.language
        : current.language,
    bot_nickname: typeof data.bot_nickname === 'string' ? data.bot_nickname.trim().slice(0, 32) : current.bot_nickname,
    activity_type: typeof data.activity_type === 'string' ? data.activity_type : current.activity_type,
    activity_text: typeof data.activity_text === 'string' ? data.activity_text.slice(0, 120) : current.activity_text,
    mod_log_channel_id: typeof data.mod_log_channel_id === 'string' ? data.mod_log_channel_id : current.mod_log_channel_id,
    embed_color: typeof data.embed_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(data.embed_color) ? data.embed_color : current.embed_color,
    updated_at: Date.now(),
  };
  db.prepare(`
    UPDATE guild_settings SET
      prefix = @prefix,
      language = @language,
      bot_nickname = @bot_nickname,
      activity_type = @activity_type,
      activity_text = @activity_text,
      mod_log_channel_id = @mod_log_channel_id,
      embed_color = @embed_color,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);
  return next;
}

export function getWelcomeConfig(guildId: string): WelcomeConfig {
  const existing = db
    .prepare('SELECT * FROM welcome_configs WHERE guild_id = ?')
    .get(guildId) as WelcomeConfig | undefined;
  if (existing) {
    return {
      ...existing,
      card_config_json: existing.card_config_json || '',
    };
  }
  const defaults: WelcomeConfig = {
    guild_id: guildId,
    welcome_enabled: 0,
    welcome_channel_id: '',
    welcome_message: 'أهلاً بك {user} في سيرفر {server}! أنت العضو رقم {memberCount}.',
    welcome_embed_enabled: 0,
    welcome_embed_title: 'عضو جديد في السيرفر',
    welcome_embed_image: '',
    leave_enabled: 0,
    leave_channel_id: '',
    leave_message: 'غادرنا {username}. نتمنى لك التوفيق!',
    auto_role_id: '',
    dm_welcome_enabled: 0,
    dm_welcome_message: 'مرحباً بك في {server}!',
    card_config_json: '',
    updated_at: Date.now(),
  };
  db.prepare(`
    INSERT INTO welcome_configs (
      guild_id, welcome_enabled, welcome_channel_id, welcome_message,
      welcome_embed_enabled, welcome_embed_title, welcome_embed_image,
      leave_enabled, leave_channel_id, leave_message,
      auto_role_id, dm_welcome_enabled, dm_welcome_message, card_config_json, updated_at
    ) VALUES (
      @guild_id, @welcome_enabled, @welcome_channel_id, @welcome_message,
      @welcome_embed_enabled, @welcome_embed_title, @welcome_embed_image,
      @leave_enabled, @leave_channel_id, @leave_message,
      @auto_role_id, @dm_welcome_enabled, @dm_welcome_message, @card_config_json, @updated_at
    )
  `).run(defaults);
  return defaults;
}

export function upsertWelcomeConfig(guildId: string, data: Partial<WelcomeConfig>): WelcomeConfig {
  const current = getWelcomeConfig(guildId);
  const next: WelcomeConfig = {
    ...current,
    welcome_enabled: data.welcome_enabled !== undefined ? (data.welcome_enabled ? 1 : 0) : current.welcome_enabled,
    welcome_channel_id: typeof data.welcome_channel_id === 'string' ? data.welcome_channel_id : current.welcome_channel_id,
    welcome_message: typeof data.welcome_message === 'string' ? data.welcome_message.slice(0, 1500) : current.welcome_message,
    welcome_embed_enabled: data.welcome_embed_enabled !== undefined ? (data.welcome_embed_enabled ? 1 : 0) : current.welcome_embed_enabled,
    welcome_embed_title: typeof data.welcome_embed_title === 'string' ? data.welcome_embed_title.slice(0, 200) : current.welcome_embed_title,
    welcome_embed_image:
      typeof data.welcome_embed_image === 'string'
        ? (data.welcome_embed_image.trim() ? sanitizeExternalHttpUrl(data.welcome_embed_image, 500) : '')
        : current.welcome_embed_image,
    leave_enabled: data.leave_enabled !== undefined ? (data.leave_enabled ? 1 : 0) : current.leave_enabled,
    leave_channel_id: typeof data.leave_channel_id === 'string' ? data.leave_channel_id : current.leave_channel_id,
    leave_message: typeof data.leave_message === 'string' ? data.leave_message.slice(0, 1500) : current.leave_message,
    auto_role_id: typeof data.auto_role_id === 'string' ? data.auto_role_id : current.auto_role_id,
    dm_welcome_enabled: data.dm_welcome_enabled !== undefined ? (data.dm_welcome_enabled ? 1 : 0) : current.dm_welcome_enabled,
    dm_welcome_message: typeof data.dm_welcome_message === 'string' ? data.dm_welcome_message.slice(0, 1500) : current.dm_welcome_message,
    card_config_json: typeof data.card_config_json === 'string' ? data.card_config_json.slice(0, 520_000) : current.card_config_json,
    updated_at: Date.now(),
  };
  db.prepare(`
    UPDATE welcome_configs SET
      welcome_enabled = @welcome_enabled,
      welcome_channel_id = @welcome_channel_id,
      welcome_message = @welcome_message,
      welcome_embed_enabled = @welcome_embed_enabled,
      welcome_embed_title = @welcome_embed_title,
      welcome_embed_image = @welcome_embed_image,
      leave_enabled = @leave_enabled,
      leave_channel_id = @leave_channel_id,
      leave_message = @leave_message,
      auto_role_id = @auto_role_id,
      dm_welcome_enabled = @dm_welcome_enabled,
      dm_welcome_message = @dm_welcome_message,
      card_config_json = @card_config_json,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);
  return next;
}

export function getTicketConfig(guildId: string): TicketConfig {
  const existing = db
    .prepare('SELECT * FROM ticket_configs WHERE guild_id = ?')
    .get(guildId) as TicketConfig | undefined;
  if (existing) {
    return {
      ...existing,
      panel_color: existing.panel_color || '#C9A227',
      panel_image_url: existing.panel_image_url || '',
      button_style: existing.button_style || 'success',
      extra_buttons_json: existing.extra_buttons_json || '[]',
      support_can_close: existing.support_can_close ?? 1,
      support_can_claim: existing.support_can_claim ?? 1,
      user_can_close: existing.user_can_close ?? 1,
    };
  }
  const defaults: TicketConfig = {
    guild_id: guildId,
    enabled: 0,
    category_id: '',
    support_role_id: '',
    log_channel_id: '',
    panel_channel_id: '',
    panel_message_id: '',
    panel_title: 'مركز الدعم الفني — SABROBOT',
    panel_description: 'اضغط على الزر أدناه لفتح تذكرة دعم فني خاصة وسيقوم فريق الإدارة بالرد عليك في أقرب وقت.',
    panel_color: '#C9A227',
    panel_image_url: '',
    button_label: 'فتح تذكرة جديدة',
    button_style: 'success',
    extra_buttons_json: '[]',
    max_open_per_user: 1,
    welcome_ticket_message: 'مرحباً {user}، تم استلام طلبك. يرجى شرح استفسارك بوضوح.',
    support_can_close: 1,
    support_can_claim: 1,
    user_can_close: 1,
    updated_at: Date.now(),
  };
  db.prepare(`
    INSERT INTO ticket_configs (
      guild_id, enabled, category_id, support_role_id, log_channel_id,
      panel_channel_id, panel_message_id, panel_title, panel_description,
      panel_color, panel_image_url, button_label, button_style, extra_buttons_json,
      max_open_per_user, welcome_ticket_message, support_can_close, support_can_claim, user_can_close, updated_at
    ) VALUES (
      @guild_id, @enabled, @category_id, @support_role_id, @log_channel_id,
      @panel_channel_id, @panel_message_id, @panel_title, @panel_description,
      @panel_color, @panel_image_url, @button_label, @button_style, @extra_buttons_json,
      @max_open_per_user, @welcome_ticket_message, @support_can_close, @support_can_claim, @user_can_close, @updated_at
    )
  `).run(defaults);
  return defaults;
}

export function upsertTicketConfig(guildId: string, data: Partial<TicketConfig>): TicketConfig {
  const current = getTicketConfig(guildId);
  const validBtnStyle = (s: unknown) =>
    s === 'primary' || s === 'secondary' || s === 'success' || s === 'danger' ? s : current.button_style;
  const next: TicketConfig = {
    ...current,
    enabled: data.enabled !== undefined ? (data.enabled ? 1 : 0) : current.enabled,
    category_id: typeof data.category_id === 'string' ? data.category_id : current.category_id,
    support_role_id: typeof data.support_role_id === 'string' ? data.support_role_id : current.support_role_id,
    log_channel_id: typeof data.log_channel_id === 'string' ? data.log_channel_id : current.log_channel_id,
    panel_channel_id: typeof data.panel_channel_id === 'string' ? data.panel_channel_id : current.panel_channel_id,
    panel_message_id: typeof data.panel_message_id === 'string' ? data.panel_message_id : current.panel_message_id,
    panel_title: typeof data.panel_title === 'string' ? data.panel_title.slice(0, 200) : current.panel_title,
    panel_description: typeof data.panel_description === 'string' ? data.panel_description.slice(0, 1500) : current.panel_description,
    panel_color:
      typeof data.panel_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(data.panel_color.trim())
        ? data.panel_color.trim().toUpperCase()
        : current.panel_color,
    panel_image_url:
      typeof data.panel_image_url === 'string'
        ? (data.panel_image_url.trim() ? sanitizeExternalHttpUrl(data.panel_image_url, 500) : '')
        : current.panel_image_url,
    button_label: typeof data.button_label === 'string' && data.button_label.trim() ? data.button_label.trim().slice(0, 60) : current.button_label,
    button_style: validBtnStyle(data.button_style),
    extra_buttons_json:
      typeof data.extra_buttons_json === 'string' ? data.extra_buttons_json.slice(0, 4000) : current.extra_buttons_json,
    max_open_per_user: typeof data.max_open_per_user === 'number' ? Math.max(1, Math.min(10, Math.round(data.max_open_per_user))) : current.max_open_per_user,
    welcome_ticket_message: typeof data.welcome_ticket_message === 'string' ? data.welcome_ticket_message.slice(0, 1500) : current.welcome_ticket_message,
    support_can_close: data.support_can_close !== undefined ? (data.support_can_close ? 1 : 0) : current.support_can_close,
    support_can_claim: data.support_can_claim !== undefined ? (data.support_can_claim ? 1 : 0) : current.support_can_claim,
    user_can_close: data.user_can_close !== undefined ? (data.user_can_close ? 1 : 0) : current.user_can_close,
    updated_at: Date.now(),
  };
  db.prepare(`
    UPDATE ticket_configs SET
      enabled = @enabled,
      category_id = @category_id,
      support_role_id = @support_role_id,
      log_channel_id = @log_channel_id,
      panel_channel_id = @panel_channel_id,
      panel_message_id = @panel_message_id,
      panel_title = @panel_title,
      panel_description = @panel_description,
      panel_color = @panel_color,
      panel_image_url = @panel_image_url,
      button_label = @button_label,
      button_style = @button_style,
      extra_buttons_json = @extra_buttons_json,
      max_open_per_user = @max_open_per_user,
      welcome_ticket_message = @welcome_ticket_message,
      support_can_close = @support_can_close,
      support_can_claim = @support_can_claim,
      user_can_close = @user_can_close,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);
  return next;
}

export function listTickets(guildId: string, status?: string): TicketRecord[] {
  if (status && (status === 'open' || status === 'closed')) {
    return db
      .prepare('SELECT * FROM tickets WHERE guild_id = ? AND status = ? ORDER BY created_at DESC LIMIT 100')
      .all(guildId, status) as TicketRecord[];
  }
  return db
    .prepare('SELECT * FROM tickets WHERE guild_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(guildId) as TicketRecord[];
}

export function countOpenTicketsForUser(guildId: string, userId: string): number {
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM tickets WHERE guild_id = ? AND user_id = ? AND status = 'open'")
    .get(guildId, userId) as { cnt: number };
  return row.cnt;
}

export function createTicketRecord(ticket: Omit<TicketRecord, 'id'>): TicketRecord {
  const info = db.prepare(`
    INSERT INTO tickets (
      guild_id, channel_id, user_id, username, subject, status, claimed_by, created_at, closed_at, transcript
    ) VALUES (
      @guild_id, @channel_id, @user_id, @username, @subject, @status, @claimed_by, @created_at, @closed_at, @transcript
    )
  `).run(ticket);
  return db.prepare('SELECT * FROM tickets WHERE id = ?').get(info.lastInsertRowid) as TicketRecord;
}

export function getTicketById(id: number): TicketRecord | null {
  return (db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as TicketRecord | undefined) || null;
}

export function getTicketByChannelId(channelId: string): TicketRecord | null {
  return (db.prepare("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'").get(channelId) as TicketRecord | undefined) || null;
}

export function claimTicketRecord(id: number, claimedBy: string): TicketRecord | null {
  db.prepare('UPDATE tickets SET claimed_by = ? WHERE id = ?').run(claimedBy.slice(0, 80), id);
  return getTicketById(id);
}

export function closeTicketRecord(id: number, transcript?: string): TicketRecord | null {
  db.prepare(`
    UPDATE tickets SET status = 'closed', closed_at = ?, transcript = COALESCE(?, transcript)
    WHERE id = ?
  `).run(Date.now(), transcript || null, id);
  return getTicketById(id);
}

export function getProtectionConfig(guildId: string): ProtectionConfig {
  const existing = db
    .prepare('SELECT * FROM protection_configs WHERE guild_id = ?')
    .get(guildId) as ProtectionConfig | undefined;
  if (existing) {
    return {
      ...existing,
      anti_nuke_role_protection: existing.anti_nuke_role_protection ?? 1,
      notify_owner_dm: existing.notify_owner_dm ?? 1,
      auto_lockdown_on_nuke: existing.auto_lockdown_on_nuke ?? 0,
      emergency_locked: existing.emergency_locked ?? 0,
      emergency_locked_at: existing.emergency_locked_at ?? 0,
      emergency_locked_channels_json: existing.emergency_locked_channels_json || '[]',
      anti_hackers_enabled: existing.anti_hackers_enabled ?? 1,
      anti_hackers_restore_channels: existing.anti_hackers_restore_channels ?? 1,
      anti_hackers_punish_action: existing.anti_hackers_punish_action || 'strip_and_timeout',
    };
  }
  const defaults: ProtectionConfig = {
    guild_id: guildId,
    anti_raid_enabled: 0,
    raid_join_threshold: 10,
    raid_window_seconds: 30,
    anti_spam_enabled: 0,
    spam_max_messages: 5,
    spam_window_seconds: 5,
    anti_links_enabled: 0,
    allowed_domains: '',
    bad_words_enabled: 0,
    bad_words_list: '',
    anti_nuke_enabled: 0,
    anti_nuke_max_bans: 3,
    anti_nuke_max_deletes: 2,
    anti_nuke_role_protection: 1,
    notify_owner_dm: 1,
    auto_lockdown_on_nuke: 0,
    emergency_locked: 0,
    emergency_locked_at: 0,
    emergency_locked_channels_json: '[]',
    quarantine_role_id: '',
    whitelist_user_ids: '',
    anti_hackers_enabled: 1,
    anti_hackers_restore_channels: 1,
    anti_hackers_punish_action: 'strip_and_timeout',
    updated_at: Date.now(),
  };
  db.prepare(`
    INSERT INTO protection_configs (
      guild_id, anti_raid_enabled, raid_join_threshold, raid_window_seconds,
      anti_spam_enabled, spam_max_messages, spam_window_seconds,
      anti_links_enabled, allowed_domains, bad_words_enabled, bad_words_list,
      anti_nuke_enabled, anti_nuke_max_bans, anti_nuke_max_deletes,
      anti_nuke_role_protection, notify_owner_dm, auto_lockdown_on_nuke,
      emergency_locked, emergency_locked_at, emergency_locked_channels_json,
      quarantine_role_id, whitelist_user_ids,
      anti_hackers_enabled, anti_hackers_restore_channels, anti_hackers_punish_action,
      updated_at
    ) VALUES (
      @guild_id, @anti_raid_enabled, @raid_join_threshold, @raid_window_seconds,
      @anti_spam_enabled, @spam_max_messages, @spam_window_seconds,
      @anti_links_enabled, @allowed_domains, @bad_words_enabled, @bad_words_list,
      @anti_nuke_enabled, @anti_nuke_max_bans, @anti_nuke_max_deletes,
      @anti_nuke_role_protection, @notify_owner_dm, @auto_lockdown_on_nuke,
      @emergency_locked, @emergency_locked_at, @emergency_locked_channels_json,
      @quarantine_role_id, @whitelist_user_ids,
      @anti_hackers_enabled, @anti_hackers_restore_channels, @anti_hackers_punish_action,
      @updated_at
    )
  `).run(defaults);
  return defaults;
}

export function upsertProtectionConfig(guildId: string, data: Partial<ProtectionConfig>): ProtectionConfig {
  const current = getProtectionConfig(guildId);
  const clamp = (val: unknown, min: number, max: number, fallback: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, Math.round(val))) : fallback;

  const next: ProtectionConfig = {
    ...current,
    anti_raid_enabled: data.anti_raid_enabled !== undefined ? (data.anti_raid_enabled ? 1 : 0) : current.anti_raid_enabled,
    raid_join_threshold: clamp(data.raid_join_threshold, 2, 100, current.raid_join_threshold),
    raid_window_seconds: clamp(data.raid_window_seconds, 5, 300, current.raid_window_seconds),
    anti_spam_enabled: data.anti_spam_enabled !== undefined ? (data.anti_spam_enabled ? 1 : 0) : current.anti_spam_enabled,
    spam_max_messages: clamp(data.spam_max_messages, 2, 50, current.spam_max_messages),
    spam_window_seconds: clamp(data.spam_window_seconds, 2, 60, current.spam_window_seconds),
    anti_links_enabled: data.anti_links_enabled !== undefined ? (data.anti_links_enabled ? 1 : 0) : current.anti_links_enabled,
    allowed_domains: typeof data.allowed_domains === 'string' ? data.allowed_domains.slice(0, 1000) : current.allowed_domains,
    bad_words_enabled: data.bad_words_enabled !== undefined ? (data.bad_words_enabled ? 1 : 0) : current.bad_words_enabled,
    bad_words_list: typeof data.bad_words_list === 'string' ? data.bad_words_list.slice(0, 2000) : current.bad_words_list,
    anti_nuke_enabled: data.anti_nuke_enabled !== undefined ? (data.anti_nuke_enabled ? 1 : 0) : current.anti_nuke_enabled,
    anti_nuke_max_bans: clamp(data.anti_nuke_max_bans, 1, 50, current.anti_nuke_max_bans),
    anti_nuke_max_deletes: clamp(data.anti_nuke_max_deletes, 1, 50, current.anti_nuke_max_deletes),
    anti_nuke_role_protection:
      data.anti_nuke_role_protection !== undefined
        ? data.anti_nuke_role_protection
          ? 1
          : 0
        : current.anti_nuke_role_protection,
    notify_owner_dm:
      data.notify_owner_dm !== undefined ? (data.notify_owner_dm ? 1 : 0) : current.notify_owner_dm,
    auto_lockdown_on_nuke:
      data.auto_lockdown_on_nuke !== undefined
        ? data.auto_lockdown_on_nuke
          ? 1
          : 0
        : current.auto_lockdown_on_nuke,
    emergency_locked:
      data.emergency_locked !== undefined ? (data.emergency_locked ? 1 : 0) : current.emergency_locked,
    emergency_locked_at:
      typeof data.emergency_locked_at === 'number' ? data.emergency_locked_at : current.emergency_locked_at,
    emergency_locked_channels_json:
      typeof data.emergency_locked_channels_json === 'string'
        ? data.emergency_locked_channels_json.slice(0, 100_000)
        : current.emergency_locked_channels_json,
    quarantine_role_id: typeof data.quarantine_role_id === 'string' ? data.quarantine_role_id : current.quarantine_role_id,
    whitelist_user_ids: typeof data.whitelist_user_ids === 'string' ? data.whitelist_user_ids.slice(0, 1000) : current.whitelist_user_ids,
    anti_hackers_enabled:
      data.anti_hackers_enabled !== undefined ? (data.anti_hackers_enabled ? 1 : 0) : current.anti_hackers_enabled,
    anti_hackers_restore_channels:
      data.anti_hackers_restore_channels !== undefined ? (data.anti_hackers_restore_channels ? 1 : 0) : current.anti_hackers_restore_channels,
    anti_hackers_punish_action:
      typeof data.anti_hackers_punish_action === 'string' ? data.anti_hackers_punish_action : current.anti_hackers_punish_action,
    updated_at: Date.now(),
  };
  db.prepare(`
    UPDATE protection_configs SET
      anti_raid_enabled = @anti_raid_enabled,
      raid_join_threshold = @raid_join_threshold,
      raid_window_seconds = @raid_window_seconds,
      anti_spam_enabled = @anti_spam_enabled,
      spam_max_messages = @spam_max_messages,
      spam_window_seconds = @spam_window_seconds,
      anti_links_enabled = @anti_links_enabled,
      allowed_domains = @allowed_domains,
      bad_words_enabled = @bad_words_enabled,
      bad_words_list = @bad_words_list,
      anti_nuke_enabled = @anti_nuke_enabled,
      anti_nuke_max_bans = @anti_nuke_max_bans,
      anti_nuke_max_deletes = @anti_nuke_max_deletes,
      anti_nuke_role_protection = @anti_nuke_role_protection,
      notify_owner_dm = @notify_owner_dm,
      auto_lockdown_on_nuke = @auto_lockdown_on_nuke,
      emergency_locked = @emergency_locked,
      emergency_locked_at = @emergency_locked_at,
      emergency_locked_channels_json = @emergency_locked_channels_json,
      quarantine_role_id = @quarantine_role_id,
      whitelist_user_ids = @whitelist_user_ids,
      anti_hackers_enabled = @anti_hackers_enabled,
      anti_hackers_restore_channels = @anti_hackers_restore_channels,
      anti_hackers_punish_action = @anti_hackers_punish_action,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);
  return next;
}

export function getLogConfig(guildId: string): LogConfig {
  const existing = db
    .prepare('SELECT * FROM log_configs WHERE guild_id = ?')
    .get(guildId) as LogConfig | undefined;
  if (existing) return existing;
  const defaults: LogConfig = {
    guild_id: guildId,
    message_delete_channel_id: '',
    message_edit_channel_id: '',
    member_join_leave_channel_id: '',
    role_update_channel_id: '',
    channel_update_channel_id: '',
    moderation_channel_id: '',
    voice_activity_channel_id: '',
    updated_at: Date.now(),
  };
  db.prepare(`
    INSERT INTO log_configs (
      guild_id, message_delete_channel_id, message_edit_channel_id,
      member_join_leave_channel_id, role_update_channel_id,
      channel_update_channel_id, moderation_channel_id,
      voice_activity_channel_id, updated_at
    ) VALUES (
      @guild_id, @message_delete_channel_id, @message_edit_channel_id,
      @member_join_leave_channel_id, @role_update_channel_id,
      @channel_update_channel_id, @moderation_channel_id,
      @voice_activity_channel_id, @updated_at
    )
  `).run(defaults);
  return defaults;
}

export function upsertLogConfig(guildId: string, data: Partial<LogConfig>): LogConfig {
  const current = getLogConfig(guildId);
  const next: LogConfig = {
    ...current,
    message_delete_channel_id: typeof data.message_delete_channel_id === 'string' ? data.message_delete_channel_id : current.message_delete_channel_id,
    message_edit_channel_id: typeof data.message_edit_channel_id === 'string' ? data.message_edit_channel_id : current.message_edit_channel_id,
    member_join_leave_channel_id: typeof data.member_join_leave_channel_id === 'string' ? data.member_join_leave_channel_id : current.member_join_leave_channel_id,
    role_update_channel_id: typeof data.role_update_channel_id === 'string' ? data.role_update_channel_id : current.role_update_channel_id,
    channel_update_channel_id: typeof data.channel_update_channel_id === 'string' ? data.channel_update_channel_id : current.channel_update_channel_id,
    moderation_channel_id: typeof data.moderation_channel_id === 'string' ? data.moderation_channel_id : current.moderation_channel_id,
    voice_activity_channel_id: typeof data.voice_activity_channel_id === 'string' ? data.voice_activity_channel_id : current.voice_activity_channel_id,
    updated_at: Date.now(),
  };
  db.prepare(`
    UPDATE log_configs SET
      message_delete_channel_id = @message_delete_channel_id,
      message_edit_channel_id = @message_edit_channel_id,
      member_join_leave_channel_id = @member_join_leave_channel_id,
      role_update_channel_id = @role_update_channel_id,
      channel_update_channel_id = @channel_update_channel_id,
      moderation_channel_id = @moderation_channel_id,
      voice_activity_channel_id = @voice_activity_channel_id,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);
  return next;
}

export function getRoleAutomation(guildId: string): RoleAutomationConfig {
  const existing = db
    .prepare('SELECT * FROM role_automation WHERE guild_id = ?')
    .get(guildId) as RoleAutomationConfig | undefined;
  if (existing) return existing;
  const defaults: RoleAutomationConfig = {
    guild_id: guildId,
    auto_role_enabled: 0,
    auto_role_id: '',
    bot_auto_role_id: '',
    reaction_roles_json: '[]',
    self_assignable_role_ids: '[]',
    updated_at: Date.now(),
  };
  db.prepare(`
    INSERT INTO role_automation (
      guild_id, auto_role_enabled, auto_role_id, bot_auto_role_id,
      reaction_roles_json, self_assignable_role_ids, updated_at
    ) VALUES (
      @guild_id, @auto_role_enabled, @auto_role_id, @bot_auto_role_id,
      @reaction_roles_json, @self_assignable_role_ids, @updated_at
    )
  `).run(defaults);
  return defaults;
}

export function upsertRoleAutomation(guildId: string, data: Partial<RoleAutomationConfig>): RoleAutomationConfig {
  const current = getRoleAutomation(guildId);
  const next: RoleAutomationConfig = {
    ...current,
    auto_role_enabled: data.auto_role_enabled !== undefined ? (data.auto_role_enabled ? 1 : 0) : current.auto_role_enabled,
    auto_role_id: typeof data.auto_role_id === 'string' ? data.auto_role_id : current.auto_role_id,
    bot_auto_role_id: typeof data.bot_auto_role_id === 'string' ? data.bot_auto_role_id : current.bot_auto_role_id,
    reaction_roles_json: typeof data.reaction_roles_json === 'string' ? data.reaction_roles_json : current.reaction_roles_json,
    self_assignable_role_ids: typeof data.self_assignable_role_ids === 'string' ? data.self_assignable_role_ids : current.self_assignable_role_ids,
    updated_at: Date.now(),
  };
  db.prepare(`
    UPDATE role_automation SET
      auto_role_enabled = @auto_role_enabled,
      auto_role_id = @auto_role_id,
      bot_auto_role_id = @bot_auto_role_id,
      reaction_roles_json = @reaction_roles_json,
      self_assignable_role_ids = @self_assignable_role_ids,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);
  return next;
}

export function insertAnnouncement(record: Omit<AnnouncementRecord, 'id'>): AnnouncementRecord {
  const info = db.prepare(`
    INSERT INTO announcements (
      guild_id, channel_id, channel_name, message_id, title, content,
      use_embed, mention_type, sent_by_user_id, sent_by_username,
      status, error_message, created_at
    ) VALUES (
      @guild_id, @channel_id, @channel_name, @message_id, @title, @content,
      @use_embed, @mention_type, @sent_by_user_id, @sent_by_username,
      @status, @error_message, @created_at
    )
  `).run(record);
  return db.prepare('SELECT * FROM announcements WHERE id = ?').get(info.lastInsertRowid) as AnnouncementRecord;
}

export function listAnnouncements(guildId: string): AnnouncementRecord[] {
  return db
    .prepare('SELECT * FROM announcements WHERE guild_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(guildId) as AnnouncementRecord[];
}

export function addAuditLog(entry: Omit<AuditLogRecord, 'id' | 'created_at'>): AuditLogRecord {
  const created_at = Date.now();
  const info = db.prepare(`
    INSERT INTO audit_logs (
      guild_id, category, action, actor_id, actor_name,
      target_id, target_name, details, source, created_at
    ) VALUES (
      @guild_id, @category, @action, @actor_id, @actor_name,
      @target_id, @target_name, @details, @source, @created_at
    )
  `).run({ ...entry, created_at });
  return db.prepare('SELECT * FROM audit_logs WHERE id = ?').get(info.lastInsertRowid) as AuditLogRecord;
}

export function listAuditLogs(guildId: string, category?: string, search?: string): AuditLogRecord[] {
  let sql = 'SELECT * FROM audit_logs WHERE guild_id = ?';
  const params: unknown[] = [guildId];
  if (category && category !== 'all') {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (search && search.trim()) {
    sql += ' AND (action LIKE ? OR actor_name LIKE ? OR target_name LIKE ? OR details LIKE ?)';
    const pattern = `%${search.trim()}%`;
    params.push(pattern, pattern, pattern, pattern);
  }
  sql += ' ORDER BY created_at DESC LIMIT 150';
  return db.prepare(sql).all(...params) as AuditLogRecord[];
}

export function getGuildOverviewStats(guildId: string) {
  const openTickets = (
    db.prepare("SELECT COUNT(*) as cnt FROM tickets WHERE guild_id = ? AND status = 'open'").get(guildId) as { cnt: number }
  ).cnt;
  const closedTickets = (
    db.prepare("SELECT COUNT(*) as cnt FROM tickets WHERE guild_id = ? AND status = 'closed'").get(guildId) as { cnt: number }
  ).cnt;
  const announcementsSent = (
    db.prepare("SELECT COUNT(*) as cnt FROM announcements WHERE guild_id = ? AND status = 'sent'").get(guildId) as { cnt: number }
  ).cnt;
  const totalLogs = (
    db.prepare('SELECT COUNT(*) as cnt FROM audit_logs WHERE guild_id = ?').get(guildId) as { cnt: number }
  ).cnt;
  const recentLogs = listAuditLogs(guildId).slice(0, 8);
  const welcome = getWelcomeConfig(guildId);
  const ticket = getTicketConfig(guildId);
  const protection = getProtectionConfig(guildId);
  const settings = getGuildSettings(guildId);
  const roleAuto = getRoleAutomation(guildId);

  const activeModulesCount = [
    welcome.welcome_enabled === 1 || welcome.leave_enabled === 1,
    ticket.enabled === 1,
    protection.anti_raid_enabled === 1 ||
      protection.anti_spam_enabled === 1 ||
      protection.anti_links_enabled === 1 ||
      protection.bad_words_enabled === 1 ||
      protection.anti_nuke_enabled === 1,
    roleAuto.auto_role_enabled === 1,
  ].filter(Boolean).length;

  return {
    openTickets,
    closedTickets,
    announcementsSent,
    totalLogs,
    activeModulesCount,
    recentLogs,
    settings,
    welcome,
    ticket,
    protection,
  };
}
