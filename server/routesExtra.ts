import express, { type Request, type Response } from 'express';
import { isValidSnowflake, parsePositiveInt, pickRandom } from '../shared/urlSafety.ts';
import {
  addAuditLog,
  getGuildOverviewStats,
  getGuildSettings,
  getProtectionConfig,
  upsertLogConfig,
  upsertProtectionConfig,
  upsertTicketConfig,
  upsertWelcomeConfig,
  type DbSession,
} from './db.ts';
import {
  addLevelReward,
  adjustMemberWallet,
  completeGiveaway,
  createApplicationForm,
  createApplicationSubmission,
  createAutoReply,
  createCustomCommand,
  createEconomyShopItem,
  createGiveawayRecord,
  createReviewRecord,
  createScheduledAnnouncement,
  createServerEvent,
  createStoreCategory,
  createStoreOrder,
  createStoreProduct,
  createSuggestionRecord,
  createWarning,
  deleteApplicationForm,
  deleteAutoReply,
  deleteCustomCommand,
  deleteEconomyShopItem,
  deleteGiveawayRecord,
  deleteLevelReward,
  deleteScheduledAnnouncement,
  deleteServerBackup,
  deleteServerEvent,
  deleteStoreCategory,
  deleteStoreProduct,
  deleteWarning,
  getActivitySeries,
  getBackupSchedule,
  getEconomyConfig,
  getLatestHealthyBackup,
  getReviewConfig,
  getStoreAnalytics,
  getStoreProduct,
  getSuggestionConfig,
  listApplicationForms,
  listApplicationSubmissions,
  listAutoReplies,
  listBackupRestoreLogs,
  listCustomCommands,
  listEconomyShopItems,
  listGiveawayEntries,
  listGiveaways,
  listLeaderboard,
  listLevelRewards,
  listReviews,
  listScheduledAnnouncements,
  listSecurityIncidents,
  listServerBackups,
  listServerEvents,
  listStoreCategories,
  listStoreOrders,
  listStoreProducts,
  listSuggestions,
  listWarnings,
  resolveSecurityIncident,
  setGiveawayMessageId,
  toggleAutoReply,
  toggleCustomCommand,
  updateApplicationSubmissionStatus,
  updateStoreOrderStatus,
  updateStoreProduct,
  updateSuggestionStatus,
  upsertBackupSchedule,
  upsertEconomyConfig,
  upsertReviewConfig,
  upsertSuggestionConfig,
} from './dbExtra.ts';
import {
  captureLiveServerBackup,
  executeBackupRestore,
  previewBackupRestore,
} from './backupService.ts';
import {
  activateEmergencyLockdown,
  deactivateEmergencyLockdown,
} from './protectionService.ts';
import {
  buildAvatarUrl,
  discordBotFetch,
  getBotToken,
  hexToDiscordColorInt,
  type DiscordChannel,
  type DiscordRole,
} from './discordApi.ts';
import { getBotClient, getBotRuntimeStatus } from './discordBot.ts';
import {
  generateAiMessageOrRules,
  generateAutoConfigPlan,
  generateServerBlueprint,
  isGeminiConfigured,
  refineServerBlueprint,
  diagnoseBotErrorWithAi,
  type BlueprintGenerationOptions,
  type ServerBlueprint,
} from './gemini.ts';
import {
  auditBotListenersAndIntents,
  checkDatabaseHealth,
  clearDiagnosticLogs,
  generateSystemAlerts,
  getAllCommandStats,
  getBotModulesStatus,
  getLiveBotLogs,
  getSystemResourceMetrics,
  runFullHealthCheck,
  testAllSlashCommands,
  testSlashCommandDryRun,
} from './botDiagnostics.ts';
import { executeServerManagerPlan, planServerManagement } from './aiServerManager.ts';
import {
  analyzeAutopilotWithAi,
  createAutopilotProposal,
  createAutopilotRule,
  deleteAutopilotRule,
  executeAutopilotProposal,
  generateAutopilotReport,
  getAutopilotOverview,
  listAutopilotEvents,
  listAutopilotProposals,
  listAutopilotReports,
  listAutopilotRules,
  rejectAutopilotProposal,
  runLiveSecurityScan,
  startAutopilotMonitor,
  updateAutopilotConfig,
  updateAutopilotEventStatus,
  updateAutopilotRule,
  type AutopilotProposalAction,
} from './aiAutopilot.ts';
import {
  getAntiNukePolicy,
  listAntiNukeEvents,
  updateAntiNukeEventStatus,
  updateAntiNukePolicy,
} from './antiNukeEngine.ts';

startAutopilotMonitor();

interface GuildRequest extends Request {
  session?: DbSession;
  isGuildOwner?: boolean;
}

export const guildExtraRouter = express.Router({ mergeParams: true });

function cleanDiscordTextChannelName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[\\/?#<>@"`~!*()[\]{}:;,.=+'"|]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return cleaned || 'channel';
}

function normalizeMatchName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

// ==========================================
// 1. AI Server Builder & Assistant
// ==========================================

guildExtraRouter.post('/ai/blueprint', async (req: GuildRequest, res: Response) => {
  const { description, templateType, options } = req.body as {
    description?: string;
    templateType?: string;
    options?: BlueprintGenerationOptions;
  };
  if (!description || !description.trim()) {
    res.status(400).json({ error: 'يرجى كتابة وصف للسيرفر المطلوب إنشاؤه.' });
    return;
  }
  try {
    const blueprint = await generateServerBlueprint(
      description.trim(),
      templateType || 'مجتمع عام',
      options || {},
    );
    res.json({ blueprint });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر توليد مخطط السيرفر عبر الذكاء الاصطناعي.',
    });
  }
});

guildExtraRouter.post('/ai/refine-blueprint', async (req: GuildRequest, res: Response) => {
  const { blueprint, instruction } = req.body as {
    blueprint?: ServerBlueprint;
    instruction?: string;
  };
  if (!blueprint || !Array.isArray(blueprint.roles) || !Array.isArray(blueprint.categories)) {
    res.status(400).json({ error: 'المخطط الحالي غير صالح للتعديل.' });
    return;
  }
  if (!instruction || !instruction.trim()) {
    res.status(400).json({ error: 'يرجى كتابة التعديل المطلوب على المخطط.' });
    return;
  }
  try {
    const updated = await refineServerBlueprint(blueprint, instruction.trim());
    res.json({ blueprint: updated });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر تعديل المخطط عبر الذكاء الاصطناعي.',
    });
  }
});

