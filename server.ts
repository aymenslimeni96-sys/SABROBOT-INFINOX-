import dotenv from 'dotenv';
dotenv.config({ override: false });
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  addAuditLog,
  closeTicketRecord,
  deleteDbSession,
  getDbSession,
  getGuildOverviewStats,
  getGuildSettings,
  getLogConfig,
  getProtectionConfig,
  getRoleAutomation,
  getSavedUserLanguage,
  getTicketById,
  getTicketConfig,
  getUserLanguage,
  getWelcomeConfig,
  insertAnnouncement,
  listAnnouncements,
  listAuditLogs,
  listTickets,
  saveDbSession,
  setUserLanguage,
  upsertGuildSettings,
  upsertLogConfig,
  upsertProtectionConfig,
  upsertRoleAutomation,
  upsertTicketConfig,
  upsertWelcomeConfig,
  type DbSession,
} from './server/db.ts';
import {
  buildAvatarUrl,
  buildGuildIconUrl,
  discordBotFetch,
  discordBotSendWithFile,
  discordUserFetch,
  fetchBotGuildIds,
  fetchBotSelf,
  getBotToken,
  hasManageGuildPermission,
  hexToDiscordColorInt,
  type DiscordChannel,
  type DiscordGuildDetail,
  type DiscordRole,
  type DiscordUser,
  type DiscordUserGuild,
} from './server/discordApi.ts';
import { parseWelcomeCardDesign } from './shared/welcomePresets.ts';
import { isValidSnowflake, parsePositiveInt } from './shared/urlSafety.ts';
import { renderWelcomeCardPng } from './server/welcomeCard.ts';
import {
  getBotCachedGuilds,
  getBotRuntimeStatus,
  reconnectDiscordBot,
  setGlobalBotPresence,
  startDiscordBot,
  updateBotPresence,
} from './server/discordBot.ts';
import { isGeminiConfigured } from './server/gemini.ts';
import { guildExtraRouter } from './server/routesExtra.ts';
import { requireOwnChannels } from './server/guildChannelGuard.ts';
import { cloudHostingRouter } from './server/cloudHostingRoutes.ts';
import { secretOwnerRouter } from './server/routesSecretOwner.ts';
import {
  deleteSecretZoneSession,
  isVerifiedDiscordOwner,
  SECRET_OWNER_COOKIE_NAME,
} from './server/secretOwnerZone.ts';
import {
  OWNER_COOKIE_NAME,
  changeOwnerPassword,
  clearFailedOwnerLogin,
  createOwnerSession,
  deleteOwnerSession,
  isOwnerLoginRateLimited,
  isOwnerSessionValid,
  recordFailedOwnerLogin,
  verifyOwnerPassword,
} from './server/ownerAuth.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  getAppUrl,
  getConfiguredRedirectPathname,
  getRedirectUri,
  hasRedirectOriginMismatch,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
} from './server/oauthHelpers.ts';

const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_SCOPE = 'identify guilds';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

// Short-lived per-user guild list cache (60s) to avoid hitting Discord rate limits on tab switches
const userGuildCache = new Map<string, { guilds: DiscordUserGuild[]; expiresAt: number }>();

async function getUserGuildsCached(session: DbSession): Promise<DiscordUserGuild[]> {
  const cached = userGuildCache.get(session.user_id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.guilds;
  }
  const guilds = await discordUserFetch<DiscordUserGuild[]>(session.access_token, '/users/@me/guilds');
  userGuildCache.set(session.user_id, { guilds, expiresAt: Date.now() + 60_000 });
  return guilds;
}

interface AuthedRequest extends Request {
  session?: DbSession;
  isGuildOwner?: boolean;
}

function requireOriginForMutation(req: Request, res: Response, next: NextFunction): void {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (!isAllowedRequestOrigin(req.headers.origin, req)) {
      res.status(403).json({ error: 'مصدر الطلب غير مصرح به (Origin mismatch).' });
      return;
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getDbSession(sid);
  if (!session) {
    res.status(401).json({ error: 'يجب تسجيل الدخول عبر Discord أولاً.' });
    return;
  }
  req.session = session;
  next();
}

async function requireGuildAccess(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const guildId = req.params['guildId'];
  if (!guildId || !/^\d{15,22}$/.test(guildId)) {
    res.status(400).json({ error: 'معرف السيرفر غير صالح.' });
    return;
  }
  if (!req.session) {
    res.status(401).json({ error: 'غير مصرح.' });
    return;
  }
  try {
    const guilds = await getUserGuildsCached(req.session);
    const match = guilds.find((g) => g.id === guildId);
    if (!match || !hasManageGuildPermission(match.permissions, match.owner)) {
      res.status(403).json({ error: 'لا تملك صلاحية إدارة هذا السيرفر.' });
      return;
    }
    req.isGuildOwner = Boolean(match.owner);
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'انتهت صلاحية جلسة Discord، يرجى إعادة تسجيل الدخول.',
    });
  }
}

