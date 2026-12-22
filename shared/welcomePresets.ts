import { sanitizeWelcomeCustomImage } from './urlSafety.ts';

export type WelcomeMode = 'image_message' | 'image_only' | 'message_only';
export type MessageStyle = 'text' | 'embed';
export type BgMode = 'artwork' | 'shape' | 'gradient' | 'custom';
export type AvatarShape = 'circle' | 'rounded' | 'square';
export type ElementKey = 'avatar' | 'welcomeText' | 'username' | 'memberCount' | 'serverName' | string;

export interface CardElementPosition {
  x: number; // 0 - 100 (% of card width)
  y: number; // 0 - 100 (% of card height)
  size: number; // relative scale (10 - 100)
  visible: boolean;
  backdrop?: boolean;
  shape?: AvatarShape;
}

export interface CustomCardTextElement extends CardElementPosition {
  id: string;
  text: string;
}

export interface WelcomeCardDesign {
  welcomeMode: WelcomeMode;
  mentionUser: boolean;
  messageStyle: MessageStyle;
  imageWelcomeText: string;
  bgMode: BgMode;
  bgPresetId: string;
  customBgDataUrl: string;
  textColor: string;
  borderColor: string;
  elements: {
    avatar: CardElementPosition;
    welcomeText: CardElementPosition;
    username: CardElementPosition;
    memberCount: CardElementPosition;
    serverName: CardElementPosition;
  };
  customTexts: CustomCardTextElement[];
}

export interface ArtworkPreset {
  id: string;
  label: string;
  labelZh?: string;
  subtitle: string;
  subtitleZh?: string;
  imagePath: string;
  accentHex: string;
}

export interface ShapePreset {
  id: string;
  label: string;
  labelZh?: string;
  from: string;
  to: string;
  defaultBorder: string;
}

export interface GradientPreset {
  id: string;
  label: string;
  labelZh?: string;
  from: string;
  to: string;
  glow: string;
  hasGrid?: boolean;
}

export const WELCOME_ARTWORK_PRESETS: ArtworkPreset[] = [
  {
    id: 'falcon_crest',
    label: 'شعار الصقر الذهبي',
    labelZh: '金隼徽章',
    subtitle: 'تصميم ملكي فاخر',
    subtitleZh: '尊贵皇家风格',
    imagePath: '/src/assets/images/welcome_golden_falcon_crest_1797054710802.jpg',
    accentHex: '#D4AF37',
  },
  {
    id: 'dragon_arena',
    label: 'حلبة التنين الناري',
    labelZh: '烈焰龙竞技场',
    subtitle: 'إطار قيمنق وحماسي',
    subtitleZh: '热血电竞边框',
    imagePath: '/src/assets/images/welcome_cyber_dragon_arena_1797054711103.jpg',
    accentHex: '#EF4444',
  },
  {
    id: 'cosmic_gate',
    label: 'البوابة الكونية',
    labelZh: '星际之门',
    subtitle: 'مجرة زرقاء وذهبية',
    subtitleZh: '蓝金星云质感',
    imagePath: '/src/assets/images/welcome_cosmic_nebula_gate_1797054711160.jpg',
    accentHex: '#38BDF8',
  },
  {
    id: 'emerald_temple',
    label: 'معبد الفوانيس الليلي',
    labelZh: '翡翠夜灯神殿',
    subtitle: 'أجواء زمردية هادئة',
    subtitleZh: '静谧翠绿氛围',
    imagePath: '/src/assets/images/welcome_emerald_samurai_temple_1797054712613.jpg',
    accentHex: '#10B981',
  },
  {
    id: 'amethyst_palace',
    label: 'القصر البنفسجي',
    labelZh: '紫晶宫殿',
    subtitle: 'فخامة الكريستال والذهب',
    subtitleZh: '紫水晶与鎏金',
    imagePath: '/src/assets/images/welcome_royal_amethyst_palace_1797054711798.jpg',
    accentHex: '#A855F7',
  },
  {
    id: 'esports_stage',
    label: 'مسرح البطولات',
    labelZh: '锦标赛舞台',
    subtitle: 'إضاءة أرينا احترافية',
    subtitleZh: '专业赛场灯光',
    imagePath: '/src/assets/images/welcome_obsidian_esports_stage_1797054712379.jpg',
    accentHex: '#F59E0B',
  },
];

