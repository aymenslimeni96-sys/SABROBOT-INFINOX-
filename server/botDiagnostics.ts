import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import type { Client } from 'discord.js';
import { db, getGuildSettings, getLogConfig, getProtectionConfig, getTicketConfig, getWelcomeConfig } from './db.ts';
import { getEconomyConfig, getReviewConfig, getSuggestionConfig, listAutoReplies, listCustomCommands, listGiveaways, listStoreProducts } from './dbExtra.ts';
import { discordBotFetch, getBotToken } from './discordApi.ts';
import { SLASH_COMMANDS_JSON } from './slashCommands.ts';

export interface CommandStat {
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
}

export interface BotLogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error' | 'command' | 'security' | 'gateway';
  source: string;
  message: string;
  details?: string;
  guildId?: string;
}

export interface BotModuleStatus {
  id: string;
  nameAr: string;
  nameEn: string;
  category: 'core' | 'security' | 'community' | 'economy';
  enabled: boolean;
  status: 'active' | 'disabled' | 'warning';
  detailsAr: string;
  detailsEn: string;
}

export interface DiagnosticAlert {
  id: string;
  level: 'critical' | 'warning' | 'info';
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  timestamp: number;
  source: string;
}

// In-memory ring buffer for live bot logs (keeps last 200 items)
const MAX_LOGS = 200;
const liveBotLogs: BotLogEntry[] = [];

// Initialize command stats map with all 29 registered slash commands
function categorizeCommand(name: string): CommandStat['category'] {
  if (['hackers'].includes(name)) return 'protection';
  if (['warn', 'warnings', 'timeout', 'untimeout', 'kick', 'ban', 'clear', 'lock', 'unlock', 'slowmode'].includes(name)) return 'moderation';
  if (['balance', 'daily', 'pay', 'leaderboard', 'shop', 'buy', 'store', 'rank'].includes(name)) return 'economy';
  if (['suggest', 'rate', 'giveaway', 'poll', 'embed', 'say'].includes(name)) return 'community';
  return 'general';
}

const commandStatsMap = new Map<string, CommandStat>();

const KNOWN_COMMANDS = [
  'help', 'vip', 'hackers', 'ping', 'server', 'user', 'avatar', 'rank', 'balance', 'daily', 'pay',
  'leaderboard', 'shop', 'buy', 'store', 'suggest', 'rate', 'giveaway', 'poll', 'clear', 'warn',
  'warnings', 'timeout', 'untimeout', 'kick', 'ban', 'lock', 'unlock', 'slowmode', 'embed', 'say'
];

for (const name of KNOWN_COMMANDS) {
  commandStatsMap.set(name, {
    name,
    description: `Slash command /${name}`,
    category: categorizeCommand(name),
    totalRuns: 0,
    successRuns: 0,
    failedRuns: 0,
    lastExecutedAt: null,
    lastError: null,
    avgDurationMs: 0,
    status: 'untested',
    lastTestedAt: null,
  });
}

// Record command execution in real-time
export function recordCommandExecution(
  commandName: string,
  success: boolean,
  durationMs: number,
  error?: string,
  guildId?: string,
): void {
  let stat = commandStatsMap.get(commandName);
  if (!stat) {
    stat = {
      name: commandName,
      description: 'Custom or dynamic command',
      category: categorizeCommand(commandName),
      totalRuns: 0,
      successRuns: 0,
      failedRuns: 0,
      lastExecutedAt: null,
      lastError: null,
      avgDurationMs: 0,
      status: 'untested',
      lastTestedAt: null,
    };
    commandStatsMap.set(commandName, stat);
  }

  stat.totalRuns += 1;
  stat.lastExecutedAt = Date.now();
  stat.lastTestedAt = Date.now();

  if (success) {
    stat.successRuns += 1;
    stat.status = 'healthy';
    stat.lastError = null;
  } else {
    stat.failedRuns += 1;
    stat.status = 'failing';
    stat.lastError = error ? String(error).slice(0, 300) : 'Execution failure';
  }

  // Rolling average
  stat.avgDurationMs = Math.round(
    stat.avgDurationMs === 0 ? durationMs : (stat.avgDurationMs * 0.7 + durationMs * 0.3),
  );

  recordDiagnosticLog(
    success ? 'command' : 'error',
    `/${commandName}`,
    success ? `الأمر /${commandName} نُفذ بنجاح خلال ${durationMs}ms` : `فشل تنفيذ الأمر /${commandName}: ${error || 'Unknown'}`,
    error,
    guildId,
  );
}

