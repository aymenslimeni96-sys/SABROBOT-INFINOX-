export function isTrustedOAuthOrigin(origin: string): boolean {
  if (origin === window.location.origin) return true;
  try {
    const u = new URL(origin);
    const host = u.hostname.toLowerCase();
    if (host === 'sabrobot-discord-bot.ai.studio') return true;
    if (host.endsWith('.ai.studio')) return true;
    if (host.endsWith('.run.app')) return true;
    if (host === 'localhost' || host === '127.0.0.1') return true;
  } catch {
    return false;
  }
  return false;
}

export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...((init.headers as Record<string, string>) || {}),
  };

  const resp = await fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });

  const text = await resp.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!resp.ok) {
    const isZh = typeof document !== 'undefined' && document.documentElement.lang === 'zh';
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : isZh
          ? `服务器错误 (${resp.status})`
          : `خطأ في الخادم (${resp.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export function formatArabicDate(timestamp: number): string {
  try {
    const activeLang = typeof document !== 'undefined' ? document.documentElement.lang : 'ar';
    const localeMap: Record<string, string> = {
      zh: 'zh-CN',
      fr: 'fr-FR',
      'pt-BR': 'pt-BR',
      vi: 'vi-VN',
      en: 'en-US',
      ar: 'ar-SA',
    };
    const locale = localeMap[activeLang] || 'ar-SA';
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function intToHexColor(colorInt: number): string {
  if (!colorInt || colorInt === 0) return '#C9A227';
  return `#${colorInt.toString(16).padStart(6, '0').toUpperCase()}`;
}

export const DISCORD_PERMISSION_FLAGS = [
  { key: 'ADMINISTRATOR', label: 'مسؤول كامل (Administrator)', labelZh: '完全管理员 (Administrator)', bit: 0x8n },
  { key: 'MANAGE_GUILD', label: 'إدارة السيرفر', labelZh: '管理服务器', bit: 0x20n },
  { key: 'MANAGE_ROLES', label: 'إدارة الرتب', labelZh: '管理身份组', bit: 0x10000000n },
  { key: 'MANAGE_CHANNELS', label: 'إدارة القنوات', labelZh: '管理频道', bit: 0x10n },
  { key: 'KICK_MEMBERS', label: 'طرد الأعضاء', labelZh: '踢出成员', bit: 0x2n },
  { key: 'BAN_MEMBERS', label: 'حظر الأعضاء', labelZh: '封禁成员', bit: 0x4n },
  { key: 'MODERATE_MEMBERS', label: 'إسكات الأعضاء (Timeout)', labelZh: '禁言成员 (Timeout)', bit: 0x10000000000n },
  { key: 'MANAGE_MESSAGES', label: 'إدارة وحذف الرسائل', labelZh: '管理与删除消息', bit: 0x2000n },
  { key: 'MENTION_EVERYONE', label: 'منشن @everyone', labelZh: '提及 @everyone', bit: 0x20000n },
  { key: 'VIEW_AUDIT_LOG', label: 'عرض سجل التدقيق', labelZh: '查看审计日志', bit: 0x80n },
] as const;

export function hasPermissionBit(permString: string, bit: bigint): boolean {
  try {
    const val = BigInt(permString || '0');
    return (val & bit) === bit;
  } catch {
    return false;
  }
}

export function togglePermissionBit(permString: string, bit: bigint): string {
  try {
    const val = BigInt(permString || '0');
    const next = (val & bit) === bit ? val & ~bit : val | bit;
    return next.toString();
  } catch {
    return bit.toString();
  }
}