function getEnvClean(key: string): string {
  const val = process.env[key] || '';
  return val.trim().replace(/^["']|["']$/g, '').trim();
}

// ==========================================
// System & OAuth2 Routes
// ==========================================

app.get('/api/system/status', async (req, res) => {
  const clientId = getEnvClean('DISCORD_CLIENT_ID');
  const clientSecret = getEnvClean('DISCORD_CLIENT_SECRET');
  const oauthConfigured = Boolean(clientId && clientSecret);
  const botRuntime = getBotRuntimeStatus();
  const botSelf = botRuntime.configured && !botRuntime.online ? await fetchBotSelf() : null;
  const activeCallbackUrl = getRedirectUri('/auth/callback', req);
  const appUrl = getAppUrl(req);
  const redirectOriginMismatch = hasRedirectOriginMismatch(req);

  res.json({
    oauthConfigured,
    botConfigured: Boolean(getBotToken()),
    botOnline: botRuntime.online || Boolean(botSelf),
    botUsername: botRuntime.tag || (botSelf ? botSelf.username : null),
    botId: botRuntime.id || botSelf?.id || clientId || null,
    botAvatar: botRuntime.avatar || (botSelf ? buildAvatarUrl(botSelf.id, botSelf.avatar) : null),
    botPing: botRuntime.ping,
    botUptimeMs: botRuntime.uptimeMs,
    botError: botRuntime.error,
    aiConfigured: isGeminiConfigured(),
    callbackUrl: activeCallbackUrl,
    appCallbackUrl: `${appUrl}/auth/callback`,
    redirectOriginMismatch,
    inviteBaseUrl: clientId
      ? `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(clientId)}&permissions=8&scope=bot%20applications.commands`
      : null,
  });
});

app.use('/api/cloud-hosting', cloudHostingRouter);

app.get('/api/auth/url', (req, res) => {
  const clientId = getEnvClean('DISCORD_CLIENT_ID');
  const clientSecret = getEnvClean('DISCORD_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error: 'لم يتم إعداد بيانات Discord OAuth2 (DISCORD_CLIENT_ID و DISCORD_CLIENT_SECRET) في إعدادات الأسرار.',
    });
    return;
  }

  const redirectUri = getRedirectUri('/auth/callback', req);
  const { state, nonce } = createOAuthState(redirectUri);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: DISCORD_SCOPE,
    state,
    prompt: 'consent',
  });
  res.json({ url: `${DISCORD_AUTHORIZE_URL}?${params.toString()}` });
});

const callbackPaths = Array.from(
  new Set([
    '/auth/callback',
    '/auth/callback/',
    '/api/auth/callback',
    '/api/auth/callback/',
    '/auth/discord/callback',
    '/auth/discord/callback/',
    getConfiguredRedirectPathname(),
  ]),
);

app.get(callbackPaths, async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateCheck = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateCheck.valid) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'انتهت صلاحية رمز الأمان أو أنه غير صالح'));
    return;
  }

  try {
    const clientId = getEnvClean('DISCORD_CLIENT_ID');
    const clientSecret = getEnvClean('DISCORD_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
      throw new Error('لم يتم ضبط DISCORD_CLIENT_ID أو DISCORD_CLIENT_SECRET');
    }

    const tokenResp = await fetch(DISCORD_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: stateCheck.redirectUri || getRedirectUri('/auth/callback', req),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'فشل تبادل رمز الدخول مع Discord');
    }

    const discordUser = await discordUserFetch<DiscordUser>(tokenData.access_token, '/users/@me');
    const sessionId = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const sessionDuration = 7 * 24 * 60 * 60 * 1000;

    saveDbSession({
      session_id: sessionId,
      user_id: discordUser.id,
      username: discordUser.username,
      global_name: discordUser.global_name,
      avatar: discordUser.avatar,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || null,
      token_expires_at: tokenData.expires_in ? now + tokenData.expires_in * 1000 : null,
      created_at: now,
      expires_at: now + sessionDuration,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: sessionDuration,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Discord OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, err instanceof Error ? err.message : 'فشل الاتصال بخوادم Discord'));
  }
});

app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getDbSession(sid);
  if (!session) {
    res.json({ connected: false, user: null });
    return;
  }
  const language = getSavedUserLanguage(session.user_id);
  res.json({
    connected: true,
    user: {
      id: session.user_id,
      username: session.username,
      globalName: session.global_name || session.username,
      avatarUrl: buildAvatarUrl(session.user_id, session.avatar),
      ...(language ? { language } : {}),
      isBotOwner: isVerifiedDiscordOwner(session.user_id),
    },
  });
});

app.get('/api/user/preferences', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    language: getUserLanguage(req.session!.user_id),
  });
});

app.put('/api/user/preferences', requireOriginForMutation, requireAuth, (req: AuthedRequest, res) => {
  const { language } = req.body as { language?: string };
  const saved = setUserLanguage(req.session!.user_id, language || 'ar');
  res.json({ language: saved });
});

