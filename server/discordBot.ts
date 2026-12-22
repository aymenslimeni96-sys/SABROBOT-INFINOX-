import {
  ActivityType,
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  type Guild,
  type GuildMember,
  type Message,
  type PartialGuildMember,
  type TextChannel,
} from 'discord.js';
import {
  addAuditLog,
  claimTicketRecord,
  closeTicketRecord,
  countOpenTicketsForUser,
  createTicketRecord,
  db,
  getGuildSettings,
  getLogConfig,
  getProtectionConfig,
  getRoleAutomation,
  getTicketByChannelId,
  getTicketConfig,
  getWelcomeConfig,
} from './db.ts';
import {
  addGiveawayEntry,
  completeGiveaway,
  createReviewRecord,
  createSuggestionRecord,
  getEconomyConfig,
  getOrCreateWallet,
  getReviewConfig,
  getSuggestionConfig,
  listAutoReplies,
  listCustomCommands,
  listDueBackupSchedules,
  listDueEventReminders,
  listDueGiveaways,
  listDueScheduledAnnouncements,
  listEconomyShopItems,
  listGiveawayEntries,
  listLevelRewards,
  markEventReminderSent,
  markScheduledAnnouncement,
  recordDailyActivity,
  voteSuggestion,
  xpRequiredForLevel,
} from './dbExtra.ts';
import { captureLiveServerBackup } from './backupService.ts';
import { discordBotFetch, getBotToken, hexToDiscordColorInt } from './discordApi.ts';
import { buildHelpEmbed, buildVipActionRow, handleSlashCommand, SLASH_COMMANDS_JSON } from './slashCommands.ts';
import { parseWelcomeCardDesign } from '../shared/welcomePresets.ts';
import { parsePositiveInt, pickRandom } from '../shared/urlSafety.ts';
import { renderWelcomeCardPng } from './welcomeCard.ts';
import { recordCommandExecution, recordDiagnosticLog } from './botDiagnostics.ts';
import {
  evaluateActorTrust,
  evaluateMessageSpam,
  getAntiNukePolicy,
  handleChannelCreateSecurity,
  handleChannelDeleteSecurity,
  handleMemberBanSecurity,
  handleMemberKickCheckSecurity,
  handleRoleCreateSecurity,
  handleRoleDeleteSecurity,
  handleRoleUpdateSecurity,
  recordAdminAbuseHit,
  recordAntiNukeEvent,
} from './antiNukeEngine.ts';

let botClient: Client | null = null;
let botReady = false;
let botError: string | null = null;
let botStartedAt: number | null = null;
let schedulerStarted = false;

const joinTimestamps = new Map<string, number[]>();

function mapActivityType(type: string): ActivityType {
  switch (type) {
    case 'PLAYING':
      return ActivityType.Playing;
    case 'LISTENING':
      return ActivityType.Listening;
    case 'COMPETING':
      return ActivityType.Competing;
    default:
      return ActivityType.Watching;
  }
}

function formatTemplate(
  template: string,
  member: GuildMember | PartialGuildMember,
): string {
  const guildName = member.guild.name;
  const memberCount = String(member.guild.memberCount || '');
  const username = member.user?.username || 'عضو';
  return template
    .replace(/\{user\}/g, `<@${member.id}>`)
    .replace(/\{username\}/g, username)
    .replace(/\{server\}/g, guildName)
    .replace(/\{count\}/g, memberCount)
    .replace(/\{memberCount\}/g, memberCount);
}

async function sendLogToChannel(
  guildId: string,
  channelId: string,
  title: string,
  description: string,
  colorHex = '#C9A227',
): Promise<void> {
  if (!botClient || !botReady || !channelId) return;
  try {
    const guild = botClient.guilds.cache.get(guildId);
    const channel = guild?.channels.cache.get(channelId);
    if (channel && channel.isTextBased()) {
      const embed = new EmbedBuilder()
        .setColor(hexToDiscordColorInt(colorHex))
        .setTitle(title)
        .setDescription(description)
        .setTimestamp()
        .setFooter({ text: 'SABROBOT Logs' });
      await (channel as TextChannel).send({ embeds: [embed] });
    }
  } catch {
    // Ignore channel permission errors when logging
  }
}

export function getBotClient(): Client | null {
  return botClient;
}

export function getBotRuntimeStatus() {
  return {
    configured: Boolean(getBotToken()),
    online: Boolean(botClient && botReady),
    tag: botClient?.user?.tag || null,
    id: botClient?.user?.id || null,
    avatar: botClient?.user?.displayAvatarURL() || null,
    guildCount: botClient?.guilds.cache.size ?? 0,
    ping: botClient && botReady ? botClient.ws.ping : null,
    uptimeMs: botStartedAt ? Date.now() - botStartedAt : null,
    error: botError,
  };
}

export function getBotCachedGuilds(): Array<{
  id: string;
  name: string;
  icon: string | null;
  ownerId: string;
  memberCount: number;
}> {
  if (!botClient) return [];
  return Array.from(botClient.guilds.cache.values()).map((g) => ({
    id: g.id,
    name: g.name,
    icon: g.icon,
    ownerId: g.ownerId,
    memberCount: g.memberCount || 0,
  }));
}

export function updateBotPresence(guildId: string): void {
  if (!botClient || !botReady || !botClient.user) return;
  const settings = getGuildSettings(guildId);
  botClient.user.setPresence({
    activities: [
      {
        name: settings.activity_text || 'سيرفركم | SABROBOT',
        type: mapActivityType(settings.activity_type),
      },
    ],
    status: 'online',
  });
}

export function setGlobalBotPresence(
  activityType: string,
  activityText: string,
  status: 'online' | 'idle' | 'dnd' = 'online',
): boolean {
  if (!botClient || !botReady || !botClient.user) return false;
  botClient.user.setPresence({
    activities: [
      {
        name: activityText.trim() || 'سيرفركم | SABROBOT',
        type: mapActivityType(activityType),
      },
    ],
    status,
  });
  return true;
}

