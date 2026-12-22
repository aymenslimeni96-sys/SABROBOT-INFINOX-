export type DashboardPageId =
  | 'overview'
  | 'ai-control-center'
  | 'ai-server-manager'
  | 'ai-builder'
  | 'ai-assistant'
  | 'analytics'
  | 'store'
  | 'levels'
  | 'economy'
  | 'giveaways'
  | 'suggestions'
  | 'applications'
  | 'reviews'
  | 'events'
  | 'welcome'
  | 'tickets'
  | 'auto-replies'
  | 'custom-commands'
  | 'announcements'
  | 'protection'
  | 'moderation'
  | 'channels'
  | 'roles'
  | 'logs'
  | 'backups'
  | 'ai-autopilot'
  | 'owner-secret-zone';

export type DashboardLang = 'ar' | 'fr' | 'zh' | 'pt-BR' | 'vi' | 'en';

export interface SystemStatus {
  oauthConfigured: boolean;
  botConfigured: boolean;
  botOnline: boolean;
  botUsername: string | null;
  botId: string | null;
  botAvatar: string | null;
  botPing: number | null;
  botUptimeMs?: number | null;
  botError: string | null;
  aiConfigured?: boolean;
  callbackUrl: string;
  appCallbackUrl?: string;
  redirectOriginMismatch?: boolean;
  inviteBaseUrl: string | null;
}

export interface AuthUser {
  id: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
  language?: DashboardLang;
  isBotOwner?: boolean;
}

export interface ManageableGuild {
  id: string;
  name: string;
  iconUrl: string | null;
  owner: boolean;
  botPresent: boolean;
  inviteUrl: string | null;
}

export interface DiscordChannelItem {
  id: string;
  name: string;
  type: number;
  position: number;
  parent_id: string | null;
  topic?: string | null;
  rate_limit_per_user?: number;
  permission_overwrites?: Array<{
    id: string;
    type: number;
    allow?: string;
    deny?: string;
  }>;
}

export interface DiscordRoleItem {
  id: string;
  name: string;
  color: number;
  position: number;
  permissions: string;
  managed: boolean;
  hoist: boolean;
  mentionable: boolean;
}