export const WELCOME_SHAPE_PRESETS: ShapePreset[] = [
  { id: 'cyber_banner', label: 'لافتة سايبر مشطوفة', labelZh: '赛博斜切横幅', from: '#0B2E48', to: '#12708F', defaultBorder: '#00D4FF' },
  { id: 'neon_pill', label: 'كبسولة نيون بنفسجية', labelZh: '紫霓虹胶囊框', from: '#2E1065', to: '#6D28D9', defaultBorder: '#A855F7' },
  { id: 'diamond_badge', label: 'درع معيني ناري', labelZh: '烈焰菱形徽章', from: '#5B1410', to: '#B93822', defaultBorder: '#F97316' },
  { id: 'ribbon_crest', label: 'شريط احتفالي زمردي', labelZh: '翡翠庆典飘带', from: '#064E3B', to: '#0D9488', defaultBorder: '#2DD4BF' },
  { id: 'stacked_pills', label: 'طبقات فولاذية', labelZh: '暗钢叠层卡', from: '#1F2937', to: '#374151', defaultBorder: '#9CA3AF' },
  { id: 'cloud_glow', label: 'سحابة متوهجة', labelZh: '流光云朵框', from: '#312E81', to: '#0E7490', defaultBorder: '#38BDF8' },
  { id: 'shield_crest', label: 'درع ملكي داكن', labelZh: '暗夜皇家盾牌', from: '#1E2433', to: '#334155', defaultBorder: '#CBD5E1' },
  { id: 'arch_card', label: 'قوس عصري أزرق', labelZh: '现代深蓝拱门', from: '#172554', to: '#1D4ED8', defaultBorder: '#60A5FA' },
  { id: 'royal_crown_frame', label: 'تاج الصقر الملكي', labelZh: '皇家金冠框', from: '#141007', to: '#423009', defaultBorder: '#D4AF37' },
  { id: 'hex_luxury_gate', label: 'بوابة الماس السداسية', labelZh: '六边形钻石门', from: '#081826', to: '#123E5C', defaultBorder: '#38BDF8' },
  { id: 'emperor_medal', label: 'وسام الإمبراطور', labelZh: '帝王勋章框', from: '#240812', to: '#5A1228', defaultBorder: '#FB7185' },
  { id: 'crystal_cut_card', label: 'كريستال أوبسيديان', labelZh: '黑曜石切面框', from: '#11151F', to: '#262E42', defaultBorder: '#E2E8F0' },
];

export const WELCOME_GRADIENT_PRESETS: GradientPreset[] = [
  { id: 'gold_glow', label: 'توهج ذهبي ملكي', labelZh: '皇家鎏金光晕', from: '#1C1608', to: '#59410E', glow: '#D4AF37' },
  { id: 'blue_glow', label: 'توهج أزرق عميق', labelZh: '深海湛蓝光晕', from: '#071B30', to: '#0F4B82', glow: '#38BDF8' },
  { id: 'purple_glow', label: 'توهج بنفسجي ليلي', labelZh: '暗夜紫韵光晕', from: '#1A0B2E', to: '#4C1D95', glow: '#A855F7' },
  { id: 'emerald_glow', label: 'توهج زمردي داكن', labelZh: '幽暗翡翠光晕', from: '#041F15', to: '#0B5E3C', glow: '#10B981' },
  { id: 'cyan_glow', label: 'توهج فيروزي', labelZh: '青碧激光光晕', from: '#062026', to: '#0F5966', glow: '#22D3EE' },
  { id: 'crimson_glow', label: 'توهج قرمزي', labelZh: '绯红魅影光晕', from: '#24070B', to: '#6E1622', glow: '#F43F5E' },
  { id: 'tech_grid', label: 'شبكة تقنية داكنة', labelZh: '暗黑科技网格', from: '#050B14', to: '#0E294B', glow: '#3B82F6', hasGrid: true },
  { id: 'ocean_radial', label: 'هالة محيطية', labelZh: '深洋环形光晕', from: '#040914', to: '#0B3E5E', glow: '#0EA5E9' },
  { id: 'obsidian_marble_gold', label: 'أوبسيديان وذهب ملكي', labelZh: '黑曜石鎏金', from: '#08080A', to: '#2E2208', glow: '#D4AF37' },
  { id: 'imperial_ruby', label: 'ياقوت إمبراطوري', labelZh: '帝国红宝石', from: '#120408', to: '#4F0E22', glow: '#FB7185' },
  { id: 'palace_emerald', label: 'زمرد القصر', labelZh: '宫殿祖母绿', from: '#03150F', to: '#0A4732', glow: '#34D399' },
  { id: 'midnight_platinum', label: 'بلاتينيوم ليلي', labelZh: '午夜铂金网格', from: '#090D16', to: '#1E293B', glow: '#CBD5E1', hasGrid: true },
];