async function runBackgroundScheduler(): Promise<void> {
  if (!getBotToken()) return;
  const now = Date.now();

  // 0. Prune stale in-memory security tracker entries (>10m old)
  const pruneMap = (map: Map<string, number[]>, maxAgeMs: number) => {
    for (const [key, timestamps] of map.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < maxAgeMs);
      if (fresh.length === 0) {
        map.delete(key);
      } else if (fresh.length !== timestamps.length) {
        map.set(key, fresh);
      }
    }
  };
  pruneMap(joinTimestamps, 10 * 60_000);

  // 1. Due Scheduled Announcements
  const dueAnnouncements = listDueScheduledAnnouncements(now);
  for (const item of dueAnnouncements) {
    try {
      const mentionPrefix =
        item.mention_type === 'everyone' ? '@everyone\n' : item.mention_type === 'here' ? '@here\n' : '';
      const payload = item.use_embed
        ? {
            content: mentionPrefix.trim() || undefined,
            embeds: [
              {
                title: item.title || undefined,
                description: item.content,
                color: hexToDiscordColorInt(item.embed_color),
                footer: { text: `إعلان مجدول بواسطة ${item.created_by_name} · SABROBOT` },
                timestamp: new Date().toISOString(),
              },
            ],
          }
        : { content: `${mentionPrefix}${item.content}` };

      const sent = await discordBotFetch<{ id: string }>(`/channels/${item.channel_id}/messages`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      markScheduledAnnouncement(item.id, 'sent', sent.id, null);
      addAuditLog({
        guild_id: item.guild_id,
        category: 'announcements',
        action: 'إرسال إعلان مجدول تلقائياً',
        actor_id: item.created_by_id,
        actor_name: item.created_by_name,
        target_id: item.channel_id,
        target_name: `#${item.channel_name}`,
        details: item.title || item.content.slice(0, 80),
        source: 'scheduler',
      });
    } catch (err) {
      markScheduledAnnouncement(
        item.id,
        'failed',
        null,
        err instanceof Error ? err.message : 'فشل الإرسال المجدول',
      );
    }
  }

  // 2. Due Giveaways
  const dueGiveaways = listDueGiveaways(now);
  for (const gw of dueGiveaways) {
    const entries = listGiveawayEntries(gw.id);
    const winners = pickRandom(entries, gw.winners_count);
    const winnerIds = winners.map((w) => w.user_id);
    completeGiveaway(gw.id, winnerIds);

    try {
      const settings = getGuildSettings(gw.guild_id);
      const winnerText =
        winnerIds.length > 0
          ? `الفائزون: ${winnerIds.map((id) => `<@${id}>`).join(' ، ')}`
          : 'لم يشارك أي عضو في هذا السحب.';

      await discordBotFetch(`/channels/${gw.channel_id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: winnerIds.length > 0 ? winnerIds.map((id) => `<@${id}>`).join(' ') : undefined,
          embeds: [
            {
              title: `انتهى السحب: ${gw.prize}`,
              description: `${winnerText}\nإجمالي المشاركين: ${entries.length}`,
              color: hexToDiscordColorInt(settings.embed_color),
              footer: { text: 'SABROBOT Giveaways' },
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      });
    } catch {
      // Winner IDs are already persisted; ignore Discord channel permission errors
    }
  }

  // 3. Due Event Reminders
  const dueEvents = listDueEventReminders(now);
  for (const ev of dueEvents) {
    try {
      const settings = getGuildSettings(ev.guild_id);
      const mention = ev.mention_role_id ? `<@&${ev.mention_role_id}>` : undefined;
      await discordBotFetch(`/channels/${ev.channel_id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: mention,
          embeds: [
            {
              title: `تذكير مناسبة: ${ev.title}`,
              description: `${ev.description || 'موعد المناسبة اقترب!'}\nموعد البدء: <t:${Math.floor(ev.event_at / 1000)}:F>`,
              color: hexToDiscordColorInt(settings.embed_color),
              footer: { text: 'SABROBOT Events' },
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      });
      markEventReminderSent(ev.id, ev.event_at <= now);
    } catch {
      markEventReminderSent(ev.id, false);
    }
  }

  // 4. Due Automatic Periodic Server Backups
  const dueBackups = listDueBackupSchedules(now);
  for (const sched of dueBackups) {
    try {
      const label = `نسخة تلقائية ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
      const bk = await captureLiveServerBackup(sched.guild_id, label, 'SABROBOT Auto-Backup', 'auto');
      addAuditLog({
        guild_id: sched.guild_id,
        category: 'settings',
        action: 'إنشاء نسخة احتياطية تلقائية',
        actor_id: 'scheduler',
        actor_name: 'SABROBOT',
        target_id: String(bk.id),
        target_name: bk.name,
        details: `${bk.channels_count} قناة · ${bk.roles_count} رتبة`,
        source: 'scheduler',
      });
    } catch {
      // Ignore transient guild errors
    }
  }
}

export async function startDiscordBot(): Promise<void> {
  if (!schedulerStarted) {
    schedulerStarted = true;
    setInterval(() => {
      void runBackgroundScheduler();
    }, 15_000);
  }

  const token = getBotToken();
  if (!token) {
    botError = null;
    return;
  }

  if (botClient && botReady) return;
  await connectDiscordClient(token);
}

export async function reconnectDiscordBot(newToken?: string): Promise<void> {
  if (newToken) {
    process.env['DISCORD_BOT_TOKEN'] = newToken.trim();
  }
  if (botClient) {
    try {
      await botClient.destroy().catch(() => {});
    } catch {
      // ignore
    }
    botClient = null;
    botReady = false;
  }
  const token = getBotToken();
  if (!token) {
    botError = null;
    return;
  }
  await connectDiscordClient(token);
}

function registerBotEventHandlers(client: Client): void {
  client.once(Events.ClientReady, async () => {
    botReady = true;
    botError = null;
    botStartedAt = Date.now();
    console.log(`[SABROBOT] Discord Gateway connected as ${client.user?.tag}`);
    recordDiagnosticLog('gateway', 'Gateway', `تم الاتصال بنجاح بـ Discord كـ ${client.user?.tag || 'SABROBOT'} وجاري مزامنة الأوامر.`);
    client.user?.setPresence({
      activities: [{ name: 'سيرفركم | SABROBOT', type: ActivityType.Watching }],
      status: 'online',
    });

    if (client.application) {
      await client.application.commands.set(SLASH_COMMANDS_JSON).catch((err) => {
        console.warn('[SABROBOT] Failed to register global slash commands:', err?.message || err);
        recordDiagnosticLog('warn', 'Commands', `تعذر تسجيل الأوامر العامة: ${err?.message || err}`);
      });
    }

    for (const guild of client.guilds.cache.values()) {
      await guild.commands.set(SLASH_COMMANDS_JSON).catch((err) => {
        console.warn(`[SABROBOT] Failed to register slash commands in guild ${guild.id}:`, err?.message || err);
      });
    }
  });

  client.on(Events.GuildCreate, async (guild) => {
    recordDiagnosticLog('info', 'Guild', `تمت إضافة البوت إلى سيرفر جديد: ${guild.name} (${guild.id})`, undefined, guild.id);
    await guild.commands.set(SLASH_COMMANDS_JSON).catch(() => {});
  });

  client.on('error', (err) => {
    botError = err.message;
    recordDiagnosticLog('error', 'Gateway', `خطأ في اتصال Gateway: ${err.message}`, err.stack);
    console.error('[SABROBOT] Gateway error:', err.message);
  });

  // Member Join: Anti-raid + Auto-role + Welcome + Activity + Logs
  client.on('guildMemberAdd', async (member) => {
    try {
      const guildId = member.guild.id;
      recordDailyActivity(guildId, 'joins_count', 1);

    const settings = getGuildSettings(guildId);
    const protection = getProtectionConfig(guildId);
    const welcome = getWelcomeConfig(guildId);
    const roleAuto = getRoleAutomation(guildId);
    const logCfg = getLogConfig(guildId);

    if (protection.anti_raid_enabled) {
      const now = Date.now();
      const windowMs = protection.raid_window_seconds * 1000;
      const list = (joinTimestamps.get(guildId) || []).filter((ts) => now - ts < windowMs);
      list.push(now);
      joinTimestamps.set(guildId, list);

      if (list.length >= protection.raid_join_threshold) {
        try {
          if (protection.quarantine_role_id) {
            await member.roles.add(protection.quarantine_role_id, 'SABROBOT Anti-Raid Quarantine');
          } else if (member.kickable) {
            await member.kick('SABROBOT Anti-Raid Protection');
          }
          addAuditLog({
            guild_id: guildId,
            category: 'protection',
            action: 'تدخل الحماية ضد الغارات (Anti-Raid)',
            actor_id: client.user?.id || null,
            actor_name: 'SABROBOT',
            target_id: member.id,
            target_name: member.user.username,
            details: `تجاوز حد الانضمام (${list.length} أعضاء خلال ${protection.raid_window_seconds} ثانية)`,
            source: 'bot',
          });
          await sendLogToChannel(
            guildId,
            logCfg.moderation_channel_id || settings.mod_log_channel_id,
            'تنبيه مكافحة الغارات (Anti-Raid)',
            `تم اتخاذ إجراء بحق <@${member.id}> (${member.user.username}) لتجاوز حد الانضمام المفاجئ.`,
            settings.embed_color,
          );
          return;
        } catch {
          // Ignore if missing permissions
        }
      }
    }

    const autoRoleId =
      member.user.bot && roleAuto.bot_auto_role_id
        ? roleAuto.bot_auto_role_id
        : roleAuto.auto_role_enabled && roleAuto.auto_role_id
          ? roleAuto.auto_role_id
          : welcome.auto_role_id;

    if (autoRoleId) {
      try {
        await member.roles.add(autoRoleId, 'SABROBOT Auto-Role');
      } catch {
        // Ignore missing permission
      }
    }

    if (welcome.welcome_enabled && welcome.welcome_channel_id) {
      try {
        const ch = member.guild.channels.cache.get(welcome.welcome_channel_id);
        if (ch && ch.isTextBased()) {
          const cardDesign = parseWelcomeCardDesign(welcome.card_config_json);
          const text = formatTemplate(welcome.welcome_message, member);
          const mentionPrefix = cardDesign.mentionUser ? `<@${member.id}> ` : '';

          let attachment: AttachmentBuilder | null = null;
          if (cardDesign.welcomeMode !== 'message_only') {
            const pngBuffer = await renderWelcomeCardPng(cardDesign, {
              username: member.user.username,
              displayName: member.displayName || member.user.globalName || member.user.username,
              avatarUrl: member.user.displayAvatarURL({ extension: 'png', size: 256 }),
              serverName: member.guild.name,
              memberCount: member.guild.memberCount || 1,
              joinedAt: member.joinedAt || new Date(),
              accountCreatedAt: member.user.createdAt,
            });
            attachment = new AttachmentBuilder(pngBuffer, { name: 'welcome.png' });
          }

          if (cardDesign.welcomeMode === 'image_only') {
            await (ch as TextChannel).send({
              content: cardDesign.mentionUser ? `<@${member.id}>` : undefined,
              files: attachment ? [attachment] : undefined,
            });
          } else if (cardDesign.messageStyle === 'embed' || welcome.welcome_embed_enabled) {
            const embed = new EmbedBuilder()
              .setColor(hexToDiscordColorInt(settings.embed_color))
              .setTitle(welcome.welcome_embed_title || 'مرحباً بك')
              .setDescription(text)
              .setThumbnail(member.user.displayAvatarURL())
              .setTimestamp();
            if (attachment) {
              embed.setImage('attachment://welcome.png');
            } else if (welcome.welcome_embed_image) {
              embed.setImage(welcome.welcome_embed_image);
            }
            await (ch as TextChannel).send({
              content: mentionPrefix.trim() || undefined,
              embeds: [embed],
              files: attachment ? [attachment] : undefined,
            });
          } else {
            await (ch as TextChannel).send({
              content: text || mentionPrefix.trim() || undefined,
              files: attachment ? [attachment] : undefined,
            });
          }
        }
      } catch (err) {
        console.warn('[SABROBOT] Welcome send warning:', err instanceof Error ? err.message : err);
      }
    }

    if (welcome.dm_welcome_enabled && welcome.dm_welcome_message) {
      try {
        await member.send(formatTemplate(welcome.dm_welcome_message, member));
      } catch {
        // Ignore closed DMs
      }
    }

    addAuditLog({
      guild_id: guildId,
      category: 'members',
      action: 'انضمام عضو جديد',
      actor_id: member.id,
      actor_name: member.user.username,
      target_id: member.id,
      target_name: member.user.username,
      details: `انضم إلى السيرفر (العدد: ${member.guild.memberCount})`,
      source: 'bot',
    });
    await sendLogToChannel(
      guildId,
      logCfg.member_join_leave_channel_id,
      'انضمام عضو جديد',
      `انضم العضو <@${member.id}> (${member.user.username}) إلى السيرفر.`,
      settings.embed_color,
    );
    } catch (err) {
      console.warn('[SABROBOT] guildMemberAdd warning:', err instanceof Error ? err.message : err);
    }
  });

  // Member Leave
  client.on('guildMemberRemove', async (member) => {
    try {
      const guildId = member.guild.id;
      const settings = getGuildSettings(guildId);
      const welcome = getWelcomeConfig(guildId);
      const logCfg = getLogConfig(guildId);

    if (welcome.leave_enabled && welcome.leave_channel_id) {
      try {
        const ch = member.guild.channels.cache.get(welcome.leave_channel_id);
        if (ch && ch.isTextBased()) {
          await (ch as TextChannel).send({ content: formatTemplate(welcome.leave_message, member) });
        }
      } catch {
        // Ignore
      }
    }

    addAuditLog({
      guild_id: guildId,
      category: 'members',
      action: 'مغادرة عضو',
      actor_id: member.id,
      actor_name: member.user?.username || 'عضو',
      target_id: member.id,
      target_name: member.user?.username || 'عضو',
      details: 'غادر السيرفر',
      source: 'bot',
    });
    await sendLogToChannel(
      guildId,
      logCfg.member_join_leave_channel_id,
      'مغادرة عضو',
      `غادر العضو ${member.user?.username || member.id} السيرفر.`,
      settings.embed_color,
    );

    // Check Audit Logs asynchronously to confirm if this removal was a real Kick (Anti-Nuke / Mass-Kick)
    void handleMemberKickCheckSecurity(
      member.guild,
      member.id,
      member.user?.username || member.id,
    ).catch((err) => {
      console.warn('[Anti-Nuke] kick check warning:', err instanceof Error ? err.message : err);
    });
    } catch (err) {
      console.warn('[SABROBOT] guildMemberRemove warning:', err instanceof Error ? err.message : err);
    }
  });

  // Message Create: Protection, XP & Economy, Auto-Replies, Custom & Built-in Commands
  client.on('messageCreate', async (message: Message) => {
    try {
      if (!message.guild || message.author.bot) return;
      const guildId = message.guild.id;
      recordDailyActivity(guildId, 'messages_count', 1);

    const settings = getGuildSettings(guildId);
    const protection = getProtectionConfig(guildId);
    const logCfg = getLogConfig(guildId);

    const antiNukePolicy = getAntiNukePolicy(guildId);
    const trust = evaluateActorTrust({
      actorId: message.author.id,
      guildOwnerId: message.guild.ownerId,
      botUserId: client.user?.id,
      policy: antiNukePolicy,
    });
    const isExempt = trust.exempt;

    if (!isExempt) {
      if (protection.anti_spam_enabled) {
        const spamEval = evaluateMessageSpam({
          guildId,
          userId: message.author.id,
          content: message.content || '',
          policy: {
            spam_max_messages: antiNukePolicy.spam_max_messages * (trust.level === 'trusted' ? trust.multiplier : 1),
            spam_window_seconds: antiNukePolicy.spam_window_seconds,
            spam_link_burst_max: antiNukePolicy.spam_link_burst_max * (trust.level === 'trusted' ? trust.multiplier : 1),
            spam_punish_action: antiNukePolicy.spam_punish_action,
          },
        });
        if (spamEval.triggered) {
          try {
            const actions: string[] = [];
            if (message.deletable) {
              await message.delete().catch(() => {});
              actions.push('حذف الرسالة');
            }
            const botMe = message.guild.members.me;
            if (
              (spamEval.recommendedPenalty === 'delete_and_timeout' ||
                spamEval.recommendedPenalty === 'strip_and_timeout') &&
              message.member &&
              botMe?.permissions.has(PermissionFlagsBits.ModerateMembers) &&
              message.member.moderatable
            ) {
              await message.member
                .timeout(10 * 60 * 1000, `SABROBOT Anti-Spam: ${spamEval.reason}`)
                .catch(() => {});
              actions.push('تايم آوت 10 دقائق');
            }
            if (
              spamEval.recommendedPenalty === 'strip_and_timeout' &&
              message.member &&
              botMe?.permissions.has(PermissionFlagsBits.ManageRoles) &&
              message.member.roles.highest.position < botMe.roles.highest.position
            ) {
              const removable = message.member.roles.cache.filter(
                (r) => r.id !== guildId && !r.managed && r.position < botMe.roles.highest.position,
              );
              if (removable.size > 0) {
                await message.member.roles.remove(removable, `SABROBOT Anti-Spam: ${spamEval.reason}`).catch(() => {});
                actions.push(`سحب ${removable.size} رتبة`);
              }
            }

            const abuse = recordAdminAbuseHit(guildId, message.author.id, 'spam', antiNukePolicy.window_seconds * 1000);
            const reasonLabel =
              spamEval.reason === 'link_burst'
                ? 'تكرار روابط مزعجة'
                : spamEval.reason === 'duplicate_messages'
                  ? 'تكرار رسائل متطابقة'
                  : `تجاوز ${antiNukePolicy.spam_max_messages} رسائل خلال ${antiNukePolicy.spam_window_seconds}ث`;

            recordAntiNukeEvent({
              guild_id: guildId,
              event_type: spamEval.reason === 'link_burst' ? 'link_spam' : 'spam',
              severity: spamEval.reason === 'link_burst' ? 'high' : 'medium',
              actor_id: message.author.id,
              actor_name: message.author.username,
              actor_confirmed: true,
              target_type: 'channel',
              target_id: message.channel.id,
              target_name: `#${'name' in message.channel && message.channel.name ? message.channel.name : message.channel.id}`,
              risk_score: Math.max(40, abuse.totalScore * 10),
              evidence: {
                spamReason: spamEval.reason,
                count: spamEval.count,
                hasLink: spamEval.hasLink,
                trustLevel: trust.level,
                penalty: spamEval.recommendedPenalty,
              },
              action_taken: actions.join(' + ') || reasonLabel,
            });

            addAuditLog({
              guild_id: guildId,
              category: 'protection',
              action: 'رصد سبام تلقائي',
              actor_id: message.author.id,
              actor_name: message.author.username,
              target_id: message.channel.id,
              target_name: 'قناة نصية',
              details: `${reasonLabel} — ${actions.join(' + ') || 'تم الرصد'}`,
              source: 'bot',
            });
            await sendLogToChannel(
              guildId,
              logCfg.moderation_channel_id || settings.mod_log_channel_id,
              'رصد سبام',
              `تم التعامل مع سبام من <@${message.author.id}> في <#${message.channel.id}> (${reasonLabel}).`,
              settings.embed_color,
            );
            return;
          } catch {
            // Ignore transient Discord API errors
          }
        }
      }

      if (protection.anti_links_enabled) {
        const urlMatches = message.content.match(/https?:\/\/([^\s/]+)/gi);
        if (urlMatches && urlMatches.length > 0) {
          const allowed = protection.allowed_domains
            .split(/[\s,]+/)
            .map((d) => d.trim().toLowerCase())
            .filter(Boolean);
          const hasDisallowed = urlMatches.some((rawUrl) => {
            try {
              const host = new URL(rawUrl).hostname.toLowerCase();
              return !allowed.some((d) => host === d || host.endsWith(`.${d}`));
            } catch {
              return true;
            }
          });
          if (hasDisallowed) {
            try {
              if (message.deletable) await message.delete();
              addAuditLog({
                guild_id: guildId,
                category: 'protection',
                action: 'منع رابط غير مصرح',
                actor_id: message.author.id,
                actor_name: message.author.username,
                target_id: message.channel.id,
                target_name: 'قناة نصية',
                details: 'تم حذف رسالة تحتوي على رابط خارجي',
                source: 'bot',
              });
              return;
            } catch {
              // Ignore
            }
          }
        }
      }

      if (protection.bad_words_enabled && protection.bad_words_list.trim()) {
        const words = protection.bad_words_list
          .split(/[\n,]+/)
          .map((w) => w.trim().toLowerCase())
          .filter(Boolean);
        const lower = message.content.toLowerCase();
        if (words.some((w) => lower.includes(w))) {
          try {
            if (message.deletable) await message.delete();
            addAuditLog({
              guild_id: guildId,
              category: 'protection',
              action: 'حذف كلمة محظورة',
              actor_id: message.author.id,
              actor_name: message.author.username,
              target_id: message.channel.id,
              target_name: 'قناة نصية',
              details: 'تم تفعيل فلتر الكلمات المحظورة',
              source: 'bot',
            });
            return;
          } catch {
            // Ignore
          }
        }
      }
    }

    // XP & Virtual Currency Earning
    const eco = getEconomyConfig(guildId);
    const wallet = getOrCreateWallet(guildId, message.author.id, message.author.username);
    const nowMs = Date.now();
    const cooldownMs = eco.xp_cooldown_seconds * 1000;
    if (nowMs - wallet.last_xp_at >= cooldownMs) {
      const gainedXp = eco.xp_enabled ? eco.xp_per_message : 0;
      const gainedPts = eco.currency_enabled ? eco.points_per_message : 0;
      const nextXp = wallet.xp + gainedXp;
      let nextLevel = wallet.level;
      while (nextXp >= xpRequiredForLevel(nextLevel + 1)) {
        nextLevel++;
      }
      db.prepare(
        'UPDATE member_wallets SET xp = ?, level = ?, balance = balance + ?, messages_count = messages_count + 1, last_xp_at = ? WHERE guild_id = ? AND user_id = ?',
      ).run(nextXp, nextLevel, gainedPts, nowMs, guildId, message.author.id);

      if (gainedXp > 0) recordDailyActivity(guildId, 'xp_earned', gainedXp);

      if (nextLevel > wallet.level && eco.xp_enabled) {
        const levelMsg = eco.levelup_message
          .replace(/\{user\}/g, `<@${message.author.id}>`)
          .replace(/\{level\}/g, String(nextLevel));
        try {
          const targetCh = eco.levelup_channel_id
            ? message.guild.channels.cache.get(eco.levelup_channel_id)
            : message.channel;
          if (targetCh && targetCh.isTextBased()) {
            await (targetCh as TextChannel).send(levelMsg);
          }
          const rewards = listLevelRewards(guildId).filter((r) => r.level <= nextLevel);
          for (const r of rewards) {
            if (message.member && !message.member.roles.cache.has(r.role_id)) {
              await message.member.roles.add(r.role_id, `SABROBOT Level ${nextLevel} Reward`).catch(() => {});
            }
          }
        } catch {
          // Ignore
        }
      }
    } else {
      db.prepare('UPDATE member_wallets SET messages_count = messages_count + 1 WHERE guild_id = ? AND user_id = ?').run(
        guildId,
        message.author.id,
      );
    }

    // Direct Public Chat Triggers for /vip, /help, اوامر, الأوامر, etc.
    const rawTrimmed = message.content.trim();
    const normalizedChat = rawTrimmed.toLowerCase();
    const isVipOrHelpChat =
      normalizedChat === 'اوامر' ||
      normalizedChat === 'الاوامر' ||
      normalizedChat === 'الأوامر' ||
      normalizedChat === 'أوامر' ||
      normalizedChat === 'help' ||
      normalizedChat === 'commands' ||
      normalizedChat === 'vip' ||
      normalizedChat === '/vip' ||
      normalizedChat === '/help' ||
      normalizedChat === '!vip' ||
      normalizedChat === '!help' ||
      normalizedChat === '!اوامر' ||
      normalizedChat === '!الاوامر' ||
      normalizedChat === '!أوامر';

    if (isVipOrHelpChat) {
      recordDailyActivity(guildId, 'commands_count', 1);
      const isVip = normalizedChat.includes('vip');
      await message.reply({
        embeds: [buildHelpEmbed(guildId, isVip)],
        components: [buildVipActionRow()],
      });
      return;
    }

    const isAntiHackChat =
      normalizedChat === 'مكافحة الهكرز' ||
      normalizedChat === 'مكافحه الهكرز' ||
      normalizedChat === 'الهكرز' ||
      normalizedChat === 'هكرز' ||
      normalizedChat === '/hackers' ||
      normalizedChat === '!hackers' ||
      normalizedChat === 'حماية' ||
      normalizedChat === 'الحماية';

    if (isAntiHackChat) {
      recordDailyActivity(guildId, 'commands_count', 1);
      const isLive = protection.anti_hackers_enabled !== 0 || protection.anti_nuke_enabled !== 0;
      const embed = new EmbedBuilder()
        .setColor(hexToDiscordColorInt(settings.embed_color || '#C9A227'))
        .setTitle('🛡️ حالة زر ونظام مكافحة الهكرز | SABROBOT Anti-Hackers')
        .setDescription(
          `**حالة الدرع الحالي:** ${isLive ? '🟢 **شغال ونشط 100% (السيرفر محمي بالكامل)**' : '🔴 **معطل**'}\n\n` +
          `• **حماية القنوات:** إذا قام أي مخرب بحذف قناة يتم استعادتها فوراً بنفس الاسم والصلاحيات والتصنيف والمكان!\n` +
          `• **عقاب المخربين:** يتم سحب جميع رتب المخرب فوراً وعزله بالتايم آوت 28 يوماً حتى لو كانت رتبته عالية!\n` +
          `• **إشعار فوري:** إرسال رسالة تنبيه طارئة لمالك السيرفر في الخاص فور وقوع أي محاولة تخريب.`
        )
        .setFooter({ text: 'SABROBOT Anti-Hackers & Anti-Nuke Shield 🛡️' })
        .setTimestamp();
      await message.reply({ embeds: [embed], components: [buildVipActionRow()] });
      return;
    }

    const prefix = settings.prefix || '!';

    if (!message.content.startsWith(prefix)) {
      const lowerContent = message.content.trim().toLowerCase();
      const autoReplies = listAutoReplies(guildId).filter((ar) => ar.enabled === 1);
      for (const ar of autoReplies) {
        const trig = ar.trigger_text.toLowerCase();
        const matched = ar.match_type === 'exact' ? lowerContent === trig : lowerContent.includes(trig);
        if (matched) {
          db.prepare('UPDATE auto_replies SET uses_count = uses_count + 1 WHERE id = ?').run(ar.id);
          const replyText = ar.response_text
            .replace(/\{user\}/g, `<@${message.author.id}>`)
            .replace(/\{server\}/g, message.guild.name);
          if (ar.use_embed) {
            const embed = new EmbedBuilder()
              .setColor(hexToDiscordColorInt(settings.embed_color))
              .setDescription(replyText);
            await message.reply({ embeds: [embed] });
          } else {
            await message.reply(replyText);
          }
          return;
        }
      }
      return;
    }

    // Prefix & Custom Commands
    const args = message.content.slice(prefix.length).trim().split(/\s+/);
    const cmd = args.shift()?.toLowerCase();
    if (!cmd) return;
    recordDailyActivity(guildId, 'commands_count', 1);

    // Check Custom Commands first
    const customCmd = listCustomCommands(guildId).find((c) => c.enabled === 1 && c.command_name === cmd);
    if (customCmd) {
      if (customCmd.required_role_id && !message.member?.roles.cache.has(customCmd.required_role_id)) {
        await message.reply('لا تملك الرتبة المطلوبة لاستخدام هذا الأمر.');
        return;
      }
      db.prepare('UPDATE custom_commands SET uses_count = uses_count + 1 WHERE id = ?').run(customCmd.id);
      const out = customCmd.response_text
        .replace(/\{user\}/g, `<@${message.author.id}>`)
        .replace(/\{server\}/g, message.guild.name);
      if (customCmd.use_embed) {
        await message.reply({
          embeds: [new EmbedBuilder().setColor(hexToDiscordColorInt(settings.embed_color)).setDescription(out)],
        });
      } else {
        await message.reply(out);
      }
      return;
    }

    if (cmd === 'ping') {
      await message.reply(`سرعة استجابة SABROBOT: \`${client.ws.ping}ms\``);
    } else if (
      cmd === 'help' ||
      cmd === 'vip' ||
      cmd === 'اوامر' ||
      cmd === 'الاوامر' ||
      cmd === 'أوامر' ||
      cmd === 'commands'
    ) {
      const isVip = cmd === 'vip';
      await message.reply({
        embeds: [buildHelpEmbed(guildId, isVip)],
        components: [buildVipActionRow()],
      });
    } else if (cmd === 'rank' || cmd === 'level') {
      const w = getOrCreateWallet(guildId, message.author.id, message.author.username);
      const nextReq = xpRequiredForLevel(w.level + 1);
      await message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(hexToDiscordColorInt(settings.embed_color))
            .setTitle(`بطاقة مستوى ${message.author.username}`)
            .setDescription(`المستوى الحالي: **${w.level}**\nنقاط الخبرة: **${w.xp} / ${nextReq} XP**\nالرسائل: **${w.messages_count}**`),
        ],
      });
    } else if (cmd === 'balance' || cmd === 'bal') {
      const w = getOrCreateWallet(guildId, message.author.id, message.author.username);
      await message.reply(`رصيدك الحالي: **${w.balance}** ${eco.currency_symbol} ${eco.currency_name}`);
    } else if (cmd === 'daily') {
      const w = getOrCreateWallet(guildId, message.author.id, message.author.username);
      const dayMs = 24 * 60 * 60 * 1000;
      if (nowMs - w.last_daily_at < dayMs) {
        const hrs = Math.ceil((dayMs - (nowMs - w.last_daily_at)) / 3_600_000);
        await message.reply(`لقد استلمت مكافأتك اليومية بالفعل. عُد بعد حوالي **${hrs}** ساعة.`);
        return;
      }
      db.prepare('UPDATE member_wallets SET balance = balance + ?, last_daily_at = ? WHERE guild_id = ? AND user_id = ?').run(
        eco.daily_reward,
        nowMs,
        guildId,
        message.author.id,
      );
      await message.reply(`تمت إضافة **${eco.daily_reward}** ${eco.currency_symbol} ${eco.currency_name} إلى رصيدك!`);
    } else if (cmd === 'shop') {
      const items = listEconomyShopItems(guildId);
      if (items.length === 0) {
        await message.reply('المتجر الداخلي فارغ حالياً.');
        return;
      }
      const lines = items.map(
        (it) => `**#${it.id}** · ${it.name} — **${it.price}** ${eco.currency_symbol} ${it.description ? `(${it.description})` : ''}`,
      );
      await message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(hexToDiscordColorInt(settings.embed_color))
            .setTitle('متجر النقاط الداخلي')
            .setDescription(lines.join('\n') + `\n\nللشراء اكتب: \`${prefix}buy رقم_العنصر\``),
        ],
      });
    } else if (cmd === 'buy') {
      const itemId = parsePositiveInt(args[0]);
      if (!itemId) {
        await message.reply(`يرجى كتابة رقم عنصر صحيح: \`${prefix}buy رقم_العنصر\``);
        return;
      }
      const items = listEconomyShopItems(guildId);
      const item = items.find((i) => i.id === itemId);
      if (!item) {
        await message.reply('لم يتم العثور على عنصر بهذا الرقم.');
        return;
      }
      const w = getOrCreateWallet(guildId, message.author.id, message.author.username);
      if (w.balance < item.price) {
        await message.reply(`رصيدك غير كافٍ. تحتاج إلى **${item.price}** ${eco.currency_symbol}.`);
        return;
      }
      db.prepare('UPDATE member_wallets SET balance = balance - ? WHERE guild_id = ? AND user_id = ?').run(
        item.price,
        guildId,
        message.author.id,
      );
      if (item.role_id && message.member) {
        await message.member.roles.add(item.role_id, `SABROBOT Shop Purchase: ${item.name}`).catch(() => {});
      }
      await message.reply(`تم شراء **${item.name}** بنجاح مقابل **${item.price}** ${eco.currency_symbol}!`);
    } else if (cmd === 'suggest') {
      const text = args.join(' ').trim();
      const sCfg = getSuggestionConfig(guildId);
      if (!sCfg.enabled || !sCfg.channel_id) {
        await message.reply('نظام الاقتراحات غير مفعّل في هذا السيرفر.');
        return;
      }
      if (!text) {
        await message.reply(`يرجى كتابة اقتراحك بعد الأمر: \`${prefix}suggest الفكرة\``);
        return;
      }
      const ch = message.guild.channels.cache.get(sCfg.channel_id);
      if (!ch || !ch.isTextBased()) {
        await message.reply('تعذر الوصول إلى قناة الاقتراحات المحددة.');
        return;
      }
      const record = createSuggestionRecord({
        guild_id: guildId,
        channel_id: sCfg.channel_id,
        message_id: null,
        author_id: message.author.id,
        author_name: message.author.username,
        content: text,
        status: 'pending',
        admin_note: '',
        upvotes: 0,
        downvotes: 0,
        created_at: Date.now(),
      });
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`sabrobot_suggest_up:${record.id}`).setLabel('موافق (0)').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`sabrobot_suggest_down:${record.id}`).setLabel('معارض (0)').setStyle(ButtonStyle.Secondary),
      );
      const sent = await (ch as TextChannel).send({
        embeds: [
          new EmbedBuilder()
            .setColor(hexToDiscordColorInt(settings.embed_color))
            .setTitle(`اقتراح #${record.id}`)
            .setDescription(text)
            .addFields({ name: 'الحالة', value: 'قيد المراجعة' })
            .setFooter({ text: `مقدم من ${message.author.username}` })
            .setTimestamp(),
        ],
        components: [row],
      });
      db.prepare('UPDATE suggestions SET message_id = ? WHERE id = ?').run(sent.id, record.id);
      await message.reply(`تم نشر اقتراحك #${record.id} في <#${sCfg.channel_id}> للتصويت!`);
    } else if (cmd === 'rate') {
      const rCfg = getReviewConfig(guildId);
      if (!rCfg.enabled) {
        await message.reply('نظام التقييمات متوقف حالياً.');
        return;
      }
      const stars = Math.max(1, Math.min(5, Number(args[0]) || 5));
      const comment = args.slice(1).join(' ').trim() || 'تقييم ممتاز';
      let msgId: string | null = null;
      if (rCfg.channel_id) {
        const ch = message.guild.channels.cache.get(rCfg.channel_id);
        if (ch && ch.isTextBased()) {
          const sent = await (ch as TextChannel).send({
            embeds: [
              new EmbedBuilder()
                .setColor(hexToDiscordColorInt(settings.embed_color))
                .setTitle(`تقييم جديد (${'★'.repeat(stars)}${'☆'.repeat(5 - stars)})`)
                .setDescription(comment)
                .setFooter({ text: `بواسطة ${message.author.username}` })
                .setTimestamp(),
            ],
          });
          msgId = sent.id;
        }
      }
      createReviewRecord({
        guild_id: guildId,
        author_id: message.author.id,
        author_name: message.author.username,
        rating: stars,
        comment,
        target_label: 'السيرفر',
        discord_message_id: msgId,
        created_at: Date.now(),
      });
      await message.reply(`شكراً لتقييمك (${stars}/5)! تم تسجيل التقييم بنجاح.`);
    }
    } catch (err) {
      console.warn('[SABROBOT] messageCreate handler warning:', err instanceof Error ? err.message : err);
    }
  });

  client.on('messageDelete', async (message) => {
    try {
      if (!message.guild || message.author?.bot) return;
      const logCfg = getLogConfig(message.guild.id);
      const settings = getGuildSettings(message.guild.id);
      addAuditLog({
        guild_id: message.guild.id,
        category: 'messages',
        action: 'حذف رسالة',
        actor_id: message.author?.id || null,
        actor_name: message.author?.username || 'غير معروف',
        target_id: message.channelId,
        target_name: 'قناة نصية',
        details: message.content ? message.content.slice(0, 200) : 'محتوى غير مخزن مؤقتاً',
        source: 'bot',
      });
      await sendLogToChannel(
        message.guild.id,
        logCfg.message_delete_channel_id,
        'حذف رسالة',
        `تم حذف رسالة للعضو ${message.author ? `<@${message.author.id}>` : 'غير معروف'} في <#${message.channelId}>.${message.content ? `\nالمحتوى: ${message.content.slice(0, 400)}` : ''}`,
        settings.embed_color,
      );
    } catch (err) {
      console.warn('[SABROBOT] messageDelete warning:', err instanceof Error ? err.message : err);
    }
  });

  // Interactive Slash Commands & Buttons: Slash Commands, Tickets, Giveaways, Suggestions
  client.on('interactionCreate', async (interaction) => {
    try {
      if (interaction.isChatInputCommand() && interaction.guild) {
        const start = performance.now();
        try {
          await handleSlashCommand(interaction, client, botStartedAt, sendLogToChannel);
          const duration = Math.round(performance.now() - start);
          recordCommandExecution(interaction.commandName, true, duration, undefined, interaction.guild.id);
        } catch (cmdErr) {
          const duration = Math.round(performance.now() - start);
          const msg = cmdErr instanceof Error ? cmdErr.message : String(cmdErr);
          recordCommandExecution(interaction.commandName, false, duration, msg, interaction.guild.id);
        }
        return;
      }
      if (!interaction.isButton() || !interaction.guild) return;
      const guildId = interaction.guild.id;
      const settings = getGuildSettings(guildId);

      if (interaction.customId === 'sabrobot_open_ticket' || interaction.customId.startsWith('sabrobot_open_ticket:')) {
        const ticketCfg = getTicketConfig(guildId);
        if (!ticketCfg.enabled) {
          await interaction.reply({ content: 'نظام التذاكر متوقف حالياً في هذا السيرفر.', ephemeral: true });
          return;
        }
        const openCount = countOpenTicketsForUser(guildId, interaction.user.id);
        if (openCount >= ticketCfg.max_open_per_user) {
          await interaction.reply({
            content: `لديك بالفعل ${openCount} تذكرة مفتوحة. يرجى إغلاقها قبل فتح تذكرة جديدة.`,
            ephemeral: true,
          });
          return;
        }

        let departmentLabel = 'دعم عام';
        if (interaction.customId.includes(':')) {
          const idx = Number(interaction.customId.split(':')[1]);
          try {
            const extras = JSON.parse(ticketCfg.extra_buttons_json || '[]') as Array<{ label?: string }>;
            if (Array.isArray(extras) && extras[idx]?.label) {
              departmentLabel = String(extras[idx].label).slice(0, 60);
            }
          } catch {
            // ignore
          }
        }

        try {
          const validSupportRole =
            ticketCfg.support_role_id && interaction.guild.roles.cache.has(ticketCfg.support_role_id)
              ? ticketCfg.support_role_id
              : '';
          const categoryChannel = ticketCfg.category_id
            ? interaction.guild.channels.cache.get(ticketCfg.category_id)
            : undefined;
          const validParentId =
            categoryChannel && categoryChannel.type === ChannelType.GuildCategory ? categoryChannel.id : undefined;

          const permOverwrites: Array<{ id: string; allow?: bigint[]; deny?: bigint[] }> = [
            { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            {
              id: interaction.user.id,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.AttachFiles,
              ],
            },
          ];
          if (validSupportRole) {
            permOverwrites.push({
              id: validSupportRole,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.AttachFiles,
              ],
            });
          }
          if (client.user) {
            permOverwrites.push({
              id: client.user.id,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ManageChannels,
              ],
            });
          }

          const safeName = `ticket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || interaction.user.id.slice(-4)}`;
          const ticketChannel = await interaction.guild.channels.create({
            name: safeName,
            type: ChannelType.GuildText,
            parent: validParentId,
            permissionOverwrites: permOverwrites,
          });

        const record = createTicketRecord({
          guild_id: guildId,
          channel_id: ticketChannel.id,
          user_id: interaction.user.id,
          username: interaction.user.username,
          subject: `${departmentLabel} - ${interaction.user.username}`,
          status: 'open',
          claimed_by: null,
          created_at: Date.now(),
          closed_at: null,
          transcript: null,
        });

        const buttons: ButtonBuilder[] = [];
        if (ticketCfg.support_can_claim !== 0) {
          buttons.push(
            new ButtonBuilder()
              .setCustomId('sabrobot_claim_ticket')
              .setLabel('استلام التذكرة')
              .setStyle(ButtonStyle.Primary),
          );
        }
        buttons.push(
          new ButtonBuilder()
            .setCustomId('sabrobot_close_ticket')
            .setLabel('إغلاق التذكرة')
            .setStyle(ButtonStyle.Danger),
        );
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
        const welcomeMsg = ticketCfg.welcome_ticket_message.replace(/\{user\}/g, `<@${interaction.user.id}>`);

        const embed = new EmbedBuilder()
          .setColor(hexToDiscordColorInt(ticketCfg.panel_color || settings.embed_color))
          .setTitle(`تذكرة #${record.id} · ${departmentLabel}`)
          .setDescription(welcomeMsg)
          .setFooter({ text: 'SABROBOT Support Desk' })
          .setTimestamp();

        await ticketChannel.send({
          content: ticketCfg.support_role_id ? `<@${interaction.user.id}> <@&${ticketCfg.support_role_id}>` : `<@${interaction.user.id}>`,
          embeds: [embed],
          components: [row],
        });

        if (ticketCfg.log_channel_id) {
          await sendLogToChannel(
            guildId,
            ticketCfg.log_channel_id,
            `فتح تذكرة جديدة #${record.id}`,
            `العضو: <@${interaction.user.id}> (${interaction.user.username})\nالقسم: **${departmentLabel}**\nالقناة: <#${ticketChannel.id}>`,
            ticketCfg.panel_color || settings.embed_color,
          );
        }

        addAuditLog({
          guild_id: guildId,
          category: 'tickets',
          action: 'فتح تذكرة جديدة',
          actor_id: interaction.user.id,
          actor_name: interaction.user.username,
          target_id: ticketChannel.id,
          target_name: `#${ticketChannel.name}`,
          details: `تذكرة #${record.id} (${departmentLabel})`,
          source: 'bot',
        });

        await interaction.reply({
          content: `تم إنشاء تذكرتك بنجاح: <#${ticketChannel.id}>`,
          ephemeral: true,
        });
      } catch (err) {
        await interaction.reply({
          content: `تعذر إنشاء قناة التذكرة: ${err instanceof Error ? err.message : 'خطأ في الصلاحيات'}`,
          ephemeral: true,
        });
      }
    } else if (interaction.customId === 'sabrobot_claim_ticket') {
      const ticketCfg = getTicketConfig(guildId);
      const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
      const isSupport =
        member?.permissions.has(PermissionFlagsBits.Administrator) ||
        member?.permissions.has(PermissionFlagsBits.ManageGuild) ||
        (ticketCfg.support_role_id ? member?.roles.cache.has(ticketCfg.support_role_id) : false);
      if (!isSupport) {
        await interaction.reply({ content: 'استلام التذاكر متاح لفريق الدعم الفني والإدارة فقط.', ephemeral: true });
        return;
      }
      const existing = getTicketByChannelId(interaction.channelId);
      if (existing) {
        claimTicketRecord(existing.id, interaction.user.username);
      }
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(hexToDiscordColorInt(ticketCfg.panel_color || settings.embed_color))
            .setDescription(`تم استلام هذه التذكرة بواسطة <@${interaction.user.id}> لمتابعة الطلب.`),
        ],
      });
    } else if (interaction.customId === 'sabrobot_close_ticket') {
      const ticketCfg = getTicketConfig(guildId);
      const existing = getTicketByChannelId(interaction.channelId);
      const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
      const isSupport =
        member?.permissions.has(PermissionFlagsBits.Administrator) ||
        member?.permissions.has(PermissionFlagsBits.ManageGuild) ||
        (ticketCfg.support_role_id ? member?.roles.cache.has(ticketCfg.support_role_id) : false);
      const isCreator = existing?.user_id === interaction.user.id;

      if (!isSupport && !(isCreator && ticketCfg.user_can_close !== 0)) {
        await interaction.reply({ content: 'لا تملك صلاحية إغلاق هذه التذكرة.', ephemeral: true });
        return;
      }
      if (isSupport && ticketCfg.support_can_close === 0 && !member?.permissions.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: 'إغلاق التذاكر مقيد في إعدادات التذاكر.', ephemeral: true });
        return;
      }

      if (existing) {
        closeTicketRecord(existing.id, `أُغلقت بواسطة ${interaction.user.username}`);
        if (ticketCfg.log_channel_id) {
          await sendLogToChannel(
            guildId,
            ticketCfg.log_channel_id,
            `إغلاق تذكرة #${existing.id}`,
            `بواسطة: <@${interaction.user.id}> (${interaction.user.username})\nصاحب التذكرة: ${existing.username}`,
            ticketCfg.panel_color || settings.embed_color,
          );
        }
      }
      addAuditLog({
        guild_id: guildId,
        category: 'tickets',
        action: 'إغلاق تذكرة',
        actor_id: interaction.user.id,
        actor_name: interaction.user.username,
        target_id: interaction.channelId,
        target_name: existing ? `#${existing.id}` : interaction.channelId,
        details: 'إغلاق عبر زر التذكرة',
        source: 'bot',
      });
      await interaction.reply({ content: 'سيتم إغلاق وحذف هذه التذكرة خلال 3 ثوانٍ...' });
      setTimeout(async () => {
        try {
          await interaction.channel?.delete('SABROBOT Ticket Closed');
        } catch {
          // Ignore
        }
      }, 3000);
    } else if (interaction.customId.startsWith('sabrobot_giveaway_enter:')) {
      const gwId = parsePositiveInt(interaction.customId.split(':')[1]);
      if (!gwId) {
        await interaction.reply({ content: 'معرّف السحب غير صالح.', ephemeral: true });
        return;
      }
      const entered = addGiveawayEntry(gwId, interaction.user.id, interaction.user.username);
      await interaction.reply({
        content: entered ? 'تم تسجيل اشتراكك في السحب بنجاح! بالتوفيق.' : 'أنت مشترك بالفعل في هذا السحب.',
        ephemeral: true,
      });
    } else if (
      interaction.customId.startsWith('sabrobot_suggest_up:') ||
      interaction.customId.startsWith('sabrobot_suggest_down:')
    ) {
      const [prefixKey, idStr] = interaction.customId.split(':');
      const suggestionId = parsePositiveInt(idStr);
      if (!suggestionId) {
        await interaction.reply({ content: 'تعذر العثور على الاقتراح.', ephemeral: true });
        return;
      }
      const updated = voteSuggestion(
        suggestionId,
        interaction.user.id,
        prefixKey === 'sabrobot_suggest_up' ? 'up' : 'down',
      );
      if (!updated) {
        await interaction.reply({ content: 'تعذر العثور على الاقتراح.', ephemeral: true });
        return;
      }
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`sabrobot_suggest_up:${updated.id}`)
          .setLabel(`موافق (${updated.upvotes})`)
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`sabrobot_suggest_down:${updated.id}`)
          .setLabel(`معارض (${updated.downvotes})`)
          .setStyle(ButtonStyle.Secondary),
      );
      await interaction.update({ components: [row] });
    }
    } catch (err) {
      console.warn('[SABROBOT] interactionCreate warning:', err instanceof Error ? err.message : err);
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction
          .reply({ content: 'حدث خطأ أثناء تنفيذ هذا الإجراء، يرجى المحاولة مجدداً.', ephemeral: true })
          .catch(() => {});
      }
    }
  });

  client.on('guildBanAdd', async (ban) => {
    try {
      await handleMemberBanSecurity(ban.guild, ban.user.id, ban.user.username);
    } catch (err) {
      console.warn('[SABROBOT] guildBanAdd warning:', err instanceof Error ? err.message : err);
    }
  });

  client.on('channelDelete', async (channel) => {
    try {
      if (!('guild' in channel) || !channel.guild) return;
      const logCfg = getLogConfig(channel.guild.id);
      const settings = getGuildSettings(channel.guild.id);
      await sendLogToChannel(
        channel.guild.id,
        logCfg.channel_update_channel_id,
        'حذف قناة',
        `تم حذف القناة **#${channel.name}** (${channel.id}) — جارٍ التحقق من الفاعل عبر Audit Logs.`,
        settings.embed_color,
      );
      await handleChannelDeleteSecurity(channel.guild, channel);
    } catch (err) {
      console.warn('[SABROBOT] channelDelete warning:', err instanceof Error ? err.message : err);
    }
  });

  client.on('channelCreate', async (channel) => {
    try {
      if (!('guild' in channel) || !channel.guild) return;
      await handleChannelCreateSecurity(channel.guild, channel);
    } catch (err) {
      console.warn('[SABROBOT] channelCreate warning:', err instanceof Error ? err.message : err);
    }
  });

  client.on('roleDelete', async (role) => {
    try {
      const logCfg = getLogConfig(role.guild.id);
      const settings = getGuildSettings(role.guild.id);
      await sendLogToChannel(
        role.guild.id,
        logCfg.role_update_channel_id,
        'حذف رتبة',
        `تم حذف الرتبة **@${role.name}** — جارٍ التحقق من الفاعل عبر Audit Logs.`,
        settings.embed_color,
      );
      await handleRoleDeleteSecurity(role.guild, role);
    } catch (err) {
      console.warn('[SABROBOT] roleDelete warning:', err instanceof Error ? err.message : err);
    }
  });

  client.on('roleCreate', async (role) => {
    try {
      await handleRoleCreateSecurity(role.guild, role);
    } catch (err) {
      console.warn('[SABROBOT] roleCreate warning:', err instanceof Error ? err.message : err);
    }
  });

  client.on('roleUpdate', async (oldRole, newRole) => {
    try {
      await handleRoleUpdateSecurity(newRole.guild, oldRole, newRole);
    } catch (err) {
      console.warn('[SABROBOT] roleUpdate warning:', err instanceof Error ? err.message : err);
    }
  });
}

async function connectDiscordClient(token: string): Promise<void> {
  const fullIntents = [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
  ];

  const standardIntents = [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
  ];

  let client = new Client({ intents: fullIntents });
  registerBotEventHandlers(client);
  botClient = client;

  try {
    await client.login(token);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('disallowed intents')) {
      console.warn('[SABROBOT] Privileged intents (Members/MessageContent) are disabled in Discord Developer Portal. Falling back to standard non-privileged Gateway intents...');
      try {
        await client.destroy().catch(() => {});
      } catch {}
      client = new Client({ intents: standardIntents });
      registerBotEventHandlers(client);
      botClient = client;
      try {
        await client.login(token);
      } catch (fallbackErr) {
        botReady = false;
        botError = fallbackErr instanceof Error ? fallbackErr.message : 'فشل اتصال البوت بـ Discord Gateway';
        console.warn('[SABROBOT] Bot login failed on fallback:', botError);
      }
    } else {
      botReady = false;
      botError = msg;
      console.warn('[SABROBOT] Bot login notice:', botError);
      try {
        await client.destroy().catch(() => {});
      } catch {}
      botClient = null;
    }
  }
}
