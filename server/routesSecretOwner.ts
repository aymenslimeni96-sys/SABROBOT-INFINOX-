import { Router, type NextFunction, type Request, type Response } from 'express';
import { addAuditLog, type DbSession } from './db.ts';
import { getBotToken } from './discordApi.ts';
import {
  clearFailedSecretAttempts,
  createSecretZoneSession,
  deleteSecretZoneSession,
  executeServerReset,
  getSecretZoneSession,
  inspectGuildResetPreflight,
  isDiscordOwnerConfigured,
  isOwnerSecretKeyConfigured,
  isSecretAttemptRateLimited,
  isVerifiedDiscordOwner,
  listServerResetLogs,
  recordFailedSecretAttempt,
  SECRET_OWNER_COOKIE_NAME,
  verifyOwnerSecretKey,
} from './secretOwnerZone.ts';

interface SecretAuthedRequest extends Request {
  session?: DbSession;
}

const SECRET_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

function requireBotOwnerOnly(req: SecretAuthedRequest, res: Response, next: NextFunction): void {
  const userId = req.session?.user_id;
  if (!userId || !isVerifiedDiscordOwner(userId)) {
    const guildId = req.params['guildId'] || 'unknown';
    if (req.session) {
      addAuditLog({
        guild_id: guildId,
        category: 'owner_secret',
        action: 'محاولة وصول مرفوضة إلى OWNER SECRET ZONE',
        actor_id: req.session.user_id,
        actor_name: req.session.username,
        target_id: guildId,
        target_name: 'OWNER SECRET ZONE',
        details: 'مرفوض من الخادم: المستخدم ليس مالك البوت المحدد في DISCORD_OWNER_ID',
        source: 'owner_secret_zone',
      });
    }
    res.status(403).json({ error: 'غير مصرح بالوصول إلى هذا القسم.' });
    return;
  }
  next();
}

function requireSecretZoneUnlocked(req: SecretAuthedRequest, res: Response, next: NextFunction): void {
  const token = req.cookies?.[SECRET_OWNER_COOKIE_NAME] as string | undefined;
  const sessionCheck = getSecretZoneSession(token, req.session!.user_id);
  if (!sessionCheck.valid) {
    res.status(401).json({ error: 'يرجى التحقق من كلمة السر السرية للمالك (OWNER_SECRET_KEY) أولاً.' });
    return;
  }
  next();
}

export const secretOwnerRouter = Router({ mergeParams: true });

secretOwnerRouter.use(requireBotOwnerOnly);

secretOwnerRouter.get('/status', (req: SecretAuthedRequest, res: Response) => {
  const token = req.cookies?.[SECRET_OWNER_COOKIE_NAME] as string | undefined;
  const sessionCheck = getSecretZoneSession(token, req.session!.user_id);
  res.json({
    ownerVerified: true,
    ownerIdConfigured: isDiscordOwnerConfigured(),
    secretKeyConfigured: isOwnerSecretKeyConfigured(),
    botConfigured: Boolean(getBotToken()),
    unlocked: sessionCheck.valid,
    expiresAt: sessionCheck.expiresAt,
  });
});

secretOwnerRouter.post('/unlock', (req: SecretAuthedRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const rateKey = `${req.ip || 'ip'}:${req.session!.user_id}`;
  const limit = isSecretAttemptRateLimited(rateKey);
  if (limit.blocked) {
    res.status(429).json({
      error: `تم تجاوز الحد الأقصى لمحاولات الدخول. يرجى الانتظار ${limit.retryAfterSec} ثانية.`,
    });
    return;
  }

  if (!isOwnerSecretKeyConfigured()) {
    res.status(503).json({
      error: 'متغير البيئة OWNER_SECRET_KEY غير مضبوط في إعدادات الأسرار على الخادم.',
    });
    return;
  }

  const { secretKey } = (req.body || {}) as { secretKey?: unknown };
  if (typeof secretKey !== 'string' || !secretKey.trim()) {
    res.status(400).json({ error: 'يرجى إدخال كلمة السر السرية للمالك.' });
    return;
  }

  if (!verifyOwnerSecretKey(secretKey)) {
    recordFailedSecretAttempt(rateKey);
    addAuditLog({
      guild_id: guildId,
      category: 'owner_secret',
      action: 'فشل فتح OWNER SECRET ZONE',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: guildId,
      target_name: 'OWNER SECRET ZONE',
      details: 'محاولة إدخال كلمة سر خاطئة',
      source: 'owner_secret_zone',
    });
    res.status(401).json({ error: 'كلمة السر السرية للمالك غير صحيحة.' });
    return;
  }

  clearFailedSecretAttempts(rateKey);
  const { token, expiresAt } = createSecretZoneSession(req.session!.user_id);
  res.cookie(SECRET_OWNER_COOKIE_NAME, token, {
    ...SECRET_COOKIE_OPTIONS,
    maxAge: 30 * 60 * 1000,
  });

  addAuditLog({
    guild_id: guildId,
    category: 'owner_secret',
    action: 'فتح جلسة OWNER SECRET ZONE',
    actor_id: req.session!.user_id,
    actor_name: req.session!.username,
    target_id: guildId,
    target_name: 'OWNER SECRET ZONE',
    details: 'تم التحقق من هوية المالك وكلمة السر السرية بنجاح',
    source: 'owner_secret_zone',
  });

  res.json({ ok: true, expiresAt });
});