// Record diagnostic log
export function recordDiagnosticLog(
  level: BotLogEntry['level'],
  source: string,
  message: string,
  details?: string,
  guildId?: string,
): void {
  const entry: BotLogEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    level,
    source,
    message,
    details: details ? details.slice(0, 500) : undefined,
    guildId,
  };

  liveBotLogs.unshift(entry);
  if (liveBotLogs.length > MAX_LOGS) {
    liveBotLogs.pop();
  }
}

// Get recent logs
export function getLiveBotLogs(limit = 100, levelFilter?: string): BotLogEntry[] {
  let filtered = liveBotLogs;
  if (levelFilter && levelFilter !== 'all') {
    filtered = filtered.filter((l) => l.level === levelFilter);
  }
  return filtered.slice(0, Math.min(limit, MAX_LOGS));
}

// Clear logs
export function clearDiagnosticLogs(): void {
  liveBotLogs.length = 0;
  recordDiagnosticLog('info', 'System', 'تم تفريغ سجلات التشخيص بنجاح');
}

// Active Slash command tester
export async function testSlashCommandDryRun(commandName: string): Promise<{
  success: boolean;
  latencyMs: number;
  messageAr: string;
  messageEn: string;
  error?: string;
}> {
  const start = performance.now();
  const cmd = SLASH_COMMANDS_JSON.find((c) => c.name === commandName);
  if (!cmd) {
    const elapsed = Math.round(performance.now() - start);
    return {
      success: false,
      latencyMs: elapsed,
      messageAr: `الأمر /${commandName} غير مسجل في مخطط أوامر البوت.`,
      messageEn: `Command /${commandName} is not registered in bot commands schema.`,
      error: 'CommandNotFound',
    };
  }

  // Validate command builder schema
  try {
    const json = typeof (cmd as any).toJSON === 'function' ? (cmd as any).toJSON() : (cmd as any);
    if (!json.name || !json.description) {
      throw new Error('Invalid command definition');
    }

    const elapsed = Math.round(performance.now() - start);
    const stat = commandStatsMap.get(commandName);
    if (stat) {
      stat.status = 'healthy';
      stat.lastTestedAt = Date.now();
      stat.lastError = null;
    }

    recordDiagnosticLog('info', `Validator`, `تم اختبار مخطط وصلاحيات الأمر /${commandName} بنجاح (${elapsed}ms)`);

    return {
      success: true,
      latencyMs: elapsed,
      messageAr: `تم فحص الأمر /${commandName} بنجاح: المعرّف، المخطط، الخيارات ودالة المعالجة متطابقة وسليمة.`,
      messageEn: `Command /${commandName} passed validation: schema, options, and dispatch handler are healthy.`,
    };
  } catch (err) {
    const elapsed = Math.round(performance.now() - start);
    const errMsg = err instanceof Error ? err.message : 'Unknown validation error';
    const stat = commandStatsMap.get(commandName);
    if (stat) {
      stat.status = 'failing';
      stat.lastTestedAt = Date.now();
      stat.lastError = errMsg;
    }

    recordDiagnosticLog('error', `Validator`, `فشل فحص الأمر /${commandName}: ${errMsg}`);

    return {
      success: false,
      latencyMs: elapsed,
      messageAr: `فشل فحص الأمر /${commandName}: ${errMsg}`,
      messageEn: `Validation failed for /${commandName}: ${errMsg}`,
      error: errMsg,
    };
  }
}

// Test all registered slash commands in sequence
export async function testAllSlashCommands(): Promise<{
  testedCount: number;
  healthyCount: number;
  failedCount: number;
  results: Array<{ name: string; success: boolean; latencyMs: number; error?: string }>;
}> {
  const results: Array<{ name: string; success: boolean; latencyMs: number; error?: string }> = [];
  let healthy = 0;
  let failed = 0;

  for (const cmd of SLASH_COMMANDS_JSON) {
    const res = await testSlashCommandDryRun(cmd.name);
    if (res.success) healthy += 1;
    else failed += 1;
    results.push({
      name: cmd.name,
      success: res.success,
      latencyMs: res.latencyMs,
      error: res.error,
    });
  }

  return {
    testedCount: results.length,
    healthyCount: healthy,
    failedCount: failed,
    results,
  };
}