guildExtraRouter.post('/ai/execute-blueprint', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const {
    blueprint,
    applyConfigs = true,
    publishRules = true,
    skipExisting = true,
    autoBackupBeforeBuild = false,
  } = req.body as {
    blueprint?: ServerBlueprint;
    applyConfigs?: boolean;
    publishRules?: boolean;
    skipExisting?: boolean;
    autoBackupBeforeBuild?: boolean;
  };

  if (!blueprint || !Array.isArray(blueprint.roles) || !Array.isArray(blueprint.categories)) {
    res.status(400).json({ error: 'مخطط السيرفر غير صالح.' });
    return;
  }
  if (!getBotToken()) {
    res.status(400).json({ error: 'يجب ضبط DISCORD_BOT_TOKEN لتنفيذ بناء السيرفر في Discord.' });
    return;
  }

  let backupId: number | null = null;
  if (autoBackupBeforeBuild) {
    try {
      const snap = await captureLiveServerBackup(
        guildId,
        'نسخة احتياطية قبل البناء بالذكاء الاصطناعي',
        req.session?.username || 'ai-builder',
        'manual',
      );
      backupId = snap.id;
    } catch {
      // Non-fatal; continue building
    }
  }

  const createdRoles: Array<{ name: string; id: string; isStaff?: boolean }> = [];
  const createdChannels: Array<{ name: string; id: string; roleTag?: string }> = [];
  const errors: string[] = [];
  let skippedCount = 0;
  const settings = getGuildSettings(guildId);
  const botRuntime = getBotRuntimeStatus();

  let existingRoles: DiscordRole[] = [];
  let existingChannels: DiscordChannel[] = [];
  if (skipExisting) {
    try {
      const [rls, chs] = await Promise.all([
        discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`),
        discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`),
      ]);
      existingRoles = rls;
      existingChannels = chs;
    } catch {
      // Fallback to creating directly if read fails
    }
  }

  // 1. Create Roles (duplicate-safe + graceful fallback if bot lacks Administrator for perms:'8')
  const staffRoleIds: string[] = [];
  for (const roleDef of blueprint.roles) {
    const matchedExisting = skipExisting
      ? existingRoles.find((r) => normalizeMatchName(r.name) === normalizeMatchName(roleDef.name))
      : undefined;
    if (matchedExisting) {
      skippedCount++;
      if (roleDef.isStaff || roleDef.isAdmin) {
        staffRoleIds.push(matchedExisting.id);
      }
      continue;
    }

    const perms = roleDef.isAdmin ? '8' : roleDef.isStaff ? '268443654' : '0';
    try {
      const created = await discordBotFetch<DiscordRole>(`/guilds/${guildId}/roles`, {
        method: 'POST',
        body: JSON.stringify({
          name: roleDef.name.slice(0, 100),
          color: hexToDiscordColorInt(roleDef.colorHex),
          hoist: Boolean(roleDef.hoist),
          mentionable: Boolean(roleDef.mentionable),
          permissions: perms,
        }),
      });
      const isStaff = Boolean(roleDef.isStaff || roleDef.isAdmin);
      createdRoles.push({ name: created.name, id: created.id, isStaff });
      if (isStaff) staffRoleIds.push(created.id);
    } catch (err) {
      if (perms !== '0') {
        try {
          const fallbackRole = await discordBotFetch<DiscordRole>(`/guilds/${guildId}/roles`, {
            method: 'POST',
            body: JSON.stringify({
              name: roleDef.name.slice(0, 100),
              color: hexToDiscordColorInt(roleDef.colorHex),
              hoist: Boolean(roleDef.hoist),
              mentionable: Boolean(roleDef.mentionable),
              permissions: '0',
            }),
          });
          const isStaff = Boolean(roleDef.isStaff || roleDef.isAdmin);
          createdRoles.push({ name: fallbackRole.name, id: fallbackRole.id, isStaff });
          if (isStaff) staffRoleIds.push(fallbackRole.id);
          errors.push(`أُنشئت رتبة ${roleDef.name} بصلاحيات عادية لأن رتبة البوت لا تملك صلاحية منح صلاحيات إدارية أعلى.`);
          continue;
        } catch {
          // fall through to error log
        }
      }
      errors.push(`فشل إنشاء رتبة ${roleDef.name}: ${err instanceof Error ? err.message : 'خطأ'}`);
    }
  }

  // 2. Create Categories & Channels (duplicate-safe + bot access overwrite on private categories)
  for (const cat of blueprint.categories) {
    let parentId: string | undefined;
    const matchedCat = skipExisting
      ? existingChannels.find(
          (c) => c.type === 4 && normalizeMatchName(c.name) === normalizeMatchName(cat.name),
        )
      : undefined;

    if (matchedCat) {
      parentId = matchedCat.id;
      skippedCount++;
    } else {
      try {
        const permissionOverwrites = cat.isPrivateStaff
          ? [
              { id: guildId, type: 0, deny: '1024' },
              ...staffRoleIds.map((rid) => ({ id: rid, type: 0, allow: '1024' })),
              ...(botRuntime.id
                ? [{ id: botRuntime.id, type: 1, allow: '3072' }]
                : []),
            ]
          : undefined;

        const createdCat = await discordBotFetch<DiscordChannel>(`/guilds/${guildId}/channels`, {
          method: 'POST',
          body: JSON.stringify({
            name: cat.name.slice(0, 100),
            type: 4,
            permission_overwrites: permissionOverwrites,
          }),
        });
        parentId = createdCat.id;
      } catch (err) {
        errors.push(`فشل إنشاء تصنيف ${cat.name}: ${err instanceof Error ? err.message : 'خطأ'}`);
      }
    }

    for (const ch of cat.channels) {
      const chTypeNum = ch.type === 'voice' ? 2 : 0;
      const cleanName =
        ch.type === 'voice'
          ? ch.name.trim().slice(0, 100) || 'Voice Room'
          : cleanDiscordTextChannelName(ch.name);

      const matchedCh = skipExisting
        ? existingChannels.find(
            (c) =>
              c.type === chTypeNum &&
              (c.parent_id || '') === (parentId || '') &&
              normalizeMatchName(c.name) === normalizeMatchName(cleanName),
          )
        : undefined;

      if (matchedCh) {
        skippedCount++;
        createdChannels.push({ name: matchedCh.name, id: matchedCh.id, roleTag: ch.roleTag });
        continue;
      }

      try {
        const createdCh = await discordBotFetch<DiscordChannel>(`/guilds/${guildId}/channels`, {
          method: 'POST',
          body: JSON.stringify({
            name: cleanName,
            type: chTypeNum,
            topic: ch.type === 'text' && ch.topic ? ch.topic.slice(0, 1000) : undefined,
            parent_id: parentId,
          }),
        });
        createdChannels.push({ name: createdCh.name, id: createdCh.id, roleTag: ch.roleTag });
      } catch (err) {
        errors.push(`فشل إنشاء قناة ${ch.name}: ${err instanceof Error ? err.message : 'خطأ'}`);
      }
    }
  }

  // 3. Rules, Welcome, Tickets & Logs Auto-Setup (tag OR channel name match)
  const rulesChannel =
    createdChannels.find((c) => c.roleTag === 'rules') ||
    createdChannels.find((c) => /قوانين|rules/i.test(c.name));
  const welcomeChannel =
    createdChannels.find((c) => c.roleTag === 'welcome') ||
    createdChannels.find((c) => /ترحيب|welcome/i.test(c.name));
  const ticketsChannel =
    createdChannels.find((c) => c.roleTag === 'tickets') ||
    createdChannels.find((c) => /تذاكر|تذكره|ticket/i.test(c.name));
  const logsChannel =
    createdChannels.find((c) => c.roleTag === 'logs') ||
    createdChannels.find((c) => /سجل|logs?/i.test(c.name));

  if (publishRules && rulesChannel && blueprint.rulesText) {
    try {
      await discordBotFetch(`/channels/${rulesChannel.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          embeds: [
            {
              title: '📜 قوانين السيرفر',
              description: blueprint.rulesText.slice(0, 4000),
              color: hexToDiscordColorInt(settings.embed_color),
              footer: { text: 'SABROBOT AI Server Builder' },
            },
          ],
        }),
      });
    } catch (err) {
      errors.push(`تعذر نشر القوانين: ${err instanceof Error ? err.message : 'خطأ'}`);
    }
  }

  if (applyConfigs) {
    if (welcomeChannel) {
      upsertWelcomeConfig(guildId, {
        welcome_enabled: 1,
        welcome_channel_id: welcomeChannel.id,
        welcome_message: blueprint.welcomeMessage,
      });
    }
    if (ticketsChannel) {
      upsertTicketConfig(guildId, {
        enabled: 1,
        panel_channel_id: ticketsChannel.id,
        log_channel_id: logsChannel?.id || '',
        support_role_id: staffRoleIds[0] || '',
        panel_title: blueprint.ticketTitle,
        panel_description: blueprint.ticketDescription,
      });
    }
    if (logsChannel) {
      upsertLogConfig(guildId, {
        message_delete_channel_id: logsChannel.id,
        message_edit_channel_id: logsChannel.id,
        member_join_leave_channel_id: logsChannel.id,
        role_update_channel_id: logsChannel.id,
        channel_update_channel_id: logsChannel.id,
        moderation_channel_id: logsChannel.id,
        voice_activity_channel_id: logsChannel.id,
      });
    }
  }

  addAuditLog({
    guild_id: guildId,
    category: 'settings',
    action: 'بناء السيرفر بالذكاء الاصطناعي',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'منشئ السيرفر',
    details: `تم إنشاء ${createdRoles.length} رتب و ${createdChannels.length} قنوات (تخطي ${skippedCount})`,
    source: 'dashboard',
  });

  res.json({
    ok: true,
    createdRolesCount: createdRoles.length,
    createdChannelsCount: createdChannels.length,
    skippedCount,
    backupId,
    errors,
  });
});

guildExtraRouter.post('/ai/assistant', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { task, prompt } = req.body as {
    task?: 'announcement' | 'rules' | 'structure' | 'assistant' | 'auto_config';
    prompt?: string;
  };
  if (!prompt || !prompt.trim()) {
    res.status(400).json({ error: 'يرجى كتابة سؤالك أو وصف المهمة.' });
    return;
  }

  const overview = getGuildOverviewStats(guildId);
  let channelNames = '';
  let roleNames = '';
  if (getBotToken()) {
    try {
      const [chs, rls] = await Promise.all([
        discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`),
        discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`),
      ]);
      channelNames = chs.slice(0, 25).map((c) => `#${c.name}`).join(', ');
      roleNames = rls.slice(0, 20).map((r) => `@${r.name}`).join(', ');
    } catch {
      // ignore
    }
  }

  const ctx = `القنوات الحالية: ${channelNames || 'غير متوفرة'}\nالرتب الحالية: ${roleNames || 'غير متوفرة'}\nالأنظمة المفعلة: ${overview.activeModulesCount}/4 · التذاكر المفتوحة: ${overview.openTickets}`;

  try {
    const reply = await generateAiMessageOrRules(task || 'assistant', prompt.trim(), ctx);
    res.json({ reply });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخدمة الذكاء الاصطناعي.',
    });
  }
});

guildExtraRouter.post('/ai/auto-config', async (req: GuildRequest, res: Response) => {
  const { description } = req.body as { description?: string };
  if (!description || !description.trim()) {
    res.status(400).json({ error: 'يرجى كتابة وصف مختصر لطبيعة السيرفر.' });
    return;
  }
  try {
    const plan = await generateAutoConfigPlan(description.trim());
    res.json({ plan });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'فشل توليد خطة الإعداد التلقائي.',
    });
  }
});

guildExtraRouter.post('/ai/auto-config/apply', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const plan = req.body as {
    welcomeMessage?: string;
    leaveMessage?: string;
    ticketTitle?: string;
    ticketDescription?: string;
    antiRaidEnabled?: boolean;
    raidThreshold?: number;
    antiSpamEnabled?: boolean;
    spamMaxMessages?: number;
    antiLinksEnabled?: boolean;
    xpPerMessage?: number;
    currencyName?: string;
    dailyReward?: number;
  };

  upsertWelcomeConfig(guildId, {
    welcome_enabled: 1,
    welcome_message: plan.welcomeMessage,
    leave_message: plan.leaveMessage,
  });
  upsertTicketConfig(guildId, {
    enabled: 1,
    panel_title: plan.ticketTitle,
    panel_description: plan.ticketDescription,
  });
  upsertProtectionConfig(guildId, {
    anti_raid_enabled: plan.antiRaidEnabled ? 1 : 0,
    raid_join_threshold: plan.raidThreshold,
    anti_spam_enabled: plan.antiSpamEnabled ? 1 : 0,
    spam_max_messages: plan.spamMaxMessages,
    anti_links_enabled: plan.antiLinksEnabled ? 1 : 0,
  });
  upsertEconomyConfig(guildId, {
    xp_per_message: plan.xpPerMessage,
    currency_name: plan.currencyName,
    daily_reward: plan.dailyReward,
  });

  addAuditLog({
    guild_id: guildId,
    category: 'settings',
    action: 'تطبيق الإعداد التلقائي بالذكاء الاصطناعي',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'SABROBOT AI',
    details: 'تم تحديث الترحيب والتذاكر والحماية والاقتصاد',
    source: 'dashboard',
  });

  res.json({ ok: true });
});

