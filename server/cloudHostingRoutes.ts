import express, { type Request, type Response, type NextFunction } from 'express';
import {
  HOST_TOKEN_PREFIX,
  addDeploymentLog,
  clearDeploymentLogs,
  generateHostToken,
  getDeploymentConfig,
  isEnvHostTokenConfigured,
  listDeploymentLogs,
  listHostTokens,
  regenerateHostToken,
  revokeHostToken,
  updateConnectionState,
  updateDeploymentConfig,
  validateCloudEndpointUrl,
  verifyHostToken,
} from './cloudHostManager.ts';
import { getDbSession } from './db.ts';
import { OWNER_COOKIE_NAME, isOwnerSessionValid } from './ownerAuth.ts';
import { SESSION_COOKIE_NAME, isAllowedRequestOrigin } from './oauthHelpers.ts';
import { getBotRuntimeStatus } from './discordBot.ts';
import { getSystemResourceMetrics, checkDatabaseHealth } from './botDiagnostics.ts';

export const cloudHostingRouter = express.Router();

interface AuthedHostRequest extends Request {
  hostTokenId?: string;
  hostTokenName?: string;
}

function extractBearerOrHostToken(req: Request): string | undefined {
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const val = authHeader.slice(7).trim();
    if (val) return val;
  }
  const xHeader = req.headers['x-host-token'];
  if (typeof xHeader === 'string' && xHeader.trim()) {
    return xHeader.trim();
  }
  return undefined;
}

/**
 * Dashboard management auth: requires a REAL validated Discord OAuth session
 * OR a REAL validated owner session from SQLite. Never trusts bare cookie presence.
 */
function requireDashboardAuth(req: Request, res: Response, next: NextFunction): void {
  const oauthSid = typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
    ? req.cookies[SESSION_COOKIE_NAME]
    : undefined;
  const ownerSid = typeof req.cookies?.[OWNER_COOKIE_NAME] === 'string'
    ? req.cookies[OWNER_COOKIE_NAME]
    : undefined;

  if ((oauthSid && getDbSession(oauthSid)) || (ownerSid && isOwnerSessionValid(ownerSid))) {
    next();
    return;
  }

  res.status(401).json({
    error: 'يرجى تسجيل الدخول إلى لوحة التحكم لإدارة إعدادات الاستضافة و Host Tokens.',
  });
}

/**
 * CSRF protection for cookie-authenticated dashboard mutations.
 */
function requireMutationOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin = req.get('origin');
  const secFetchSite = req.get('sec-fetch-site');

  if (origin) {
    if (!isAllowedRequestOrigin(origin, req)) {
      res.status(403).json({ error: 'مصدر الطلب غير مصرح به.' });
      return;
    }
    next();
    return;
  }

  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'same-site' && secFetchSite !== 'none') {
    res.status(403).json({ error: 'تم رفض طلب عبر موقع خارجي.' });
    return;
  }

  next();
}

/**
 * Strict machine-to-machine auth for remote cloud backend endpoints.
 * No cookie bypass allowed.
 */
function requireHostTokenAuth(req: AuthedHostRequest, res: Response, next: NextFunction): void {
  const rawToken = extractBearerOrHostToken(req);
  if (!rawToken) {
    res.status(401).json({ error: 'Host Token مطلوب في ترويسة Authorization: Bearer أو X-Host-Token.' });
    return;
  }

  const check = verifyHostToken(rawToken);
  if (!check.valid) {
    res.status(401).json({ error: 'SABROBOT Host Token غير صالح أو ملغى.' });
    return;
  }

  req.hostTokenId = check.tokenId;
  req.hostTokenName = check.name;
  next();
}

// ==========================================
// Dashboard Management Routes
// ==========================================

// 1. Get Hosting Overview & Honest Real Status
cloudHostingRouter.get('/status', requireDashboardAuth, (_req: Request, res: Response) => {
  const config = getDeploymentConfig();
  const botStatus = getBotRuntimeStatus();
  const resources = getSystemResourceMetrics();
  const dbHealth = checkDatabaseHealth();

  // Only treat cloud hosting as connected after a real verified remote handshake/heartbeat
  const cloudConnected = config.connectionStatus === 'connected' && Boolean(config.lastConnectedAt);

  res.json({
    config,
    botStatus,
    resources,
    dbHealth,
    cloudConnected,
    envTokenConfigured: isEnvHostTokenConfigured(),
    uptimeSeconds: botStatus.uptimeMs ? Math.round(botStatus.uptimeMs / 1000) : 0,
    processUptimeSeconds: Math.floor(process.uptime()),
    timestamp: Date.now(),
  });
});