export interface LuxuryColorPalette {
  id: string;
  label: string;
  labelZh?: string;
  borderColor: string;
  textColor: string;
}

export const WELCOME_COLOR_PALETTES: LuxuryColorPalette[] = [
  { id: 'royal_gold', label: 'ذهب ملكي', labelZh: '皇家黄金', borderColor: '#D4AF37', textColor: '#FFF9E8' },
  { id: 'rose_champagne', label: 'روز جولد', labelZh: '玫瑰香槟金', borderColor: '#E8B4A0', textColor: '#FFF6F2' },
  { id: 'imperial_emerald', label: 'زمرد فاخر', labelZh: '尊贵翡翠绿', borderColor: '#10B981', textColor: '#ECFDF5' },
  { id: 'ruby_crimson', label: 'ياقوت قرمزي', labelZh: '绯红宝石', borderColor: '#F43F5E', textColor: '#FFF1F2' },
  { id: 'ice_platinum', label: 'بلاتينيوم', labelZh: '冰川铂金', borderColor: '#E2E8F0', textColor: '#F8FAFC' },
  { id: 'amethyst_royal', label: 'أرجواني ملكي', labelZh: '皇家紫晶', borderColor: '#C084FC', textColor: '#FAF5FF' },
  { id: 'sapphire_cyan', label: 'ياقوت سماوي', labelZh: '天青蓝宝石', borderColor: '#22D3EE', textColor: '#ECFEFF' },
  { id: 'obsidian_amber', label: 'عنبر وكهرمان', labelZh: '黑曜琥珀', borderColor: '#F59E0B', textColor: '#FFFBEB' },
];

export function createDefaultWelcomeCardDesign(): WelcomeCardDesign {
  return {
    welcomeMode: 'image_message',
    mentionUser: true,
    messageStyle: 'text',
    imageWelcomeText: 'أهلاً بك في {server}!',
    bgMode: 'artwork',
    bgPresetId: 'falcon_crest',
    customBgDataUrl: '',
    textColor: '#FFFFFF',
    borderColor: '#D4AF37',
    elements: {
      avatar: { x: 50, y: 36, size: 28, visible: true, shape: 'circle' },
      welcomeText: { x: 50, y: 66, size: 42, visible: true, backdrop: true },
      username: { x: 50, y: 78, size: 48, visible: true, backdrop: false },
      memberCount: { x: 16, y: 88, size: 28, visible: true, backdrop: true },
      serverName: { x: 84, y: 88, size: 28, visible: true, backdrop: true },
    },
    customTexts: [],
  };
}