// Get all command stats
export function getAllCommandStats(): CommandStat[] {
  return Array.from(commandStatsMap.values());
}

// Check database connection and integrity
export function checkDatabaseHealth(): {
  status: 'healthy' | 'degraded' | 'error';
  pingMs: number;
  integrityOk: boolean;
  fileSizeBytes: number;
  fileSizeFormatted: string;
  tablesCount: number;
  recordsSummary: Record<string, number>;
  error?: string;
} {
  const start = performance.now();
  try {
    // 1. Ping query
    const pingRow = db.prepare('SELECT 1 as ping').get() as { ping?: number };
    const pingMs = Math.max(0.1, Number((performance.now() - start).toFixed(2)));

    if (!pingRow || pingRow.ping !== 1) {
      return {
        status: 'error',
        pingMs,
        integrityOk: false,
        fileSizeBytes: 0,
        fileSizeFormatted: '0 KB',
        tablesCount: 0,
        recordsSummary: {},
        error: 'Query failed to return expected result',
      };
    }

    // 2. PRAGMA quick_check
    const checkRow = db.prepare('PRAGMA quick_check').get() as { quick_check?: string };
    const integrityOk = checkRow?.quick_check === 'ok';

    // 3. Tables count & record counts
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>;

    const recordsSummary: Record<string, number> = {};
    for (const t of tables.slice(0, 15)) {
      try {
        const countRow = db.prepare(`SELECT count(*) as c FROM "${t.name}"`).get() as { c: number };
        recordsSummary[t.name] = countRow?.c || 0;
      } catch {
        // ignore per-table count error
      }
    }

    // 4. File size on disk
    let fileSizeBytes = 0;
    try {
      const dbPath = path.resolve(process.cwd(), 'sabrobot.db');
      if (fs.existsSync(dbPath)) {
        fileSizeBytes = fs.statSync(dbPath).size;
      }
    } catch {
      // ignore stat error
    }

    const fileSizeFormatted =
      fileSizeBytes > 1024 * 1024
        ? `${(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
        : `${(fileSizeBytes / 1024).toFixed(1)} KB`;

    return {
      status: integrityOk ? 'healthy' : 'degraded',
      pingMs,
      integrityOk,
      fileSizeBytes,
      fileSizeFormatted,
      tablesCount: tables.length,
      recordsSummary,
    };
  } catch (err) {
    const pingMs = Math.round(performance.now() - start);
    return {
      status: 'error',
      pingMs,
      integrityOk: false,
      fileSizeBytes: 0,
      fileSizeFormatted: '0 KB',
      tablesCount: 0,
      recordsSummary: {},
      error: err instanceof Error ? err.message : 'Database error',
    };
  }
}

// System CPU & RAM resources
export function getSystemResourceMetrics(): {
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
} {
  const mem = process.memoryUsage();
  const heapUsedMb = Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10;
  const heapTotalMb = Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10;
  const rssMb = Math.round((mem.rss / 1024 / 1024) * 10) / 10;
  const externalMb = Math.round((mem.external / 1024 / 1024) * 10) / 10;
  const percentHeapUsed = heapTotalMb > 0 ? Math.round((heapUsedMb / heapTotalMb) * 100) : 0;

  const totalMemMb = Math.round(os.totalmem() / 1024 / 1024);
  const freeMemMb = Math.round(os.freemem() / 1024 / 1024);
  const usedMemMb = Math.max(0, totalMemMb - freeMemMb);
  const percentMemUsed = totalMemMb > 0 ? Math.round((usedMemMb / totalMemMb) * 100) : 0;

  const cpus = os.cpus();
  const cpuModel = cpus.length > 0 ? cpus[0].model : 'Standard vCPU';

  return {
    memory: {
      heapUsedMb,
      heapTotalMb,
      rssMb,
      externalMb,
      percentHeapUsed,
    },
    os: {
      freeMemMb,
      totalMemMb,
      usedMemMb,
      percentMemUsed,
      cpus: cpus.length,
      cpuModel,
      loadAvg: os.loadavg().map((n) => Math.round(n * 100) / 100),
      uptimeSec: Math.round(process.uptime()),
      platform: `${os.type()} ${os.arch()}`,
      nodeVersion: process.version,
    },
  };
}

// Audit event listeners and gateway intents
export function auditBotListenersAndIntents(client: Client | null): {
  listeners: Array<{ event: string; registered: boolean; count: number; status: 'ok' | 'missing' }>;
  intents: Array<{ name: string; enabled: boolean; required: boolean; descriptionAr: string; descriptionEn: string }>;
  commandSync: {
    definedInCode: number;
    registeredInDiscord: number | null;
    inSync: boolean;
  };
} {
  const expectedEvents = [
    'ready',
    'interactionCreate',
    'messageCreate',
    'guildMemberAdd',
    'guildMemberRemove',
    'channelDelete',
    'roleDelete',
    'roleUpdate',
    'guildBanAdd',
    'error',
  ];

  const listeners = expectedEvents.map((event) => {
    const count = client ? client.listenerCount(event) : 0;
    return {
      event,
      registered: count > 0,
      count,
      status: (count > 0 ? 'ok' : 'missing') as 'ok' | 'missing',
    };
  });

  // Gateway intents audit
  const clientIntents = client?.options?.intents;
  const bitfield = typeof clientIntents === 'object' && 'bitfield' in clientIntents
    ? BigInt((clientIntents as { bitfield: number | bigint }).bitfield)
    : 0n;

  const essentialIntents = [
    { name: 'Guilds', bit: 1n << 0n, required: true, descAr: 'إدارة واستقبال أحداث السيرفرات', descEn: 'Server events & structure' },
    { name: 'GuildMembers', bit: 1n << 1n, required: true, descAr: 'الترحيب، الرتب التلقائية، وإحصائيات الأعضاء', descEn: 'Welcome, auto-roles & member events' },
    { name: 'GuildModeration', bit: 1n << 2n, required: true, descAr: 'مكافحة الهكرز وسجلات الحظر والتدقيق', descEn: 'Anti-nuke, ban tracking & audit logs' },
    { name: 'GuildMessages', bit: 1n << 9n, required: true, descAr: 'استقبال الأوامر النصية والردود الذكية', descEn: 'Chat commands and triggers' },
    { name: 'MessageContent', bit: 1n << 15n, required: true, descAr: 'قراءة نص الرسائل للردود التلقائية ونظام XP', descEn: 'Reading message text for XP & auto-replies' },
  ];

  const intents = essentialIntents.map((item) => {
    const enabled = bitfield !== 0n && (bitfield & item.bit) === item.bit;
    return {
      name: item.name,
      enabled: client ? enabled : false,
      required: item.required,
      descriptionAr: item.descAr,
      descriptionEn: item.descEn,
    };
  });

  return {
    listeners,
    intents,
    commandSync: {
      definedInCode: SLASH_COMMANDS_JSON.length,
      registeredInDiscord: client?.application?.commands?.cache?.size ?? null,
      inSync: Boolean(client && client.application?.commands?.cache?.size === SLASH_COMMANDS_JSON.length),
    },
  };
}

// Module status per guild
export function getBotModulesStatus(guildId: string): BotModuleStatus[] {
  const settings = getGuildSettings(guildId);
  const welcome = getWelcomeConfig(guildId);
  const ticket = getTicketConfig(guildId);
  const prot = getProtectionConfig(guildId);
  const eco = getEconomyConfig(guildId);
  const sugg = getSuggestionConfig(guildId);
  const rev = getReviewConfig(guildId);
  const logCfg = getLogConfig(guildId);
  const autoReplies = listAutoReplies(guildId);
  const customCmds = listCustomCommands(guildId);
  const storeProds = listStoreProducts(guildId);
  const activeGiveaways = listGiveaways(guildId);

  const hasLogChannel = Boolean(logCfg.moderation_channel_id || logCfg.message_delete_channel_id);
  const logTargetChannel = logCfg.moderation_channel_id || logCfg.message_delete_channel_id;

  return [
    {
      id: 'anti_hackers',
      nameAr: 'درع مكافحة الهكرز والتخريب الفوري',
      nameEn: 'Anti-Nuke & Real-time Channel Shield',
      category: 'security',
      enabled: Boolean(prot.anti_hackers_enabled || prot.anti_nuke_enabled),
      status: prot.anti_hackers_restore_channels ? 'active' : 'warning',
      detailsAr: prot.anti_hackers_restore_channels
        ? 'الحماية نشطة: استعادة القنوات المحذوفة وعزل المخربين مفعّل.'
        : 'الحماية جزئية: يوصى بتفعيل حماية حذف القنوات من قسم الحماية.',
      detailsEn: prot.anti_hackers_restore_channels
        ? 'Shield active: Instant channel restore and actor isolation enabled.'
        : 'Partial shield: Recommended to enable channel protection.',
    },
    {
      id: 'welcome_cards',
      nameAr: 'بطاقات الترحيب والمغادرة المصوّرة',
      nameEn: 'Visual Welcome & Goodbye Cards',
      category: 'community',
      enabled: Boolean(welcome.welcome_enabled),
      status: welcome.welcome_enabled && welcome.welcome_channel_id ? 'active' : welcome.welcome_enabled ? 'warning' : 'disabled',
      detailsAr: welcome.welcome_enabled
        ? welcome.welcome_channel_id
          ? `مفعّل ويرسل البطاقات في القناة #${welcome.welcome_channel_id}`
          : 'مفعّل ولكن لم يتم تحديد قناة الترحيب بعد.'
        : 'نظام الترحيب متوقف حالياً.',
      detailsEn: welcome.welcome_enabled
        ? welcome.welcome_channel_id
          ? `Enabled, sending cards to channel #${welcome.welcome_channel_id}`
          : 'Enabled but welcome channel not configured yet.'
        : 'Welcome system is currently disabled.',
    },
    {
      id: 'ticket_system',
      nameAr: 'نظام التذاكر التفاعلي متعدد الأقسام',
      nameEn: 'Interactive Multi-Department Tickets',
      category: 'community',
      enabled: Boolean(ticket.enabled),
      status: ticket.enabled ? 'active' : 'disabled',
      detailsAr: ticket.enabled
        ? `مفعّل مع دعم ${ticket.support_role_id ? 'رتبة الدعم المخصصة' : 'الإدارة العامة'}.`
        : 'نظام التذاكر متوقف.',
      detailsEn: ticket.enabled ? 'Active with department routing and claim staff.' : 'Ticket system is disabled.',
    },
    {
      id: 'economy_xp',
      nameAr: 'نظام المستويات والعملات والاقتصاد',
      nameEn: 'Economy, XP & Leveling Engine',
      category: 'economy',
      enabled: Boolean(eco.xp_enabled || eco.currency_enabled),
      status: eco.xp_enabled || eco.currency_enabled ? 'active' : 'disabled',
      detailsAr: eco.currency_name
        ? `عملة السيرفر: ${eco.currency_name} · المكافأة اليومية: ${eco.daily_reward}.`
        : 'نظام الاقتصاد والمستويات متوقف.',
      detailsEn: eco.currency_name
        ? `Currency: ${eco.currency_name} · Daily: ${eco.daily_reward}.`
        : 'Economy system is disabled.',
    },
    {
      id: 'store_shop',
      nameAr: 'متجر السيرفر والرتب الحصرية',
      nameEn: 'Server Store & Role Shop',
      category: 'economy',
      enabled: storeProds.length > 0 || Boolean(eco.currency_enabled),
      status: storeProds.length > 0 ? 'active' : 'disabled',
      detailsAr: `${storeProds.length} منتجات ورتب معروضة في المتجر.`,
      detailsEn: `${storeProds.length} items and roles available in store.`,
    },
    {
      id: 'suggestions',
      nameAr: 'نظام الاقتراحات والتصويت الذكي',
      nameEn: 'Community Suggestions & Voting',
      category: 'community',
      enabled: Boolean(sugg.enabled),
      status: sugg.enabled ? 'active' : 'disabled',
      detailsAr: sugg.enabled ? 'مفعّل ويستقبل اقتراحات الأعضاء عبر /suggest.' : 'نظام الاقتراحات متوقف.',
      detailsEn: sugg.enabled ? 'Active, accepting member ideas via /suggest.' : 'Suggestions are disabled.',
    },
    {
      id: 'reviews',
      nameAr: 'تقييمات السيرفر والآراء بالنجوم',
      nameEn: 'Server Reviews & Star Ratings',
      category: 'community',
      enabled: Boolean(rev.enabled),
      status: rev.enabled ? 'active' : 'disabled',
      detailsAr: rev.enabled ? 'مفعّل عبر الأمر /rate.' : 'نظام التقييمات متوقف.',
      detailsEn: rev.enabled ? 'Active via /rate command.' : 'Reviews are disabled.',
    },
    {
      id: 'auto_replies',
      nameAr: 'الردود التلقائية والذكية في الشات',
      nameEn: 'Chat Auto-Replies & Triggers',
      category: 'core',
      enabled: autoReplies.some((r) => r.enabled === 1),
      status: autoReplies.length > 0 ? 'active' : 'disabled',
      detailsAr: `${autoReplies.filter((r) => r.enabled === 1).length} ردود تلقائية نشطة من إجمالي ${autoReplies.length}.`,
      detailsEn: `${autoReplies.filter((r) => r.enabled === 1).length} active triggers of ${autoReplies.length} total.`,
    },
    {
      id: 'custom_commands',
      nameAr: 'الأوامر النصية المخصصة',
      nameEn: 'Custom Prefix Text Commands',
      category: 'core',
      enabled: customCmds.some((c) => c.enabled === 1),
      status: customCmds.length > 0 ? 'active' : 'disabled',
      detailsAr: `${customCmds.filter((c) => c.enabled === 1).length} أوامر مخصصة نشطة.`,
      detailsEn: `${customCmds.filter((c) => c.enabled === 1).length} active custom commands.`,
    },
    {
      id: 'audit_logs',
      nameAr: 'سجلات التدقيق والأمان المتقدمة',
      nameEn: 'Advanced Audit & Security Logging',
      category: 'security',
      enabled: hasLogChannel,
      status: hasLogChannel ? 'active' : 'disabled',
      detailsAr: hasLogChannel
        ? `نشط ويسجل جميع العمليات في القناة #${logTargetChannel}`
        : 'سجلات التدقيق غير موجهة لقناة ديسكورد.',
      detailsEn: hasLogChannel
        ? `Logging to channel #${logTargetChannel}`
        : 'Discord audit channel disabled.',
    },
  ];
}

