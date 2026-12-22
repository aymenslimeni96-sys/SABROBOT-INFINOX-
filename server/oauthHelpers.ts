import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

interface PendingStateEntry {
  nonceHash: string;
  redirectUri: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __sabrobotPendingStates?: Map<string, PendingStateEntry>;
};

const pendingStates = (globalStore.__sabrobotPendingStates ??= new Map<string, PendingStateEntry>());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export interface RequestOriginInfo {
  protocol?: string;
  headers?: Record<string, string | string[] | undefined>;
  get?(name: string): string | undefined;
}

function readHeader(req: RequestOriginInfo | undefined, name: string): string | undefined {
  if (!req) return undefined;
  if (typeof req.get === 'function') {
    const val = req.get(name);
    if (val) return val;
  }
  const raw = req.headers?.[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return raw;
}

function isPublicHost(hostHeader: string): boolean {
  const hostname = hostHeader.split(':')[0]?.toLowerCase() || '';
  return Boolean(
    hostname &&
      hostname !== 'localhost' &&
      hostname !== '127.0.0.1' &&
      hostname !== '0.0.0.0' &&
      /^[a-z0-9.-]+(?::\d+)?$/i.test(hostHeader),
  );
}

export function getAppUrl(req?: RequestOriginInfo): string {
  const hostHeader = (readHeader(req, 'host') || '').split(',')[0]?.trim();
  const forwardedHost = (readHeader(req, 'x-forwarded-host') || '').split(',')[0]?.trim();
  const candidateHost = hostHeader && isPublicHost(hostHeader)
    ? hostHeader
    : forwardedHost && isPublicHost(forwardedHost)
      ? forwardedHost
      : '';

  if (candidateHost) {
    const forwardedProto = (readHeader(req, 'x-forwarded-proto') || '').split(',')[0]?.trim().toLowerCase();
    const resolvedProto = forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : req?.protocol === 'http' || req?.protocol === 'https'
        ? req.protocol
        : 'https';
    try {
      return new URL(`${resolvedProto}://${candidateHost}`).origin;
    } catch {
      // Fall back to APP_URL below
    }
  }

  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(req?: RequestOriginInfo): string {
  return new URL(getAppUrl(req)).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined, req?: RequestOriginInfo): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (req && originHeader === getExpectedOrigin(req)) return true;
  try {
    const u = new URL(originHeader);
    const host = u.hostname.toLowerCase();
    if (host === 'sabrobot-discord-bot.ai.studio') return true;
    if (host === 'localhost' || host === '127.0.0.1') return true;
  } catch {
    // ignore
  }
  return false;
}

export function hasRedirectOriginMismatch(req?: RequestOriginInfo): boolean {
  const configured = process.env['DISCORD_REDIRECT_URI']?.trim().replace(/^['"]|['"]$/g, '');
  if (!configured) return false;
  try {
    const origin = new URL(configured).origin;
    const expected = getExpectedOrigin(req);
    if (origin === expected) return false;
    if (
      (origin.includes('sabrobot-discord-bot.ai.studio') || origin.includes('.ai.studio')) &&
      (expected.includes('.run.app') || expected.includes('.ai.studio'))
    ) {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback', req?: RequestOriginInfo): string {
  const configured = process.env['DISCORD_REDIRECT_URI']?.trim().replace(/^['"]|['"]$/g, '');
  if (configured) {
    try {
      new URL(configured);
      return configured;
    } catch {
      // Fall back to active app URL if DISCORD_REDIRECT_URI is malformed
    }
  }
  return `${getAppUrl(req)}${callbackPath}`;
}

export function getConfiguredRedirectPathname(): string {
  try {
    return new URL(getRedirectUri()).pathname || '/auth/callback';
  } catch {
    return '/auth/callback';
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(redirectUri: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    redirectUri,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: boolean; redirectUri?: string } {
  if (!incomingState) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };

  // The nonce cookie is mandatory: accepting a missing cookie would disable
  // the browser-binding part of OAuth state verification.
  if (!cookieNonce || typeof cookieNonce !== 'string') {
    return { valid: false };
  }
  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const matches =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!matches) return { valid: false };
  return { valid: true, redirectUri: entry.redirectUri };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
): string {
  const cleanError = typeof errorMessage === 'string' ? errorMessage.slice(0, 300) : undefined;
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: cleanError || 'فشلت عملية المصادقة' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'تم تسجيل الدخول بنجاح. سيتم توجيهك إلى لوحة التحكم...'
    : cleanError || 'تعذر تسجيل الدخول عبر Discord. يمكنك إغلاق هذه النافذة والمحاولة مجدداً.';
  const safeStatusHtml = escapeHtml(statusText);

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>SABROBOT — مصادقة ديسكورد</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #fff; color: #1a1610; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; text-align: center; padding: 16px; }
      .box { border: 1px solid #e5d4a6; padding: 24px 32px; border-radius: 14px; max-width: 420px; background: #fcfbf8; }
      h1 { font-size: 18px; color: #9a7209; margin: 0 0 8px; }
      p { font-size: 14px; color: #4a4236; margin: 0 0 16px; line-height: 1.6; }
      a { display: inline-block; padding: 10px 18px; border-radius: 10px; background: #c9a227; color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; }
    </style>
  </head>
  <body>
    <div class="box">
      <h1>SABROBOT</h1>
      <p>${safeStatusHtml}</p>
      <a href="/dashboard">الانتقال إلى لوحة التحكم</a>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(msg, window.location.origin);
            setTimeout(function () {
              try { window.close(); } catch (e) {}
            }, 300);
            return;
          } catch (e) {}
        }
        if (${success ? 'true' : 'false'}) {
          window.location.replace('/dashboard');
        }
      })();
    </script>
  </body>
</html>`;
}
