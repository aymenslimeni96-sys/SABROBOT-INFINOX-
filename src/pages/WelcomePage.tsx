import { useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Eye,
  ImagePlus,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  ChannelSelect,
  GoldButton,
  LuxuryCard,
  LuxuryToggle,
  RoleSelect,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import {
  createDefaultWelcomeCardDesign,
  getShapeDefaultLayout,
  parseWelcomeCardDesign,
  WELCOME_ARTWORK_PRESETS,
  WELCOME_COLOR_PALETTES,
  WELCOME_GRADIENT_PRESETS,
  WELCOME_SHAPE_PRESETS,
  type AvatarShape,
  type BgMode,
  type CardElementPosition,
  type ElementKey,
  type MessageStyle,
  type WelcomeCardDesign,
  type WelcomeMode,
} from '../../shared/welcomePresets.ts';
import type { DiscordChannelItem, DiscordRoleItem, ManageableGuild, WelcomeConfigData } from '../types.ts';

function ShapeThumbnailSvg({
  shapeId,
  from,
  to,
  border,
  showPlaceholderAvatar = true,
}: {
  shapeId: string;
  from: string;
  to: string;
  border: string;
  showPlaceholderAvatar?: boolean;
}) {
  const gradId = `shape_grad_${shapeId}`;
  return (
    <svg viewBox="0 0 240 135" className="w-full h-auto block">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      {shapeId === 'cyber_banner' ? (
        <polygon
          points="32,18 220,18 226,24 226,102 208,118 20,118 14,112 14,34"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'neon_pill' ? (
        <rect
          x="16"
          y="24"
          width="208"
          height="86"
          rx="43"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'diamond_badge' ? (
        <polygon
          points="120,8 230,67 120,127 10,67"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'ribbon_crest' ? (
        <polygon
          points="14,22 226,22 204,67 226,113 14,113 36,67"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'stacked_pills' ? (
        <rect
          x="18"
          y="22"
          width="204"
          height="90"
          rx="22"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'cloud_glow' ? (
        <path
          d="M42,108 C18,108 16,58 38,50 C46,20 92,16 112,34 C138,14 188,20 200,48 C226,54 226,108 198,108 Z"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'shield_crest' ? (
        <path
          d="M24,18 L216,18 Q214,88 120,124 Q26,88 24,18 Z"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'royal_crown_frame' ? (
        <polygon
          points="24,24 102,24 120,10 138,24 216,24 228,36 228,105 214,120 136,120 120,128 104,120 26,120 12,105 12,36"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'hex_luxury_gate' ? (
        <polygon
          points="36,14 204,14 230,67 204,121 36,121 10,67"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'emperor_medal' ? (
        <polygon
          points="32,16 208,16 226,34 218,67 226,101 208,119 32,119 14,101 22,67 14,34"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : shapeId === 'crystal_cut_card' ? (
        <polygon
          points="26,14 214,14 226,26 226,109 214,121 26,121 14,109 14,26"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      ) : (
        <path
          d="M18,118 L18,54 Q18,18 58,18 L182,18 Q222,18 222,54 L222,118 Z"
          fill={`url(#${gradId})`}
          stroke={border}
          strokeWidth="3"
        />
      )}
      {showPlaceholderAvatar ? (
        <circle cx="62" cy="67" r="22" fill="rgba(0,0,0,0.28)" stroke={border} strokeWidth="2.5" />
      ) : null}
    </svg>
  );
}

function resizeImageFileToDataUrl(
  file: File,
  errMsgs: { read: string; format: string; canvas: string },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(errMsgs.read));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(errMsgs.format));
      img.onload = () => {
        const targetW = 960;
        const targetH = 540;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error(errMsgs.canvas));
          return;
        }
        const scale = Math.max(targetW / img.width, targetH / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function WelcomePage({ guild }: { guild: ManageableGuild }) {
  const { tx, lang } = useI18n();
  const [config, setConfig] = useState<WelcomeConfigData | null>(null);
  const [cardDesign, setCardDesign] = useState<WelcomeCardDesign>(() => createDefaultWelcomeCardDesign());
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [realPreviewUrl, setRealPreviewUrl] = useState<string | null>(null);
  const [selectedElement, setSelectedElement] = useState<ElementKey>('avatar');
  const [draggingKey, setDraggingKey] = useState<ElementKey | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const messageTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setRealPreviewUrl(null);
      try {
        const [cfg, res] = await Promise.all([
          apiFetch<WelcomeConfigData>(`/api/guilds/${guild.id}/welcome`),
          apiFetch<{ channels: DiscordChannelItem[]; roles: DiscordRoleItem[] }>(
            `/api/guilds/${guild.id}/resources`,
          ).catch(() => ({ channels: [], roles: [] })),
        ]);
        if (!active) return;
        setConfig(cfg);
        const parsedDesign = parseWelcomeCardDesign(cfg.card_config_json);
        if (cfg.welcome_embed_enabled === 1 && !cfg.card_config_json) {
          parsedDesign.messageStyle = 'embed';
        }
        setCardDesign(parsedDesign);
        setChannels(res.channels);
        setRoles(res.roles);
      } catch (err) {
        if (active) {
          setFeedback({
            type: 'error',
            message: err instanceof Error ? err.message : tx('تعذر تحميل إعدادات الترحيب.', '无法加载迎新配置。'),
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [guild.id]);

  const updateDesign = (updater: (prev: WelcomeCardDesign) => WelcomeCardDesign) => {
    setCardDesign((prev) => updater(prev));
    setRealPreviewUrl(null);
  };

  const buildPayload = () => {
    if (!config) return null;
    return {
      ...config,
      welcome_embed_enabled: cardDesign.messageStyle === 'embed' ? 1 : 0,
      card_config_json: JSON.stringify(cardDesign),
    };
  };

  const handleSave = async () => {
    const payload = buildPayload();
    if (!payload) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<WelcomeConfigData>(`/api/guilds/${guild.id}/welcome`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setConfig(updated);
      setFeedback({ type: 'success', message: tx('تم حفظ إعدادات الترحيب وتصميم البطاقة بنجاح.', '迎新设置和卡片设计已保存。') });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل حفظ الإعدادات.', '保存设置失败。'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestSend = async () => {
    const payload = buildPayload();
    if (!payload) return;
    setTesting(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/welcome`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      await apiFetch(`/api/guilds/${guild.id}/welcome/test`, { method: 'POST' });
      setFeedback({
        type: 'success',
        message: tx(
          'تم إرسال رسالة الترحيب مع البطاقة المصممة إلى قناة Discord بنجاح!',
          '已成功将迎新消息与定制卡片发送至 Discord 频道！',
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر إرسال الترحيب التجريبي.', '无法发送测试迎新消息。'),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRenderRealPreview = async () => {
    setPreviewing(true);
    setFeedback(null);
    try {
      const data = await apiFetch<{ imageDataUrl: string }>(
        `/api/guilds/${guild.id}/welcome/preview-card`,
        {
          method: 'POST',
          body: JSON.stringify({
            card_config_json: JSON.stringify(cardDesign),
            serverName: guild.name,
          }),
        },
      );
      setRealPreviewUrl(data.imageDataUrl);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر توليد معاينة البطاقة.', '无法生成卡片预览。'),
      });
    } finally {
      setPreviewing(false);
    }
  };

  const insertTokenIntoWelcomeMessage = (token: string) => {
    if (!config) return;
    const el = messageTextareaRef.current;
    if (!el) {
      setConfig({ ...config, welcome_message: `${config.welcome_message} ${token}`.trim() });
      return;
    }
    const start = el.selectionStart ?? config.welcome_message.length;
    const end = el.selectionEnd ?? config.welcome_message.length;
    const nextText =
      config.welcome_message.slice(0, start) + token + config.welcome_message.slice(end);
    setConfig({ ...config, welcome_message: nextText });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const insertTokenIntoImageText = (token: string) => {
    updateDesign((prev) => ({
      ...prev,
      imageWelcomeText: `${prev.imageWelcomeText}${prev.imageWelcomeText ? ' ' : ''}${token}`.slice(0, 100),
    }));
  };

  const handleUploadBg = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, {
        read: tx('تعذر قراءة ملف الصورة.', '无法读取图片文件。'),
        format: tx('تنسيق الصورة غير مدعوم.', '不支持的图片格式。'),
        canvas: tx('تعذر معالجة الصورة في المتصفح.', '浏览器无法处理该图片。'),
      });
      updateDesign((prev) => ({
        ...prev,
        bgMode: 'custom',
        customBgDataUrl: dataUrl,
      }));
      setFeedback({
        type: 'success',
        message: tx('تم رفع وتحجيم الخلفية بنجاح! اضغط حفظ لتثبيتها.', '背景图片上传并裁剪成功！请点击保存生效。'),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل رفع الصورة.', '图片上传失败。'),
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleAddCustomText = () => {
    if (cardDesign.customTexts.length >= 6) {
      setFeedback({ type: 'error', message: tx('الحد الأقصى للنصوص الإضافية هو 6 عناصر.', '最多只能添加 6 个自定义文本元素。') });
      return;
    }
    const id = `custom_${Date.now().toString(36)}`;
    updateDesign((prev) => ({
      ...prev,
      customTexts: [
        ...prev.customTexts,
        {
          id,
          text: tx('مرحباً بك معنا', '欢迎加入我们'),
          x: 50,
          y: 20,
          size: 30,
          visible: true,
          backdrop: true,
        },
      ],
    }));
    setSelectedElement(id);
  };

  // Dragging handler inside the 16:9 interactive preview stage
  const moveElementAtPointer = (clientX: number, clientY: number, key: ElementKey) => {
    const container = canvasRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = Math.max(5, Math.min(95, Math.round(((clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(7, Math.min(93, Math.round(((clientY - rect.top) / rect.height) * 100)));

    updateDesign((prev) => {
      if (
        key === 'avatar' ||
        key === 'welcomeText' ||
        key === 'username' ||
        key === 'memberCount' ||
        key === 'serverName'
      ) {
        return {
          ...prev,
          elements: {
            ...prev.elements,
            [key]: { ...prev.elements[key], x, y },
          },
        };
      }
      return {
        ...prev,
        customTexts: prev.customTexts.map((ct) => (ct.id === key ? { ...ct, x, y } : ct)),
      };
    });
  };

  const handleElementPointerDown = (e: ReactPointerEvent<HTMLElement>, key: ElementKey) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedElement(key);
    setDraggingKey(key);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingKey) return;
    moveElementAtPointer(e.clientX, e.clientY, draggingKey);
  };

  const handleCanvasPointerUp = () => {
    if (draggingKey) setDraggingKey(null);
  };

  // Active selected element accessor
  const activeElementData = useMemo(() => {
    if (
      selectedElement === 'avatar' ||
      selectedElement === 'welcomeText' ||
      selectedElement === 'username' ||
      selectedElement === 'memberCount' ||
      selectedElement === 'serverName'
    ) {
      return {
        isAvatar: selectedElement === 'avatar',
        isCustom: false,
        item: cardDesign.elements[selectedElement],
        customText: '',
      };
    }
    const found = cardDesign.customTexts.find((c) => c.id === selectedElement);
    if (found) {
      return { isAvatar: false, isCustom: true, item: found, customText: found.text };
    }
    return {
      isAvatar: true,
      isCustom: false,
      item: cardDesign.elements.avatar,
      customText: '',
    };
  }, [cardDesign, selectedElement]);

  const updateSelectedElement = (patch: Partial<CardElementPosition & { text?: string }>) => {
    updateDesign((prev) => {
      if (
        selectedElement === 'avatar' ||
        selectedElement === 'welcomeText' ||
        selectedElement === 'username' ||
        selectedElement === 'memberCount' ||
        selectedElement === 'serverName'
      ) {
        return {
          ...prev,
          elements: {
            ...prev.elements,
            [selectedElement]: { ...prev.elements[selectedElement], ...patch },
          },
        };
      }
      return {
        ...prev,
        customTexts: prev.customTexts.map((ct) =>
          ct.id === selectedElement ? { ...ct, ...patch } : ct,
        ),
      };
    });
  };

  const resetSelectedElement = () => {
    const def =
      cardDesign.bgMode === 'shape' ? getShapeDefaultLayout() : createDefaultWelcomeCardDesign().elements;
    if (
      selectedElement === 'avatar' ||
      selectedElement === 'welcomeText' ||
      selectedElement === 'username' ||
      selectedElement === 'memberCount' ||
      selectedElement === 'serverName'
    ) {
      updateSelectedElement(def[selectedElement]);
    } else {
      updateSelectedElement({ x: 50, y: 20, size: 30, visible: true, backdrop: true });
    }
  };

  const resetAllLayout = () => {
    const def =
      cardDesign.bgMode === 'shape' ? getShapeDefaultLayout() : createDefaultWelcomeCardDesign().elements;
    updateDesign((prev) => ({ ...prev, elements: def }));
  };

  const previewText = (config?.welcome_message || '')
    .replace(/\{user\}/g, tx('@عضو_جديد', '@新成员'))
    .replace(/\{username\}/g, tx('عضو_جديد', '新成员'))
    .replace(/\{server\}/g, guild.name)
    .replace(/\{count\}/g, '124')
    .replace(/\{memberCount\}/g, '124')
    .replace(/<#(\d+)>/g, (_, cid) => {
      const ch = channels.find((c) => c.id === cid);
      return ch ? `#${ch.name}` : tx('#قناة', '#频道');
    });

  const resolvedCardWelcomeText = (cardDesign.imageWelcomeText || tx('أهلاً بك في {server}!', '欢迎来到 {server}！'))
    .replace(/\{user\}/g, tx('عضو_جديد', '新成员'))
    .replace(/\{username\}/g, tx('عضو_جديد', '新成员'))
    .replace(/\{server\}/g, guild.name)
    .replace(/\{count\}/g, '124')
    .replace(/\{memberCount\}/g, '124')
    .replace(/\{join_date\}/g, '2026/12/12')
    .replace(/\{discord_date\}/g, '2024/05/18');

  const activeArtwork =
    WELCOME_ARTWORK_PRESETS.find((a) => a.id === cardDesign.bgPresetId) || WELCOME_ARTWORK_PRESETS[0];
  const activeShape =
    WELCOME_SHAPE_PRESETS.find((s) => s.id === cardDesign.bgPresetId) || WELCOME_SHAPE_PRESETS[0];
  const activeGradient =
    WELCOME_GRADIENT_PRESETS.find((g) => g.id === cardDesign.bgPresetId) || WELCOME_GRADIENT_PRESETS[0];

  const textChannels = channels.filter((c) => c.type === 0 || c.type === 5);

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('استوديو الترحيب والمغادرة', '迎新与离开工作室')}
        description={tx(
          'تصميم بطاقات ترحيب احترافية بالسحب والإفلات، خلفيات جاهزة وقوية، أشكال مفرّغة، ورسائل مخصصة.',
          '支持拖拽排版的高级迎新卡片设计器，内置精选背景、异形边框与自定义消息。',
        )}
        action={
          <div className="flex items-center gap-2.5 flex-wrap">
            <GoldButton variant="secondary" onClick={handleTestSend} loading={testing} disabled={!config}>
              <Send className="w-4 h-4 text-[#9E7006]" />
              <span>{tx('تجربة في القناة', '在频道中测试')}</span>
            </GoldButton>
            <GoldButton onClick={handleSave} loading={saving} disabled={!config}>
              <Save className="w-4 h-4" />
              <span>{tx('حفظ التغييرات', '保存更改')}</span>
            </GoldButton>
          </div>
        }
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading || !config ? (
        <SkeletonRows rows={6} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Right / Main Controls Column */}
          <div className="xl:col-span-6 space-y-6">
            {/* Core Activation & Welcome Type */}
            <LuxuryCard className="space-y-5">
              <LuxuryToggle
                checked={config.welcome_enabled === 1}
                onChange={(v) => setConfig({ ...config, welcome_enabled: v ? 1 : 0 })}
                label={tx('تفعيل الترحيب التلقائي عند دخول عضو جديد', '新成员加入时自动发送迎新')}
                hint={tx(
                  'يرسل البوت رسالة أو بطاقة ترحيب مصممة تلقائياً فور انضمام العضو.',
                  '新成员加入服务器时，机器人将自动发送定制迎新消息或欢迎卡片。',
                )}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ChannelSelect
                  label={tx('قناة الترحيب', '迎新频道')}
                  value={config.welcome_channel_id}
                  onChange={(val) => setConfig({ ...config, welcome_channel_id: val })}
                  channels={channels}
                />
                <RoleSelect
                  label={tx('رتبة تلقائية عند الانضمام', '加入时自动赋予身份组')}
                  value={config.auto_role_id}
                  onChange={(val) => setConfig({ ...config, auto_role_id: val })}
                  roles={roles}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('نوع الترحيب', '迎新方式')}
                </label>
                <select
                  value={cardDesign.welcomeMode}
                  onChange={(e) =>
                    updateDesign((prev) => ({
                      ...prev,
                      welcomeMode: e.target.value as WelcomeMode,
                    }))
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                >
                  <option value="image_message">{tx('صورة + رسالة', '卡片图片 + 消息文本')}</option>
                  <option value="image_only">{tx('صورة فقط', '仅发送卡片图片')}</option>
                  <option value="message_only">{tx('رسالة فقط', '仅发送消息文本')}</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-h-[40px]">
                  <input
                    type="checkbox"
                    checked={cardDesign.mentionUser}
                    onChange={(e) =>
                      updateDesign((prev) => ({ ...prev, mentionUser: e.target.checked }))
                    }
                    className="w-4 h-4 accent-[#B8860B] rounded"
                  />
                  <span className="text-sm font-medium text-[#110D04]">{tx('منشن العضو', '提及 (@) 新成员')}</span>
                </label>

                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-h-[40px]">
                  <input
                    type="checkbox"
                    checked={config.dm_welcome_enabled === 1}
                    onChange={(e) =>
                      setConfig({ ...config, dm_welcome_enabled: e.target.checked ? 1 : 0 })
                    }
                    className="w-4 h-4 accent-[#B8860B] rounded"
                  />
                  <span className="text-sm font-medium text-[#110D04]">{tx('إرسال بالخاص (DM)', '发送私信迎新 (DM)')}</span>
                </label>
              </div>

              {config.dm_welcome_enabled === 1 ? (
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('رسالة الترحيب في الخاص', '私信迎新内容')}
                  </span>
                  <textarea
                    rows={2}
                    value={config.dm_welcome_message}
                    onChange={(e) => setConfig({ ...config, dm_welcome_message: e.target.value })}
                    placeholder={tx('مرحباً بك في {server}!', '欢迎加入 {server}！')}
                    className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                  />
                </label>
              ) : null}
            </LuxuryCard>

            {/* Message Style & Builder */}
            {cardDesign.welcomeMode !== 'image_only' ? (
              <LuxuryCard className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('نمط الرسالة', '消息样式')}
                  </label>
                  <select
                    value={cardDesign.messageStyle}
                    onChange={(e) =>
                      updateDesign((prev) => ({
                        ...prev,
                        messageStyle: e.target.value as MessageStyle,
                      }))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                  >
                    <option value="text">{tx('نص بسيط', '纯文本消息')}</option>
                    <option value="embed">{tx('بطاقة Embed ذهبية منسقة', '高级金色 Embed 卡片')}</option>
                  </select>
                </div>

                {cardDesign.messageStyle === 'embed' ? (
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('عنوان بطاقة الـ Embed', 'Embed 卡片标题')}
                    </span>
                    <input
                      type="text"
                      value={config.welcome_embed_title}
                      onChange={(e) => setConfig({ ...config, welcome_embed_title: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    />
                  </label>
                ) : null}

                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-[#382B10]">
                    {tx('متغيرات الرسالة (اضغط للإدراج)', '可用变量（点击插入）')}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { token: '{user}', label: tx('منشن', '提及成员') },
                      { token: '{username}', label: tx('الاسم', '用户名') },
                      { token: '{server}', label: tx('السيرفر', '服务器名') },
                      { token: '{count}', label: tx('العدد', '成员总数') },
                    ].map((item) => (
                      <button
                        key={item.token}
                        type="button"
                        onClick={() => insertTokenIntoWelcomeMessage(item.token)}
                        className="px-3 py-1.5 rounded-lg border border-[#D4AF37] bg-[#FFFBF0] hover:border-[#B8860B] hover:bg-[#F5EED9] text-xs font-medium text-[#110D04] transition-colors whitespace-nowrap"
                      >
                        <span className="font-mono text-[#9E7006]">{item.token}</span>{' '}
                        <span className="text-[#6F624D]">({item.label})</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('إضافة قناة داخل الرسالة', '在消息中插入频道链接')}
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        insertTokenIntoWelcomeMessage(`<#${e.target.value}>`);
                        e.target.value = '';
                      }
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                  >
                    <option value="">{tx('إضافة قناة كرابط مباشر...', '选择要插入的频道链接...')}</option>
                    {textChannels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        # {ch.name}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-[#382B10]">
                    {tx(
                      'اختر قناة لتُضاف داخل الرسالة كرابط يضغطه العضو فينتقل لها مباشرة.',
                      '选择一个频道插入消息中，成员点击即可直接跳转。',
                    )}
                  </p>
                </div>

                <textarea
                  ref={messageTextareaRef}
                  rows={3}
                  value={config.welcome_message}
                  onChange={(e) => setConfig({ ...config, welcome_message: e.target.value })}
                  className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                />

                <div>
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('معاينة الرسالة', '消息预览')}
                  </span>
                  <div className="rounded-xl bg-[#FFFBF0] border border-[#E5D7B7] p-3.5 space-y-1.5">
                    <div className="text-xs font-bold text-[#9E7006]">SABROBOT</div>
                    {cardDesign.messageStyle === 'embed' ? (
                      <div className="rounded-lg bg-white border border-[#DEC98A] p-3 space-y-1">
                        <div className="text-xs font-bold text-[#110D04]">
                          {config.welcome_embed_title || tx('عضو جديد في السيرفر', '服务器迎来新成员')}
                        </div>
                        <p className="text-sm text-[#382B10] whitespace-pre-wrap leading-relaxed">
                          {previewText || '...'}
                        </p>
                      </div>
                    ) : (
                      <p className="text-sm text-[#110D04] whitespace-pre-wrap leading-relaxed">
                        {previewText || '...'}
                      </p>
                    )}
                  </div>
                </div>
              </LuxuryCard>
            ) : null}

            {/* Background Gallery & Colors */}
            {cardDesign.welcomeMode !== 'message_only' ? (
              <LuxuryCard className="space-y-5">
                {/* Text on Image */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#382B10]">{tx('نص على الصورة', '卡片主标语')}</span>
                    <span className="text-xs text-[#382B10] tabular-nums">
                      {cardDesign.imageWelcomeText.length}/100 — {tx('سطر واحد على الصورة', '图片单行文字')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { token: '{user}', label: tx('الاسم', '用户名') },
                      { token: '{server}', label: tx('السيرفر', '服务器') },
                      { token: '{count}', label: tx('العدد', '人数') },
                      { token: '{join_date}', label: tx('تاريخ الدخول', '加入日期') },
                      { token: '{discord_date}', label: tx('تاريخ التسجيل', '注册日期') },
                    ].map((item) => (
                      <button
                        key={item.token}
                        type="button"
                        onClick={() => insertTokenIntoImageText(item.token)}
                        className="px-2.5 py-1 rounded-lg border border-[#D4AF37] bg-[#FFFBF0] hover:border-[#B8860B] text-xs font-medium text-[#110D04] transition-colors whitespace-nowrap"
                      >
                        <span className="font-mono text-[#9E7006]">{item.token}</span>{' '}
                        <span className="text-[#6F624D]">({item.label})</span>
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    maxLength={100}
                    value={cardDesign.imageWelcomeText}
                    onChange={(e) =>
                      updateDesign((prev) => ({
                        ...prev,
                        imageWelcomeText: e.target.value.slice(0, 100),
                      }))
                    }
                    placeholder={tx('أهلاً بك في {server}!', '欢迎来到 {server}！')}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                  />
                </div>

                {/* Background Mode Switcher */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-sm font-bold text-[#110D04]">{tx('خلفية البطاقة', '卡片背景')}</span>
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-[#FFFBF0] border border-[#E5D7B7]">
                      {(
                        [
                          { id: 'artwork', label: tx('صور جديدة قوية', '精选插画') },
                          { id: 'shape', label: tx('أشكال مفرّغة', '异形边框') },
                          { id: 'gradient', label: tx('خلفيات جاهزة', '渐变背景') },
                          { id: 'custom', label: tx('رفع صورة', '上传图片') },
                        ] as Array<{ id: BgMode; label: string }>
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() =>
                            updateDesign((prev) => {
                              const next: WelcomeCardDesign = { ...prev, bgMode: tab.id };
                              if (tab.id === 'artwork' && !WELCOME_ARTWORK_PRESETS.some((a) => a.id === prev.bgPresetId)) {
                                next.bgPresetId = WELCOME_ARTWORK_PRESETS[0].id;
                              } else if (tab.id === 'shape') {
                                if (!WELCOME_SHAPE_PRESETS.some((s) => s.id === prev.bgPresetId)) {
                                  next.bgPresetId = WELCOME_SHAPE_PRESETS[0].id;
                                }
                              } else if (tab.id === 'gradient' && !WELCOME_GRADIENT_PRESETS.some((g) => g.id === prev.bgPresetId)) {
                                next.bgPresetId = WELCOME_GRADIENT_PRESETS[0].id;
                              }
                              return next;
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            cardDesign.bgMode === tab.id
                              ? 'bg-[#B8860B] text-white'
                              : 'text-[#382B10] hover:text-[#110D04]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tab 1: 6 Brand-New Generated Powerful Artworks */}
                  {cardDesign.bgMode === 'artwork' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {WELCOME_ARTWORK_PRESETS.map((art) => {
                        const selected = cardDesign.bgPresetId === art.id;
                        const label = lang === 'zh' && art.labelZh ? art.labelZh : art.label;
                        const subtitle = lang === 'zh' && art.subtitleZh ? art.subtitleZh : art.subtitle;
                        return (
                          <button
                            key={art.id}
                            type="button"
                            onClick={() =>
                              updateDesign((prev) => ({
                                ...prev,
                                bgMode: 'artwork',
                                bgPresetId: art.id,
                                borderColor: art.accentHex,
                              }))
                            }
                            className={`group text-start rounded-xl overflow-hidden border-2 transition-all bg-[#12141A] ${
                              selected
                                ? 'border-[#B8860B] ring-2 ring-[#B8860B]/30'
                                : 'border-[#D4AF37] hover:border-[#B8860B]/60'
                            }`}
                          >
                            <div className="aspect-video w-full overflow-hidden bg-[#151821]">
                              <img
                                src={art.imagePath}
                                alt={label}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              />
                            </div>
                            <div className="p-2 bg-[#FFFFFF]">
                              <div className="text-xs font-bold text-[#110D04] truncate">{label}</div>
                              <div className="text-[11px] text-[#382B10] truncate">{subtitle}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Tab 2: 8 Transparent Cutout Shapes */}
                  {cardDesign.bgMode === 'shape' ? (
                    <div className="space-y-2.5">
                      <p className="text-xs text-[#6F624D]">
                        {tx(
                          'أشكال مفرّغة — البطاقة تأخذ شكل التصميم نفسه، وتُرتّب العناصر تلقائياً داخل الشكل.',
                          '异形透明框 — 卡片将裁切为对应轮廓，各元素会自动排列在图形内部。',
                        )}
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {WELCOME_SHAPE_PRESETS.map((shape) => {
                          const selected = cardDesign.bgPresetId === shape.id;
                          const label = lang === 'zh' && shape.labelZh ? shape.labelZh : shape.label;
                          return (
                            <button
                              key={shape.id}
                              type="button"
                              onClick={() =>
                                updateDesign((prev) => ({
                                  ...prev,
                                  bgMode: 'shape',
                                  bgPresetId: shape.id,
                                  borderColor: shape.defaultBorder,
                                  elements: getShapeDefaultLayout(),
                                }))
                              }
                              className={`rounded-xl p-2 border-2 transition-all bg-[#0F172A] text-center ${
                                selected
                                  ? 'border-[#B8860B] ring-2 ring-[#B8860B]/30'
                                  : 'border-[#334155] hover:border-[#B8860B]/60'
                              }`}
                            >
                              <ShapeThumbnailSvg
                                shapeId={shape.id}
                                from={shape.from}
                                to={shape.to}
                                border={shape.defaultBorder}
                              />
                              <span className="mt-1 block text-[11px] font-medium text-slate-200 truncate">
                                {label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Tab 3: 8 Gradient / Grid Presets */}
                  {cardDesign.bgMode === 'gradient' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {WELCOME_GRADIENT_PRESETS.map((gp) => {
                        const selected = cardDesign.bgPresetId === gp.id;
                        const label = lang === 'zh' && gp.labelZh ? gp.labelZh : gp.label;
                        return (
                          <button
                            key={gp.id}
                            type="button"
                            onClick={() =>
                              updateDesign((prev) => ({
                                ...prev,
                                bgMode: 'gradient',
                                bgPresetId: gp.id,
                                borderColor: gp.glow,
                              }))
                            }
                            className={`rounded-xl overflow-hidden border-2 transition-all ${
                              selected
                                ? 'border-[#B8860B] ring-2 ring-[#B8860B]/30'
                                : 'border-[#D4AF37] hover:border-[#B8860B]/60'
                            }`}
                          >
                            <div
                              className="h-16 w-full relative"
                              style={{
                                background: `radial-gradient(circle at 60% 45%, ${gp.glow}55, transparent 70%), linear-gradient(135deg, ${gp.from}, ${gp.to})`,
                              }}
                            >
                              {gp.hasGrid ? (
                                <div
                                  className="absolute inset-0 opacity-25"
                                  style={{
                                    backgroundImage:
                                      'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)',
                                    backgroundSize: '14px 14px',
                                  }}
                                />
                              ) : null}
                            </div>
                            <div className="px-2 py-1.5 bg-[#FFFFFF] text-[11px] font-semibold text-[#110D04] truncate">
                              {label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Tab 4: Custom Upload */}
                  {cardDesign.bgMode === 'custom' ? (
                    <div className="rounded-xl border border-dashed border-[#D4AF37] bg-[#FFFBF0] p-5 text-center space-y-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleUploadBg}
                        className="hidden"
                      />
                      <div className="flex justify-center">
                        <GoldButton
                          type="button"
                          variant="secondary"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Upload className="w-4 h-4 text-[#9E7006]" />
                          <span>
                            {cardDesign.customBgDataUrl
                              ? tx('استبدال الخلفية المرفوعة', '替换已上传背景')
                              : tx('رفع صورة خلفية', '上传背景图片')}
                          </span>
                        </GoldButton>
                      </div>
                      <p className="text-xs text-[#6F624D]">
                        {tx(
                          'يدعم PNG / JPG / WEBP — تُضبط أبعاد الصورة الكبيرة تلقائياً إلى 960×540 بأفضل جودة.',
                          '支持 PNG / JPG / WEBP — 大图将自动优化缩放至 960×540 最佳画质。',
                        )}
                      </p>
                      {cardDesign.customBgDataUrl ? (
                        <div className="text-xs font-semibold text-emerald-700">
                          {tx('تم تجهيز الخلفية المرفوعة وجاهزة للحفظ.', '自定义背景已就绪，请点击保存生效。')}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Luxury Color Palettes */}
                <div className="space-y-2 pt-1">
                  <span className="block text-xs font-semibold text-[#382B10]">
                    {tx('ألوان فخمة جاهزة', '精选尊享配色方案')}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {WELCOME_COLOR_PALETTES.map((pal) => {
                      const active =
                        cardDesign.borderColor.toUpperCase() === pal.borderColor &&
                        cardDesign.textColor.toUpperCase() === pal.textColor;
                      const label = lang === 'zh' && pal.labelZh ? pal.labelZh : pal.label;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() =>
                            updateDesign((prev) => ({
                              ...prev,
                              borderColor: pal.borderColor,
                              textColor: pal.textColor,
                            }))
                          }
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap ${
                            active
                              ? 'border-[#B8860B] bg-[#FBF4DE] text-[#110D04] ring-2 ring-[#B8860B]/25'
                              : 'border-[#D4AF37] bg-[#FFFFFF] text-[#382B10] hover:border-[#B8860B]'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                            style={{ backgroundColor: pal.borderColor }}
                          />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Colors Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('لون النص', '文字颜色')}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={cardDesign.textColor}
                        onChange={(e) =>
                          updateDesign((prev) => ({ ...prev, textColor: e.target.value.toUpperCase() }))
                        }
                        className="w-12 h-11 rounded-xl border border-[#D4AF37] bg-white p-1 cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={cardDesign.textColor}
                        onChange={(e) =>
                          updateDesign((prev) => ({ ...prev, textColor: e.target.value.toUpperCase() }))
                        }
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 py-2 text-sm font-mono text-[#110D04] focus:border-[#B8860B] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('لون الإطار', '边框颜色')}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={cardDesign.borderColor}
                        onChange={(e) =>
                          updateDesign((prev) => ({ ...prev, borderColor: e.target.value.toUpperCase() }))
                        }
                        className="w-12 h-11 rounded-xl border border-[#D4AF37] bg-white p-1 cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={cardDesign.borderColor}
                        onChange={(e) =>
                          updateDesign((prev) => ({ ...prev, borderColor: e.target.value.toUpperCase() }))
                        }
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 py-2 text-sm font-mono text-[#110D04] focus:border-[#B8860B] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </LuxuryCard>
            ) : null}

            {/* Leave Config */}
            <LuxuryCard className="space-y-4">
              <LuxuryToggle
                checked={config.leave_enabled === 1}
                onChange={(v) => setConfig({ ...config, leave_enabled: v ? 1 : 0 })}
                label={tx('تفعيل رسائل المغادرة', '启用成员离开通知')}
                hint={tx('إشعار القناة المحددة عند مغادرة أي عضو للسيرفر.', '当成员离开服务器时，向指定频道发送离开通知。')}
              />

              <ChannelSelect
                label={tx('قناة المغادرة', '离开通知频道')}
                value={config.leave_channel_id}
                onChange={(val) => setConfig({ ...config, leave_channel_id: val })}
                channels={channels}
              />

              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('نص رسالة المغادرة', '离开消息内容')}
                </span>
                <textarea
                  rows={2}
                  value={config.leave_message}
                  onChange={(e) => setConfig({ ...config, leave_message: e.target.value })}
                  className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                />
              </label>
            </LuxuryCard>
          </div>

          {/* Interactive Card Designer & Live Real PNG Preview Column */}
          <div className="xl:col-span-6 space-y-6 xl:sticky xl:top-24">
            {cardDesign.welcomeMode !== 'message_only' ? (
              <LuxuryCard className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-base font-bold text-[#110D04]">
                    {tx('تخطيط البطاقة التفاعلي', '交互式卡片排版设计器')}
                  </h2>
                  <button
                    type="button"
                    onClick={handleAddCustomText}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37] bg-[#FFFBF0] hover:border-[#B8860B] text-xs font-semibold text-[#110D04] transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#9E7006]" />
                    <span>{tx('أضف نصاً', '添加自定义文本')}</span>
                  </button>
                </div>

                {/* Element Selector Pills */}
                <div className="flex flex-wrap gap-2">
                  {[
                    { key: 'avatar', label: tx('الصورة الشخصية', '用户头像') },
                    { key: 'welcomeText', label: tx('نص الترحيب', '欢迎语') },
                    { key: 'username', label: tx('اسم العضو', '成员名称') },
                    { key: 'memberCount', label: tx('رقم العضو', '成员编号') },
                    { key: 'serverName', label: tx('اسم السيرفر', '服务器名称') },
                    ...cardDesign.customTexts.map((ct, idx) => ({
                      key: ct.id,
                      label: tx(`نص #${idx + 1}`, `自定义文本 #${idx + 1}`),
                    })),
                  ].map((el) => {
                    const active = selectedElement === el.key;
                    return (
                      <button
                        key={el.key}
                        type="button"
                        onClick={() => setSelectedElement(el.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#B8860B] text-white'
                            : 'bg-[#FFFBF0] border border-[#D4AF37] text-[#382B10] hover:border-[#B8860B]'
                        }`}
                      >
                        {el.label}
                      </button>
                    );
                  })}
                </div>

                {/* Interactive Drag-and-Drop Stage (16:9) */}
                <div
                  ref={canvasRef}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  className="relative w-full aspect-video rounded-2xl overflow-hidden select-none touch-none bg-[#0D1119]"
                  style={{
                    border:
                      cardDesign.bgMode === 'shape' ? '1px dashed rgba(255,255,255,0.18)' : `3px solid ${cardDesign.borderColor}`,
                  }}
                >
                  {/* Background Visual */}
                  {cardDesign.bgMode === 'shape' ? (
                    <div className="absolute inset-0 flex items-center justify-center p-2 pointer-events-none">
                      <ShapeThumbnailSvg
                        shapeId={activeShape.id}
                        from={activeShape.from}
                        to={activeShape.to}
                        border={cardDesign.borderColor}
                        showPlaceholderAvatar={false}
                      />
                    </div>
                  ) : cardDesign.bgMode === 'gradient' ? (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background: `radial-gradient(circle at 55% 45%, ${activeGradient.glow}45, transparent 70%), linear-gradient(135deg, ${activeGradient.from}, ${activeGradient.to})`,
                      }}
                    >
                      {activeGradient.hasGrid ? (
                        <div
                          className="absolute inset-0 opacity-20"
                          style={{
                            backgroundImage:
                              'linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)',
                            backgroundSize: '20px 20px',
                          }}
                        />
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <img
                        src={
                          cardDesign.bgMode === 'custom' && cardDesign.customBgDataUrl
                            ? cardDesign.customBgDataUrl
                            : activeArtwork.imagePath
                        }
                        alt={tx('خلفية بطاقة الترحيب', '迎新卡片背景')}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                      />
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background:
                            'radial-gradient(circle at center, rgba(6,8,12,0.28) 0%, rgba(4,6,10,0.58) 100%)',
                        }}
                      />
                    </>
                  )}

                  {/* Draggable Avatar */}
                  {cardDesign.elements.avatar.visible ? (
                    <div
                      onPointerDown={(e) => handleElementPointerDown(e, 'avatar')}
                      style={{
                        left: `${cardDesign.elements.avatar.x}%`,
                        top: `${cardDesign.elements.avatar.y}%`,
                        height: `${cardDesign.elements.avatar.size}%`,
                        aspectRatio: '1 / 1',
                        transform: 'translate(-50%, -50%)',
                        borderColor: cardDesign.borderColor,
                        borderRadius:
                          cardDesign.elements.avatar.shape === 'square'
                            ? '6px'
                            : cardDesign.elements.avatar.shape === 'rounded'
                              ? '18%'
                              : '9999px',
                      }}
                      className={`absolute flex items-center justify-center bg-[#182030] border-[3px] cursor-grab active:cursor-grabbing shadow-lg transition-shadow ${
                        selectedElement === 'avatar' ? 'ring-2 ring-white' : ''
                      }`}
                    >
                      <ImagePlus className="w-1/2 h-1/2 text-white/75 pointer-events-none" />
                    </div>
                  ) : null}

                  {/* Draggable Welcome Text */}
                  {cardDesign.elements.welcomeText.visible ? (
                    <div
                      onPointerDown={(e) => handleElementPointerDown(e, 'welcomeText')}
                      style={{
                        left: `${cardDesign.elements.welcomeText.x}%`,
                        top: `${cardDesign.elements.welcomeText.y}%`,
                        transform: 'translate(-50%, -50%)',
                        color: cardDesign.textColor,
                        fontSize: `${Math.max(10, Math.round(7 + cardDesign.elements.welcomeText.size * 0.25))}px`,
                        borderColor: `${cardDesign.borderColor}66`,
                      }}
                      className={`absolute font-bold whitespace-nowrap cursor-grab active:cursor-grabbing px-3 py-1 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                        cardDesign.elements.welcomeText.backdrop ? 'bg-black/70 rounded-full border' : ''
                      } ${selectedElement === 'welcomeText' ? 'ring-1 ring-white/80 rounded-lg' : ''}`}
                    >
                      {resolvedCardWelcomeText}
                    </div>
                  ) : null}

                  {/* Draggable Username */}
                  {cardDesign.elements.username.visible ? (
                    <div
                      onPointerDown={(e) => handleElementPointerDown(e, 'username')}
                      style={{
                        left: `${cardDesign.elements.username.x}%`,
                        top: `${cardDesign.elements.username.y}%`,
                        transform: 'translate(-50%, -50%)',
                        color: cardDesign.textColor,
                        fontSize: `${Math.max(11, Math.round(7 + cardDesign.elements.username.size * 0.25))}px`,
                        borderColor: `${cardDesign.borderColor}66`,
                      }}
                      className={`absolute font-bold whitespace-nowrap cursor-grab active:cursor-grabbing px-3 py-1 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                        cardDesign.elements.username.backdrop ? 'bg-black/70 rounded-full border' : ''
                      } ${selectedElement === 'username' ? 'ring-1 ring-white/80 rounded-lg' : ''}`}
                    >
                      {tx('اسم العضو', '成员名称')}
                    </div>
                  ) : null}

                  {/* Draggable Member Count */}
                  {cardDesign.elements.memberCount.visible ? (
                    <div
                      onPointerDown={(e) => handleElementPointerDown(e, 'memberCount')}
                      style={{
                        left: `${cardDesign.elements.memberCount.x}%`,
                        top: `${cardDesign.elements.memberCount.y}%`,
                        transform: 'translate(-50%, -50%)',
                        color: cardDesign.textColor,
                        fontSize: `${Math.max(9, Math.round(6 + cardDesign.elements.memberCount.size * 0.22))}px`,
                        borderColor: `${cardDesign.borderColor}66`,
                      }}
                      className={`absolute font-bold whitespace-nowrap cursor-grab active:cursor-grabbing px-2.5 py-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                        cardDesign.elements.memberCount.backdrop ? 'bg-black/70 rounded-full border' : ''
                      } ${selectedElement === 'memberCount' ? 'ring-1 ring-white/80 rounded-lg' : ''}`}
                    >
                      {tx('العضو #124', '第 #124 位成员')}
                    </div>
                  ) : null}

                  {/* Draggable Server Name */}
                  {cardDesign.elements.serverName.visible ? (
                    <div
                      onPointerDown={(e) => handleElementPointerDown(e, 'serverName')}
                      style={{
                        left: `${cardDesign.elements.serverName.x}%`,
                        top: `${cardDesign.elements.serverName.y}%`,
                        transform: 'translate(-50%, -50%)',
                        color: cardDesign.textColor,
                        fontSize: `${Math.max(9, Math.round(6 + cardDesign.elements.serverName.size * 0.22))}px`,
                        borderColor: `${cardDesign.borderColor}66`,
                      }}
                      className={`absolute font-bold whitespace-nowrap cursor-grab active:cursor-grabbing px-2.5 py-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                        cardDesign.elements.serverName.backdrop ? 'bg-black/70 rounded-full border' : ''
                      } ${selectedElement === 'serverName' ? 'ring-1 ring-white/80 rounded-lg' : ''}`}
                    >
                      {guild.name}
                    </div>
                  ) : null}

                  {/* Custom Added Texts */}
                  {cardDesign.customTexts.map((ct) =>
                    ct.visible ? (
                      <div
                        key={ct.id}
                        onPointerDown={(e) => handleElementPointerDown(e, ct.id)}
                        style={{
                          left: `${ct.x}%`,
                          top: `${ct.y}%`,
                          transform: 'translate(-50%, -50%)',
                          color: cardDesign.textColor,
                          fontSize: `${Math.max(9, Math.round(6 + ct.size * 0.22))}px`,
                          borderColor: `${cardDesign.borderColor}66`,
                        }}
                        className={`absolute font-bold whitespace-nowrap cursor-grab active:cursor-grabbing px-2.5 py-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                          ct.backdrop ? 'bg-black/70 rounded-full border' : ''
                        } ${selectedElement === ct.id ? 'ring-1 ring-white/80 rounded-lg' : ''}`}
                      >
                        {ct.text}
                      </div>
                    ) : null,
                  )}
                </div>

                <p className="text-xs text-[#382B10]">
                  {tx('اسحب أي عنصر داخل الصورة لتحريكه في المكان الذي تريده.', '拖动图片内的任意元素即可自由调整位置。')}
                </p>

                {/* Selected Element Inspector */}
                <div className="space-y-4 pt-2 border-t border-[#ECE2CB]">
                  {activeElementData.isCustom ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={100}
                        value={activeElementData.customText}
                        onChange={(e) => updateSelectedElement({ text: e.target.value })}
                        className="flex-1 min-h-[40px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 py-1.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:outline-none"
                        placeholder={tx('اكتب النص المخصص...', '输入自定义文字...')}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateDesign((prev) => ({
                            ...prev,
                            customTexts: prev.customTexts.filter((c) => c.id !== selectedElement),
                          }));
                          setSelectedElement('avatar');
                        }}
                        className="p-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                        title={tx('حذف النص', '删除文本')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-4">
                    <label className="text-xs font-semibold text-[#382B10]">{tx('المقاس', '大小比例')}</label>
                    <span className="text-xs font-mono text-[#382B10] tabular-nums">
                      {activeElementData.item.size}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={90}
                    value={activeElementData.item.size}
                    onChange={(e) => updateSelectedElement({ size: Number(e.target.value) })}
                    className="w-full accent-[#B8860B] cursor-pointer"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    {activeElementData.isAvatar ? (
                      <div>
                        <label className="block text-xs font-semibold text-[#382B10] mb-1">
                          {tx('الشكل', '头像形状')}
                        </label>
                        <select
                          value={activeElementData.item.shape || 'circle'}
                          onChange={(e) =>
                            updateSelectedElement({ shape: e.target.value as AvatarShape })
                          }
                          className="w-full min-h-[40px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 py-1.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:outline-none"
                        >
                          <option value="circle">{tx('دائري', '圆形')}</option>
                          <option value="rounded">{tx('مربع بزوايا', '圆角方形')}</option>
                          <option value="square">{tx('مربع', '直角方形')}</option>
                        </select>
                      </div>
                    ) : (
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-[40px]">
                        <input
                          type="checkbox"
                          checked={Boolean(activeElementData.item.backdrop)}
                          onChange={(e) => updateSelectedElement({ backdrop: e.target.checked })}
                          className="w-4 h-4 accent-[#B8860B] rounded"
                        />
                        <span className="text-sm font-medium text-[#110D04]">{tx('خلفية خلف النص', '文字底色气泡')}</span>
                      </label>
                    )}

                    <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-[40px]">
                      <input
                        type="checkbox"
                        checked={activeElementData.item.visible}
                        onChange={(e) => updateSelectedElement({ visible: e.target.checked })}
                        className="w-4 h-4 accent-[#B8860B] rounded"
                      />
                      <span className="text-sm font-medium text-[#110D04]">{tx('ظاهر', '显示此元素')}</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={resetSelectedElement}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] hover:border-[#B8860B] text-xs font-semibold text-[#382B10] transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{tx('إعادة ضبط العنصر', '重置此元素')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={resetAllLayout}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] hover:border-[#B8860B] text-xs font-semibold text-[#382B10] transition-colors whitespace-nowrap"
                    >
                      <span>{tx('رجوع للتخطيط الافتراضي', '恢复默认排版')}</span>
                    </button>
                  </div>
                </div>

                {/* Real Server-Generated PNG Preview */}
                <div className="pt-3 border-t border-[#ECE2CB] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-[#110D04]">{tx('معاينة البطاقة الحقيقية', '真实图片生成预览')}</div>
                      <div className="text-xs text-[#382B10]">
                        {tx('توليد صورة PNG الفعلية كما ستظهر في شات ديسكورد.', '渲染与 Discord 频道内实际发送完全一致的 PNG 欢迎图。')}
                      </div>
                    </div>
                    <GoldButton
                      type="button"
                      variant="secondary"
                      onClick={handleRenderRealPreview}
                      loading={previewing}
                    >
                      <Eye className="w-4 h-4 text-[#9E7006]" />
                      <span>{tx('اعرض المعاينة', '生成预览')}</span>
                    </GoldButton>
                  </div>

                  {realPreviewUrl ? (
                    <div className="rounded-xl overflow-hidden border border-[#DEC98A] bg-[#0B0E14]">
                      <img
                        src={realPreviewUrl}
                        alt={tx('معاينة بطاقة الترحيب الحقيقية', '迎新卡片真实预览')}
                        className="w-full h-auto block"
                      />
                    </div>
                  ) : null}
                </div>
              </LuxuryCard>
            ) : (
              <LuxuryCard className="space-y-3">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('وضع الرسالة النصية فقط', '纯文本迎新模式')}</h2>
                <p className="text-sm text-[#6F624D] leading-relaxed">
                  {tx(
                    'اختر «صورة + رسالة» أو «صورة فقط» من نوع الترحيب لتخصيص بطاقة الترحيب المصورة وخلفياتها.',
                    '请在“迎新方式”中选择“卡片图片 + 消息文本”或“仅发送卡片图片”，即可自定义欢迎图排版与背景。',
                  )}
                </p>
              </LuxuryCard>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