// 2. List Host Tokens (hashed only, never raw secrets)
cloudHostingRouter.get('/tokens', requireDashboardAuth, (_req: Request, res: Response) => {
  const tokens = listHostTokens();
  res.json({ tokens });
});

// 3. Create New Host Token (sbr_host_...)
cloudHostingRouter.post('/tokens', requireDashboardAuth, requireMutationOrigin, (req: Request, res: Response) => {
  const { name } = (req.body || {}) as { name?: string };
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'اسم التوكن مطلوب.' });
    return;
  }

  const created = generateHostToken(name.trim());
  res.json({
    success: true,
    tokenId: created.tokenId,
    rawToken: created.rawToken, // Shown once upon creation
    preview: created.preview,
    message: 'تم توليد SABROBOT Host Token بنجاح. انسخه الآن فلن يظهر كاملاً مرة أخرى.',
  });
});

// 4. Regenerate / Rotate Existing Host Token
cloudHostingRouter.post(
  '/tokens/:tokenId/regenerate',
  requireDashboardAuth,
  requireMutationOrigin,
  (req: Request, res: Response) => {
    const tokenId = req.params['tokenId'];
    if (!tokenId || !/^tok_[a-f0-9]{16}$/.test(tokenId)) {
      res.status(400).json({ error: 'معرف التوكن غير صالح.' });
      return;
    }

    const rotated = regenerateHostToken(tokenId);
    if (!rotated) {
      res.status(404).json({ error: 'التوكن غير موجود.' });
      return;
    }

    res.json({
      success: true,
      tokenId: rotated.tokenId,
      name: rotated.name,
      rawToken: rotated.rawToken, // Shown once upon rotation
      preview: rotated.preview,
      message: 'تم إعادة توليد التوكن وإبطال المفتاح السابق فوراً.',
    });
  },
);

// 5. Revoke Host Token
cloudHostingRouter.post(
  '/tokens/:tokenId/revoke',
  requireDashboardAuth,
  requireMutationOrigin,
  (req: Request, res: Response) => {
    const tokenId = req.params['tokenId'];
    if (!tokenId || !/^tok_[a-f0-9]{16}$/.test(tokenId)) {
      res.status(400).json({ error: 'معرف التوكن غير صالح.' });
      return;
    }

    const ok = revokeHostToken(tokenId);
    if (!ok) {
      res.status(404).json({ error: 'التوكن غير موجود.' });
      return;
    }

    res.json({ success: true });
  },
);

// 6. Update Deployment Config
cloudHostingRouter.put('/config', requireDashboardAuth, requireMutationOrigin, (req: Request, res: Response) => {
  const { providerType, region, endpointUrl, autoRestart, maxMemoryMb } = (req.body || {}) as {
    providerType?: string;
    region?: string;
    endpointUrl?: string;
    autoRestart?: boolean;
    maxMemoryMb?: number;
  };

  let sanitizedEndpoint = endpointUrl;
  if (typeof endpointUrl === 'string' && endpointUrl.trim()) {
    const urlCheck = validateCloudEndpointUrl(endpointUrl);
    if (!urlCheck.ok) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }
    sanitizedEndpoint = urlCheck.url;
  } else if (typeof endpointUrl === 'string') {
    sanitizedEndpoint = '';
  }

  const updated = updateDeploymentConfig({
    providerType,
    region,
    endpointUrl: sanitizedEndpoint,
    autoRestart,
    maxMemoryMb,
  });

  addDeploymentLog(
    'info',
    'config',
    `Updated cloud adapter config: provider=${updated.providerType}, region=${updated.region}, maxRAM=${updated.maxMemoryMb}MB.`,
  );

  res.json({ success: true, config: updated });
});