export interface GuildSettingsData {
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

export interface WelcomeConfigData {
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
  card_config_json?: string;
  updated_at: number;
}

export interface TicketButtonOption {
  label: string;
  style: 'primary' | 'secondary' | 'success' | 'danger';
}

export interface TicketConfigData {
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
  button_style: 'primary' | 'secondary' | 'success' | 'danger' | string;
  extra_buttons_json: string;
  max_open_per_user: number;
  welcome_ticket_message: string;
  support_can_close: number;
  support_can_claim: number;
  user_can_close: number;
  updated_at: number;
}

export interface TicketItem {
  id: number;
  guild_id: string;
  channel_id: string | null;
  user_id: string;
  username: string;
  subject: string;
  status: 'open' | 'closed';
  claimed_by: string | null;
  created_at: number;
  closed_at: number | null;
  transcript: string | null;
}

export interface ProtectionConfigData {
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

export interface LogConfigData {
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

export interface RoleAutomationData {
  guild_id: string;
  auto_role_enabled: number;
  auto_role_id: string;
  bot_auto_role_id: string;
  reaction_roles_json: string;
  self_assignable_role_ids: string;
  updated_at: number;
}

export interface AnnouncementItem {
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

export interface ScheduledAnnouncementItem {
  id: number;
  guild_id: string;
  channel_id: string;
  channel_name: string;
  title: string | null;
  content: string;
  use_embed: number;
  mention_type: string;
  embed_color: string;
  scheduled_at: number;
  status: string;
  message_id: string | null;
  error_message: string | null;
  created_by_id: string;
  created_by_name: string;
  created_at: number;
}

export interface AuditLogItem {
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

export interface GuildOverviewResponse {
  guild: {
    id: string;
    name: string;
    iconUrl: string | null;
    memberCount: number | null;
    onlineCount: number | null;
    channelCount: number;
    textChannelCount: number;
    voiceChannelCount: number;
    roleCount: number;
  } | null;
  botInGuild: boolean;
  botFetchError: string | null;
  botRuntime: {
    configured: boolean;
    online: boolean;
    tag: string | null;
    ping: number | null;
    uptimeMs?: number | null;
    error: string | null;
  };
  stats: {
    openTickets: number;
    closedTickets: number;
    announcementsSent: number;
    totalLogs: number;
    activeModulesCount: number;
    recentLogs: AuditLogItem[];
    settings: GuildSettingsData;
    welcome: WelcomeConfigData;
    ticket: TicketConfigData;
    protection: ProtectionConfigData;
  };
}

// ==========================================
// New Systems Types
// ==========================================

export interface ServerBlueprint {
  serverSummary: string;
  roles: Array<{
    name: string;
    colorHex: string;
    hoist: boolean;
    mentionable: boolean;
    isAdmin?: boolean;
    isStaff?: boolean;
  }>;
  categories: Array<{
    name: string;
    isPrivateStaff?: boolean;
    channels: Array<{
      name: string;
      type: 'text' | 'voice';
      topic: string;
      roleTag?: 'rules' | 'welcome' | 'tickets' | 'general' | 'logs' | 'announcements';
    }>;
  }>;
  rulesText: string;
  welcomeMessage: string;
  ticketTitle: string;
  ticketDescription: string;
}

export interface AutoConfigRecommendation {
  welcomeMessage: string;
  leaveMessage: string;
  ticketTitle: string;
  ticketDescription: string;
  antiRaidEnabled: boolean;
  raidThreshold: number;
  antiSpamEnabled: boolean;
  spamMaxMessages: number;
  antiLinksEnabled: boolean;
  xpPerMessage: number;
  currencyName: string;
  dailyReward: number;
  summary: string;
}

export interface StoreCategoryItem {
  id: number;
  guild_id: string;
  name: string;
  description: string;
  sort_order: number;
  created_at: number;
}

export interface StoreProductItem {
  id: number;
  guild_id: string;
  category_id: number | null;
  name: string;
  description: string;
  image_url: string;
  price: number;
  currency: string;
  stock: number;
  role_reward_id: string;
  active: number;
  sales_count: number;
  created_at: number;
}

export interface StoreOrderItem {
  id: number;
  guild_id: string;
  product_id: number;
  product_name: string;
  buyer_user_id: string;
  buyer_username: string;
  quantity: number;
  total_price: number;
  currency: string;
  status: string;
  notes: string;
  created_at: number;
  updated_at: number;
}

export interface StoreAnalyticsData {
  totalProducts: number;
  activeProducts: number;
  totalOrders: number;
  completedOrders: number;
  pendingOrders: number;
  totalRevenue: number;
  lowStockCount: number;
}

export interface EconomyConfigData {
  guild_id: string;
  xp_enabled: number;
  xp_per_message: number;
  xp_cooldown_seconds: number;
  levelup_channel_id: string;
  levelup_message: string;
  currency_enabled: number;
  currency_name: string;
  currency_symbol: string;
  daily_reward: number;
  points_per_message: number;
  updated_at: number;
}

export interface MemberWalletItem {
  guild_id: string;
  user_id: string;
  username: string;
  xp: number;
  level: number;
  balance: number;
  messages_count: number;
  last_xp_at: number;
  last_daily_at: number;
}

export interface LevelRoleRewardItem {
  id: number;
  guild_id: string;
  level: number;
  role_id: string;
  role_name: string;
}

export interface EconomyShopItemData {
  id: number;
  guild_id: string;
  name: string;
  description: string;
  price: number;
  role_id: string;
  stock: number;
  created_at: number;
}

export interface GiveawayItem {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  prize: string;
  description: string;
  winners_count: number;
  ends_at: number;
  status: string;
  winner_ids_json: string;
  created_by: string;
  created_at: number;
  entries_count?: number;
}

export interface SuggestionConfigData {
  guild_id: string;
  enabled: number;
  channel_id: string;
  require_thread: number;
  updated_at: number;
}

export interface SuggestionItem {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  author_id: string;
  author_name: string;
  content: string;
  status: string;
  admin_note: string;
  upvotes: number;
  downvotes: number;
  created_at: number;
}

export interface ApplicationFormItem {
  id: number;
  guild_id: string;
  title: string;
  description: string;
  questions_json: string;
  review_channel_id: string;
  panel_channel_id: string;
  panel_message_id: string | null;
  reward_role_id: string;
  active: number;
  created_at: number;
}

export interface ApplicationSubmissionItem {
  id: number;
  guild_id: string;
  form_id: number;
  form_title: string;
  applicant_id: string;
  applicant_name: string;
  answers_json: string;
  status: string;
  reviewed_by: string | null;
  created_at: number;
}

export interface ReviewConfigData {
  guild_id: string;
  enabled: number;
  channel_id: string;
  updated_at: number;
}

export interface ReviewItem {
  id: number;
  guild_id: string;
  author_id: string;
  author_name: string;
  rating: number;
  comment: string;
  target_label: string;
  discord_message_id: string | null;
  created_at: number;
}

export interface AutoReplyItem {
  id: number;
  guild_id: string;
  trigger_text: string;
  match_type: string;
  response_text: string;
  use_embed: number;
  enabled: number;
  uses_count: number;
  created_at: number;
}

export interface CustomCommandItem {
  id: number;
  guild_id: string;
  command_name: string;
  description: string;
  response_text: string;
  use_embed: number;
  required_role_id: string;
  enabled: number;
  uses_count: number;
  created_at: number;
}

export interface DiscordMemberItem {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isBot: boolean;
  roles: string[];
  joinedAt: string;
  timedOutUntil: string | null;
}

export interface WarningItem {
  id: number;
  guild_id: string;
  user_id: string;
  username: string;
  moderator_id: string;
  moderator_name: string;
  reason: string;
  action_taken: string;
  created_at: number;
}

export interface ServerEventItem {
  id: number;
  guild_id: string;
  title: string;
  description: string;
  channel_id: string;
  mention_role_id: string;
  event_at: number;
  remind_before_minutes: number;
  reminder_sent: number;
  discord_event_id: string | null;
  status: string;
  created_by: string;
  created_at: number;
}

export interface ActivityDailyItem {
  guild_id: string;
  day_key: string;
  messages_count: number;
  joins_count: number;
  commands_count: number;
  xp_earned: number;
}

export interface ServerBackupItem {
  id: number;
  guild_id: string;
  name: string;
  backup_type?: 'manual' | 'auto' | string;
  created_by: string;
  snapshot_json: string;
  categories_count?: number;
  channels_count: number;
  roles_count: number;
  created_at: number;
}

export interface BackupScheduleData {
  guild_id: string;
  enabled: number;
  interval_hours: number;
  max_keep: number;
  last_backup_at: number;
  next_backup_at: number;
}

export interface RestorePreviewData {
  backupId: number;
  backupName: string;
  createdAt: number;
  botAvailable: boolean;
  rolesToCreate: Array<{ name: string; color: number; permissions: string }>;
  rolesMatchedExisting: Array<{ name: string; liveId: string }>;
  categoriesToCreate: Array<{ name: string; position: number }>;
  categoriesMatchedExisting: Array<{ name: string; liveId: string }>;
  channelsToCreate: Array<{ name: string; type: number; categoryName: string | null; overwritesCount: number }>;
  channelsMatchedExisting: Array<{ name: string; type: number; liveId: string }>;
  overwritesCount: number;
  guildSettingsToApply: Array<{ key: string; value: string }>;
  apiLimitations: string[];
}

export interface RestoreStepLog {
  phase: 'config' | 'roles' | 'categories' | 'channels' | 'permissions' | 'guild_settings';
  target: string;
  action: 'created' | 'updated' | 'skipped' | 'failed';
  detail: string;
}

export interface RestoreExecuteResult {
  ok: boolean;
  logs: RestoreStepLog[];
  summary: {
    rolesCreated: number;
    rolesUpdated: number;
    categoriesCreated: number;
    channelsCreated: number;
    permissionsUpdated: number;
    failedCount: number;
  };
}

export interface BackupRestoreLogData {
  id: number;
  guild_id: string;
  backup_id: number;
  backup_name: string;
  actor_id: string;
  actor_name: string;
  safe_mode: number;
  summary_json: string;
  status: string;
  created_at: number;
}

export interface SecurityIncidentData {
  id: number;
  guild_id: string;
  severity: 'critical' | 'high' | 'medium' | string;
  event_type: string;
  actor_id: string | null;
  actor_name: string;
  target_id: string | null;
  target_name: string;
  details: string;
  action_taken: string;
  resolved: number;
  resolved_by: string | null;
  created_at: number;
}

export interface OwnerSecretStatusData {
  ownerVerified: boolean;
  ownerIdConfigured: boolean;
  secretKeyConfigured: boolean;
  botConfigured: boolean;
  unlocked: boolean;
  expiresAt: number | null;
}

export interface OwnerSecretPreflightData {
  guildId: string;
  guildName: string;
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
  protectedRoles: Array<{ id: string; name: string; reason: string }>;
  ready: boolean;
  blockers: string[];
}

export interface ServerResetLogItem {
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

export interface ServerResetExecuteResponse {
  ok: boolean;
  result: {
    log: ServerResetLogItem;
    channelsDeleted: number;
    channelsFailed: number;
    rolesDeleted: number;
    rolesSkippedProtected: number;
    rolesFailed: number;
    failedChannelDetails: Array<{ id: string; name: string; reason: string }>;
    failedRoleDetails: Array<{ id: string; name: string; reason: string }>;
  };
  preflight: OwnerSecretPreflightData;
  logs: ServerResetLogItem[];
}

export interface DiagnosticsSummary {
  botStatus: {
    configured: boolean;
    online: boolean;
    tag: string | null;
    id: string | null;
    avatar: string | null;
    guildCount: number;
    ping: number | null;
    uptimeMs: number | null;
    error: string | null;
  };
  commands: Array<{
    name: string;
    description: string;
    category: 'general' | 'economy' | 'community' | 'moderation' | 'protection';
    totalRuns: number;
    successRuns: number;
    failedRuns: number;
    lastExecutedAt: number | null;
    lastError: string | null;
    avgDurationMs: number;
    status: 'healthy' | 'failing' | 'untested';
    lastTestedAt: number | null;
  }>;
  modules: Array<{
    id: string;
    nameAr: string;
    nameEn: string;
    category: 'core' | 'security' | 'community' | 'economy';
    enabled: boolean;
    status: 'active' | 'disabled' | 'warning';
    detailsAr: string;
    detailsEn: string;
  }>;
  dbHealth: {
    status: 'healthy' | 'degraded' | 'error';
    pingMs: number;
    integrityOk: boolean;
    fileSizeBytes: number;
    fileSizeFormatted: string;
    tablesCount: number;
    recordsSummary: Record<string, number>;
    error?: string;
  };
  resources: {
    memory: {
      heapUsedMb: number;
      heapTotalMb: number;
      rssMb: number;
      externalMb: number;
      percentHeapUsed: number;
    };
    os: {
      freeMemMb: number;
      totalMemMb: number;
      usedMemMb: number;
      percentMemUsed: number;
      cpus: number;
      cpuModel: string;
      loadAvg: number[];
      uptimeSec: number;
      platform: string;
      nodeVersion: string;
    };
  };
  audit: {
    listeners: Array<{ event: string; registered: boolean; count: number; status: 'ok' | 'missing' }>;
    intents: Array<{ name: string; enabled: boolean; required: boolean; descriptionAr: string; descriptionEn: string }>;
    commandSync: {
      definedInCode: number;
      registeredInDiscord: number | null;
      inSync: boolean;
    };
  };
  alerts: Array<{
    id: string;
    level: 'critical' | 'warning' | 'info';
    titleAr: string;
    titleEn: string;
    messageAr: string;
    messageEn: string;
    timestamp: number;
    source: string;
  }>;
  timestamp: number;
}

export interface DiagnosticsLogItem {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error' | 'command' | 'security' | 'gateway';
  source: string;
  message: string;
  details?: string;
  guildId?: string;
}

export interface FullHealthCheckResult {
  overallScore: number;
  status: 'healthy' | 'degraded' | 'critical';
  timestamp: number;
  checks: Record<string, { ok: boolean; score: number; messageAr: string; messageEn: string; durationMs: number }>;
  alerts: Array<{
    id: string;
    level: 'critical' | 'warning' | 'info';
    titleAr: string;
    titleEn: string;
    messageAr: string;
    messageEn: string;
    timestamp: number;
    source: string;
  }>;
}

export interface AiDiagnosisData {
  rootCauseAr: string;
  rootCauseEn: string;
  severity: 'critical' | 'warning' | 'info';
  fixStepsAr: string[];
  fixStepsEn: string[];
  preventionAr: string;
  preventionEn: string;
  technicalSummary: string;
}

export interface ServerManagerActionItem {
  type: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  targetId?: string;
  targetName?: string;
  requiresConfirmation: boolean;
  params: Record<string, unknown>;
}

export interface ServerManagerPlanData {
  planId: string;
  prompt: string;
  summaryAr: string;
  summaryEn: string;
  explanationAr: string;
  explanationEn: string;
  requiresConfirmation: boolean;
  affectedCount: {
    channels: number;
    roles: number;
    members: number;
  };
  actions: ServerManagerActionItem[];
}

export interface ActionExecutionResult {
  actionTitleAr: string;
  actionTitleEn: string;
  targetName?: string;
  success: boolean;
  error?: string;
  details?: string;
}

export interface AutopilotConfigData {
  guild_id: string;
  enabled: number;
  mode: 'assist' | 'balanced' | 'strict';
  anti_raid_auto: number;
  anti_spam_auto: number;
  anti_nuke_auto: number;
  auto_slowmode_enabled: number;
  auto_slowmode_seconds: number;
  alert_channel_id: string;
  notify_owner_dm: number;
  report_frequency: 'daily' | 'weekly' | 'both' | 'off';
  last_ingested_incident_id: number;
  updated_at: number;
}

export interface AutopilotRuleItem {
  id: number;
  guild_id: string;
  name: string;
  rule_type: 'raid_spike' | 'spam_burst' | 'nuke_deletes' | 'ban_surge' | 'role_tamper' | 'bot_offline' | 'high_ping';
  threshold: number;
  window_seconds: number;
  action_type: 'alert_only' | 'enable_slowmode' | 'recommend_lockdown' | 'dm_owner';
  requires_confirmation: number;
  enabled: number;
  last_triggered_at: number | null;
  trigger_count: number;
  created_at: number;
  updated_at: number;
}

export interface AutopilotEventItem {
  id: number;
  guild_id: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  category: 'raid' | 'spam' | 'nuke' | 'moderation' | 'member' | 'bot_health' | 'action' | 'rule';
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

export interface AutopilotProposalItem {
  id: number;
  guild_id: string;
  event_id: number | null;
  title: string;
  description: string;
  action_type: 'enable_slowmode' | 'disable_slowmode' | 'lock_channel' | 'unlock_channel' | 'emergency_lockdown' | 'emergency_unlock';
  target_channel_id: string | null;
  target_channel_name: string | null;
  params_json: string;
  risk_level: 'safe' | 'sensitive' | 'critical';
  requires_confirmation: number;
  status: 'pending' | 'executed' | 'failed' | 'rejected';
  result_message: string | null;
  requested_by: string;
  executed_by: string | null;
  created_at: number;
  executed_at: number | null;
}

export interface AutopilotReportItem {
  id: number;
  guild_id: string;
  period: 'daily' | 'weekly';
  window_start: number;
  window_end: number;
  summary_json: string;
  ai_summary_text: string | null;
  created_at: number;
}

export interface AutopilotOverviewData {
  config: AutopilotConfigData;
  botStatus: {
    configured: boolean;
    online: boolean;
    tag: string | null;
    id: string | null;
    avatar: string | null;
    guildCount: number;
    ping: number | null;
    uptimeMs: number | null;
    error: string | null;
  };
  aiConfigured: boolean;
  emergencyLocked: boolean;
  stats: {
    totalEvents: number;
    openEvents: number;
    critical24h: number;
    pendingProposals: number;
    activeRules: number;
    totalRules: number;
    reportsCount: number;
  };
  rules: AutopilotRuleItem[];
  events: AutopilotEventItem[];
  proposals: AutopilotProposalItem[];
  reports: AutopilotReportItem[];
  protection: {
    anti_raid_enabled: boolean;
    anti_spam_enabled: boolean;
    anti_links_enabled: boolean;
    anti_nuke_enabled: boolean;
    notify_owner_dm: boolean;
    emergency_locked: boolean;
  };
  timestamp: number;
}

export interface AutopilotScanResult {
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
}

export interface AutopilotAiAnalysisData {
  threatLevel: 'low' | 'medium' | 'high' | 'critical';
  summaryAr: string;
  summaryEn: string;
  rootCauseAr: string;
  rootCauseEn: string;
  recommendedActions: Array<{
    title: string;
    description: string;
    actionType: string;
    riskLevel: string;
  }>;
}

export interface AntiNukePolicyData {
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
  punish_action: 'strip_roles' | 'strip_and_timeout' | 'kick' | 'ban' | 'alert_only';
  timeout_minutes: number;
  spam_max_messages: number;
  spam_window_seconds: number;
  spam_link_burst_max: number;
  spam_punish_action: 'delete' | 'delete_and_timeout' | 'strip_and_timeout';
  trusted_user_ids: string;
  trusted_bot_ids: string;
  trusted_hard_cap_multiplier: number;
  auto_lockdown_on_nuke: number;
  notify_owner_dm: number;
  updated_at: number;
}

export interface AntiNukeEventItem {
  id: number;
  guild_id: string;
  event_type:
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
  severity: 'critical' | 'high' | 'medium' | 'low';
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