secretOwnerRouter.post('/lock', (req: SecretAuthedRequest, res: Response) => {
  const token = req.cookies?.[SECRET_OWNER_COOKIE_NAME] as string | undefined;
  deleteSecretZoneSession(token);
  res.clearCookie(SECRET_OWNER_COOKIE_NAME, SECRET_COOKIE_OPTIONS);
  res.json({ ok: true });
});

secretOwnerRouter.get('/preflight', requireSecretZoneUnlocked, async (req: SecretAuthedRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  try {
    const preflight = await inspectGuildResetPreflight(guildId, req.session!.user_id);
    const logs = listServerResetLogs(guildId);
    res.json({
      preflight: {
        guildId: preflight.guildId,
        guildName: preflight.guildName,
        botConfigured: preflight.botConfigured,
        ownerIdConfigured: preflight.ownerIdConfigured,
        secretKeyConfigured: preflight.secretKeyConfigured,
        isBotInGuild: preflight.isBotInGuild,
        isServerOwner: preflight.isServerOwner,
        botTag: preflight.botTag,
        botHasAdministrator: preflight.botHasAdministrator,
        botCanManageChannels: preflight.botCanManageChannels,
        botCanManageRoles: preflight.botCanManageRoles,
        botHighestRolePosition: preflight.botHighestRolePosition,
        channelsTotal: preflight.channelsTotal,
        categoriesCount: preflight.categoriesCount,
        nonCategoryChannelsCount: preflight.nonCategoryChannelsCount,
        rolesTotal: preflight.rolesTotal,
        deletableRolesCount: preflight.deletableRolesCount,
        protectedRolesCount: preflight.protectedRolesCount,
        protectedRoles: preflight.protectedRoles,
        ready: preflight.ready,
        blockers: preflight.blockers,
      },
      logs,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'تعذر إجراء فحص جاهزية السيرفر.',
    });
  }
});

secretOwnerRouter.post('/reset-server', requireSecretZoneUnlocked, async (req: SecretAuthedRequest, res: Response) => {
  const guildId = req.params['guildId']!;
  const rateKey = `${req.ip || 'ip'}:${req.session!.user_id}:reset`;
  const limit = isSecretAttemptRateLimited(rateKey);
  if (limit.blocked) {
    res.status(429).json({
      error: `تم تجاوز عدد المحاولات المسموح بها. يرجى الانتظار ${limit.retryAfterSec} ثانية.`,
    });
    return;
  }

  if (!isOwnerSecretKeyConfigured()) {
    res.status(503).json({
      error: 'متغير البيئة OWNER_SECRET_KEY غير مضبوط على الخادم.',
    });
    return;
  }

  const { secretKey, confirmText } = (req.body || {}) as {
    secretKey?: unknown;
    confirmText?: unknown;
  };

  if (typeof secretKey !== 'string' || !secretKey.trim()) {
    res.status(400).json({ error: 'مطلوب إدخال كلمة السر السرية للمالك (OWNER_SECRET_KEY) لتأكيد العملية.' });
    return;
  }

  if (!verifyOwnerSecretKey(secretKey)) {
    recordFailedSecretAttempt(rateKey);
    addAuditLog({
      guild_id: guildId,
      category: 'owner_secret',
      action: 'محاولة فاشلة لتأكيد SERVER RESET',
      actor_id: req.session!.user_id,
      actor_name: req.session!.username,
      target_id: guildId,
      target_name: 'SERVER RESET',
      details: 'تم رفض العملية بسبب كلمة سر خاطئة',
      source: 'owner_secret_zone',
    });
    res.status(401).json({ error: 'كلمة السر السرية للمالك غير صحيحة.' });
    return;
  }

  if (confirmText !== 'RESET SERVER') {
    res.status(400).json({ error: 'يجب كتابة RESET SERVER بالحروف الإنجليزية الكبيرة للتأكيد النهائي.' });
    return;
  }

  clearFailedSecretAttempts(rateKey);

  try {
    const result = await executeServerReset(guildId, req.session!.user_id, req.session!.username);
    const preflight = await inspectGuildResetPreflight(guildId, req.session!.user_id);
    const logs = listServerResetLogs(guildId);
    res.json({
      ok: true,
      result,
      preflight: {
        guildId: preflight.guildId,
        guildName: preflight.guildName,
        botConfigured: preflight.botConfigured,
        ownerIdConfigured: preflight.ownerIdConfigured,
        secretKeyConfigured: preflight.secretKeyConfigured,
        isBotInGuild: preflight.isBotInGuild,
        isServerOwner: preflight.isServerOwner,
        botTag: preflight.botTag,
        botHasAdministrator: preflight.botHasAdministrator,
        botCanManageChannels: preflight.botCanManageChannels,
        botCanManageRoles: preflight.botCanManageRoles,
        botHighestRolePosition: preflight.botHighestRolePosition,
        channelsTotal: preflight.channelsTotal,
        categoriesCount: preflight.categoriesCount,
        nonCategoryChannelsCount: preflight.nonCategoryChannelsCount,
        rolesTotal: preflight.rolesTotal,
        deletableRolesCount: preflight.deletableRolesCount,
        protectedRolesCount: preflight.protectedRolesCount,
        protectedRoles: preflight.protectedRoles,
        ready: preflight.ready,
        blockers: preflight.blockers,
      },
      logs,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذر تنفيذ عملية SERVER RESET.',
    });
  }
});
