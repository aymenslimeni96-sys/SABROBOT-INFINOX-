import {
  addAuditLog,
  getGuildSettings,
  getLogConfig,
  getProtectionConfig,
  upsertProtectionConfig,
} from './db.ts';
import { addSecurityIncident } from './dbExtra.ts';
import {
  discordBotFetch,
  getBotToken,
  hexToDiscordColorInt,
  type DiscordChannel,
  type DiscordGuildDetail,
} from './discordApi.ts';

interface LockedChannelBackup {
  channelId: string;
  hadEveryoneOverwrite: boolean;
  prevAllow: string;
  prevDeny: string;
}

const SEND_MESSAGES_BIT = 0x800n;

export async function notifyGuildOwnerAndLogs(
  guildId: string,
  title: string,
  description: string,
  severityColor = '#BE123C',
  sendDmToOwner = true,
): Promise<{ dmSent: boolean; logSent: boolean }> {
  let dmSent = false;
  let logSent = false;
  if (!getBotToken()) return { dmSent, logSent };

  const settings = getGuildSettings(guildId);
  const logCfg = getLogConfig(guildId);
  const logChannelId = logCfg.moderation_channel_id || settings.mod_log_channel_id;

  const embed = {
    title,
    description,
    color: hexToDiscordColorInt(severityColor),
    timestamp: new Date().toISOString(),
    footer: { text: 'SABROBOT Anti-Nuke Security Center' },
  };

  if (logChannelId) {
    try {
      await discordBotFetch(`/channels/${logChannelId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ embeds: [embed] }),
      });
      logSent = true;
    } catch {
      // Ignore missing log channel access
    }
  }

  if (sendDmToOwner) {
    try {
      const guildDetail = await discordBotFetch<DiscordGuildDetail>(`/guilds/${guildId}`);
      if (guildDetail?.owner_id) {
        const dm = await discordBotFetch<{ id: string }>('/users/@me/channels', {
          method: 'POST',
          body: JSON.stringify({ recipient_id: guildDetail.owner_id }),
        });
        await discordBotFetch(`/channels/${dm.id}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            content: `⚠️ **تنبيه أمني عاجل من SABROBOT (${guildDetail.name})**`,
            embeds: [embed],
          }),
        });
        dmSent = true;
      }
    } catch {
      // Owner may have DMs disabled
    }
  }

  return { dmSent, logSent };
}