app.post('/api/auth/logout', requireOriginForMutation, (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getDbSession(sid);
  if (session) userGuildCache.delete(session.user_id);
  deleteDbSession(sid);
  const secretToken = req.cookies?.[SECRET_OWNER_COOKIE_NAME] as string | undefined;
  deleteSecretZoneSession(secretToken);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.clearCookie(SECRET_OWNER_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// ==========================================
// Guild Selection
// ==========================================

app.get('/api/guilds', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const session = req.session!;
    // Refresh cache when user explicitly opens server selection
    const forceRefresh = req.query['refresh'] === '1';
    if (forceRefresh) userGuildCache.delete(session.user_id);

    const [userGuilds, botGuildIds] = await Promise.all([
      getUserGuildsCached(session),
      fetchBotGuildIds(),
    ]);

    const clientId = getEnvClean('DISCORD_CLIENT_ID');

    const manageable = userGuilds
      .filter((g) => hasManageGuildPermission(g.permissions, g.owner))
      .map((g) => ({
        id: g.id,
        name: g.name,
        iconUrl: buildGuildIconUrl(g.id, g.icon),
        owner: g.owner,
        botPresent: botGuildIds.has(g.id),
        inviteUrl: clientId
          ? `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(clientId)}&permissions=8&scope=bot%20applications.commands&guild_id=${g.id}&disable_guild_select=true`
          : null,
      }))
      .sort((a, b) => Number(b.botPresent) - Number(a.botPresent));

    res.json({ guilds: manageable, botConfigured: Boolean(getBotToken()) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر جلب قائمة السيرفرات من Discord.',
    });
  }
});

// ==========================================
// Guild Dashboard & Management APIs
// ==========================================

app.use('/api/guilds/:guildId', requireOriginForMutation, requireAuth, requireGuildAccess, requireOwnChannels);
app.use('/api/guilds/:guildId', guildExtraRouter);
app.use('/api/guilds/:guildId/owner-secret', secretOwnerRouter);

app.get('/api/guilds/:guildId/overview', async (req, res) => {
  const guildId = req.params['guildId']!;
  const stats = getGuildOverviewStats(guildId);

  let discordGuild: DiscordGuildDetail | null = null;
  let channels: DiscordChannel[] = [];
  let roles: DiscordRole[] = [];
  let botInGuild = false;
  let botFetchError: string | null = null;

  if (getBotToken()) {
    try {
      const [g, chs, rls] = await Promise.all([
        discordBotFetch<DiscordGuildDetail>(`/guilds/${guildId}?with_counts=true`),
        discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`),
        discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`),
      ]);
      discordGuild = g;
      channels = chs;
      roles = rls;
      botInGuild = true;
    } catch (err) {
      botFetchError = err instanceof Error ? err.message : 'البوت غير موجود في هذا السيرفر أو يفتقر للصلاحيات.';
    }
  } else {
    botFetchError = 'لم يتم ضبط توكن البوت (DISCORD_BOT_TOKEN) بعد.';
  }

  res.json({
    guild: discordGuild
      ? {
          id: discordGuild.id,
          name: discordGuild.name,
          iconUrl: buildGuildIconUrl(discordGuild.id, discordGuild.icon),
          memberCount: discordGuild.approximate_member_count ?? null,
          onlineCount: discordGuild.approximate_presence_count ?? null,
          channelCount: channels.length,
          textChannelCount: channels.filter((c) => c.type === 0 || c.type === 5).length,
          voiceChannelCount: channels.filter((c) => c.type === 2 || c.type === 13).length,
          roleCount: roles.length,
        }
      : null,
    botInGuild,
    botFetchError,
    botRuntime: getBotRuntimeStatus(),
    stats,
  });
});

app.get('/api/guilds/:guildId/resources', async (req, res) => {
  const guildId = req.params['guildId']!;
  if (!getBotToken()) {
    res.json({ channels: [], roles: [], botInGuild: false, error: 'DISCORD_BOT_TOKEN غير مضبوط.' });
    return;
  }
  try {
    const [channels, roles] = await Promise.all([
      discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`),
      discordBotFetch<DiscordRole[]>(`/guilds/${guildId}/roles`),
    ]);
    res.json({
      botInGuild: true,
      channels: channels.sort((a, b) => a.position - b.position),
      roles: roles.sort((a, b) => b.position - a.position),
    });
  } catch (err) {
    res.status(400).json({
      botInGuild: false,
      channels: [],
      roles: [],
      error: err instanceof Error ? err.message : 'تعذر جلب القنوات والرتب من Discord.',
    });
  }
});

// 4. Welcome & Leave
app.get('/api/guilds/:guildId/welcome', (req, res) => {
  res.json(getWelcomeConfig(req.params['guildId']!));
});

app.put('/api/guilds/:guildId/welcome', (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const updated = upsertWelcomeConfig(guildId, req.body);
  addAuditLog({
    guild_id: guildId,
    category: 'settings',
    action: 'تحديث إعدادات الترحيب والمغادرة',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'نظام الترحيب',
    details: updated.welcome_enabled ? 'الترحيب مفعل' : 'الترحيب متوقف',
    source: 'dashboard',
  });
  res.json(updated);
});

app.post('/api/guilds/:guildId/welcome/preview-card', async (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  try {
    const savedCfg = getWelcomeConfig(guildId);
    const body = (req.body || {}) as { card_config_json?: string; serverName?: string };
    const cardDesign = parseWelcomeCardDesign(
      typeof body.card_config_json === 'string' ? body.card_config_json : savedCfg.card_config_json,
    );

    let serverName = typeof body.serverName === 'string' && body.serverName.trim() ? body.serverName.trim() : '';
    let memberCount = 124;
    if (getBotToken()) {
      const guildDetail = await discordBotFetch<DiscordGuildDetail>(`/guilds/${guildId}?with_counts=true`).catch(
        () => null,
      );
      if (guildDetail) {
        if (!serverName) serverName = guildDetail.name;
        if (guildDetail.approximate_member_count) memberCount = guildDetail.approximate_member_count;
      }
    }

    const session = req.session!;
    const pngBuffer = await renderWelcomeCardPng(cardDesign, {
      username: session.username,
      displayName: session.global_name || session.username,
      avatarUrl: buildAvatarUrl(session.user_id, session.avatar),
      serverName: serverName || 'سيرفر SABROBOT',
      memberCount,
      joinedAt: new Date(),
      accountCreatedAt: new Date(),
    });

    res.json({
      imageDataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر إنشاء معاينة بطاقة الترحيب.',
    });
  }
});

app.post('/api/guilds/:guildId/welcome/test', async (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const cfg = getWelcomeConfig(guildId);
  const settings = getGuildSettings(guildId);
  if (!isValidSnowflake(cfg.welcome_channel_id)) {
    res.status(400).json({ error: 'يرجى اختيار قناة ترحيب صالحة وحفظها أولاً.' });
    return;
  }
  try {
    const cardDesign = parseWelcomeCardDesign(cfg.card_config_json);
    const guildDetail = await discordBotFetch<DiscordGuildDetail>(`/guilds/${guildId}?with_counts=true`).catch(
      () => null,
    );
    const serverName = guildDetail?.name || 'السيرفر';
    const memberCount = guildDetail?.approximate_member_count || 1;
    const session = req.session!;

    const previewText = cfg.welcome_message
      .replace(/\{user\}/g, `<@${session.user_id}>`)
      .replace(/\{username\}/g, session.username)
      .replace(/\{server\}/g, serverName)
      .replace(/\{count\}/g, String(memberCount))
      .replace(/\{memberCount\}/g, String(memberCount));

    const mentionPrefix = cardDesign.mentionUser ? `<@${session.user_id}>` : undefined;
    const useEmbed = cardDesign.messageStyle === 'embed' || cfg.welcome_embed_enabled === 1;

    if (cardDesign.welcomeMode !== 'message_only') {
      const pngBuffer = await renderWelcomeCardPng(cardDesign, {
        username: session.username,
        displayName: session.global_name || session.username,
        avatarUrl: buildAvatarUrl(session.user_id, session.avatar),
        serverName,
        memberCount,
        joinedAt: new Date(),
        accountCreatedAt: new Date(),
      });

      const payloadJson: Record<string, unknown> =
        cardDesign.welcomeMode === 'image_only'
          ? { content: mentionPrefix }
          : useEmbed
            ? {
                content: mentionPrefix,
                embeds: [
                  {
                    title: cfg.welcome_embed_title || 'رسالة ترحيب تجريبية',
                    description: previewText,
                    color: hexToDiscordColorInt(settings.embed_color),
                    image: { url: 'attachment://welcome.png' },
                    footer: { text: 'معاينة حقيقية من لوحة SABROBOT' },
                    timestamp: new Date().toISOString(),
                  },
                ],
              }
            : { content: previewText || mentionPrefix };

      const msg = await discordBotSendWithFile<{ id: string }>(
        cfg.welcome_channel_id,
        payloadJson,
        pngBuffer,
        'welcome.png',
      );
      res.json({ ok: true, messageId: msg.id });
      return;
    }

    const payload = useEmbed
      ? {
          content: mentionPrefix,
          embeds: [
            {
              title: cfg.welcome_embed_title || 'رسالة ترحيب تجريبية',
              description: previewText,
              color: hexToDiscordColorInt(settings.embed_color),
              footer: { text: 'معاينة حقيقية من لوحة SABROBOT' },
              timestamp: new Date().toISOString(),
            },
          ],
        }
      : { content: previewText };

    const msg = await discordBotFetch<{ id: string }>(`/channels/${cfg.welcome_channel_id}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    res.json({ ok: true, messageId: msg.id });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'فشل إرسال رسالة الترحيب التجريبية إلى Discord.',
    });
  }
});