// ==========================================
// 2. Store (المتجر المتكامل)
// ==========================================

guildExtraRouter.get('/store', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({
    categories: listStoreCategories(guildId),
    products: listStoreProducts(guildId),
    orders: listStoreOrders(guildId),
    analytics: getStoreAnalytics(guildId),
  });
});

guildExtraRouter.post('/store/categories', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { name, description } = req.body as { name?: string; description?: string };
  if (!name?.trim()) {
    res.status(400).json({ error: 'اسم التصنيف مطلوب.' });
    return;
  }
  const cat = createStoreCategory(guildId, name, description || '');
  res.json({ category: cat });
});

guildExtraRouter.delete('/store/categories/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف التصنيف غير صالح.' });
    return;
  }
  deleteStoreCategory(req.params['guildId']!, id);
  res.json({ ok: true });
});

guildExtraRouter.post('/store/products', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  if (!req.body?.name?.trim()) {
    res.status(400).json({ error: 'اسم المنتج مطلوب.' });
    return;
  }
  const product = createStoreProduct(guildId, req.body);
  addAuditLog({
    guild_id: guildId,
    category: 'settings',
    action: 'إضافة منتج للمتجر',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: String(product.id),
    target_name: product.name,
    details: `السعر: ${product.price} ${product.currency}`,
    source: 'dashboard',
  });
  res.json({ product });
});

guildExtraRouter.patch('/store/products/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف المنتج غير صالح.' });
    return;
  }
  const updated = updateStoreProduct(req.params['guildId']!, id, req.body);
  if (!updated) {
    res.status(404).json({ error: 'المنتج غير موجود.' });
    return;
  }
  res.json({ product: updated });
});

guildExtraRouter.delete('/store/products/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف المنتج غير صالح.' });
    return;
  }
  deleteStoreProduct(req.params['guildId']!, id);
  res.json({ ok: true });
});

guildExtraRouter.post('/store/orders', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { productId, buyerUserId, buyerUsername, quantity, notes } = req.body as {
    productId?: number;
    buyerUserId?: string;
    buyerUsername?: string;
    quantity?: number;
    notes?: string;
  };
  const parsedProductId = parsePositiveInt(productId);
  if (!parsedProductId) {
    res.status(400).json({ error: 'معرف المنتج غير صالح.' });
    return;
  }
  const prod = getStoreProduct(guildId, parsedProductId);
  if (!prod) {
    res.status(404).json({ error: 'المنتج غير موجود.' });
    return;
  }
  const order = createStoreOrder(
    guildId,
    prod,
    buyerUserId?.trim() || req.session!.user_id,
    buyerUsername?.trim() || req.session!.username,
    quantity || 1,
    notes || '',
  );
  res.json({ order });
});

guildExtraRouter.patch('/store/orders/:id', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const orderId = parsePositiveInt(req.params['id']);
  if (!orderId) {
    res.status(400).json({ error: 'معرف الطلب غير صالح.' });
    return;
  }
  const { status } = req.body as { status?: 'pending' | 'completed' | 'cancelled' };
  if (!status || !['pending', 'completed', 'cancelled'].includes(status)) {
    res.status(400).json({ error: 'حالة الطلب غير صالحة.' });
    return;
  }
  const order = updateStoreOrderStatus(guildId, orderId, status);
  if (!order) {
    res.status(404).json({ error: 'الطلب غير موجود.' });
    return;
  }

  let roleDelivered = false;
  if (status === 'completed' && getBotToken()) {
    const prod = getStoreProduct(guildId, order.product_id);
    if (isValidSnowflake(prod?.role_reward_id) && isValidSnowflake(order.buyer_user_id)) {
      try {
        await discordBotFetch(`/guilds/${guildId}/members/${order.buyer_user_id}/roles/${prod.role_reward_id}`, {
          method: 'PUT',
        });
        roleDelivered = true;
      } catch {
        // ignore if user not in guild or role hierarchy issue
      }
    }
  }

  res.json({ order, roleDelivered });
});

guildExtraRouter.post('/store/publish', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { channelId } = req.body as { channelId?: string };
  if (!isValidSnowflake(channelId)) {
    res.status(400).json({ error: 'يرجى تحديد قناة صالحة لنشر واجهة المتجر.' });
    return;
  }
  const products = listStoreProducts(guildId).filter((p) => p.active === 1);
  if (products.length === 0) {
    res.status(400).json({ error: 'لا توجد منتجات مفعلة للنشر.' });
    return;
  }
  const settings = getGuildSettings(guildId);
  try {
    const fields = products.slice(0, 15).map((p) => ({
      name: `${p.name} — ${p.price} ${p.currency}`,
      value: `${p.description || 'منتج مميز'} (المتوفر: ${p.stock})`,
      inline: true,
    }));
    const sent = await discordBotFetch<{ id: string }>(`/channels/${channelId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        embeds: [
          {
            title: 'متجر السيرفر الرسمي — SABROBOT',
            description: 'تصفح المنتجات المتاحة حالياً في السيرفر:',
            color: hexToDiscordColorInt(settings.embed_color),
            fields,
            footer: { text: 'SABROBOT Store' },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
    res.json({ ok: true, messageId: sent.id });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'فشل نشر المتجر في Discord.' });
  }
});

// ==========================================
// 3. Levels, XP & Economy
// ==========================================

guildExtraRouter.get('/economy', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const sort = req.query['sort'] === 'balance' ? 'balance' : 'xp';
  res.json({
    config: getEconomyConfig(guildId),
    leaderboard: listLeaderboard(guildId, sort),
    levelRewards: listLevelRewards(guildId),
    shopItems: listEconomyShopItems(guildId),
  });
});

guildExtraRouter.put('/economy/config', (req: GuildRequest, res: Response) => {
  const updated = upsertEconomyConfig(req.params['guildId']!, req.body);
  res.json(updated);
});

guildExtraRouter.post('/economy/wallet/adjust', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { userId, username, deltaBalance, deltaXp } = req.body as {
    userId?: string;
    username?: string;
    deltaBalance?: number;
    deltaXp?: number;
  };
  if (!isValidSnowflake(userId)) {
    res.status(400).json({ error: 'معرف العضو غير صالح.' });
    return;
  }
  const wallet = adjustMemberWallet(
    guildId,
    userId.trim(),
    username?.trim() || userId.trim(),
    Number(deltaBalance || 0),
    Number(deltaXp || 0),
  );
  res.json({ wallet });
});

guildExtraRouter.post('/economy/level-rewards', (req: GuildRequest, res: Response) => {
  const { level, roleId, roleName } = req.body as { level?: number; roleId?: string; roleName?: string };
  const parsedLevel = parsePositiveInt(level);
  if (!parsedLevel || !isValidSnowflake(roleId)) {
    res.status(400).json({ error: 'يرجى تحديد مستوى صحيح ورتبة صالحة.' });
    return;
  }
  const reward = addLevelReward(req.params['guildId']!, parsedLevel, roleId, roleName || roleId);
  res.json({ reward });
});

guildExtraRouter.delete('/economy/level-rewards/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف المكافأة غير صالح.' });
    return;
  }
  deleteLevelReward(req.params['guildId']!, id);
  res.json({ ok: true });
});

guildExtraRouter.post('/economy/shop-items', (req: GuildRequest, res: Response) => {
  const { name, description, price, roleId, stock } = req.body as {
    name?: string;
    description?: string;
    price?: number;
    roleId?: string;
    stock?: number;
  };
  if (!name?.trim() || !price || Number(price) <= 0) {
    res.status(400).json({ error: 'اسم العنصر وسعر صالح مطلوبان.' });
    return;
  }
  const item = createEconomyShopItem(
    req.params['guildId']!,
    name,
    description || '',
    Number(price),
    isValidSnowflake(roleId) ? roleId : '',
    typeof stock === 'number' ? stock : -1,
  );
  res.json({ item });
});

guildExtraRouter.delete('/economy/shop-items/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف العنصر غير صالح.' });
    return;
  }
  deleteEconomyShopItem(req.params['guildId']!, id);
  res.json({ ok: true });
});

// ==========================================
// 4. Giveaways
// ==========================================

guildExtraRouter.get('/giveaways', (req: GuildRequest, res: Response) => {
  res.json({ giveaways: listGiveaways(req.params['guildId']!) });
});

guildExtraRouter.post('/giveaways', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { channelId, prize, description, winnersCount, durationMinutes } = req.body as {
    channelId?: string;
    prize?: string;
    description?: string;
    winnersCount?: number;
    durationMinutes?: number;
  };
  if (!isValidSnowflake(channelId) || !prize?.trim()) {
    res.status(400).json({ error: 'يرجى تحديد قناة صالحة واسم الجائزة.' });
    return;
  }
  if (!getBotToken()) {
    res.status(400).json({ error: 'يجب ضبط توكن البوت لنشر السحب في Discord.' });
    return;
  }
  const endsAt = Date.now() + Math.max(1, Number(durationMinutes || 60)) * 60_000;
  const gw = createGiveawayRecord({
    guild_id: guildId,
    channel_id: channelId,
    message_id: null,
    prize: prize.trim().slice(0, 150),
    description: (description || '').slice(0, 500),
    winners_count: Math.max(1, Math.min(20, Number(winnersCount || 1))),
    ends_at: endsAt,
    status: 'active',
    winner_ids_json: '[]',
    created_by: req.session!.username,
    created_at: Date.now(),
  });

  const settings = getGuildSettings(guildId);
  try {
    const sent = await discordBotFetch<{ id: string }>(`/channels/${channelId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        embeds: [
          {
            title: `سحب هدية: ${gw.prize}`,
            description: `${gw.description ? `${gw.description}\n\n` : ''}عدد الفائزين: **${gw.winners_count}**\nينتهي: <t:${Math.floor(endsAt / 1000)}:R>`,
            color: hexToDiscordColorInt(settings.embed_color),
            footer: { text: `رقم السحب #${gw.id} · SABROBOT Giveaways` },
          },
        ],
        components: [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 3,
                label: 'اشتراك في السحب',
                custom_id: `sabrobot_giveaway_enter:${gw.id}`,
              },
            ],
          },
        ],
      }),
    });
    setGiveawayMessageId(gw.id, sent.id);
    res.json({ giveaway: { ...gw, message_id: sent.id } });
  } catch (err) {
    deleteGiveawayRecord(guildId, gw.id);
    res.status(400).json({ error: err instanceof Error ? err.message : 'فشل نشر السحب في Discord.' });
  }
});

