import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createCanvas, GlobalFonts, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import { isSafeRasterDataUrl } from '../shared/urlSafety.ts';
import {
  WELCOME_ARTWORK_PRESETS,
  WELCOME_GRADIENT_PRESETS,
  WELCOME_SHAPE_PRESETS,
  type CardElementPosition,
  type WelcomeCardDesign,
} from '../shared/welcomePresets.ts';

const CARD_WIDTH = 960;
const CARD_HEIGHT = 540;

let fontsRegistered = false;
function ensureFontsRegistered(): void {
  if (fontsRegistered) return;
  fontsRegistered = true;

  const fontDefs: Array<{ localName: string; systemPaths: string[]; family: string }> = [
    {
      localName: 'NotoKufiArabic-Bold.ttf',
      systemPaths: ['/usr/share/fonts/truetype/noto/NotoKufiArabic-Bold.ttf'],
      family: 'SabroArabicKufi',
    },
    {
      localName: 'NotoSansArabic-Bold.ttf',
      systemPaths: ['/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf'],
      family: 'SabroArabicSans',
    },
    {
      localName: 'DejaVuSans-Bold.ttf',
      systemPaths: ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
      family: 'SabroLatin',
    },
    {
      localName: 'NotoSansMath-Regular.ttf',
      systemPaths: ['/usr/share/fonts/truetype/noto/NotoSansMath-Regular.ttf'],
      family: 'SabroMath',
    },
  ];

  const moduleDir = typeof import.meta.dirname === 'string' ? import.meta.dirname : process.cwd();

  for (const def of fontDefs) {
    const candidates = [
      path.resolve(moduleDir, 'fonts', def.localName),
      path.resolve(process.cwd(), 'server', 'fonts', def.localName),
      path.resolve(process.cwd(), 'dist', 'server', 'fonts', def.localName),
      ...def.systemPaths,
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          GlobalFonts.registerFromPath(candidate, def.family);
          break;
        }
      } catch {
        // Try next font candidate
      }
    }
  }
}

export interface WelcomeRenderContext {
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
  serverName: string;
  memberCount: number;
  joinedAt?: Date;
  accountCreatedAt?: Date;
}

function formatShortDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

export function formatWelcomeCardText(template: string, ctx: WelcomeRenderContext): string {
  const name = ctx.displayName || ctx.username || 'عضو جديد';
  const joinStr = formatShortDate(ctx.joinedAt || new Date());
  const discordStr = formatShortDate(ctx.accountCreatedAt || new Date());
  return template
    .replace(/\{user\}/g, name)
    .replace(/\{username\}/g, ctx.username || name)
    .replace(/\{server\}/g, ctx.serverName || 'السيرفر')
    .replace(/\{count\}/g, String(ctx.memberCount || 1))
    .replace(/\{memberCount\}/g, String(ctx.memberCount || 1))
    .replace(/\{join_date\}/g, joinStr)
    .replace(/\{discord_date\}/g, discordStr);
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice('::ffff:'.length));
  }
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    const firstHextet = Number.parseInt(ip.split(':')[0] || '0', 16);
    if (Number.isNaN(firstHextet)) return true;
    // fc00::/7 (unique local), fe80::/10 (link-local), ff00::/8 (multicast)
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

async function isSafeExternalImageUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return null;
  }
  if (net.isIP(hostname)) {
    return isPrivateOrReservedIp(hostname) ? null : parsed;
  }
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) return null;
    if (records.some((r) => isPrivateOrReservedIp(r.address))) return null;
    return parsed;
  } catch {
    return null;
  }
}

function resolveLocalAssetBuffer(relativeWebPath: string): Buffer | null {
  const cleanRel = relativeWebPath.replace(/^\/+/, '');
  if (!cleanRel || cleanRel.includes('..') || cleanRel.includes('\0')) return null;

  const allowedRoots = [
    path.resolve(process.cwd(), 'public'),
    path.resolve(process.cwd(), 'src', 'assets'),
    path.resolve(process.cwd(), 'dist', 'src', 'assets'),
    path.resolve(process.cwd(), 'dist'),
  ];
  const candidates = [
    path.resolve(process.cwd(), cleanRel),
    path.resolve(process.cwd(), 'dist', cleanRel),
  ];
  for (const candidate of candidates) {
    const insideAllowedRoot = allowedRoots.some((root) => candidate.startsWith(root + path.sep));
    if (!insideAllowedRoot) continue;
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return fs.readFileSync(candidate);
      }
    } catch {
      // try next
    }
  }
  return null;
}