// 7. Connect & Start Hosting — real authenticated handshake against a remote cloud backend
cloudHostingRouter.post('/connect', requireDashboardAuth, requireMutationOrigin, async (req: Request, res: Response) => {
  const { endpointUrl, token } = (req.body || {}) as { endpointUrl?: string; token?: string };
  const currentConfig = getDeploymentConfig();
  const targetUrlRaw = typeof endpointUrl === 'string' && endpointUrl.trim()
    ? endpointUrl.trim()
    : currentConfig.endpointUrl;

  if (!targetUrlRaw) {
    const msg = 'لا يوجد خادم سحابي محدد. أدخل رابط السيرفر السحابي الحقيقي (HTTPS) قبل الاتصال.';
    addDeploymentLog('warn', 'connect', msg);
    res.status(400).json({ error: msg });
    return;
  }

  const urlCheck = validateCloudEndpointUrl(targetUrlRaw);
  if (!urlCheck.ok) {
    addDeploymentLog('warn', 'connect', `Blocked invalid endpoint URL: ${urlCheck.error}`);
    res.status(400).json({ error: urlCheck.error });
    return;
  }

  const rawToken = typeof token === 'string' ? token.trim() : '';
  if (!rawToken || !rawToken.startsWith(HOST_TOKEN_PREFIX)) {
    const msg = `يرجى إدخال Host Token صالح يبدأ بـ ${HOST_TOKEN_PREFIX}`;
    addDeploymentLog('warn', 'connect', 'Connection attempt rejected: missing or malformed Host Token.');
    res.status(400).json({ error: msg });
    return;
  }

  const localVerify = verifyHostToken(rawToken);
  const now = Date.now();

  updateConnectionState({
    connectionStatus: 'connecting',
    endpointUrl: urlCheck.url,
    lastCheckAt: now,
    lastError: null,
  });

  addDeploymentLog('info', 'connect', `Initiating authenticated handshake with ${urlCheck.url}...`);

  try {
    const verifyUrl = `${urlCheck.url}/api/cloud-hosting/agent/verify`;
    const response = await fetch(verifyUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${rawToken}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ source: 'sabrobot-dashboard', timestamp: now }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });

    let payload: Record<string, unknown> | null = null;
    try {
      payload = (await response.json()) as Record<string, unknown>;
    } catch {
      payload = null;
    }

    if (response.status === 401 || response.status === 403) {
      const errMsg = 'رفض السيرفر السحابي هذا الـ Host Token (401/403). تأكد من مطابقة SABROBOT_HOST_TOKEN في متغيرات السيرفر.';
      updateConnectionState({
        connectionStatus: 'error',
        serverStatus: 'error',
        lastCheckAt: Date.now(),
        lastError: errMsg,
        activeTokenId: null,
      });
      addDeploymentLog('error', 'connect', `Handshake rejected by remote server (HTTP ${response.status}).`);
      res.status(401).json({ error: errMsg });
      return;
    }

    if (!response.ok || !payload || payload['ok'] !== true || payload['verified'] !== true) {
      const errMsg = `استجاب السيرفر السحابي بحالة غير متوقعة (HTTP ${response.status}). تأكد من نشر نسخة SABROBOT المحدثة على الخادم.`;
      updateConnectionState({
        connectionStatus: 'error',
        serverStatus: 'error',
        lastCheckAt: Date.now(),
        lastError: errMsg,
        activeTokenId: null,
      });
      addDeploymentLog('error', 'connect', `Handshake failed with HTTP ${response.status} or invalid verify payload.`);
      res.status(502).json({ error: errMsg });
      return;
    }

    const remoteUptime = typeof payload['uptimeSeconds'] === 'number' ? Math.max(0, Math.floor(payload['uptimeSeconds'])) : null;
    const remoteVersion = typeof payload['serverVersion'] === 'string' ? payload['serverVersion'].slice(0, 40) : null;
    const remoteBotOnline = Boolean(payload['botOnline']);

    const updated = updateConnectionState({
      connectionStatus: 'connected',
      serverStatus: remoteBotOnline ? 'running' : 'standby',
      endpointUrl: urlCheck.url,
      lastConnectedAt: Date.now(),
      lastCheckAt: Date.now(),
      lastError: null,
      remoteUptimeSeconds: remoteUptime,
      remoteServerVersion: remoteVersion,
      activeTokenId: localVerify.valid ? (localVerify.tokenId ?? null) : null,
    });

    addDeploymentLog(
      'success',
      'connect',
      `Verified connection to ${urlCheck.url} (version=${remoteVersion || 'unknown'}, botOnline=${remoteBotOnline}).`,
    );

    res.json({
      success: true,
      connected: true,
      config: updated,
      remote: {
        botOnline: remoteBotOnline,
        uptimeSeconds: remoteUptime,
        serverVersion: remoteVersion,
      },
      message: 'تم التحقق والاتصال بالسيرفر السحابي بنجاح.',
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Network error';
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    const errMsg = isTimeout
      ? 'انتهت مهلة الاتصال بالسيرفر السحابي (8 ثوانٍ). تحقق من أن الخادم يعمل ومتاح عبر الإنترنت.'
      : `تعذر الوصول إلى السيرفر السحابي: ${rawMsg}`;

    updateConnectionState({
      connectionStatus: 'error',
      serverStatus: 'error',
      lastCheckAt: Date.now(),
      lastError: errMsg,
      activeTokenId: null,
    });
    addDeploymentLog('error', 'connect', errMsg);

    res.status(502).json({ error: errMsg });
  }
});

