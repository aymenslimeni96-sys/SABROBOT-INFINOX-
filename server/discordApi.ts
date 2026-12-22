const DISCORD_API_BASE = 'https://discord.com/api/v10';

export interface DiscordUser {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
}

export interface DiscordUserGuild {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
}

export interface DiscordGuildDetail {
  id: string;
  name: string;
  icon: string | null;
  owner_id: string;
  approximate_member_count?: number;
  approximate_presence_count?: number;
  preferred_locale?: string;
  verification_level?: number;
  default_message_notifications?: number;
  explicit_content_filter?: number;
  afk_timeout?: number;
  afk_channel_id?: string | null;
  system_channel_id?: string | null;
  system_channel_flags?: number;
  description?: string | null;
}

export interface DiscordChannel {
  id: string;
  name: string;
  type: number;
  position: number;
  parent_id: string | null;
  topic?: string | null;
  nsfw?: boolean;
  rate_limit_per_user?: number;
  bitrate?: number;
  user_limit?: number;
  permission_overwrites?: Array<{
    id: string;
    type: number;
    allow?: string;
    deny?: string;
  }>;
}

export interface DiscordRole {
  id: string;
  name: string;
  color: number;
  position: number;
  permissions: string;
  managed: boolean;
  hoist: boolean;
  mentionable: boolean;
}

export function getBotToken(): string | undefined {
  const raw = process.env['DISCORD_BOT_TOKEN'];
  if (!raw) return undefined;
  const token = raw.trim().replace(/^["']|["']$/g, '').trim();
  return token.length > 0 ? token : undefined;
}

export function buildAvatarUrl(userId: string, avatarHash: string | null): string | null {
  if (!avatarHash) return null;
  const ext = avatarHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.${ext}?size=128`;
}

export function buildGuildIconUrl(guildId: string, iconHash: string | null): string | null {
  if (!iconHash) return null;
  const ext = iconHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/icons/${guildId}/${iconHash}.${ext}?size=128`;
}

export function hasManageGuildPermission(permissionsStr: string, isOwner: boolean): boolean {
  if (isOwner) return true;
  try {
    const perms = BigInt(permissionsStr);
    const ADMINISTRATOR = 0x8n;
    const MANAGE_GUILD = 0x20n;
    return (perms & ADMINISTRATOR) === ADMINISTRATOR || (perms & MANAGE_GUILD) === MANAGE_GUILD;
  } catch {
    return false;
  }
}

export async function discordUserFetch<T>(accessToken: string, endpoint: string): Promise<T> {
  const resp = await fetch(`${DISCORD_API_BASE}${endpoint}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Discord User API (${resp.status}): ${errText || resp.statusText}`);
  }
  return (await resp.json()) as T;
}

export async function discordBotFetch<T>(
  endpoint: string,
  init: RequestInit = {},
): Promise<T> {
  const botToken = getBotToken();
  if (!botToken) {
    throw new Error('لم يتم ضبط DISCORD_BOT_TOKEN في إعدادات الأسرار (Secrets).');
  }
  const resp = await fetch(`${DISCORD_API_BASE}${endpoint}`, {
    ...init,
    headers: {
      Authorization: `Bot ${botToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!resp.ok) {
    let message = resp.statusText;
    try {
      const data = (await resp.json()) as { message?: string; code?: number };
      if (data?.message) message = `${data.message}${data.code ? ` (code ${data.code})` : ''}`;
    } catch {
      // ignore json parse error
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
  if (resp.status === 204) return undefined as T;
  return (await resp.json()) as T;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function discordBotFetchRateLimited<T>(
  endpoint: string,
  init: RequestInit = {},
  maxRetries = 6,
): Promise<T> {
  const botToken = getBotToken();
  if (!botToken) {
    throw new Error('لم يتم ضبط DISCORD_BOT_TOKEN في إعدادات الأسرار (Secrets).');
  }

  let attempt = 0;
  while (true) {
    const resp = await fetch(`${DISCORD_API_BASE}${endpoint}`, {
      ...init,
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init.headers || {}),
      },
    });

    if (resp.status === 429 && attempt < maxRetries) {
      attempt += 1;
      let retryAfterMs = 1500;
      try {
        const body = (await resp.json()) as { retry_after?: number };
        if (typeof body?.retry_after === 'number' && Number.isFinite(body.retry_after)) {
          retryAfterMs = Math.ceil(body.retry_after * 1000) + 200;
        }
      } catch {
        const hdr = Number(resp.headers.get('retry-after') || '1.5');
        if (Number.isFinite(hdr)) {
          retryAfterMs = Math.ceil(hdr * 1000) + 200;
        }
      }
      await sleepMs(Math.min(Math.max(retryAfterMs, 250), 30_000));
      continue;
    }

    if (resp.status >= 500 && attempt < 2) {
      attempt += 1;
      await sleepMs(800 * attempt);
      continue;
    }

    if (!resp.ok) {
      let message = resp.statusText;
      let code: number | undefined;
      try {
        const data = (await resp.json()) as { message?: string; code?: number };
        if (data?.message) {
          code = data.code;
          message = `${data.message}${data.code ? ` (code ${data.code})` : ''}`;
        }
      } catch {
        // ignore json parse error
      }
      const err = new Error(message) as Error & { status?: number; code?: number };
      err.status = resp.status;
      err.code = code;
      throw err;
    }

    const remaining = resp.headers.get('x-ratelimit-remaining');
    const resetAfter = Number(resp.headers.get('x-ratelimit-reset-after') || '0');
    if (remaining === '0' && Number.isFinite(resetAfter) && resetAfter > 0) {
      await sleepMs(Math.min(Math.ceil(resetAfter * 1000) + 120, 15_000));
    }

    if (resp.status === 204) return undefined as T;
    return (await resp.json()) as T;
  }
}

export async function fetchBotSelf(): Promise<DiscordUser | null> {
  if (!getBotToken()) return null;
  try {
    return await discordBotFetch<DiscordUser>('/users/@me');
  } catch {
    return null;
  }
}

export async function fetchBotGuildIds(): Promise<Set<string>> {
  if (!getBotToken()) return new Set();
  try {
    const guilds = await discordBotFetch<Array<{ id: string }>>('/users/@me/guilds?limit=200');
    return new Set(guilds.map((g) => g.id));
  } catch {
    return new Set();
  }
}

export function hexToDiscordColorInt(hex: string | undefined): number {
  if (!hex) return 0xc9a227;
  const clean = hex.replace('#', '');
  const parsed = Number.parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : 0xc9a227;
}

export async function discordBotSendWithFile<T>(
  channelId: string,
  payloadJson: Record<string, unknown>,
  fileBuffer: Buffer,
  fileName = 'welcome.png',
): Promise<T> {
  const botToken = getBotToken();
  if (!botToken) {
    throw new Error('لم يتم ضبط DISCORD_BOT_TOKEN في إعدادات الأسرار (Secrets).');
  }

  const form = new FormData();
  form.append('payload_json', JSON.stringify(payloadJson));
  form.append('files[0]', new Blob([new Uint8Array(fileBuffer)], { type: 'image/png' }), fileName);

  const resp = await fetch(`${DISCORD_API_BASE}/channels/${channelId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${botToken}`,
      Accept: 'application/json',
    },
    body: form,
  });

  if (!resp.ok) {
    let message = resp.statusText;
    try {
      const data = (await resp.json()) as { message?: string; code?: number };
      if (data?.message) message = `${data.message}${data.code ? ` (code ${data.code})` : ''}`;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return (await resp.json()) as T;
}