// 5. Ticket System
app.get('/api/guilds/:guildId/tickets/config', (req, res) => {
  res.json(getTicketConfig(req.params['guildId']!));
});

app.put('/api/guilds/:guildId/tickets/config', (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const updated = upsertTicketConfig(guildId, req.body);
  addAuditLog({
    guild_id: guildId,
    category: 'tickets',
    action: 'تحديث إعدادات نظام التذاكر',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'نظام التذاكر',
    details: updated.enabled ? 'مفعل' : 'متوقف',
    source: 'dashboard',
  });
  res.json(updated);
});

app.post('/api/guilds/:guildId/tickets/deploy-panel', async (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const cfg = getTicketConfig(guildId);
  const settings = getGuildSettings(guildId);

  if (!isValidSnowflake(cfg.panel_channel_id)) {
    res.status(400).json({ error: 'يرجى تحديد قناة صالحة للوحة التذاكر وحفظ الإعدادات أولاً.' });
    return;
  }

  const mapButtonStyle = (style?: string): number => {
    if (style === 'primary') return 1;
    if (style === 'secondary') return 2;
    if (style === 'danger') return 4;
    return 3; // success
  };

  let extraButtons: Array<{ label?: string; style?: string }> = [];
  try {
    const parsed = JSON.parse(cfg.extra_buttons_json || '[]');
    if (Array.isArray(parsed)) extraButtons = parsed;
  } catch {
    extraButtons = [];
  }

  const rowComponents: Array<Record<string, unknown>> = [
    {
      type: 2,
      style: mapButtonStyle(cfg.button_style),
      label: (cfg.button_label || 'فتح تذكرة جديدة').slice(0, 80),
      custom_id: 'sabrobot_open_ticket',
    },
    ...extraButtons
      .filter((b) => typeof b?.label === 'string' && b.label.trim().length > 0)
      .slice(0, 4)
      .map((b, idx) => ({
        type: 2,
        style: mapButtonStyle(b.style || 'secondary'),
        label: b.label!.trim().slice(0, 80),
        custom_id: `sabrobot_open_ticket:${idx}`,
      })),
  ];

  const embedPayload: Record<string, unknown> = {
    title: cfg.panel_title || 'مركز الدعم الفني — SABROBOT',
    description: cfg.panel_description,
    color: hexToDiscordColorInt(cfg.panel_color || settings.embed_color),
    footer: { text: 'SABROBOT Ticket System' },
    timestamp: new Date().toISOString(),
  };

  if (cfg.panel_image_url && /^https:\/\/[^\s]+$/i.test(cfg.panel_image_url.trim())) {
    embedPayload['image'] = { url: cfg.panel_image_url.trim() };
  }

  try {
    const sent = await discordBotFetch<{ id: string }>(`/channels/${cfg.panel_channel_id}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        embeds: [embedPayload],
        components: [
          {
            type: 1,
            components: rowComponents,
          },
        ],
      }),
    });

    const updated = upsertTicketConfig(guildId, { panel_message_id: sent.id, enabled: 1 });
    addAuditLog({
      guild_id: guildId,
      category: 'tickets',
      action: 'نشر لوحة فتح التذاكر في Discord',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: cfg.panel_channel_id,
      target_name: `رسالة #${sent.id}`,
      details: `تم إرسال اللوحة (${rowComponents.length} زر)`,
      source: 'dashboard',
    });
    res.json({ ok: true, messageId: sent.id, config: updated });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر نشر لوحة التذاكر في Discord.',
    });
  }
});