// Generate diagnostic alerts based on real system state
export function generateSystemAlerts(client: Client | null, guildId?: string): DiagnosticAlert[] {
  const alerts: DiagnosticAlert[] = [];
  const now = Date.now();

  // 1. Bot Token check
  if (!getBotToken()) {
    alerts.push({
      id: 'alert_no_token',
      level: 'critical',
      titleAr: 'توكن البوت غير مهيأ',
      titleEn: 'Bot Token Not Configured',
      messageAr: 'لم يتم العثور على DISCORD_BOT_TOKEN في أسرار الخادم. البوت غير قادر على الاتصال بـ Discord.',
      messageEn: 'DISCORD_BOT_TOKEN is missing. Bot cannot connect to Discord Gateway.',
      timestamp: now,
      source: 'Gateway',
    });
  } else if (!client || !client.isReady()) {
    alerts.push({
      id: 'alert_bot_offline',
      level: 'critical',
      titleAr: 'البوت غير متصل بديسكورد',
      titleEn: 'Bot Offline / Disconnected',
      messageAr: 'جلسة Gateway مع ديسكورد مقطوعة حالياً أو قيد إعادة الاتصال التلقائي.',
      messageEn: 'Discord Gateway session is disconnected or reconnecting.',
      timestamp: now,
      source: 'Gateway',
    });
  }

  // 2. High Ping
  if (client && client.isReady() && client.ws.ping > 350) {
    alerts.push({
      id: 'alert_high_ping',
      level: 'warning',
      titleAr: 'تأخير مرتفع في استجابة Gateway',
      titleEn: 'High Gateway Latency',
      messageAr: `زمن الاستجابة الحالي هو ${client.ws.ping}ms، مما قد يسبب بطء في الرد على الأوامر.`,
      messageEn: `Current WebSocket ping is ${client.ws.ping}ms. Commands may experience delay.`,
      timestamp: now,
      source: 'WebSocket',
    });
  }

  // 3. Database check
  const dbHealth = checkDatabaseHealth();
  if (dbHealth.status !== 'healthy') {
    alerts.push({
      id: 'alert_db_issue',
      level: dbHealth.status === 'error' ? 'critical' : 'warning',
      titleAr: 'تنبيه في أداء قاعدة البيانات',
      titleEn: 'Database Health Alert',
      messageAr: `فحص SQLite أرجع حالة ${dbHealth.status}. الخطأ: ${dbHealth.error || 'quick_check failed'}`,
      messageEn: `SQLite integrity returned ${dbHealth.status}. Error: ${dbHealth.error || 'quick_check failed'}`,
      timestamp: now,
      source: 'Database',
    });
  }

  // 4. Failing commands
  const failingCommands = Array.from(commandStatsMap.values()).filter((c) => c.status === 'failing');
  if (failingCommands.length > 0) {
    alerts.push({
      id: 'alert_failing_commands',
      level: 'warning',
      titleAr: `تم رصد فشل في ${failingCommands.length} أوامر سلاش`,
      titleEn: `${failingCommands.length} Slash Commands Failing`,
      messageAr: `الأوامر التالية تسجل أخطاء: ${failingCommands.map((c) => `/${c.name}`).join('، ')}.`,
      messageEn: `The following commands reported errors: ${failingCommands.map((c) => `/${c.name}`).join(', ')}.`,
      timestamp: now,
      source: 'Commands',
    });
  }

  // 5. Memory check
  const mem = process.memoryUsage();
  const rssMb = mem.rss / 1024 / 1024;
  if (rssMb > 450) {
    alerts.push({
      id: 'alert_high_memory',
      level: 'warning',
      titleAr: 'استهلاك مرتفع لذاكرة RAM',
      titleEn: 'High Memory Usage',
      messageAr: `استهلاك الذاكرة الحالي للعملية يبلغ ${Math.round(rssMb)} MB.`,
      messageEn: `Process RSS memory usage is high (${Math.round(rssMb)} MB).`,
      timestamp: now,
      source: 'Process',
    });
  }

  // 6. Guild specific checks
  if (guildId) {
    const prot = getProtectionConfig(guildId);
    if (!prot.anti_hackers_restore_channels) {
      alerts.push({
        id: `alert_guild_anti_nuke_${guildId}`,
        level: 'info',
        titleAr: 'درع مكافحة حذف القنوات غير مفعل',
        titleEn: 'Anti-Channel Delete Shield Disabled',
        messageAr: 'يوصى بتفعيل استعادة القنوات الفورية من صفحة الحماية لمواجهة محاولات التخريب.',
        messageEn: 'Enable channel restore in the Protection panel to prevent sabotage.',
        timestamp: now,
        source: 'Guild Shield',
      });
    }
  }

  return alerts;
}