guildExtraRouter.post('/giveaways/:id/end', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const gwId = parsePositiveInt(req.params['id']);
  if (!gwId) {
    res.status(400).json({ error: 'معرف السحب غير صالح.' });
    return;
  }
  const gw = listGiveaways(guildId).find((g) => g.id === gwId);
  if (!gw) {
    res.status(404).json({ error: 'السحب غير موجود.' });
    return;
  }
  if (gw.status !== 'active') {
    res.status(400).json({ error: 'انتهى هذا السحب مسبقاً.' });
    return;
  }
  const entries = listGiveawayEntries(gwId);
  const winners = pickRandom(entries, gw.winners_count);
  const winnerIds = winners.map((w) => w.user_id);
  const updated = completeGiveaway(gwId, winnerIds);

  if (getBotToken() && isValidSnowflake(gw.channel_id)) {
    try {
      const settings = getGuildSettings(guildId);
      await discordBotFetch(`/channels/${gw.channel_id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: winnerIds.length > 0 ? winnerIds.map((id) => `<@${id}>`).join(' ') : undefined,
          embeds: [
            {
              title: `تم سحب الفائزين: ${gw.prize}`,
              description:
                winnerIds.length > 0
                  ? `الفائزون: ${winnerIds.map((id) => `<@${id}>`).join(' ، ')}`
                  : 'لم يشارك أي عضو في السحب.',
              color: hexToDiscordColorInt(settings.embed_color),
            },
          ],
        }),
      });
    } catch {
      // ignore
    }
  }
  res.json({ giveaway: updated });
});

// ==========================================
// 5. Suggestions, Applications, Reviews
// ==========================================

guildExtraRouter.get('/suggestions', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({
    config: getSuggestionConfig(guildId),
    suggestions: listSuggestions(guildId),
  });
});

guildExtraRouter.put('/suggestions/config', (req: GuildRequest, res: Response) => {
  res.json(upsertSuggestionConfig(req.params['guildId']!, req.body));
});

guildExtraRouter.post('/suggestions', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { content, channelId } = req.body as { content?: string; channelId?: string };
  if (!content?.trim()) {
    res.status(400).json({ error: 'نص الاقتراح مطلوب.' });
    return;
  }
  const cfg = getSuggestionConfig(guildId);
  const targetChannel = typeof channelId === 'string' && channelId.trim() ? channelId.trim() : cfg.channel_id;
  if (!isValidSnowflake(targetChannel)) {
    res.status(400).json({ error: 'يرجى تحديد قناة صالحة للاقتراحات أولاً.' });
    return;
  }
  const s = createSuggestionRecord({
    guild_id: guildId,
    channel_id: targetChannel,
    message_id: null,
    author_id: req.session!.user_id,
    author_name: req.session!.username,
    content: content.trim(),
    status: 'pending',
    admin_note: '',
    upvotes: 0,
    downvotes: 0,
    created_at: Date.now(),
  });
  if (getBotToken()) {
    try {
      const settings = getGuildSettings(guildId);
      await discordBotFetch(`/channels/${targetChannel}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          embeds: [
            {
              title: `اقتراح #${s.id}`,
              description: s.content,
              color: hexToDiscordColorInt(settings.embed_color),
              footer: { text: `مقدم من ${s.author_name}` },
            },
          ],
          components: [
            {
              type: 1,
              components: [
                { type: 2, style: 3, label: 'موافق (0)', custom_id: `sabrobot_suggest_up:${s.id}` },
                { type: 2, style: 2, label: 'معارض (0)', custom_id: `sabrobot_suggest_down:${s.id}` },
              ],
            },
          ],
        }),
      });
    } catch {
      // ignore if channel inaccessible
    }
  }
  res.json({ suggestion: s });
});

guildExtraRouter.patch('/suggestions/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف الاقتراح غير صالح.' });
    return;
  }
  const { status, adminNote } = req.body as { status?: 'pending' | 'approved' | 'rejected'; adminNote?: string };
  if (!status || !['pending', 'approved', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'الحالة غير صالحة.' });
    return;
  }
  const updated = updateSuggestionStatus(req.params['guildId']!, id, status, adminNote || '');
  if (!updated) {
    res.status(404).json({ error: 'الاقتراح غير موجود.' });
    return;
  }
  res.json({ suggestion: updated });
});

guildExtraRouter.get('/applications', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({
    forms: listApplicationForms(guildId),
    submissions: listApplicationSubmissions(guildId),
  });
});

guildExtraRouter.post('/applications/forms', (req: GuildRequest, res: Response) => {
  const { title, description, questions, reviewChannelId, panelChannelId, rewardRoleId } = req.body as {
    title?: string;
    description?: string;
    questions?: string[];
    reviewChannelId?: string;
    panelChannelId?: string;
    rewardRoleId?: string;
  };
  if (!title?.trim()) {
    res.status(400).json({ error: 'عنوان النموذج مطلوب.' });
    return;
  }
  const form = createApplicationForm(req.params['guildId']!, {
    title,
    description: description || '',
    questions: Array.isArray(questions) && questions.length > 0 ? questions : ['لماذا ترغب في الانضمام؟'],
    review_channel_id: isValidSnowflake(reviewChannelId) ? reviewChannelId : '',
    panel_channel_id: isValidSnowflake(panelChannelId) ? panelChannelId : '',
    reward_role_id: isValidSnowflake(rewardRoleId) ? rewardRoleId : '',
  });
  res.json({ form });
});

guildExtraRouter.delete('/applications/forms/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف النموذج غير صالح.' });
    return;
  }
  deleteApplicationForm(req.params['guildId']!, id);
  res.json({ ok: true });
});

guildExtraRouter.post('/applications/forms/:id/publish', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف النموذج غير صالح.' });
    return;
  }
  const form = listApplicationForms(guildId).find((f) => f.id === id);
  if (!form || !isValidSnowflake(form.panel_channel_id)) {
    res.status(400).json({ error: 'النموذج غير موجود أو لم تحدد قناة نشر صالحة.' });
    return;
  }
  const settings = getGuildSettings(guildId);
  let parsedQuestions: string[] = [];
  try {
    const rawQ = JSON.parse(form.questions_json);
    if (Array.isArray(rawQ)) parsedQuestions = rawQ.map((q) => String(q));
  } catch {
    parsedQuestions = [];
  }
  try {
    const sent = await discordBotFetch<{ id: string }>(`/channels/${form.panel_channel_id}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        embeds: [
          {
            title: `نموذج التقديم: ${form.title}`,
            description: `${form.description || 'التقديم مفتوح الآن!'}\n\nالأسئلة:\n${parsedQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`,
            color: hexToDiscordColorInt(settings.embed_color),
            footer: { text: 'SABROBOT Applications' },
          },
        ],
      }),
    });
    res.json({ ok: true, messageId: sent.id });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'فشل النشر في Discord.' });
  }
});

guildExtraRouter.post('/applications/submissions', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { formId, answers } = req.body as {
    formId?: number;
    answers?: Array<{ question: string; answer: string }>;
  };
  const parsedFormId = parsePositiveInt(formId);
  if (!parsedFormId) {
    res.status(400).json({ error: 'معرف النموذج غير صالح.' });
    return;
  }
  const form = listApplicationForms(guildId).find((f) => f.id === parsedFormId);
  if (!form) {
    res.status(404).json({ error: 'النموذج غير موجود.' });
    return;
  }
  const sub = createApplicationSubmission(
    guildId,
    form,
    req.session!.user_id,
    req.session!.username,
    Array.isArray(answers) ? answers : [],
  );
  res.json({ submission: sub });
});

guildExtraRouter.patch('/applications/submissions/:id', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف الطلب غير صالح.' });
    return;
  }
  const { status } = req.body as { status?: 'accepted' | 'rejected' };
  if (!status || !['accepted', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'حالة المراجعة غير صالحة.' });
    return;
  }
  const sub = updateApplicationSubmissionStatus(
    guildId,
    id,
    status,
    req.session!.username,
  );
  if (!sub) {
    res.status(404).json({ error: 'الطلب غير موجود.' });
    return;
  }
  if (status === 'accepted' && getBotToken()) {
    const form = listApplicationForms(guildId).find((f) => f.id === sub.form_id);
    if (isValidSnowflake(form?.reward_role_id) && isValidSnowflake(sub.applicant_id)) {
      await discordBotFetch(`/guilds/${guildId}/members/${sub.applicant_id}/roles/${form.reward_role_id}`, {
        method: 'PUT',
      }).catch(() => {});
    }
  }
  res.json({ submission: sub });
});

guildExtraRouter.get('/reviews', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const reviews = listReviews(guildId);
  const avg =
    reviews.length > 0
      ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(2))
      : 0;
  res.json({ config: getReviewConfig(guildId), reviews, averageRating: avg });
});

guildExtraRouter.put('/reviews/config', (req: GuildRequest, res: Response) => {
  res.json(upsertReviewConfig(req.params['guildId']!, req.body));
});

guildExtraRouter.post('/reviews', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { rating, comment, targetLabel } = req.body as {
    rating?: number;
    comment?: string;
    targetLabel?: string;
  };
  if (!comment?.trim()) {
    res.status(400).json({ error: 'يرجى كتابة نص التقييم.' });
    return;
  }
  const stars = Math.max(1, Math.min(5, Math.round(Number(rating || 5))));
  const cfg = getReviewConfig(guildId);
  let msgId: string | null = null;
  if (cfg.enabled && cfg.channel_id && getBotToken()) {
    try {
      const settings = getGuildSettings(guildId);
      const sent = await discordBotFetch<{ id: string }>(`/channels/${cfg.channel_id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          embeds: [
            {
              title: `تقييم ${targetLabel || 'السيرفر'} (${'★'.repeat(stars)}${'☆'.repeat(5 - stars)})`,
              description: comment.trim(),
              color: hexToDiscordColorInt(settings.embed_color),
              footer: { text: `بواسطة ${req.session!.username}` },
            },
          ],
        }),
      });
      msgId = sent.id;
    } catch {
      // ignore
    }
  }
  const review = createReviewRecord({
    guild_id: guildId,
    author_id: req.session!.user_id,
    author_name: req.session!.username,
    rating: stars,
    comment: comment.trim(),
    target_label: targetLabel || 'السيرفر',
    discord_message_id: msgId,
    created_at: Date.now(),
  });
  res.json({ review });
});