// 8. Disconnect from Remote Cloud Server
cloudHostingRouter.post('/disconnect', requireDashboardAuth, requireMutationOrigin, (_req: Request, res: Response) => {
  const updated = updateConnectionState({
    connectionStatus: 'disconnected',
    serverStatus: 'stopped',
    activeTokenId: null,
    lastError: null,
    remoteUptimeSeconds: null,
    remoteServerVersion: null,
  });
  addDeploymentLog('info', 'connect', 'Disconnected cloud backend link from dashboard.');
  res.json({ success: true, config: updated });
});

// 9. Deployment Logs
cloudHostingRouter.get('/logs', requireDashboardAuth, (req: Request, res: Response) => {
  const rawLimit = Number(req.query['limit']);
  const limit = Number.isFinite(rawLimit) ? rawLimit : 60;
  const logs = listDeploymentLogs(limit);
  res.json({ logs });
});

cloudHostingRouter.delete('/logs', requireDashboardAuth, requireMutationOrigin, (_req: Request, res: Response) => {
  clearDeploymentLogs();
  res.json({ success: true, logs: listDeploymentLogs(60) });
});

// ==========================================
// Machine-to-Machine Cloud Backend Agent Routes
// Strict Host Token Auth (no cookie bypass)
// ==========================================

cloudHostingRouter.post('/agent/verify', requireHostTokenAuth, (req: AuthedHostRequest, res: Response) => {
  const botStatus = getBotRuntimeStatus();
  const dbHealth = checkDatabaseHealth();

  addDeploymentLog('success', 'agent', `Authenticated handshake verified via token "${req.hostTokenName || 'unknown'}".`);

  res.json({
    ok: true,
    verified: true,
    tokenName: req.hostTokenName || null,
    serverVersion: '1.0.0',
    uptimeSeconds: Math.floor(process.uptime()),
    botOnline: botStatus.online,
    botTag: botStatus.tag,
    dbStatus: dbHealth.status,
    timestamp: Date.now(),
  });
});

cloudHostingRouter.post('/agent/heartbeat', requireHostTokenAuth, (req: AuthedHostRequest, res: Response) => {
  const body = (req.body || {}) as {
    uptimeSeconds?: number;
    serverVersion?: string;
    botOnline?: boolean;
    message?: string;
  };

  const uptimeSeconds =
    typeof body.uptimeSeconds === 'number' && Number.isFinite(body.uptimeSeconds)
      ? Math.max(0, Math.floor(body.uptimeSeconds))
      : null;
  const serverVersion = typeof body.serverVersion === 'string' ? body.serverVersion.slice(0, 40) : null;
  const botOnline = Boolean(body.botOnline);

  const updated = updateConnectionState({
    connectionStatus: 'connected',
    serverStatus: botOnline ? 'running' : 'standby',
    lastConnectedAt: Date.now(),
    lastCheckAt: Date.now(),
    lastError: null,
    remoteUptimeSeconds: uptimeSeconds,
    remoteServerVersion: serverVersion,
    activeTokenId: req.hostTokenId ?? null,
  });

  if (typeof body.message === 'string' && body.message.trim()) {
    addDeploymentLog('info', 'heartbeat', body.message.trim());
  }

  res.json({
    ok: true,
    status: updated.connectionStatus,
    timestamp: Date.now(),
  });
});

cloudHostingRouter.post('/agent/logs', requireHostTokenAuth, (req: AuthedHostRequest, res: Response) => {
  const { level, source, message } = (req.body || {}) as {
    level?: string;
    source?: string;
    message?: string;
  };
  if (typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'message required' });
    return;
  }
  const safeLevel =
    level === 'info' || level === 'success' || level === 'warn' || level === 'error' ? level : 'info';
  const entry = addDeploymentLog(safeLevel, typeof source === 'string' ? source : 'remote-agent', message);
  res.json({ ok: true, entry });
});

// ==========================================
// Public Health Check Endpoint for Load Balancers
// ==========================================

cloudHostingRouter.get('/health', (_req: Request, res: Response) => {
  const botStatus = getBotRuntimeStatus();
  const dbHealth = checkDatabaseHealth();
  const healthy = dbHealth.status === 'healthy';

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'UP' : 'DEGRADED',
    botOnline: botStatus.online,
    botTag: botStatus.tag,
    dbStatus: dbHealth.status,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: Date.now(),
  });
});