app.get('/api/guilds/:guildId/tickets', (req, res) => {
  const status = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
  res.json({ tickets: listTickets(req.params['guildId']!, status) });
});

app.post('/api/guilds/:guildId/tickets/:ticketId/close', async (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const ticketId = parsePositiveInt(req.params['ticketId']);
  if (!ticketId) {
    res.status(400).json({ error: 'معرف التذكرة غير صالح.' });
    return;
  }
  const ticket = getTicketById(ticketId);
  if (!ticket || ticket.guild_id !== guildId) {
    res.status(404).json({ error: 'التذكرة غير موجودة.' });
    return;
  }

  if (ticket.channel_id && getBotToken()) {
    try {
      await discordBotFetch(`/channels/${ticket.channel_id}`, { method: 'DELETE' });
    } catch {
      // Channel might already be deleted
    }
  }

  const closed = closeTicketRecord(ticketId, `أُغلقت من لوحة التحكم بواسطة ${req.session!.username}`);
  addAuditLog({
    guild_id: guildId,
    category: 'tickets',
    action: 'إغلاق تذكرة من لوحة التحكم',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: String(ticketId),
    target_name: ticket.subject,
    details: `صاحب التذكرة: ${ticket.username}`,
    source: 'dashboard',
  });
  res.json({ ok: true, ticket: closed });
});

// 6. Protection & Anti-Nuke
app.get('/api/guilds/:guildId/protection', (req, res) => {
  res.json(getProtectionConfig(req.params['guildId']!));
});

app.put('/api/guilds/:guildId/protection', (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const updated = upsertProtectionConfig(guildId, req.body);
  addAuditLog({
    guild_id: guildId,
    category: 'protection',
    action: 'تحديث قواعد الحماية ومكافحة التخريب',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'درع الحماية',
    details: `مكافحة الغارات: ${updated.anti_raid_enabled ? 'نعم' : 'لا'} · السبام: ${updated.anti_spam_enabled ? 'نعم' : 'لا'} · التخريب: ${updated.anti_nuke_enabled ? 'نعم' : 'لا'}`,
    source: 'dashboard',
  });
  res.json(updated);
});

// 7. Logs
app.get('/api/guilds/:guildId/logs/config', (req, res) => {
  res.json(getLogConfig(req.params['guildId']!));
});

app.put('/api/guilds/:guildId/logs/config', (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const updated = upsertLogConfig(guildId, req.body);
  addAuditLog({
    guild_id: guildId,
    category: 'settings',
    action: 'تحديث قنوات السجلات',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'إعدادات السجلات',
    details: 'تم تحديث ربط قنوات السجلات في قاعدة البيانات',
    source: 'dashboard',
  });
  res.json(updated);
});

app.get('/api/guilds/:guildId/logs', (req, res) => {
  const category = typeof req.query['category'] === 'string' ? req.query['category'] : 'all';
  const search = typeof req.query['search'] === 'string' ? req.query['search'] : '';
  res.json({ logs: listAuditLogs(req.params['guildId']!, category, search) });
});

// 8. Roles & Permissions
app.get('/api/guilds/:guildId/roles/config', (req, res) => {
  res.json(getRoleAutomation(req.params['guildId']!));
});

app.put('/api/guilds/:guildId/roles/config', (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const updated = upsertRoleAutomation(guildId, req.body);
  addAuditLog({
    guild_id: guildId,
    category: 'roles',
    action: 'تحديث الرتب التلقائية',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'أتمتة الرتب',
    details: updated.auto_role_enabled ? 'الرتبة التلقائية مفعلة' : 'الرتبة التلقائية متوقفة',
    source: 'dashboard',
  });
  res.json(updated);
});

app.post('/api/guilds/:guildId/roles', async (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const { name, colorHex, hoist, mentionable, permissions } = req.body as {
    name?: string;
    colorHex?: string;
    hoist?: boolean;
    mentionable?: boolean;
    permissions?: string;
  };
  if (!name || !name.trim()) {
    res.status(400).json({ error: 'اسم الرتبة مطلوب.' });
    return;
  }
  try {
    const created = await discordBotFetch<DiscordRole>(`/guilds/${guildId}/roles`, {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim().slice(0, 100),
        color: hexToDiscordColorInt(colorHex || '#C9A227'),
        hoist: Boolean(hoist),
        mentionable: Boolean(mentionable),
        permissions: permissions || '0',
      }),
    });
    addAuditLog({
      guild_id: guildId,
      category: 'roles',
      action: 'إنشاء رتبة جديدة في Discord',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: created.id,
      target_name: created.name,
      details: `لون: ${colorHex || '#C9A227'}`,
      source: 'dashboard',
    });
    res.json({ role: created });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'فشل إنشاء الرتبة في Discord.',
    });
  }
});