async function fetchImageBuffer(urlOrDataUrl: string): Promise<Buffer | null> {
  if (!urlOrDataUrl || typeof urlOrDataUrl !== 'string') return null;
  const trimmed = urlOrDataUrl.trim();
  if (trimmed.startsWith('data:')) {
    if (!isSafeRasterDataUrl(trimmed, 650_000)) return null;
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return null;
    const buf = Buffer.from(trimmed.slice(commaIdx + 1), 'base64');
    return buf.length > 0 && buf.length <= MAX_IMAGE_BYTES ? buf : null;
  }

  const safeUrl = await isSafeExternalImageUrl(trimmed);
  if (!safeUrl) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const resp = await fetch(safeUrl, {
      signal: controller.signal,
      redirect: 'error',
    });
    if (!resp.ok) return null;

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('svg')) return null;

    const contentLength = Number(resp.headers.get('content-length') || 0);
    if (contentLength > MAX_IMAGE_BYTES) return null;

    const ab = await resp.arrayBuffer();
    if (ab.byteLength === 0 || ab.byteLength > MAX_IMAGE_BYTES) return null;
    return Buffer.from(ab);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function drawCoverImage(
  ctx: SKRSContext2D,
  img: Awaited<ReturnType<typeof loadImage>>,
  w: number,
  h: number,
): void {
  const iw = img.width || w;
  const ih = img.height || h;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (w - dw) / 2;
  const dy = (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function traceRoundedRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function traceCutoutShapePath(ctx: SKRSContext2D, shapeId: string): void {
  const padX = 48;
  const padY = 64;
  const w = CARD_WIDTH - padX * 2;
  const h = CARD_HEIGHT - padY * 2;

  switch (shapeId) {
    case 'neon_pill': {
      traceRoundedRect(ctx, padX, padY + 24, w, h - 48, (h - 48) / 2);
      return;
    }
    case 'diamond_badge': {
      ctx.beginPath();
      ctx.moveTo(CARD_WIDTH / 2, 24);
      ctx.lineTo(CARD_WIDTH - 36, CARD_HEIGHT / 2);
      ctx.lineTo(CARD_WIDTH / 2, CARD_HEIGHT - 24);
      ctx.lineTo(36, CARD_HEIGHT / 2);
      ctx.closePath();
      return;
    }
    case 'ribbon_crest': {
      ctx.beginPath();
      ctx.moveTo(40, 74);
      ctx.lineTo(CARD_WIDTH - 40, 74);
      ctx.lineTo(CARD_WIDTH - 95, CARD_HEIGHT / 2);
      ctx.lineTo(CARD_WIDTH - 40, CARD_HEIGHT - 74);
      ctx.lineTo(40, CARD_HEIGHT - 74);
      ctx.lineTo(95, CARD_HEIGHT / 2);
      ctx.closePath();
      return;
    }
    case 'stacked_pills': {
      traceRoundedRect(ctx, 56, 76, CARD_WIDTH - 112, CARD_HEIGHT - 152, 56);
      return;
    }
    case 'cloud_glow': {
      ctx.beginPath();
      ctx.moveTo(140, CARD_HEIGHT - 95);
      ctx.bezierCurveTo(40, CARD_HEIGHT - 95, 36, 200, 130, 175);
      ctx.bezierCurveTo(160, 62, 340, 52, 430, 120);
      ctx.bezierCurveTo(540, 44, 740, 58, 795, 165);
      ctx.bezierCurveTo(915, 185, 920, CARD_HEIGHT - 95, 800, CARD_HEIGHT - 95);
      ctx.closePath();
      return;
    }
    case 'shield_crest': {
      ctx.beginPath();
      ctx.moveTo(76, 52);
      ctx.lineTo(CARD_WIDTH - 76, 52);
      ctx.quadraticCurveTo(CARD_WIDTH - 64, 345, CARD_WIDTH / 2, CARD_HEIGHT - 36);
      ctx.quadraticCurveTo(64, 345, 76, 52);
      ctx.closePath();
      return;
    }
    case 'arch_card': {
      ctx.beginPath();
      ctx.moveTo(56, CARD_HEIGHT - 56);
      ctx.lineTo(56, 210);
      ctx.quadraticCurveTo(56, 52, 230, 52);
      ctx.lineTo(CARD_WIDTH - 230, 52);
      ctx.quadraticCurveTo(CARD_WIDTH - 56, 52, CARD_WIDTH - 56, 210);
      ctx.lineTo(CARD_WIDTH - 56, CARD_HEIGHT - 56);
      ctx.closePath();
      return;
    }
    case 'royal_crown_frame': {
      ctx.beginPath();
      ctx.moveTo(86, 86);
      ctx.lineTo(CARD_WIDTH / 2 - 74, 86);
      ctx.lineTo(CARD_WIDTH / 2, 34);
      ctx.lineTo(CARD_WIDTH / 2 + 74, 86);
      ctx.lineTo(CARD_WIDTH - 86, 86);
      ctx.lineTo(CARD_WIDTH - 42, 130);
      ctx.lineTo(CARD_WIDTH - 42, CARD_HEIGHT - 110);
      ctx.lineTo(CARD_WIDTH - 96, CARD_HEIGHT - 54);
      ctx.lineTo(CARD_WIDTH / 2 + 64, CARD_HEIGHT - 54);
      ctx.lineTo(CARD_WIDTH / 2, CARD_HEIGHT - 26);
      ctx.lineTo(CARD_WIDTH / 2 - 64, CARD_HEIGHT - 54);
      ctx.lineTo(96, CARD_HEIGHT - 54);
      ctx.lineTo(42, CARD_HEIGHT - 110);
      ctx.lineTo(42, 130);
      ctx.closePath();
      return;
    }
    case 'hex_luxury_gate': {
      ctx.beginPath();
      ctx.moveTo(132, 48);
      ctx.lineTo(CARD_WIDTH - 132, 48);
      ctx.lineTo(CARD_WIDTH - 36, CARD_HEIGHT / 2);
      ctx.lineTo(CARD_WIDTH - 132, CARD_HEIGHT - 48);
      ctx.lineTo(132, CARD_HEIGHT - 48);
      ctx.lineTo(36, CARD_HEIGHT / 2);
      ctx.closePath();
      return;
    }
    case 'emperor_medal': {
      ctx.beginPath();
      ctx.moveTo(120, 54);
      ctx.lineTo(CARD_WIDTH - 120, 54);
      ctx.lineTo(CARD_WIDTH - 48, 126);
      ctx.lineTo(CARD_WIDTH - 76, CARD_HEIGHT / 2);
      ctx.lineTo(CARD_WIDTH - 48, CARD_HEIGHT - 126);
      ctx.lineTo(CARD_WIDTH - 120, CARD_HEIGHT - 54);
      ctx.lineTo(120, CARD_HEIGHT - 54);
      ctx.lineTo(48, CARD_HEIGHT - 126);
      ctx.lineTo(76, CARD_HEIGHT / 2);
      ctx.lineTo(48, 126);
      ctx.closePath();
      return;
    }
    case 'crystal_cut_card': {
      ctx.beginPath();
      ctx.moveTo(96, 46);
      ctx.lineTo(CARD_WIDTH - 96, 46);
      ctx.lineTo(CARD_WIDTH - 46, 96);
      ctx.lineTo(CARD_WIDTH - 46, CARD_HEIGHT - 96);
      ctx.lineTo(CARD_WIDTH - 96, CARD_HEIGHT - 46);
      ctx.lineTo(96, CARD_HEIGHT - 46);
      ctx.lineTo(46, CARD_HEIGHT - 96);
      ctx.lineTo(46, 96);
      ctx.closePath();
      return;
    }
    case 'cyber_banner':
    default: {
      const cut = 52;
      ctx.beginPath();
      ctx.moveTo(padX + cut, padY);
      ctx.lineTo(CARD_WIDTH - padX - 24, padY);
      ctx.lineTo(CARD_WIDTH - padX, padY + 24);
      ctx.lineTo(CARD_WIDTH - padX, CARD_HEIGHT - padY - cut);
      ctx.lineTo(CARD_WIDTH - padX - cut, CARD_HEIGHT - padY);
      ctx.lineTo(padX + 24, CARD_HEIGHT - padY);
      ctx.lineTo(padX, CARD_HEIGHT - padY - 24);
      ctx.lineTo(padX, padY + cut);
      ctx.closePath();
    }
  }
}

function drawTextItem(
  ctx: SKRSContext2D,
  text: string,
  el: CardElementPosition,
  textColor: string,
  borderColor: string,
  weight: 'bold' | 'normal' = 'bold',
): void {
  if (!el.visible || !text.trim()) return;
  const cx = (el.x / 100) * CARD_WIDTH;
  const cy = (el.y / 100) * CARD_HEIGHT;
  const fontSize = Math.round(14 + el.size * 0.65);

  ctx.save();
  ctx.font = `${weight} ${fontSize}px SabroArabicKufi, SabroArabicSans, SabroLatin, SabroMath, "Noto Kufi Arabic", "Noto Sans Arabic", "DejaVu Sans", sans-serif`;
  ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let renderText = text.trim();
  const maxAllowedWidth = CARD_WIDTH * 0.86;
  while (ctx.measureText(renderText).width > maxAllowedWidth && renderText.length > 8) {
    renderText = `${renderText.slice(0, -2)}…`;
  }

  const metrics = ctx.measureText(renderText);
  const textWidth = metrics.width;

  if (el.backdrop) {
    const pillPadX = Math.round(fontSize * 0.72);
    const pillPadY = Math.round(fontSize * 0.42);
    const pillW = Math.min(CARD_WIDTH - 48, textWidth + pillPadX * 2);
    const pillH = fontSize + pillPadY * 2;
    traceRoundedRect(ctx, cx - pillW / 2, cy - pillH / 2, pillW, pillH, pillH / 2);
    ctx.fillStyle = 'rgba(10, 12, 18, 0.72)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `${borderColor}66`;
    ctx.stroke();
  }

  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = textColor;
  ctx.fillText(renderText, cx, cy);
  ctx.restore();
}

export async function renderWelcomeCardPng(
  design: WelcomeCardDesign,
  renderCtx: WelcomeRenderContext,
): Promise<Buffer> {
  ensureFontsRegistered();

  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext('2d');

  // 1. Background layer
  if (design.bgMode === 'shape') {
    const shapePreset =
      WELCOME_SHAPE_PRESETS.find((s) => s.id === design.bgPresetId) || WELCOME_SHAPE_PRESETS[0];

    ctx.save();
    traceCutoutShapePath(ctx, shapePreset.id);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    grad.addColorStop(0, shapePreset.from);
    grad.addColorStop(1, shapePreset.to);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    // Subtle sheen inside shape
    const rad = ctx.createRadialGradient(
      CARD_WIDTH * 0.35,
      CARD_HEIGHT * 0.3,
      20,
      CARD_WIDTH * 0.35,
      CARD_HEIGHT * 0.3,
      CARD_WIDTH * 0.7,
    );
    rad.addColorStop(0, 'rgba(255,255,255,0.12)');
    rad.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
    ctx.restore();

    ctx.save();
    traceCutoutShapePath(ctx, shapePreset.id);
    ctx.shadowColor = design.borderColor;
    ctx.shadowBlur = 18;
    ctx.lineWidth = 5;
    ctx.strokeStyle = design.borderColor;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(CARD_WIDTH / 2, CARD_HEIGHT / 2);
    ctx.scale(0.972, 0.956);
    ctx.translate(-CARD_WIDTH / 2, -CARD_HEIGHT / 2);
    traceCutoutShapePath(ctx, shapePreset.id);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.stroke();
    ctx.restore();
  } else if (design.bgMode === 'gradient') {
    const gp =
      WELCOME_GRADIENT_PRESETS.find((g) => g.id === design.bgPresetId) || WELCOME_GRADIENT_PRESETS[0];

    ctx.save();
    traceRoundedRect(ctx, 4, 4, CARD_WIDTH - 8, CARD_HEIGHT - 8, 28);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    grad.addColorStop(0, gp.from);
    grad.addColorStop(1, gp.to);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    const glowGrad = ctx.createRadialGradient(
      CARD_WIDTH * 0.55,
      CARD_HEIGHT * 0.45,
      20,
      CARD_WIDTH * 0.55,
      CARD_HEIGHT * 0.45,
      CARD_WIDTH * 0.55,
    );
    glowGrad.addColorStop(0, `${gp.glow}45`);
    glowGrad.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    if (gp.hasGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < CARD_WIDTH; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CARD_HEIGHT);
        ctx.stroke();
      }
      for (let y = 0; y < CARD_HEIGHT; y += 36) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CARD_WIDTH, y);
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.save();
    traceRoundedRect(ctx, 4, 4, CARD_WIDTH - 8, CARD_HEIGHT - 8, 28);
    ctx.lineWidth = 4;
    ctx.strokeStyle = design.borderColor;
    ctx.stroke();
    ctx.restore();
  } else {
    // 'artwork' or 'custom'
    let bgBuffer: Buffer | null = null;
    if (design.bgMode === 'custom' && design.customBgDataUrl) {
      bgBuffer = await fetchImageBuffer(design.customBgDataUrl);
    }
    if (!bgBuffer) {
      const artPreset =
        WELCOME_ARTWORK_PRESETS.find((a) => a.id === design.bgPresetId) || WELCOME_ARTWORK_PRESETS[0];
      bgBuffer = resolveLocalAssetBuffer(artPreset.imagePath);
    }

    ctx.save();
    traceRoundedRect(ctx, 4, 4, CARD_WIDTH - 8, CARD_HEIGHT - 8, 28);
    ctx.clip();

    if (bgBuffer) {
      try {
        const bgImg = await loadImage(bgBuffer);
        drawCoverImage(ctx, bgImg, CARD_WIDTH, CARD_HEIGHT);
      } catch {
        ctx.fillStyle = '#0B0F17';
        ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
      }
    } else {
      ctx.fillStyle = '#0B0F17';
      ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
    }

    // Readability dark radial vignette
    const scrim = ctx.createRadialGradient(
      CARD_WIDTH / 2,
      CARD_HEIGHT / 2,
      80,
      CARD_WIDTH / 2,
      CARD_HEIGHT / 2,
      CARD_WIDTH * 0.65,
    );
    scrim.addColorStop(0, 'rgba(6, 8, 12, 0.34)');
    scrim.addColorStop(1, 'rgba(4, 6, 10, 0.58)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
    ctx.restore();

    ctx.save();
    traceRoundedRect(ctx, 4, 4, CARD_WIDTH - 8, CARD_HEIGHT - 8, 28);
    ctx.lineWidth = 5;
    ctx.strokeStyle = design.borderColor;
    ctx.stroke();
    ctx.restore();
  }

  // 2. Avatar element
  const av = design.elements.avatar;
  if (av.visible) {
    const cx = (av.x / 100) * CARD_WIDTH;
    const cy = (av.y / 100) * CARD_HEIGHT;
    const diameter = Math.max(64, Math.min(280, (av.size / 100) * CARD_HEIGHT));
    const half = diameter / 2;
    const cornerRadius = av.shape === 'square' ? 8 : av.shape === 'rounded' ? Math.round(diameter * 0.2) : half;

    const traceAvatarPath = () => {
      if (av.shape !== 'rounded' && av.shape !== 'square') {
        ctx.beginPath();
        ctx.arc(cx, cy, half, 0, Math.PI * 2);
        ctx.closePath();
      } else {
        traceRoundedRect(ctx, cx - half, cy - half, diameter, diameter, cornerRadius);
      }
    };

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 18;
    traceAvatarPath();
    ctx.fillStyle = '#111622';
    ctx.fill();
    ctx.restore();

    const avBuffer = renderCtx.avatarUrl ? await fetchImageBuffer(renderCtx.avatarUrl) : null;
    ctx.save();
    traceAvatarPath();
    ctx.clip();
    if (avBuffer) {
      try {
        const avImg = await loadImage(avBuffer);
        ctx.drawImage(avImg, cx - half, cy - half, diameter, diameter);
      } catch {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(cx - half, cy - half, diameter, diameter);
      }
    } else {
      ctx.fillStyle = '#1E2430';
      ctx.fillRect(cx - half, cy - half, diameter, diameter);
      ctx.fillStyle = design.borderColor;
      ctx.font = `bold ${Math.round(diameter * 0.42)}px SabroArabicKufi, SabroLatin, "Noto Kufi Arabic", "DejaVu Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((renderCtx.username || 'S').slice(0, 1).toUpperCase(), cx, cy);
    }
    ctx.restore();

    ctx.save();
    traceAvatarPath();
    ctx.lineWidth = 5;
    ctx.strokeStyle = design.borderColor;
    ctx.stroke();
    ctx.restore();
  }

  // 3. Text elements
  const formattedWelcome = formatWelcomeCardText(
    design.imageWelcomeText || 'أهلاً بك في {server}!',
    renderCtx,
  );
  drawTextItem(ctx, formattedWelcome, design.elements.welcomeText, design.textColor, design.borderColor, 'bold');
  drawTextItem(
    ctx,
    renderCtx.displayName || renderCtx.username || 'عضو جديد',
    design.elements.username,
    design.textColor,
    design.borderColor,
    'bold',
  );
  drawTextItem(
    ctx,
    `العضو #${renderCtx.memberCount || 1}`,
    design.elements.memberCount,
    design.textColor,
    design.borderColor,
    'bold',
  );
  drawTextItem(
    ctx,
    renderCtx.serverName || 'السيرفر',
    design.elements.serverName,
    design.textColor,
    design.borderColor,
    'bold',
  );

  for (const customItem of design.customTexts) {
    const resolvedText = formatWelcomeCardText(customItem.text, renderCtx);
    drawTextItem(ctx, resolvedText, customItem, design.textColor, design.borderColor, 'bold');
  }

  return canvas.toBuffer('image/png');
}
