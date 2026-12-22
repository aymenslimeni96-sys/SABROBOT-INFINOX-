export function sanitizeExternalHttpUrl(raw: unknown, maxLen = 500): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, maxLen);
  } catch {
    return '';
  }
}

export function isSafeRasterDataUrl(raw: unknown, maxLen = 480_000): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > maxLen) return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
}

export function sanitizeWelcomeCustomImage(raw: unknown, maxLen = 480_000): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (isSafeRasterDataUrl(trimmed, maxLen)) return trimmed;
  return sanitizeExternalHttpUrl(trimmed, Math.min(maxLen, 500));
}

/** Unbiased random selection (Fisher-Yates) without mutating the input. */
export function pickRandom<T>(items: readonly T[], count: number): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const range = i + 1;
    const limit = Math.floor(0x1_0000_0000 / range) * range;
    const buf = new Uint32Array(1);
    do {
      globalThis.crypto.getRandomValues(buf);
    } while (buf[0]! >= limit);
    const j = buf[0]! % range;
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, Math.max(0, count));
}

export function isValidSnowflake(val: unknown): val is string {
  return typeof val === 'string' && /^\d{15,22}$/.test(val.trim());
}

export function parsePositiveInt(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isInteger(val) && val > 0 ? val : null;
  }
  if (typeof val === 'string' && /^\d{1,12}$/.test(val.trim())) {
    const n = Number(val.trim());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}