// ==========================================
// 6. Auto-Replies & Custom Commands
// ==========================================

guildExtraRouter.get('/auto-replies', (req: GuildRequest, res: Response) => {
  res.json({ items: listAutoReplies(req.params['guildId']!) });
});

guildExtraRouter.post('/auto-replies', (req: GuildRequest, res: Response) => {
  const { triggerText, matchType, responseText, useEmbed } = req.body as {
    triggerText?: string;
    matchType?: string;
    responseText?: string;
    useEmbed?: boolean;
  };
  if (!triggerText?.trim() || !responseText?.trim()) {
    res.status(400).json({ error: 'كلمة التفعيل ونص الرد مطلوبان.' });
    return;
  }
  const item = createAutoReply(
    req.params['guildId']!,
    triggerText,
    matchType || 'contains',
    responseText,
    Boolean(useEmbed),
  );
  res.json({ item });
});

guildExtraRouter.patch('/auto-replies/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'المعرف غير صالح.' });
    return;
  }
  toggleAutoReply(req.params['guildId']!, id, Boolean(req.body?.enabled));
  res.json({ ok: true });
});

guildExtraRouter.delete('/auto-replies/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'المعرف غير صالح.' });
    return;
  }
  deleteAutoReply(req.params['guildId']!, id);
  res.json({ ok: true });
});

guildExtraRouter.get('/custom-commands', (req: GuildRequest, res: Response) => {
  res.json({ items: listCustomCommands(req.params['guildId']!) });
});

guildExtraRouter.post('/custom-commands', (req: GuildRequest, res: Response) => {
  const { commandName, description, responseText, useEmbed, requiredRoleId } = req.body as {
    commandName?: string;
    description?: string;
    responseText?: string;
    useEmbed?: boolean;
    requiredRoleId?: string;
  };
  if (!commandName?.trim() || !responseText?.trim()) {
    res.status(400).json({ error: 'اسم الأمر ونص الاستجابة مطلوبان.' });
    return;
  }
  const item = createCustomCommand(
    req.params['guildId']!,
    commandName,
    description || '',
    responseText,
    useEmbed !== false,
    isValidSnowflake(requiredRoleId) ? requiredRoleId : '',
  );
  res.json({ item });
});

guildExtraRouter.patch('/custom-commands/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'المعرف غير صالح.' });
    return;
  }
  toggleCustomCommand(req.params['guildId']!, id, Boolean(req.body?.enabled));
  res.json({ ok: true });
});

guildExtraRouter.delete('/custom-commands/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'المعرف غير صالح.' });
    return;
  }
  deleteCustomCommand(req.params['guildId']!, id);
  res.json({ ok: true });
});

// ==========================================
// 7. Moderation, Members & Channels
// ==========================================

guildExtraRouter.get('/members', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  if (!getBotToken()) {
    res.json({ members: [], error: 'يتطلب عرض الأعضاء ضبط DISCORD_BOT_TOKEN.' });
    return;
  }
  try {
    const rawMembers = await discordBotFetch<
      Array<{
        user: { id: string; username: string; global_name: string | null; avatar: string | null; bot?: boolean };
        nick: string | null;
        roles: string[];
        joined_at: string;
        communication_disabled_until?: string | null;
      }>
    >(`/guilds/${guildId}/members?limit=100`);

    const members = rawMembers.map((m) => ({
      id: m.user.id,
      username: m.user.username,
      displayName: m.nick || m.user.global_name || m.user.username,
      avatarUrl: buildAvatarUrl(m.user.id, m.user.avatar),
      isBot: Boolean(m.user.bot),
      roles: m.roles,
      joinedAt: m.joined_at,
      timedOutUntil: m.communication_disabled_until || null,
    }));
    res.json({ members });
  } catch (err) {
    res.status(400).json({
      members: [],
      error: err instanceof Error ? err.message : 'تعذر جلب الأعضاء (تأكد من تفعيل Server Members Intent).',
    });
  }
});

guildExtraRouter.post('/members/:userId/roles/:roleId', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { userId, roleId } = req.params;
  if (!isValidSnowflake(userId) || !isValidSnowflake(roleId)) {
    res.status(400).json({ error: 'معرف العضو أو الرتبة غير صالح.' });
    return;
  }
  try {
    await discordBotFetch(`/guilds/${guildId}/members/${userId}/roles/${roleId}`, { method: 'PUT' });
    addAuditLog({
      guild_id: guildId,
      category: 'roles',
      action: 'منح رتبة لعضو',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: userId,
      target_name: userId,
      details: `رتبة ${roleId}`,
      source: 'dashboard',
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'فشل منح الرتبة.' });
  }
});

guildExtraRouter.delete('/members/:userId/roles/:roleId', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { userId, roleId } = req.params;
  if (!isValidSnowflake(userId) || !isValidSnowflake(roleId)) {
    res.status(400).json({ error: 'معرف العضو أو الرتبة غير صالح.' });
    return;
  }
  try {
    await discordBotFetch(`/guilds/${guildId}/members/${userId}/roles/${roleId}`, { method: 'DELETE' });
    addAuditLog({
      guild_id: guildId,
      category: 'roles',
      action: 'سحب رتبة من عضو',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: userId,
      target_name: userId,
      details: `رتبة ${roleId}`,
      source: 'dashboard',
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'فشل سحب الرتبة.' });
  }
});

guildExtraRouter.get('/warnings', (req: GuildRequest, res: Response) => {
  res.json({ warnings: listWarnings(req.params['guildId']!) });
});

guildExtraRouter.post('/warnings', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { userId, username, reason, action, timeoutMinutes } = req.body as {
    userId?: string;
    username?: string;
    reason?: string;
    action?: 'warn' | 'timeout' | 'kick' | 'ban';
    timeoutMinutes?: number;
  };
  if (!isValidSnowflake(userId) || !reason?.trim()) {
    res.status(400).json({ error: 'معرف العضو الصالح والسبب مطلوبان.' });
    return;
  }

  const chosenAction = action || 'warn';
  try {
    if (chosenAction === 'timeout') {
      const mins = Math.max(1, Math.min(40320, Number(timeoutMinutes || 10)));
      const until = new Date(Date.now() + mins * 60_000).toISOString();
      await discordBotFetch(`/guilds/${guildId}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ communication_disabled_until: until }),
      });
    } else if (chosenAction === 'kick') {
      await discordBotFetch(`/guilds/${guildId}/members/${userId}`, { method: 'DELETE' });
    } else if (chosenAction === 'ban') {
      await discordBotFetch(`/guilds/${guildId}/bans/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({ delete_message_seconds: 0 }),
      });
    }
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر تنفيذ العقوبة في Discord (تحقق من الصلاحيات ورتبة البوت).',
    });
    return;
  }

  const warning = createWarning({
    guild_id: guildId,
    user_id: userId.trim(),
    username: username?.trim() || userId.trim(),
    moderator_id: req.session!.user_id,
    moderator_name: req.session!.username,
    reason: reason.trim(),
    action_taken: chosenAction,
  });

  addAuditLog({
    guild_id: guildId,
    category: 'protection',
    action: `إجراء إداري (${chosenAction})`,
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: userId.trim(),
    target_name: username?.trim() || userId.trim(),
    details: reason.trim(),
    source: 'dashboard',
  });

  res.json({ warning });
});

guildExtraRouter.delete('/warnings/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف التحذير غير صالح.' });
    return;
  }
  deleteWarning(req.params['guildId']!, id);
  res.json({ ok: true });
});

guildExtraRouter.post('/channels', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { name, type, parentId, topic, rateLimitPerUser } = req.body as {
    name?: string;
    type?: number;
    parentId?: string;
    topic?: string;
    rateLimitPerUser?: number;
  };
  if (!name?.trim()) {
    res.status(400).json({ error: 'اسم القناة مطلوب.' });
    return;
  }
  try {
    const created = await discordBotFetch<DiscordChannel>(`/guilds/${guildId}/channels`, {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim().slice(0, 100),
        type: typeof type === 'number' ? type : 0,
        parent_id: isValidSnowflake(parentId) ? parentId : undefined,
        topic: topic?.slice(0, 1000),
        rate_limit_per_user: typeof rateLimitPerUser === 'number' ? rateLimitPerUser : 0,
      }),
    });
    addAuditLog({
      guild_id: guildId,
      category: 'settings',
      action: 'إنشاء قناة في Discord',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: created.id,
      target_name: created.name,
      details: `نوع: ${created.type}`,
      source: 'dashboard',
    });
    res.json({ channel: created });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'فشل إنشاء القناة.' });
  }
});