export async function activateEmergencyLockdown(
  guildId: string,
  actorId: string,
  actorName: string,
  reason = 'تفعيل القفل الطارئ لحماية السيرفر',
): Promise<{
  lockedChannelsCount: number;
  dmSent: boolean;
  alreadyLocked: boolean;
}> {
  const cfg = getProtectionConfig(guildId);
  if (cfg.emergency_locked === 1) {
    return { lockedChannelsCount: 0, dmSent: false, alreadyLocked: true };
  }

  const lockedBackups: LockedChannelBackup[] = [];

  if (getBotToken()) {
    try {
      const channels = await discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`);
      // Lock public text & announcement channels where @everyone currently can send or isn't explicitly denied
      const targetChannels = channels.filter((ch) => ch.type === 0 || ch.type === 5).slice(0, 40);

      for (const ch of targetChannels) {
        const overwrites = ch.permission_overwrites || [];
        const everyoneOw = overwrites.find((ow) => ow.id === guildId && ow.type === 0);
        const prevAllow = everyoneOw?.allow || '0';
        const prevDeny = everyoneOw?.deny || '0';

        try {
          const prevDenyBig = BigInt(prevDeny);
          const prevAllowBig = BigInt(prevAllow);
          // Skip channels that already deny VIEW_CHANNEL (1024) or already deny SEND_MESSAGES (2048)
          if ((prevDenyBig & 1024n) === 1024n || (prevDenyBig & SEND_MESSAGES_BIT) === SEND_MESSAGES_BIT) {
            continue;
          }

          const nextDeny = (prevDenyBig | SEND_MESSAGES_BIT).toString();
          const nextAllow = (prevAllowBig & ~SEND_MESSAGES_BIT).toString();

          await discordBotFetch(`/channels/${ch.id}/permissions/${guildId}`, {
            method: 'PUT',
            body: JSON.stringify({
              type: 0,
              allow: nextAllow,
              deny: nextDeny,
            }),
          });

          lockedBackups.push({
            channelId: ch.id,
            hadEveryoneOverwrite: Boolean(everyoneOw),
            prevAllow,
            prevDeny,
          });
        } catch {
          // Skip channels the bot lacks Manage Permissions on
        }
      }
    } catch {
      // Still persist emergency_locked flag even if REST call fails
    }
  }

  upsertProtectionConfig(guildId, {
    emergency_locked: 1,
    emergency_locked_at: Date.now(),
    emergency_locked_channels_json: JSON.stringify(lockedBackups),
  });

  addSecurityIncident({
    guild_id: guildId,
    severity: 'critical',
    event_type: 'emergency_lockdown',
    actor_id: actorId,
    actor_name: actorName,
    target_id: guildId,
    target_name: 'قفل طارئ شامل',
    details: `${reason} — تم قفل ${lockedBackups.length} قناة عامة مؤقتاً لحين مراجعة المالك.`,
    action_taken: `تم قفل ${lockedBackups.length} قناة عامة`,
  });

  addAuditLog({
    guild_id: guildId,
    category: 'protection',
    action: 'تفعيل القفل الطارئ للسيرفر (Emergency Lock)',
    actor_id: actorId,
    actor_name: actorName,
    target_id: guildId,
    target_name: 'جميع القنوات العامة',
    details: `${reason} (${lockedBackups.length} قناة)`,
    source: actorId === 'bot_auto' ? 'bot' : 'dashboard',
  });

  const notif = await notifyGuildOwnerAndLogs(
    guildId,
    'تم تفعيل القفل الطارئ للسيرفر',
    `بواسطة: **${actorName}**\nالسبب: ${reason}\nتم إغلاق الإرسال مؤقتاً في **${lockedBackups.length}** قناة عامة لحماية السيرفر.`,
    '#BE123C',
    cfg.notify_owner_dm === 1,
  );

  return {
    lockedChannelsCount: lockedBackups.length,
    dmSent: notif.dmSent,
    alreadyLocked: false,
  };
}

export async function deactivateEmergencyLockdown(
  guildId: string,
  actorId: string,
  actorName: string,
): Promise<{ unlockedChannelsCount: number }> {
  const cfg = getProtectionConfig(guildId);
  let backups: LockedChannelBackup[] = [];
  try {
    const parsed = JSON.parse(cfg.emergency_locked_channels_json || '[]');
    if (Array.isArray(parsed)) backups = parsed;
  } catch {
    backups = [];
  }

  let unlockedCount = 0;
  if (getBotToken()) {
    for (const item of backups) {
      try {
        if (!item.hadEveryoneOverwrite && item.prevAllow === '0' && item.prevDeny === '0') {
          await discordBotFetch(`/channels/${item.channelId}/permissions/${guildId}`, {
            method: 'DELETE',
          });
        } else {
          await discordBotFetch(`/channels/${item.channelId}/permissions/${guildId}`, {
            method: 'PUT',
            body: JSON.stringify({
              type: 0,
              allow: item.prevAllow || '0',
              deny: item.prevDeny || '0',
            }),
          });
        }
        unlockedCount++;
      } catch {
        // Ignore if channel was deleted
      }
    }
  }

  upsertProtectionConfig(guildId, {
    emergency_locked: 0,
    emergency_locked_at: 0,
    emergency_locked_channels_json: '[]',
  });

  addAuditLog({
    guild_id: guildId,
    category: 'protection',
    action: 'رفع القفل الطارئ للسيرفر',
    actor_id: actorId,
    actor_name: actorName,
    target_id: guildId,
    target_name: 'القنوات العامة',
    details: `تمت إعادة صلاحيات الإرسال في ${unlockedCount} قناة`,
    source: 'dashboard',
  });

  await notifyGuildOwnerAndLogs(
    guildId,
    'تم رفع القفل الطارئ للسيرفر',
    `بواسطة: **${actorName}**\nتمت إعادة الصلاحيات السابقة لـ **${unlockedCount}** قناة.`,
    '#B8860B',
    false,
  );

  return { unlockedChannelsCount: unlockedCount };
}