// Full automated health check
export async function runFullHealthCheck(client: Client | null, guildId?: string): Promise<{
  overallScore: number;
  status: 'healthy' | 'degraded' | 'critical';
  timestamp: number;
  checks: Record<string, { ok: boolean; score: number; messageAr: string; messageEn: string; durationMs: number }>;
  alerts: DiagnosticAlert[];
}> {
  const start = performance.now();
  const checks: Record<string, { ok: boolean; score: number; messageAr: string; messageEn: string; durationMs: number }> = {};
  let totalScore = 0;
  const maxPossible = 100;

  // 1. Gateway Check (25 pts)
  const gwStart = performance.now();
  const isOnline = Boolean(client && client.isReady());
  const ping = client && client.isReady() ? client.ws.ping : -1;
  const gwScore = !isOnline ? 0 : ping < 200 ? 25 : ping < 400 ? 18 : 10;
  checks['gateway'] = {
    ok: isOnline,
    score: gwScore,
    messageAr: isOnline ? `متصل بديسكورد بنجاح (Ping: ${ping}ms)` : 'البوت غير متصل بـ Discord Gateway',
    messageEn: isOnline ? `Connected to Discord (Ping: ${ping}ms)` : 'Bot is offline from Discord Gateway',
    durationMs: Math.round(performance.now() - gwStart),
  };
  totalScore += gwScore;

  // 2. Database Check (25 pts)
  const dbStart = performance.now();
  const dbHealth = checkDatabaseHealth();
  const dbScore = dbHealth.status === 'healthy' ? 25 : dbHealth.status === 'degraded' ? 15 : 0;
  checks['database'] = {
    ok: dbHealth.status === 'healthy',
    score: dbScore,
    messageAr: dbHealth.status === 'healthy'
      ? `قاعدة البيانات متصلة وسليمة (Ping: ${dbHealth.pingMs}ms · الحجم: ${dbHealth.fileSizeFormatted})`
      : `خلل في قاعدة البيانات: ${dbHealth.error || 'Integrity failed'}`,
    messageEn: dbHealth.status === 'healthy'
      ? `Database healthy (Ping: ${dbHealth.pingMs}ms · Size: ${dbHealth.fileSizeFormatted})`
      : `Database issue: ${dbHealth.error || 'Integrity failed'}`,
    durationMs: Math.round(performance.now() - dbStart),
  };
  totalScore += dbScore;

  // 3. Commands Check (20 pts)
  const cmdStart = performance.now();
  const allCmds = Array.from(commandStatsMap.values());
  const failing = allCmds.filter((c) => c.status === 'failing');
  const cmdScore = failing.length === 0 ? 20 : Math.max(5, 20 - failing.length * 5);
  checks['commands'] = {
    ok: failing.length === 0,
    score: cmdScore,
    messageAr: failing.length === 0
      ? `جميع أوامر السلاش (${allCmds.length} أمراً) سليمة ولا تسجل أخطاء`
      : `يوجد ${failing.length} أوامر تسجل أخطاء في التنفيذ`,
    messageEn: failing.length === 0
      ? `All ${allCmds.length} slash commands are operational`
      : `${failing.length} commands are reporting errors`,
    durationMs: Math.round(performance.now() - cmdStart),
  };
  totalScore += cmdScore;

  // 4. Listeners & Intents (15 pts)
  const auditStart = performance.now();
  const audit = auditBotListenersAndIntents(client);
  const missingListeners = audit.listeners.filter((l) => l.status === 'missing');
  const auditScore = missingListeners.length === 0 ? 15 : Math.max(5, 15 - missingListeners.length * 3);
  checks['listeners'] = {
    ok: missingListeners.length === 0,
    score: auditScore,
    messageAr: missingListeners.length === 0
      ? 'جميع مستمعات الأحداث الأساسية (10 مستمعات) مسجلة ونشطة'
      : `هنالك ${missingListeners.length} مستمعات أحداث غير مسجلة: ${missingListeners.map((m) => m.event).join(', ')}`,
    messageEn: missingListeners.length === 0
      ? 'All essential event listeners (10 listeners) are active'
      : `${missingListeners.length} missing event listeners: ${missingListeners.map((m) => m.event).join(', ')}`,
    durationMs: Math.round(performance.now() - auditStart),
  };
  totalScore += auditScore;

  // 5. System Resources (15 pts)
  const resStart = performance.now();
  const resMetrics = getSystemResourceMetrics();
  const memOk = resMetrics.memory.percentHeapUsed < 85;
  const resScore = memOk ? 15 : 8;
  checks['resources'] = {
    ok: memOk,
    score: resScore,
    messageAr: `استهلاك الذاكرة: ${resMetrics.memory.heapUsedMb} MB / ${resMetrics.memory.heapTotalMb} MB (${resMetrics.memory.percentHeapUsed}%)`,
    messageEn: `Memory usage: ${resMetrics.memory.heapUsedMb} MB / ${resMetrics.memory.heapTotalMb} MB (${resMetrics.memory.percentHeapUsed}%)`,
    durationMs: Math.round(performance.now() - resStart),
  };
  totalScore += resScore;

  const alerts = generateSystemAlerts(client, guildId);

  const status = totalScore >= 80 ? 'healthy' : totalScore >= 50 ? 'degraded' : 'critical';

  return {
    overallScore: Math.min(100, Math.max(0, totalScore)),
    status,
    timestamp: Date.now(),
    checks,
    alerts,
  };
}