guildExtraRouter.patch('/channels/:channelId', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const channelId = req.params['channelId']!;
  if (!isValidSnowflake(channelId)) {
    res.status(400).json({ error: 'معرف القناة غير صالح.' });
    return;
  }
  const { name, topic, rateLimitPerUser, lockEveryone } = req.body as {
    name?: string;
    topic?: string;
    rateLimitPerUser?: number;
    lockEveryone?: boolean;
  };
  try {
    const payload: Record<string, unknown> = {};
    if (name?.trim()) payload['name'] = name.trim().slice(0, 100);
    if (typeof topic === 'string') payload['topic'] = topic.slice(0, 1000);
    if (typeof rateLimitPerUser === 'number') payload['rate_limit_per_user'] = Math.max(0, Math.min(21600, rateLimitPerUser));
    if (typeof lockEveryone === 'boolean') {
      payload['permission_overwrites'] = [
        lockEveryone
          ? { id: guildId, type: 0, deny: '2048' }
          : { id: guildId, type: 0, allow: '2048' },
      ];
    }
    const updated = await discordBotFetch<DiscordChannel>(`/channels/${channelId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    res.json({ channel: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر تعديل القناة.' });
  }
});

guildExtraRouter.delete('/channels/:channelId', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const channelId = req.params['channelId']!;
  if (!isValidSnowflake(channelId)) {
    res.status(400).json({ error: 'معرف القناة غير صالح.' });
    return;
  }
  try {
    await discordBotFetch(`/channels/${channelId}`, { method: 'DELETE' });
    addAuditLog({
      guild_id: guildId,
      category: 'settings',
      action: 'حذف قناة من لوحة التحكم',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: channelId,
      target_name: channelId,
      details: 'تم حذف القناة من Discord',
      source: 'dashboard',
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر حذف القناة.' });
  }
});

// ==========================================
// 8. Scheduled Announcements, Events, Analytics, Backups
// ==========================================

guildExtraRouter.get('/announcements/scheduled', (req: GuildRequest, res: Response) => {
  res.json({ scheduled: listScheduledAnnouncements(req.params['guildId']!) });
});

guildExtraRouter.post('/announcements/scheduled', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { channelId, channelName, title, content, useEmbed, mentionType, embedColor, scheduledAt } = req.body as {
    channelId?: string;
    channelName?: string;
    title?: string;
    content?: string;
    useEmbed?: boolean;
    mentionType?: string;
    embedColor?: string;
    scheduledAt?: number;
  };
  if (!isValidSnowflake(channelId) || !content?.trim() || !Number.isFinite(Number(scheduledAt))) {
    res.status(400).json({ error: 'القناة الصالحة والمحتوى ووقت الجدولة مطلوبة.' });
    return;
  }
  const item = createScheduledAnnouncement({
    guild_id: guildId,
    channel_id: channelId,
    channel_name: channelName || channelId,
    title: title?.trim() || null,
    content: content.trim(),
    use_embed: useEmbed ? 1 : 0,
    mention_type: mentionType || 'none',
    embed_color: embedColor || '#C9A227',
    scheduled_at: Number(scheduledAt),
    created_by_id: req.session!.user_id,
    created_by_name: req.session!.username,
  });
  res.json({ item });
});

guildExtraRouter.delete('/announcements/scheduled/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'المعرف غير صالح.' });
    return;
  }
  deleteScheduledAnnouncement(req.params['guildId']!, id);
  res.json({ ok: true });
});

guildExtraRouter.get('/events', (req: GuildRequest, res: Response) => {
  res.json({ events: listServerEvents(req.params['guildId']!) });
});

guildExtraRouter.post('/events', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { title, description, channelId, mentionRoleId, eventAt, remindBeforeMinutes, createDiscordEvent } = req.body as {
    title?: string;
    description?: string;
    channelId?: string;
    mentionRoleId?: string;
    eventAt?: number;
    remindBeforeMinutes?: number;
    createDiscordEvent?: boolean;
  };
  if (!title?.trim() || !isValidSnowflake(channelId) || !Number.isFinite(Number(eventAt))) {
    res.status(400).json({ error: 'عنوان المناسبة والقناة الصالحة والموعد مطلوبون.' });
    return;
  }
  let discordEventId: string | null = null;
  if (createDiscordEvent && getBotToken()) {
    try {
      const startIso = new Date(Number(eventAt)).toISOString();
      const endIso = new Date(Number(eventAt) + 3_600_000).toISOString();
      const created = await discordBotFetch<{ id: string }>(`/guilds/${guildId}/scheduled-events`, {
        method: 'POST',
        body: JSON.stringify({
          name: title.trim().slice(0, 100),
          description: (description || '').slice(0, 1000),
          scheduled_start_time: startIso,
          scheduled_end_time: endIso,
          privacy_level: 2,
          entity_type: 3,
          entity_metadata: { location: 'Discord Server' },
        }),
      });
      discordEventId = created.id;
    } catch {
      // ignore if event creation fails
    }
  }
  const ev = createServerEvent({
    guild_id: guildId,
    title: title.trim(),
    description: description || '',
    channel_id: channelId,
    mention_role_id: isValidSnowflake(mentionRoleId) ? mentionRoleId : '',
    event_at: Number(eventAt),
    remind_before_minutes: Math.max(0, Number(remindBeforeMinutes ?? 15)),
    discord_event_id: discordEventId,
    created_by: req.session!.username,
  });
  res.json({ event: ev });
});

guildExtraRouter.delete('/events/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'المعرف غير صالح.' });
    return;
  }
  deleteServerEvent(req.params['guildId']!, id);
  res.json({ ok: true });
});

guildExtraRouter.get('/analytics', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const series = getActivitySeries(guildId, 14).reverse();
  const topMembers = listLeaderboard(guildId, 'xp').slice(0, 10);
  const overview = getGuildOverviewStats(guildId);
  const storeStats = getStoreAnalytics(guildId);
  const botRuntime = getBotRuntimeStatus();

  res.json({
    series,
    topMembers,
    overview,
    storeStats,
    botRuntime,
    aiConfigured: isGeminiConfigured(),
  });
});

// ==========================================
// 9. Server Backup & Restore Center
// ==========================================

guildExtraRouter.get('/backups', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({
    backups: listServerBackups(guildId),
    schedule: getBackupSchedule(guildId),
    restoreLogs: listBackupRestoreLogs(guildId),
    latestHealthyBackup: getLatestHealthyBackup(guildId),
  });
});

guildExtraRouter.post('/backups', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { name } = (req.body || {}) as { name?: string };
  try {
    const backup = await captureLiveServerBackup(
      guildId,
      name?.trim() || `نسخة يدوية ${new Date().toLocaleDateString('en-CA')}`,
      req.session!.username,
      'manual',
    );
    addAuditLog({
      guild_id: guildId,
      category: 'settings',
      action: 'إنشاء نسخة احتياطية للسيرفر',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: String(backup.id),
      target_name: backup.name,
      details: `${backup.categories_count} تصنيف · ${backup.channels_count} قناة · ${backup.roles_count} رتبة`,
      source: 'dashboard',
    });
    res.json({ backup });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر إنشاء النسخة الاحتياطية للسيرفر.',
    });
  }
});

guildExtraRouter.put('/backups/schedule', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const updated = upsertBackupSchedule(guildId, req.body || {});
  addAuditLog({
    guild_id: guildId,
    category: 'settings',
    action: 'تحديث جدولة النسخ الاحتياطي التلقائي',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'النسخ التلقائي',
    details: updated.enabled ? `كل ${updated.interval_hours} ساعة (الاحتفاظ بـ ${updated.max_keep})` : 'متوقف',
    source: 'dashboard',
  });
  res.json({ schedule: updated });
});

guildExtraRouter.post('/backups/:id/preview', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف النسخة الاحتياطية غير صالح.' });
    return;
  }
  try {
    const preview = await previewBackupRestore(guildId, id);
    res.json({ preview });
  } catch (err) {
    res.status(404).json({
      error: err instanceof Error ? err.message : 'النسخة الاحتياطية غير موجودة.',
    });
  }
});

guildExtraRouter.post('/backups/:id/restore', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف النسخة الاحتياطية غير صالح.' });
    return;
  }
  const body = (req.body || {}) as {
    restoreRoles?: boolean;
    restoreChannels?: boolean;
    restorePermissions?: boolean;
    restoreGuildSettings?: boolean;
    restoreBotConfig?: boolean;
    safeMode?: boolean;
  };
  try {
    const result = await executeBackupRestore(
      guildId,
      id,
      req.session!.user_id,
      req.session!.username,
      {
        restoreRoles: body.restoreRoles !== false,
        restoreChannels: body.restoreChannels !== false,
        restorePermissions: body.restorePermissions !== false,
        restoreGuildSettings: Boolean(body.restoreGuildSettings),
        restoreBotConfig: body.restoreBotConfig !== false,
        safeMode: body.safeMode !== false,
      },
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'فشل تنفيذ استعادة النسخة الاحتياطية.',
    });
  }
});

guildExtraRouter.delete('/backups/:id', (req: GuildRequest, res: Response) => {
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف النسخة الاحتياطية غير صالح.' });
    return;
  }
  deleteServerBackup(req.params['guildId']!, id);
  res.json({ ok: true });
});

// ==========================================
// 10. Anti-Nuke Incidents & Emergency Lockdown
// ==========================================

guildExtraRouter.get('/protection/incidents', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({
    incidents: listSecurityIncidents(guildId),
    latestHealthyBackup: getLatestHealthyBackup(guildId),
    isGuildOwner: Boolean(req.isGuildOwner),
  });
});

guildExtraRouter.post('/protection/emergency-lock', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { reason } = (req.body || {}) as { reason?: string };
  try {
    const result = await activateEmergencyLockdown(
      guildId,
      req.session!.user_id,
      req.session!.username,
      reason?.trim() || 'تفعيل القفل الطارئ من لوحة الحماية',
    );
    res.json({
      ...result,
      config: getProtectionConfig(guildId),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر تفعيل القفل الطارئ.',
    });
  }
});

guildExtraRouter.post('/protection/emergency-unlock', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  try {
    const result = await deactivateEmergencyLockdown(
      guildId,
      req.session!.user_id,
      req.session!.username,
    );
    res.json({
      ...result,
      config: getProtectionConfig(guildId),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر إلغاء القفل الطارئ.',
    });
  }
});

guildExtraRouter.post('/protection/incidents/:id/resolve', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف الحادث الأمني غير صالح.' });
    return;
  }
  const updated = resolveSecurityIncident(guildId, id, req.session!.username);
  if (!updated) {
    res.status(404).json({ error: 'الحادث الأمني غير موجود.' });
    return;
  }
  res.json({ incident: updated });
});

guildExtraRouter.post('/protection/incidents/:id/mitigate-actor', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const id = parsePositiveInt(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'معرف الحادث الأمني غير صالح.' });
    return;
  }
  if (!req.isGuildOwner) {
    res.status(403).json({
      error: 'هذا الإجراء الحساس مخصص لمالك السيرفر (Server Owner) فقط ويتطلب تأكيده المباشر.',
    });
    return;
  }

  const { mode, confirm } = (req.body || {}) as {
    mode?: 'strip_admin_roles' | 'quarantine';
    confirm?: boolean;
  };
  if (confirm !== true) {
    res.status(400).json({ error: 'يجب تأكيد الإجراء الحساس صراحةً قبل التنفيذ.' });
    return;
  }

  const incident = listSecurityIncidents(guildId).find((i) => i.id === id);
  if (!incident) {
    res.status(404).json({ error: 'الحادث الأمني غير موجود.' });
    return;
  }

  const actorId = incident.actor_id;
  if (!actorId || !/^\d{15,22}$/.test(actorId) || actorId === req.session!.user_id) {
    res.status(400).json({ error: 'لا يوجد منفذ قابل للعزل في هذا الحادث أو لا يمكن تنفيذ الإجراء على المالك.' });
    return;
  }

  if (!getBotToken()) {
    res.status(400).json({ error: 'يجب ضبط توكن البوت لتنفيذ إجراء العزل في Discord.' });
    return;
  }

  try {
    if (mode === 'quarantine') {
      const prot = getProtectionConfig(guildId);
      if (!prot.quarantine_role_id) {
        res.status(400).json({ error: 'يرجى تحديد رتبة العزل (Quarantine Role) في إعدادات الحماية أولاً.' });
        return;
      }
      await discordBotFetch(`/guilds/${guildId}/members/${actorId}/roles/${prot.quarantine_role_id}`, {
        method: 'PUT',
      });
    } else {
      const DANGEROUS_MASK = 0x8n | 0x20n | 0x10000000n | 0x10n | 0x4n | 0x2n;
      const [roles, member] = await Promise.all([
        discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`),
        discordBotFetch<{ roles: string[] }>(`/guilds/${guildId}/members/${actorId}`),
      ]);
      const roleMap = new Map(roles.map((r) => [r.id, r]));
      const adminRoleIds = member.roles.filter((rid) => {
        const role = roleMap.get(rid);
        if (!role || role.managed || role.name === '@everyone') return false;
        try {
          return (BigInt(role.permissions || '0') & DANGEROUS_MASK) !== 0n;
        } catch {
          return false;
        }
      });

      for (const rid of adminRoleIds) {
        await discordBotFetch(`/guilds/${guildId}/members/${actorId}/roles/${rid}`, {
          method: 'DELETE',
        });
      }
    }

    const resolved = resolveSecurityIncident(guildId, incident.id, req.session!.username);
    addAuditLog({
      guild_id: guildId,
      category: 'protection',
      action: mode === 'quarantine' ? 'عزل منفذ مشبوه بتأكيد المالك' : 'سحب الرتب الإدارية لمنفذ مشبوه بتأكيد المالك',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: actorId,
      target_name: incident.actor_name,
      details: `حادث #${incident.id} · ${incident.event_type}`,
      source: 'dashboard',
    });

    res.json({ ok: true, incident: resolved });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر تنفيذ الإجراء على العضو (تأكد من أن رتبة البوت أعلى).',
    });
  }
});

