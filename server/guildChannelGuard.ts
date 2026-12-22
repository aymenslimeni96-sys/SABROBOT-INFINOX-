import type { NextFunction, Request, Response } from 'express';
import { isValidSnowflake } from '../shared/urlSafety.ts';
import { discordBotFetch, getBotToken } from './discordApi.ts';

const CHANNEL_KEY = /^(channelId|categoryId|parentId|targetChannelId|publishChannelId|reviewChannelId|panelChannelId|logChannelId)$|(^|_)(channel|category)_id$/;

export function collectChannelIds(value: unknown, found = new Set<string>(), depth = 0): Set<string> {
  if (depth > 8 || !value || typeof value !== 'object') return found;
  for (const [key, child] of Object.entries(value)) {
    if (CHANNEL_KEY.test(key) && isValidSnowflake(child)) found.add(child.trim());
    else collectChannelIds(child, found, depth + 1);
  }
  return found;
}

/**
 * Throws if any of the channels belongs to another guild (or is a DM).
 * Unknown/inaccessible channels (403/404) are let through: the bot cannot act on them,
 * and saved settings may still reference channels that were deleted.
 */
export async function assertChannelsInGuild(guildId: string, channelIds: Iterable<string>): Promise<void> {
  const ids = [...new Set(channelIds)];
  if (ids.length === 0 || !getBotToken()) return;

  const channels = await discordBotFetch<Array<{ id: string }>>(`/guilds/${guildId}/channels`);
  const own = new Set(channels.map((c) => c.id));

  for (const id of ids) {
    if (own.has(id)) continue;
    let channel: { guild_id?: string };
    try {
      channel = await discordBotFetch<{ guild_id?: string }>(`/channels/${id}`); // threads
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 403 || status === 404) continue;
      throw err;
    }
    if (channel.guild_id !== guildId) {
      throw new Error('القناة المحددة لا تنتمي إلى هذا السيرفر.');
    }
  }
}

export async function requireOwnChannels(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  const ids = collectChannelIds(req.body);
  // req.path is relative to /api/guilds/:guildId
  const fromPath = /^\/channels\/(\d{15,22})\/?$/i.exec(req.path)?.[1];
  if (fromPath) ids.add(fromPath);

  try {
    await assertChannelsInGuild(String(req.params['guildId']), ids);
    next();
  } catch (err) {
    res.status(403).json({ error: err instanceof Error ? err.message : 'تعذر التحقق من القناة.' });
  }
}