app.patch('/api/guilds/:guildId/roles/:roleId', async (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const roleId = req.params['roleId']!;
  if (!isValidSnowflake(roleId)) {
    res.status(400).json({ error: 'معرف الرتبة غير صالح.' });
    return;
  }
  const { name, colorHex, hoist, mentionable, permissions } = req.body as {
    name?: string;
    colorHex?: string;
    hoist?: boolean;
    mentionable?: boolean;
    permissions?: string;
  };
  try {
    const body: Record<string, unknown> = {};
    if (typeof name === 'string' && name.trim()) body['name'] = name.trim().slice(0, 100);
    if (typeof colorHex === 'string') body['color'] = hexToDiscordColorInt(colorHex);
    if (typeof hoist === 'boolean') body['hoist'] = hoist;
    if (typeof mentionable === 'boolean') body['mentionable'] = mentionable;
    if (typeof permissions === 'string' && /^\d+$/.test(permissions)) body['permissions'] = permissions;

    const updated = await discordBotFetch<DiscordRole>(`/guilds/${guildId}/roles/${roleId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    addAuditLog({
      guild_id: guildId,
      category: 'roles',
      action: 'تعديل رتبة وصلاحيات في Discord',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: updated.id,
      target_name: updated.name,
      details: 'تم تحديث خصائص وصلاحيات الرتبة',
      source: 'dashboard',
    });
    res.json({ role: updated });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'فشل تعديل الرتبة في Discord (تأكد من أن رتبة البوت أعلى).',
    });
  }
});

app.delete('/api/guilds/:guildId/roles/:roleId', async (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const roleId = req.params['roleId']!;
  if (!isValidSnowflake(roleId)) {
    res.status(400).json({ error: 'معرف الرتبة غير صالح.' });
    return;
  }
  try {
    await discordBotFetch(`/guilds/${guildId}/roles/${roleId}`, { method: 'DELETE' });
    addAuditLog({
      guild_id: guildId,
      category: 'roles',
      action: 'حذف رتبة من Discord',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: roleId,
      target_name: roleId,
      details: 'تم الحذف عبر لوحة التحكم',
      source: 'dashboard',
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر حذف الرتبة من Discord.',
    });
  }
});

// 9. Announcements & Messaging
app.get('/api/guilds/:guildId/announcements', (req, res) => {
  res.json({ announcements: listAnnouncements(req.params['guildId']!) });
});

app.post('/api/guilds/:guildId/announcements/send', async (req: AuthedRequest, res) => {
  const guildId = req.params['guildId']!;
  const { channelId, channelName, title, content, useEmbed, mentionType, embedColor } = req.body as {
    channelId?: string;
    channelName?: string;
    title?: string;
    content?: string;
    useEmbed?: boolean;
    mentionType?: string;
    embedColor?: string;
  };

  if (!isValidSnowflake(channelId) || !content || !content.trim()) {
    res.status(400).json({ error: 'يجب تحديد قناة صالحة وكتابة نص الرسالة.' });
    return;
  }

  const settings = getGuildSettings(guildId);
  const mentionPrefix =
    mentionType === 'everyone' ? '@everyone\n' : mentionType === 'here' ? '@here\n' : '';

  const discordPayload = useEmbed
    ? {
        content: mentionPrefix.trim() || undefined,
        embeds: [
          {
            title: title?.trim() || undefined,
            description: content.trim(),
            color: hexToDiscordColorInt(embedColor || settings.embed_color),
            footer: { text: `أُرسل بواسطة ${req.session!.username} · SABROBOT` },
            timestamp: new Date().toISOString(),
          },
        ],
      }
    : {
        content: `${mentionPrefix}${content.trim()}`,
      };

  try {
    const sent = await discordBotFetch<{ id: string }>(`/channels/${channelId}/messages`, {
      method: 'POST',
      body: JSON.stringify(discordPayload),
    });

    const saved = insertAnnouncement({
      guild_id: guildId,
      channel_id: channelId,
      channel_name: channelName || channelId,
      message_id: sent.id,
      title: title?.trim() || null,
      content: content.trim(),
      use_embed: useEmbed ? 1 : 0,
      mention_type: mentionType || 'none',
      sent_by_user_id: req.session!.user_id,
      sent_by_username: req.session!.username,
      status: 'sent',
      error_message: null,
      created_at: Date.now(),
    });

    addAuditLog({
      guild_id: guildId,
      category: 'announcements',
      action: 'إرسال إعلان إلى قناة Discord',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: channelId,
      target_name: `#${channelName || channelId}`,
      details: title?.trim() || content.trim().slice(0, 80),
      source: 'dashboard',
    });

    res.json({ ok: true, announcement: saved });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'فشل إرسال الرسالة إلى Discord.';
    insertAnnouncement({
      guild_id: guildId,
      channel_id: channelId,
      channel_name: channelName || channelId,
      message_id: null,
      title: title?.trim() || null,
      content: content.trim(),
      use_embed: useEmbed ? 1 : 0,
      mention_type: mentionType || 'none',
      sent_by_user_id: req.session!.user_id,
      sent_by_username: req.session!.username,
      status: 'failed',
      error_message: errMsg,
      created_at: Date.now(),
    });
    res.status(400).json({ error: errMsg });
  }
});

// ==========================================
// Hidden Bot Owner Panel APIs (Password-Protected)
// ==========================================

function requireOwnerAuth(req: Request, res: Response, next: NextFunction): void {
  const token = req.cookies?.[OWNER_COOKIE_NAME] as string | undefined;
  if (!isOwnerSessionValid(token)) {
    res.status(401).json({ error: 'يجب إدخال كلمة سر مالك البوت أولاً.' });
    return;
  }
  next();
}

app.use('/api/owner', requireOriginForMutation);

app.get('/api/owner/status', (req, res) => {
  const token = req.cookies?.[OWNER_COOKIE_NAME] as string | undefined;
  res.json({ authenticated: isOwnerSessionValid(token) });
});

app.post('/api/owner/login', (req, res) => {
  const clientKey = req.ip || 'owner';
  const limit = isOwnerLoginRateLimited(clientKey);
  if (limit.blocked) {
    res.status(429).json({
      error: `تم تجاوز عدد المحاولات المسموح بها. يرجى الانتظار ${limit.retryAfterSec} ثانية.`,
    });
    return;
  }

  const { password } = req.body as { password?: string };
  if (typeof password !== 'string' || !password.trim()) {
    res.status(400).json({ error: 'يرجى إدخال كلمة سر مالك البوت.' });
    return;
  }

  if (!verifyOwnerPassword(password)) {
    recordFailedOwnerLogin(clientKey);
    res.status(401).json({ error: 'كلمة سر مالك البوت غير صحيحة.' });
    return;
  }

  clearFailedOwnerLogin(clientKey);
  const token = createOwnerSession();
  res.cookie(OWNER_COOKIE_NAME, token, {
    ...BASE_COOKIE_OPTIONS,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ ok: true });
});