// ==========================================
// AI Control Center - Bot Monitoring & Diagnostics
// ==========================================

guildExtraRouter.get('/diagnostics/summary', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const client = getBotClient();
  const botStatus = getBotRuntimeStatus();
  const commands = getAllCommandStats();
  const modules = getBotModulesStatus(guildId);
  const dbHealth = checkDatabaseHealth();
  const resources = getSystemResourceMetrics();
  const audit = auditBotListenersAndIntents(client);
  const alerts = generateSystemAlerts(client, guildId);

  res.json({
    botStatus,
    commands,
    modules,
    dbHealth,
    resources,
    audit,
    alerts,
    timestamp: Date.now(),
  });
});

guildExtraRouter.get('/diagnostics/logs', (req: GuildRequest, res: Response) => {
  const level = typeof req.query['level'] === 'string' ? req.query['level'] : undefined;
  const limit = Math.min(200, Math.max(10, Number(req.query['limit'] || 100)));
  const logs = getLiveBotLogs(limit, level);
  res.json({ logs });
});

guildExtraRouter.post('/diagnostics/logs/clear', (_req: GuildRequest, res: Response) => {
  clearDiagnosticLogs();
  res.json({ ok: true });
});

guildExtraRouter.post('/diagnostics/test-command', async (req: GuildRequest, res: Response) => {
  const { commandName } = req.body as { commandName?: string };
  if (!commandName) {
    res.status(400).json({ error: 'اسم الأمر مطلوب.' });
    return;
  }
  const result = await testSlashCommandDryRun(commandName);
  res.json(result);
});

guildExtraRouter.post('/diagnostics/test-all-commands', async (_req: GuildRequest, res: Response) => {
  const results = await testAllSlashCommands();
  res.json(results);
});

guildExtraRouter.post('/diagnostics/health-check', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const client = getBotClient();
  const health = await runFullHealthCheck(client, guildId);
  res.json(health);
});

guildExtraRouter.post('/diagnostics/ai-diagnose', async (req: GuildRequest, res: Response) => {
  const { errorMessage, errorDetails, commandName, moduleName } = req.body as {
    errorMessage?: string;
    errorDetails?: string;
    commandName?: string;
    moduleName?: string;
  };

  if (!errorMessage?.trim()) {
    res.status(400).json({ error: 'نص الخطأ المراد تشخيصه مطلوب.' });
    return;
  }

  try {
    const client = getBotClient();
    const systemContext = {
      botOnline: Boolean(client && client.isReady()),
      ping: client && client.isReady() ? client.ws.ping : -1,
      resources: getSystemResourceMetrics(),
      dbHealth: checkDatabaseHealth(),
    };

    const diagnosis = await diagnoseBotErrorWithAi({
      errorMessage,
      errorDetails,
      commandName,
      moduleName,
      systemContext,
    });

    res.json({ diagnosis });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'فشل تحليل الخطأ بالذكاء الاصطناعي.',
    });
  }
});

// ==========================================
// AI Server Manager - Natural Language Admin
// ==========================================

guildExtraRouter.post('/ai-manager/plan', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { prompt, lang } = req.body as { prompt?: string; lang?: string };

  if (!prompt || !prompt.trim()) {
    res.status(400).json({ error: 'الرجاء إدخال الأمر أو التعليمات المطلوبة.' });
    return;
  }

  try {
    const [channels, roles] = await Promise.all([
      discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`).catch(() => []),
      discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`).catch(() => []),
    ]);

    const plan = await planServerManagement(
      guildId,
      prompt.trim(),
      {
        channels,
        roles,
      },
      lang || 'ar',
    );

    res.json({ plan });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'فشل إنشاء خطة إدارة السيرفر بالذكاء الاصطناعي.',
    });
  }
});

guildExtraRouter.post('/ai-manager/execute', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { planId } = req.body as { planId?: string };

  if (!planId) {
    res.status(400).json({ error: 'معرف الخطة مطلوب لتنفيذها.' });
    return;
  }

  try {
    const execution = await executeServerManagerPlan(guildId, planId, {
      userId: req.session!.user_id,
      username: req.session!.username,
    });

    res.json(execution);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'فشل تنفيذ خطة إدارة السيرفر.',
    });
  }
});

// ==========================================
// SABROBOT AI Autopilot (Protected by guild access middleware)
// ==========================================

guildExtraRouter.get('/autopilot/overview', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json(getAutopilotOverview(guildId));
});

guildExtraRouter.put('/autopilot/config', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const body = (req.body || {}) as {
    enabled?: boolean;
    mode?: string;
    anti_raid_auto?: boolean;
    anti_spam_auto?: boolean;
    anti_nuke_auto?: boolean;
    auto_slowmode_enabled?: boolean;
    auto_slowmode_seconds?: number;
    alert_channel_id?: string;
    notify_owner_dm?: boolean;
    report_frequency?: string;
  };
  const updated = updateAutopilotConfig(
    guildId,
    body,
    req.session ? { userId: req.session.user_id, username: req.session.username } : undefined,
  );
  res.json({ success: true, config: updated });
});