export function getShapeDefaultLayout(): WelcomeCardDesign['elements'] {
  return {
    avatar: { x: 20, y: 50, size: 32, visible: true, shape: 'circle' },
    welcomeText: { x: 60, y: 34, size: 38, visible: true, backdrop: false },
    username: { x: 60, y: 53, size: 48, visible: true, backdrop: false },
    memberCount: { x: 48, y: 74, size: 26, visible: true, backdrop: true },
    serverName: { x: 76, y: 74, size: 26, visible: true, backdrop: true },
  };
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeHex(hex: unknown, fallback: string): string {
  if (typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(hex.trim())) {
    return hex.trim().toUpperCase();
  }
  return fallback;
}

export function parseWelcomeCardDesign(raw: string | undefined | null): WelcomeCardDesign {
  const def = createDefaultWelcomeCardDesign();
  if (!raw || typeof raw !== 'string' || !raw.trim()) return def;

  try {
    const parsed = JSON.parse(raw) as Partial<WelcomeCardDesign>;
    const el = parsed.elements || ({} as Partial<WelcomeCardDesign['elements']>);

    const sanitizePos = (
      input: Partial<CardElementPosition> | undefined,
      fallback: CardElementPosition,
    ): CardElementPosition => ({
      x: clamp(input?.x, 4, 96, fallback.x),
      y: clamp(input?.y, 6, 94, fallback.y),
      size: clamp(input?.size, 12, 95, fallback.size),
      visible: typeof input?.visible === 'boolean' ? input.visible : fallback.visible,
      backdrop: typeof input?.backdrop === 'boolean' ? input.backdrop : Boolean(fallback.backdrop),
      shape:
        input?.shape === 'rounded' || input?.shape === 'square' || input?.shape === 'circle'
          ? input.shape
          : fallback.shape,
    });

    const customTexts: CustomCardTextElement[] = Array.isArray(parsed.customTexts)
      ? parsed.customTexts
          .slice(0, 6)
          .filter((item) => item && typeof item.text === 'string' && item.text.trim().length > 0)
          .map((item, idx) => ({
            id: typeof item.id === 'string' ? item.id.slice(0, 32) : `custom_${idx + 1}`,
            text: String(item.text).slice(0, 100),
            x: clamp(item.x, 4, 96, 50),
            y: clamp(item.y, 6, 94, 50),
            size: clamp(item.size, 14, 90, 32),
            visible: typeof item.visible === 'boolean' ? item.visible : true,
            backdrop: typeof item.backdrop === 'boolean' ? item.backdrop : true,
          }))
      : [];

    const bgMode: BgMode =
      parsed.bgMode === 'shape' ||
      parsed.bgMode === 'gradient' ||
      parsed.bgMode === 'custom' ||
      parsed.bgMode === 'artwork'
        ? parsed.bgMode
        : def.bgMode;

    return {
      welcomeMode:
        parsed.welcomeMode === 'image_only' ||
        parsed.welcomeMode === 'message_only' ||
        parsed.welcomeMode === 'image_message'
          ? parsed.welcomeMode
          : def.welcomeMode,
      mentionUser: typeof parsed.mentionUser === 'boolean' ? parsed.mentionUser : def.mentionUser,
      messageStyle: parsed.messageStyle === 'embed' || parsed.messageStyle === 'text' ? parsed.messageStyle : def.messageStyle,
      imageWelcomeText:
        typeof parsed.imageWelcomeText === 'string'
          ? parsed.imageWelcomeText.slice(0, 100)
          : def.imageWelcomeText,
      bgMode,
      bgPresetId: typeof parsed.bgPresetId === 'string' && parsed.bgPresetId.trim() ? parsed.bgPresetId.trim().slice(0, 60) : def.bgPresetId,
      customBgDataUrl: sanitizeWelcomeCustomImage(parsed.customBgDataUrl, 480_000),
      textColor: sanitizeHex(parsed.textColor, def.textColor),
      borderColor: sanitizeHex(parsed.borderColor, def.borderColor),
      elements: {
        avatar: sanitizePos(el.avatar, def.elements.avatar),
        welcomeText: sanitizePos(el.welcomeText, def.elements.welcomeText),
        username: sanitizePos(el.username, def.elements.username),
        memberCount: sanitizePos(el.memberCount, def.elements.memberCount),
        serverName: sanitizePos(el.serverName, def.elements.serverName),
      },
      customTexts,
    };
  } catch {
    return def;
  }
}