app.post('/api/owner/logout', (req, res) => {
  const token = req.cookies?.[OWNER_COOKIE_NAME] as string | undefined;
  deleteOwnerSession(token);
  res.clearCookie(OWNER_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.post('/api/owner/change-password', requireOwnerAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body as {
    currentPassword?: string;
    newPassword?: string;
  };
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ error: 'كلمة السر الحالية والجديدة مطلوبتان.' });
    return;
  }
  const result = changeOwnerPassword(currentPassword, newPassword);
  if (!result.ok) {
    res.status(400).json({ error: result.error || 'تعذر تحديث كلمة سر المالك.' });
    return;
  }
  res.json({ ok: true });
});

function updateEnvFile(updates: Record<string, string>): void {
  const envPath = path.resolve(process.cwd(), '.env');
  let currentContent = '';
  try {
    currentContent = fs.readFileSync(envPath, 'utf8');
  } catch {
    currentContent = '';
  }

  // A line break inside a value would inject extra variables into .env
  for (const key of Object.keys(updates)) {
    updates[key] = updates[key]!.replace(/[\r\n]+/g, '');
  }

  const lines = currentContent.split('\n');
  const seenKeys = new Set<string>();

  const newLines = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('#') || !trimmed.includes('=')) return line;
    const key = trimmed.split('=')[0]?.trim();
    if (key && key in updates) {
      seenKeys.add(key);
      return `${key}="${updates[key].replace(/"/g, '\\"')}"`;
    }
    return line;
  });

  for (const [key, val] of Object.entries(updates)) {
    if (!seenKeys.has(key)) {
      newLines.push(`${key}="${val.replace(/"/g, '\\"')}"`);
    }
    process.env[key] = val;
  }

  fs.writeFileSync(envPath, newLines.join('\n').trim() + '\n', 'utf8');
}

app.get('/api/owner/credentials', requireOwnerAuth, (_req, res) => {
  const botToken = getEnvClean('DISCORD_BOT_TOKEN');
  const clientId = getEnvClean('DISCORD_CLIENT_ID');
  const clientSecret = getEnvClean('DISCORD_CLIENT_SECRET');

  res.json({
    botTokenConfigured: Boolean(botToken),
    botTokenPreview: botToken ? `${botToken.slice(0, 10)}...${botToken.slice(-6)}` : '',
    botTokenRaw: botToken,
    clientId,
    clientSecretConfigured: Boolean(clientSecret),
    clientSecretPreview: clientSecret ? `${clientSecret.slice(0, 6)}...${clientSecret.slice(-4)}` : '',
    clientSecretRaw: clientSecret,
  });
});

app.post('/api/owner/credentials', requireOwnerAuth, async (req, res) => {
  try {
    const { botToken, clientId, clientSecret } = req.body as {
      botToken?: string;
      clientId?: string;
      clientSecret?: string;
    };

    const updates: Record<string, string> = {};
    let tokenChanged = false;

    if (typeof botToken === 'string' && botToken.trim()) {
      const cleanToken = botToken.trim();
      if (cleanToken !== process.env['DISCORD_BOT_TOKEN']) {
        updates['DISCORD_BOT_TOKEN'] = cleanToken;
        tokenChanged = true;
      }
    }

    if (typeof clientId === 'string' && clientId.trim()) {
      updates['DISCORD_CLIENT_ID'] = clientId.trim();
    }

    if (typeof clientSecret === 'string' && clientSecret.trim()) {
      updates['DISCORD_CLIENT_SECRET'] = clientSecret.trim();
    }

    if (Object.keys(updates).length > 0) {
      updateEnvFile(updates);
    }

    if (tokenChanged) {
      await reconnectDiscordBot(updates['DISCORD_BOT_TOKEN']);
    }

    const botRuntime = getBotRuntimeStatus();
    res.json({
      ok: true,
      botRuntime,
      clientId: process.env['DISCORD_CLIENT_ID'] || '',
      tokenChanged,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'تعذر حفظ وتحديث بيانات اعتماد البوت.',
    });
  }
});

app.get('/api/owner/overview', requireOwnerAuth, async (_req, res) => {
  const botRuntime = getBotRuntimeStatus();
  const botSelf = botRuntime.configured && !botRuntime.online ? await fetchBotSelf() : null;

  const cachedGuilds = getBotCachedGuilds();
  const cachedMap = new Map(cachedGuilds.map((g) => [g.id, g]));

  let restGuilds: Array<{ id: string; name: string; icon: string | null }> = [];
  if (getBotToken()) {
    try {
      restGuilds = await discordBotFetch<Array<{ id: string; name: string; icon: string | null }>>(
        '/users/@me/guilds?limit=200',
      );
    } catch {
      // Fallback to cached Gateway guilds if REST call fails
    }
  }

  const mergedIds = new Set<string>([
    ...cachedGuilds.map((g) => g.id),
    ...restGuilds.map((g) => g.id),
  ]);

  const guilds = await Promise.all(
    Array.from(mergedIds).map(async (guildId) => {
      const cached = cachedMap.get(guildId);
      const rest = restGuilds.find((g) => g.id === guildId);
      const savedSettings = getGuildSettings(guildId);

      let memberCount = cached?.memberCount ?? null;
      let ownerId = cached?.ownerId ?? null;
      let name = cached?.name || rest?.name || guildId;
      let icon = cached?.icon ?? rest?.icon ?? null;

      if ((memberCount === null || memberCount === 0) && getBotToken()) {
        try {
          const detail = await discordBotFetch<DiscordGuildDetail>(`/guilds/${guildId}?with_counts=true`);
          name = detail.name || name;
          icon = detail.icon ?? icon;
          ownerId = detail.owner_id || ownerId;
          memberCount = detail.approximate_member_count ?? memberCount;
        } catch {
          // Ignore individual guild count fetch error
        }
      }

      return {
        id: guildId,
        name,
        iconUrl: buildGuildIconUrl(guildId, icon),
        ownerId,
        memberCount,
        settings: savedSettings,
      };
    }),
  );

  guilds.sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0));

  res.json({
    bot: {
      configured: botRuntime.configured,
      online: botRuntime.online || Boolean(botSelf),
      tag: botRuntime.tag || (botSelf ? botSelf.username : null),
      id: botRuntime.id || botSelf?.id || process.env['DISCORD_CLIENT_ID'] || null,
      avatar: botRuntime.avatar || (botSelf ? buildAvatarUrl(botSelf.id, botSelf.avatar) : null),
      ping: botRuntime.ping,
      uptimeMs: botRuntime.uptimeMs,
      error: botRuntime.error,
    },
    guilds,
  });
});