guildExtraRouter.post('/autopilot/scan', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  try {
    const scan = await runLiveSecurityScan(guildId);
    res.json({ scan, overview: getAutopilotOverview(guildId) });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'تعذر إجراء الفحص الأمني المباشر عبر Discord API.',
    });
  }
});

guildExtraRouter.post('/autopilot/analyze', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { eventId } = (req.body || {}) as { eventId?: number };
  const parsedEventId = eventId !== undefined ? parsePositiveInt(eventId) ?? undefined : undefined;
  try {
    const result = await analyzeAutopilotWithAi(guildId, parsedEventId);
    res.json({ success: true, ...result, overview: getAutopilotOverview(guildId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر تحليل الأحداث بالذكاء الاصطناعي.',
    });
  }
});

guildExtraRouter.get('/autopilot/events', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const category = typeof req.query['category'] === 'string' ? req.query['category'] : undefined;
  const severity = typeof req.query['severity'] === 'string' ? req.query['severity'] : undefined;
  const limit = typeof req.query['limit'] === 'string' ? Number(req.query['limit']) : 60;
  res.json({ events: listAutopilotEvents(guildId, { category, severity, limit }) });
});

guildExtraRouter.patch('/autopilot/events/:eventId', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const eventId = parsePositiveInt(req.params['eventId']);
  const { status } = (req.body || {}) as { status?: 'open' | 'mitigated' | 'dismissed' };
  if (!eventId || !status) {
    res.status(400).json({ error: 'بيانات تحديث الحدث غير صالحة.' });
    return;
  }
  const updated = updateAutopilotEventStatus(guildId, eventId, status);
  if (!updated) {
    res.status(404).json({ error: 'الحدث غير موجود.' });
    return;
  }
  res.json({ success: true, event: updated });
});

guildExtraRouter.get('/autopilot/rules', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({ rules: listAutopilotRules(guildId) });
});

guildExtraRouter.post('/autopilot/rules', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  try {
    const rule = createAutopilotRule(guildId, req.body || {});
    res.status(201).json({ success: true, rule });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر إنشاء القاعدة.',
    });
  }
});

guildExtraRouter.put('/autopilot/rules/:ruleId', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const ruleId = parsePositiveInt(req.params['ruleId']);
  if (!ruleId) {
    res.status(400).json({ error: 'معرف القاعدة غير صالح.' });
    return;
  }
  const updated = updateAutopilotRule(guildId, ruleId, req.body || {});
  if (!updated) {
    res.status(404).json({ error: 'القاعدة غير موجودة.' });
    return;
  }
  res.json({ success: true, rule: updated });
});

guildExtraRouter.delete('/autopilot/rules/:ruleId', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const ruleId = parsePositiveInt(req.params['ruleId']);
  if (!ruleId) {
    res.status(400).json({ error: 'معرف القاعدة غير صالح.' });
    return;
  }
  const deleted = deleteAutopilotRule(guildId, ruleId);
  if (!deleted) {
    res.status(404).json({ error: 'القاعدة غير موجودة.' });
    return;
  }
  res.json({ success: true });
});

guildExtraRouter.get('/autopilot/proposals', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({ proposals: listAutopilotProposals(guildId, 50) });
});

guildExtraRouter.post('/autopilot/proposals', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const body = (req.body || {}) as {
    title?: string;
    description?: string;
    action_type?: AutopilotProposalAction;
    target_channel_id?: string;
    target_channel_name?: string;
    seconds?: number;
  };
  if (!body.action_type || !body.title?.trim()) {
    res.status(400).json({ error: 'عنوان الإجراء ونوعه مطلوبان.' });
    return;
  }
  if (body.target_channel_id && !isValidSnowflake(body.target_channel_id)) {
    res.status(400).json({ error: 'معرف القناة غير صالح.' });
    return;
  }
  try {
    const proposal = createAutopilotProposal({
      guild_id: guildId,
      title: body.title.trim(),
      description: (body.description || '').trim() || 'إجراء أمني مُضاف يدوياً عبر AI Autopilot.',
      action_type: body.action_type,
      target_channel_id: body.target_channel_id || null,
      target_channel_name: body.target_channel_name || null,
      params: body.seconds ? { seconds: Number(body.seconds) } : {},
      requested_by: req.session?.username || 'admin',
    });
    res.status(201).json({ success: true, proposal });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر إنشاء المقترح الأمني.',
    });
  }
});

guildExtraRouter.post('/autopilot/proposals/:proposalId/execute', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const proposalId = parsePositiveInt(req.params['proposalId']);
  const { confirmed } = (req.body || {}) as { confirmed?: boolean };
  if (!proposalId) {
    res.status(400).json({ error: 'معرف الإجراء غير صالح.' });
    return;
  }
  try {
    const result = await executeAutopilotProposal(
      guildId,
      proposalId,
      { userId: req.session!.user_id, username: req.session!.username },
      Boolean(confirmed),
    );
    res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر تنفيذ الإجراء عبر Discord API.',
    });
  }
});

guildExtraRouter.post('/autopilot/proposals/:proposalId/reject', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const proposalId = parsePositiveInt(req.params['proposalId']);
  if (!proposalId) {
    res.status(400).json({ error: 'معرف الإجراء غير صالح.' });
    return;
  }
  const updated = rejectAutopilotProposal(guildId, proposalId, req.session?.username || 'admin');
  if (!updated) {
    res.status(404).json({ error: 'الإجراء غير موجود أو سبق التعامل معه.' });
    return;
  }
  res.json({ success: true, proposal: updated });
});

guildExtraRouter.get('/autopilot/reports', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({ reports: listAutopilotReports(guildId, 20) });
});

guildExtraRouter.post('/autopilot/reports/generate', async (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const { period, withAi } = (req.body || {}) as { period?: 'daily' | 'weekly'; withAi?: boolean };
  const safePeriod = period === 'weekly' ? 'weekly' : 'daily';
  try {
    const report = await generateAutopilotReport(guildId, safePeriod, Boolean(withAi));
    res.status(201).json({ success: true, report });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'تعذر توليد التقرير.',
    });
  }
});

// ==========================================
// Real Anti-Nuke & Anti-Abuse Engine Endpoints
// (Protected by requireAuth + requireGuildAccess via guildExtraRouter)
// ==========================================

guildExtraRouter.get('/anti-nuke/policy', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  res.json({ policy: getAntiNukePolicy(guildId) });
});

guildExtraRouter.put('/anti-nuke/policy', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const policy = updateAntiNukePolicy(guildId, body);
  addAuditLog({
    guild_id: guildId,
    category: 'protection',
    action: 'تحديث سياسة Anti-Nuke',
    actor_id: req.session?.user_id || null,
    actor_name: req.session?.username || 'admin',
    target_id: guildId,
    target_name: 'Anti-Nuke Policy',
    details: `النافذة: ${policy.window_seconds}ث · حذف قنوات: ${policy.max_channel_deletes} · إنشاء قنوات: ${policy.max_channel_creates} · حذف رتب: ${policy.max_role_deletes} · عقاب: ${policy.punish_action}`,
    source: 'dashboard',
  });
  res.json({ success: true, policy });
});

guildExtraRouter.get('/anti-nuke/events', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const event_type = typeof req.query['event_type'] === 'string' ? req.query['event_type'] : undefined;
  const severity = typeof req.query['severity'] === 'string' ? req.query['severity'] : undefined;
  const actor_id = typeof req.query['actor_id'] === 'string' ? req.query['actor_id'] : undefined;
  const limit = typeof req.query['limit'] === 'string' ? Number(req.query['limit']) : 80;
  res.json({ events: listAntiNukeEvents(guildId, { limit, event_type, severity, actor_id }) });
});

guildExtraRouter.patch('/anti-nuke/events/:eventId', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const eventId = parsePositiveInt(req.params['eventId']);
  const { status } = (req.body || {}) as { status?: string };
  if (!eventId || (status !== 'open' && status !== 'resolved' && status !== 'dismissed')) {
    res.status(400).json({ error: 'معرف الحدث أو الحالة غير صالحة.' });
    return;
  }
  const updated = updateAntiNukeEventStatus(guildId, eventId, status);
  if (!updated) {
    res.status(404).json({ error: 'الحدث الأمني غير موجود.' });
    return;
  }
  res.json({ success: true, event: updated });
});

guildExtraRouter.get('/anti-nuke/trusted', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const policy = getAntiNukePolicy(guildId);
  res.json({
    trusted_user_ids: policy.trusted_user_ids,
    trusted_bot_ids: policy.trusted_bot_ids,
    trusted_hard_cap_multiplier: policy.trusted_hard_cap_multiplier,
  });
});

guildExtraRouter.put('/anti-nuke/trusted', (req: GuildRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
    trusted_user_ids?: unknown;
    trusted_bot_ids?: unknown;
    trusted_hard_cap_multiplier?: unknown;
  };
  const updated = updateAntiNukePolicy(guildId, {
    trusted_user_ids: body.trusted_user_ids,
    trusted_bot_ids: body.trusted_bot_ids,
    trusted_hard_cap_multiplier: body.trusted_hard_cap_multiplier,
  });
  addAuditLog({
    guild_id: guildId,
    category: 'protection',
    action: 'تحديث قائمة الموثوقين Anti-Nuke',
    actor_id: req.session?.user_id || null,
    actor_name: req.session?.username || 'admin',
    target_id: guildId,
    target_name: 'Trusted List',
    details: `مضاعف الحد الأقصى: ${updated.trusted_hard_cap_multiplier}× (بدون استثناء مفتوح)`,
    source: 'dashboard',
  });
  res.json({
    success: true,
    trusted_user_ids: updated.trusted_user_ids,
    trusted_bot_ids: updated.trusted_bot_ids,
    trusted_hard_cap_multiplier: updated.trusted_hard_cap_multiplier,
  });
});