app.get('/api/owner/guilds/:guildId/resources', requireOwnerAuth, async (req, res) => {
  const guildId = req.params['guildId']!;
  if (!/^\d{15,22}$/.test(guildId)) {
    res.status(400).json({ error: 'معرف السيرفر غير صالح.' });
    return;
  }
  try {
    const channels = await discordBotFetch<DiscordChannel[]>(`/guilds/${guildId}/channels`);
    res.json({ channels: channels.sort((a, b) => a.position - b.position) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر جلب قنوات السيرفر من Discord.',
    });
  }
});

app.get('/api/owner/guilds/:guildId/settings', requireOwnerAuth, (req, res) => {
  const guildId = req.params['guildId']!;
  if (!/^\d{15,22}$/.test(guildId)) {
    res.status(400).json({ error: 'معرف السيرفر غير صالح.' });
    return;
  }
  res.json(getGuildSettings(guildId));
});

app.put('/api/owner/guilds/:guildId/settings', requireOwnerAuth, async (req, res) => {
  const guildId = req.params['guildId']!;
  if (!/^\d{15,22}$/.test(guildId)) {
    res.status(400).json({ error: 'معرف السيرفر غير صالح.' });
    return;
  }

  const updated = upsertGuildSettings(guildId, req.body);

  let nicknameSyncError: string | null = null;
  if (typeof req.body?.bot_nickname === 'string' && getBotToken()) {
    try {
      await discordBotFetch(`/guilds/${guildId}/members/@me`, {
        method: 'PATCH',
        body: JSON.stringify({ nick: updated.bot_nickname || null }),
      });
    } catch (err) {
      nicknameSyncError = err instanceof Error ? err.message : 'تعذر تغيير لقب البوت في Discord';
    }
  }

  updateBotPresence(guildId);

  addAuditLog({
    guild_id: guildId,
    category: 'settings',
    action: 'تحديث إعدادات البوت من لوحة المالك',
    actor_id: 'bot_owner',
    actor_name: 'مالك البوت',
    target_id: guildId,
    target_name: 'SABROBOT',
    details: `البادئة: ${updated.prefix} · الاسم المستعار: ${updated.bot_nickname || 'الافتراضي'}`,
    source: 'owner_panel',
  });

  res.json({ settings: updated, nicknameSyncError });
});

app.post('/api/owner/presence', requireOwnerAuth, (req, res) => {
  const { activity_type, activity_text, status } = req.body as {
    activity_type?: string;
    activity_text?: string;
    status?: 'online' | 'idle' | 'dnd';
  };
  const validStatus = status === 'idle' || status === 'dnd' ? status : 'online';
  const applied = setGlobalBotPresence(
    activity_type || 'WATCHING',
    activity_text || 'سيرفركم | SABROBOT',
    validStatus,
  );
  if (!applied) {
    res.status(400).json({ error: 'البوت غير متصل حالياً بـ Discord Gateway لتحديث الحالة الحية.' });
    return;
  }
  res.json({ ok: true });
});

// ==========================================
// Server Bootstrap + Vite / Static Serving
// ==========================================

function applyOpenGraphOrigin(html: string, req: Request): string {
  const origin = getAppUrl(req).replace(/\/+$/, '');
  const cleanPath = req.path === '/dashboard' || req.path === '/owner' ? req.path : '/';
  return html
    .replaceAll('content="/sabrobot-preview.jpg"', `content="${origin}/sabrobot-preview.jpg"`)
    .replace('<meta property="og:url" content="/" />', `<link rel="canonical" href="${origin}${cleanPath}" />\n    <meta property="og:url" content="${origin}${cleanPath}" />`);
}

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'نقطة النهاية المطلوبة غير موجودة.' });
  });

  // Boot real Discord Gateway bot if DISCORD_BOT_TOKEN is configured
  void startDiscordBot();

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.get(['/', '/dashboard', '/owner'], async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(applyOpenGraphOrigin(transformed, req));
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    const distIndexHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
    app.use(express.static(distPath));
    app.get(/.*/, (req, res) => {
      res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(applyOpenGraphOrigin(distIndexHtml, req));
    });
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    if (res.headersSent) return;
    if (req.path.startsWith('/api')) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'حدث خطأ غير متوقع في الخادم.',
      });
      return;
    }
    res.status(500).type('text/plain; charset=utf-8').send('Internal server error');
  });

  app.listen(port, '0.0.0.0', () => {
    console.log(`SABROBOT server listening on http://0.0.0.0:${port}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[SABROBOT] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[SABROBOT] Uncaught exception:', err);
});

startServer();
