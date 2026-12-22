import { useEffect, useMemo, useState } from 'react';
import { Eye, Image as ImageIcon, Plus, Save, Send, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { sanitizeExternalHttpUrl } from '../../shared/urlSafety.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  ChannelSelect,
  EmptyState,
  GoldButton,
  LuxuryCard,
  LuxuryToggle,
  RoleSelect,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type {
  DiscordChannelItem,
  DiscordRoleItem,
  ManageableGuild,
  TicketButtonOption,
  TicketConfigData,
  TicketItem,
} from '../types.ts';

const DISCORD_BTN_CLASSES: Record<string, string> = {
  primary: 'bg-[#5865F2] hover:bg-[#4752C4] text-white',
  secondary: 'bg-[#4E5058] hover:bg-[#6D6F78] text-white',
  success: 'bg-[#248046] hover:bg-[#1A6334] text-white',
  danger: 'bg-[#DA373C] hover:bg-[#A12828] text-white',
};

const COLOR_SWATCHES = ['#D4AF37', '#B8860B', '#D4AF37', '#1E293B', '#0F766E', '#9F1239'];

export function TicketsPage({ guild }: { guild: ManageableGuild }) {
  const { t, tx, lang, formatDate } = useI18n();
  const [config, setConfig] = useState<TicketConfigData | null>(null);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [previewTab, setPreviewTab] = useState<'panel' | 'ticket'>('panel');
  const [simulatedDept, setSimulatedDept] = useState<string | null>(null);
  const [previewImageError, setPreviewImageError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadAll = async (statusFilter = filter) => {
    setLoading(true);
    try {
      const [cfg, tRes, rRes] = await Promise.all([
        apiFetch<TicketConfigData>(`/api/guilds/${guild.id}/tickets/config`),
        apiFetch<{ tickets: TicketItem[] }>(
          `/api/guilds/${guild.id}/tickets${statusFilter !== 'all' ? `?status=${statusFilter}` : ''}`,
        ),
        apiFetch<{ channels: DiscordChannelItem[]; roles: DiscordRoleItem[] }>(
          `/api/guilds/${guild.id}/resources`,
        ).catch(() => ({ channels: [], roles: [] })),
      ]);
      setConfig(cfg);
      setTickets(tRes.tickets);
      setChannels(rRes.channels);
      setRoles(rRes.roles);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل نظام التذاكر.', '无法加载工单系统。'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll(filter);
  }, [guild.id, filter]);

  const extraButtons = useMemo<TicketButtonOption[]>(() => {
    if (!config?.extra_buttons_json) return [];
    try {
      const parsed = JSON.parse(config.extra_buttons_json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [config?.extra_buttons_json]);

  const updateExtraButtons = (next: TicketButtonOption[]) => {
    if (!config) return;
    setConfig({
      ...config,
      extra_buttons_json: JSON.stringify(next.slice(0, 4)),
    });
  };

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<TicketConfigData>(`/api/guilds/${guild.id}/tickets/config`, {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(updated);
      setFeedback({
        type: 'success',
        message:
          lang === 'zh'
            ? '工单系统配置已保存。'
            : lang === 'en'
              ? 'Ticket settings saved successfully.'
              : 'تم حفظ إعدادات نظام التذاكر وتصميم اللوحة.',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('فشل الحفظ.', '保存失败。') });
    } finally {
      setSaving(false);
    }
  };

  const handleDeployPanel = async () => {
    if (!config) return;
    setDeploying(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/tickets/config`, {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      const res = await apiFetch<{ messageId: string; config: TicketConfigData }>(
        `/api/guilds/${guild.id}/tickets/deploy-panel`,
        { method: 'POST' },
      );
      setConfig(res.config);
      setFeedback({
        type: 'success',
        message:
          lang === 'zh'
            ? `工单面板已发布到 Discord 频道 (消息 ID: ${res.messageId})。`
            : lang === 'en'
              ? `Ticket panel published to Discord channel (Message ID: ${res.messageId}).`
              : `تم نشر لوحة التذاكر التفاعلية في القناة المحددة (معرف الرسالة: ${res.messageId}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر نشر لوحة التذاكر في Discord.', '无法将工单面板发布到 Discord。'),
      });
    } finally {
      setDeploying(false);
    }
  };

  const handleCloseTicket = async (ticketId: number) => {
    setClosingId(ticketId);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/tickets/${ticketId}/close`, { method: 'POST' });
      setFeedback({
        type: 'success',
        message:
          lang === 'zh'
            ? `工单 #${ticketId} 已成功关闭。`
            : lang === 'en'
              ? `Ticket #${ticketId} closed successfully.`
              : `تم إغلاق التذكرة #${ticketId} بنجاح.`,
      });
      await loadAll(filter);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر إغلاق التذكرة.', '无法关闭工单。'),
      });
    } finally {
      setClosingId(null);
    }
  };

  const selectedSupportRoleName =
    roles.find((r) => r.id === config?.support_role_id)?.name || 'Support Team';
  const selectedPanelChannelName =
    channels.find((c) => c.id === config?.panel_channel_id)?.name || 'tickets';

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('ticketTitle')}
        description={t('ticketDesc')}
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <GoldButton variant="secondary" onClick={handleDeployPanel} loading={deploying} disabled={!config}>
              <Send className="w-4 h-4 text-[#9E7006]" />
              <span>
                {lang === 'zh'
                  ? '发布到 Discord 频道'
                  : lang === 'en'
                    ? 'Publish Panel to Discord'
                    : 'نشر اللوحة في السيرفر'}
              </span>
            </GoldButton>
            <GoldButton onClick={handleSave} loading={saving} disabled={!config}>
              <Save className="w-4 h-4" />
              <span>{t('saveChanges')}</span>
            </GoldButton>
          </div>
        }
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading && !config ? (
        <SkeletonRows rows={6} />
      ) : config ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Editor Form */}
            <div className="xl:col-span-7 space-y-6">
              {/* Routing & Support Permissions */}
              <LuxuryCard className="space-y-4">
                <div className="flex items-center gap-2 border-b border-[#EED891] pb-3">
                  <ShieldCheck className="w-4 h-4 text-[#B8860B]" />
                  <h2 className="font-display text-base font-bold text-[#110D04]">
                    {lang === 'zh'
                      ? '频道配置与客服团队权限'
                      : lang === 'en'
                        ? 'Ticket Channels & Support Team Permissions'
                        : 'قنوات التذاكر وصلاحيات فريق الدعم'}
                  </h2>
                </div>

                <LuxuryToggle
                  checked={config.enabled === 1}
                  onChange={(v) => setConfig({ ...config, enabled: v ? 1 : 0 })}
                  label={
                    lang === 'zh'
                      ? '启用工单系统'
                      : lang === 'en'
                        ? 'Enable Ticket System'
                        : 'تفعيل نظام التذاكر'
                  }
                  hint={
                    lang === 'zh'
                      ? '允许成员点击面板按钮创建私密工单频道。'
                      : lang === 'en'
                        ? 'Allows members to open private support ticket channels via the published panel.'
                        : 'يسمح للأعضاء بفتح تذاكر خاصة عبر الأزرار المنشورة في السيرفر.'
                  }
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <ChannelSelect
                    label={
                      lang === 'zh'
                        ? '发布面板的频道'
                        : lang === 'en'
                          ? 'Panel Channel'
                          : 'قناة نشر لوحة التذاكر'
                    }
                    value={config.panel_channel_id}
                    onChange={(val) => setConfig({ ...config, panel_channel_id: val })}
                    channels={channels}
                  />
                  <ChannelSelect
                    label={
                      lang === 'zh'
                        ? '工单所属分组 (Category)'
                        : lang === 'en'
                          ? 'Tickets Category'
                          : 'تصنيف (Category) إنشاء التذاكر'
                    }
                    value={config.category_id}
                    onChange={(val) => setConfig({ ...config, category_id: val })}
                    channels={channels}
                    filterType="category"
                  />
                  <RoleSelect
                    label={
                      lang === 'zh'
                        ? '客服支持身份组'
                        : lang === 'en'
                          ? 'Support Staff Role'
                          : 'رتبة فريق الدعم الفني'
                    }
                    value={config.support_role_id}
                    onChange={(val) => setConfig({ ...config, support_role_id: val })}
                    roles={roles}
                  />
                  <ChannelSelect
                    label={
                      lang === 'zh'
                        ? '工单日志频道'
                        : lang === 'en'
                          ? 'Ticket Logs Channel'
                          : 'قناة سجل التذاكر (Logs)'
                    }
                    value={config.log_channel_id}
                    onChange={(val) => setConfig({ ...config, log_channel_id: val })}
                    channels={channels}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#EED891]">
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {lang === 'zh'
                        ? '单用户最大同时开启工单数'
                        : lang === 'en'
                          ? 'Max Open Tickets Per Member'
                          : 'الحد الأقصى للتذاكر المفتوحة لكل عضو'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={config.max_open_per_user}
                      onChange={(e) =>
                        setConfig({ ...config, max_open_per_user: Number(e.target.value) || 1 })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm tabular-nums text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    />
                  </label>
                </div>

                <div className="space-y-1 pt-2 border-t border-[#EED891]">
                  <LuxuryToggle
                    checked={config.support_can_claim !== 0}
                    onChange={(v) => setConfig({ ...config, support_can_claim: v ? 1 : 0 })}
                    label={
                      lang === 'zh'
                        ? '显示“认领工单”按钮给客服团队'
                        : lang === 'en'
                          ? 'Allow Support Team to Claim Tickets'
                          : 'السماح لفريق الدعم باستلام التذكرة (Claim)'
                    }
                    hint={
                      lang === 'zh'
                        ? '客服认领后将记录负责人并通知成员。'
                        : lang === 'en'
                          ? 'Adds a Claim button inside opened ticket channels for staff.'
                          : 'يضيف زر استلام داخل قناة التذكرة لتحديد المسؤول عنها.'
                    }
                  />
                  <LuxuryToggle
                    checked={config.support_can_close !== 0}
                    onChange={(v) => setConfig({ ...config, support_can_close: v ? 1 : 0 })}
                    label={
                      lang === 'zh'
                        ? '允许客服身份组关闭工单'
                        : lang === 'en'
                          ? 'Allow Support Role to Close Tickets'
                          : 'السماح لرتبة الدعم بإغلاق التذاكر'
                    }
                  />
                  <LuxuryToggle
                    checked={config.user_can_close !== 0}
                    onChange={(v) => setConfig({ ...config, user_can_close: v ? 1 : 0 })}
                    label={
                      lang === 'zh'
                        ? '允许工单发起人自行关闭工单'
                        : lang === 'en'
                          ? 'Allow Ticket Creator to Close Their Ticket'
                          : 'السماح لصاحب التذكرة بإغلاق تذكرته'
                    }
                  />
                </div>
              </LuxuryCard>

              {/* Visual Embed & Buttons Customization */}
              <LuxuryCard className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04] border-b border-[#EED891] pb-3">
                  {lang === 'zh'
                    ? '自定义工单面板与多按钮'
                    : lang === 'en'
                      ? 'Customize Embed, Image & Department Buttons'
                      : 'تخصيص شكل اللوحة والألوان والصور والأزرار'}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block sm:col-span-2">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {lang === 'zh' ? '面板标题' : lang === 'en' ? 'Panel Title' : 'عنوان اللوحة'}
                    </span>
                    <input
                      type="text"
                      value={config.panel_title}
                      onChange={(e) => setConfig({ ...config, panel_title: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {lang === 'zh' ? '面板描述' : lang === 'en' ? 'Panel Description' : 'وصف اللوحة'}
                    </span>
                    <textarea
                      rows={3}
                      value={config.panel_description}
                      onChange={(e) => setConfig({ ...config, panel_description: e.target.value })}
                      className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <div>
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {lang === 'zh' ? '面板颜色 (Embed Color)' : lang === 'en' ? 'Panel Embed Color' : 'لون الإطار (Embed Color)'}
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        type="color"
                        value={config.panel_color || '#D4AF37'}
                        onChange={(e) => setConfig({ ...config, panel_color: e.target.value.toUpperCase() })}
                        className="w-11 h-11 rounded-xl border border-[#D4AF37] bg-white p-1 cursor-pointer"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={config.panel_color || '#D4AF37'}
                        onChange={(e) => setConfig({ ...config, panel_color: e.target.value })}
                        className="w-28 min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 font-mono text-xs text-[#110D04]"
                      />
                      <div className="flex items-center gap-1.5">
                        {COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setConfig({ ...config, panel_color: hex })}
                            style={{ backgroundColor: hex }}
                            className="w-6 h-6 rounded-full border border-black/15 cursor-pointer"
                            title={hex}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {lang === 'zh'
                        ? '横幅图片 URL (HTTPS)'
                        : lang === 'en'
                          ? 'Banner Image URL (HTTPS)'
                          : 'رابط صورة اللوحة (HTTPS)'}
                    </span>
                    <input
                      type="url"
                      dir="ltr"
                      value={config.panel_image_url || ''}
                      onChange={(e) => {
                        setPreviewImageError(false);
                        setConfig({ ...config, panel_image_url: e.target.value });
                      }}
                      placeholder="https://example.com/banner.png"
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-xs font-mono text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {lang === 'zh' ? '主按钮文字' : lang === 'en' ? 'Primary Button Label' : 'نص الزر الرئيسي'}
                    </span>
                    <input
                      type="text"
                      value={config.button_label}
                      onChange={(e) => setConfig({ ...config, button_label: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {lang === 'zh' ? '主按钮样式' : lang === 'en' ? 'Primary Button Style' : 'لون الزر الرئيسي'}
                    </span>
                    <select
                      value={config.button_style || 'success'}
                      onChange={(e) => setConfig({ ...config, button_style: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04]"
                    >
                      <option value="success">{lang === 'zh' ? '绿色（成功）' : 'Green (Success)'}</option>
                      <option value="primary">{lang === 'zh' ? '蓝紫色（主色）' : 'Blurple (Primary)'}</option>
                      <option value="secondary">{lang === 'zh' ? '灰色（次要）' : 'Gray (Secondary)'}</option>
                      <option value="danger">{lang === 'zh' ? '红色（危险）' : 'Red (Danger)'}</option>
                    </select>
                  </label>
                </div>

                {/* Extra Department Buttons */}
                <div className="pt-3 border-t border-[#EED891] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#382B10]">
                      {lang === 'zh'
                        ? '附加部门按钮（最多 4 个）'
                        : lang === 'en'
                          ? 'Additional Department Buttons (max 4)'
                          : 'أزرار أقسام إضافية (حتى 4 أزرار)'}
                    </span>
                    {extraButtons.length < 4 ? (
                      <button
                        type="button"
                        onClick={() =>
                          updateExtraButtons([
                            ...extraButtons,
                            {
                              label: lang === 'zh' ? '举报投诉' : lang === 'en' ? 'Report / Billing' : 'شكوى أو استفسار',
                              style: 'primary',
                            },
                          ])
                        }
                        className="text-xs font-bold text-[#9E7006] hover:text-[#785704] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{lang === 'zh' ? '添加按钮' : lang === 'en' ? 'Add Button' : 'إضافة زر'}</span>
                      </button>
                    ) : null}
                  </div>

                  {extraButtons.map((btn, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={btn.label}
                        onChange={(e) => {
                          const next = [...extraButtons];
                          next[idx] = { ...btn, label: e.target.value };
                          updateExtraButtons(next);
                        }}
                        className="flex-1 min-h-[42px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                        placeholder="Button Label"
                      />
                      <select
                        value={btn.style}
                        onChange={(e) => {
                          const next = [...extraButtons];
                          next[idx] = {
                            ...btn,
                            style: e.target.value as TicketButtonOption['style'],
                          };
                          updateExtraButtons(next);
                        }}
                        className="min-h-[42px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-xs"
                      >
                        <option value="primary">{lang === 'zh' ? '蓝紫色' : 'Blurple'}</option>
                        <option value="success">{lang === 'zh' ? '绿色' : 'Green'}</option>
                        <option value="secondary">{lang === 'zh' ? '灰色' : 'Gray'}</option>
                        <option value="danger">{lang === 'zh' ? '红色' : 'Red'}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => updateExtraButtons(extraButtons.filter((_, i) => i !== idx))}
                        className="min-h-[42px] px-3 rounded-xl text-[#9F1239] hover:bg-[#FFF5F7] cursor-pointer inline-flex items-center justify-center"
                        title={t('delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <label className="block pt-2 border-t border-[#EED891]">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {lang === 'zh'
                      ? '工单开启后的欢迎消息 ({user})'
                      : lang === 'en'
                        ? 'Opened Ticket Welcome Message ({user})'
                        : 'رسالة الترحيب داخل قناة التذكرة ({user})'}
                  </span>
                  <textarea
                    rows={2}
                    value={config.welcome_ticket_message}
                    onChange={(e) => setConfig({ ...config, welcome_ticket_message: e.target.value })}
                    className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                  />
                </label>
              </LuxuryCard>
            </div>

            {/* Right: Live Interactive Discord Preview */}
            <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-4">
              <LuxuryCard className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EED891] pb-3">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#B8860B]" />
                    <h2 className="font-display text-base font-bold text-[#110D04]">
                      {lang === 'zh'
                        ? '发布前实时预览'
                        : lang === 'en'
                          ? 'Live Interactive Preview'
                          : 'معاينة مباشرة قبل النشر'}
                    </h2>
                  </div>

                  <div className="inline-flex items-center p-0.5 rounded-xl bg-[#FFFBF0] border border-[#D4AF37]">
                    <button
                      type="button"
                      onClick={() => setPreviewTab('panel')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        previewTab === 'panel' ? 'bg-white text-[#8F6300] shadow-xs' : 'text-[#382B10]'
                      }`}
                    >
                      {lang === 'zh' ? '工单面板' : lang === 'en' ? 'Panel' : 'شكل اللوحة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab('ticket')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        previewTab === 'ticket' ? 'bg-white text-[#8F6300] shadow-xs' : 'text-[#382B10]'
                      }`}
                    >
                      {lang === 'zh' ? '开启效果' : lang === 'en' ? 'Inside Ticket' : 'شكل التذكرة'}
                    </button>
                  </div>
                </div>

                {/* Discord Realistic Message Surface */}
                <div
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  className="rounded-2xl bg-[#313338] text-[#DBDEE1] p-4 space-y-3 border border-[#1E1F22] shadow-md"
                >
                  <div className="text-[11px] font-mono text-[#949BA4] flex items-center justify-between border-b border-white/10 pb-2">
                    <span>
                      {previewTab === 'panel'
                        ? `#${selectedPanelChannelName}`
                        : `#ticket-member (${simulatedDept || config.button_label || 'Support'})`}
                    </span>
                    <span>Discord Preview</span>
                  </div>

                  {/* Bot Header */}
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#D4AF37] to-[#9E7006] flex items-center justify-center text-white font-display font-extrabold text-sm shrink-0">
                      S
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-white">SABROBOT</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#5865F2] text-[10px] font-bold text-white uppercase">
                          APP
                        </span>
                      </div>

                      {previewTab === 'panel' ? (
                        <>
                          {/* Discord Embed */}
                          <div
                            className="rounded-md bg-[#2B2D31] p-3.5 border-s-4 space-y-2"
                            style={{ borderInlineStartColor: config.panel_color || '#D4AF37' }}
                          >
                            <div className="font-bold text-white text-sm">
                              {config.panel_title || tx('مركز الدعم الفني — SABROBOT', '技术支持中心 — SABROBOT')}
                            </div>
                            <div className="text-xs text-[#DBDEE1] whitespace-pre-wrap leading-relaxed">
                              {config.panel_description}
                            </div>

                            {(() => {
                              const safeImg = sanitizeExternalHttpUrl(config.panel_image_url, 500);
                              if (!safeImg) return null;
                              if (previewImageError) {
                                return (
                                  <div className="mt-2 p-3 rounded-lg bg-black/20 text-[11px] text-[#949BA4] flex items-center gap-2">
                                    <ImageIcon className="w-4 h-4" />
                                    <span>{tx('تعذر تحميل معاينة الصورة من الرابط', '无法从该链接加载图片预览')}</span>
                                  </div>
                                );
                              }
                              return (
                                <img
                                  src={safeImg}
                                  alt="Panel Banner"
                                  referrerPolicy="no-referrer"
                                  onError={() => setPreviewImageError(true)}
                                  className="mt-2 w-full max-h-40 object-cover rounded-lg border border-white/10"
                                />
                              );
                            })()}

                            <div className="pt-1 text-[10px] text-[#949BA4]">SABROBOT Ticket System</div>
                          </div>

                          {/* Interactive ActionRow Buttons (Click to simulate opening ticket!) */}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSimulatedDept(config.button_label || tx('دعم عام', '常规支持'));
                                setPreviewTab('ticket');
                              }}
                              className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                                DISCORD_BTN_CLASSES[config.button_style || 'success'] || DISCORD_BTN_CLASSES.success
                              }`}
                            >
                              {config.button_label || tx('فتح تذكرة جديدة', '开启新工单')}
                            </button>

                            {extraButtons
                              .filter((b) => b.label.trim())
                              .map((b, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => {
                                    setSimulatedDept(b.label);
                                    setPreviewTab('ticket');
                                  }}
                                  className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                                    DISCORD_BTN_CLASSES[b.style] || DISCORD_BTN_CLASSES.secondary
                                  }`}
                                >
                                  {b.label}
                                </button>
                              ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-xs text-[#949BA4]">
                            <span className="px-1 rounded bg-[#5865F2]/25 text-[#C9CDFB]">@Member</span>{' '}
                            <span className="px-1 rounded bg-[#D4AF37]/20 text-[#F4E3AE]">
                              @{selectedSupportRoleName}
                            </span>
                          </div>
                          <div
                            className="rounded-md bg-[#2B2D31] p-3.5 border-s-4 space-y-2"
                            style={{ borderInlineStartColor: config.panel_color || '#D4AF37' }}
                          >
                            <div className="font-bold text-white text-sm">
                              #104 · {simulatedDept || config.button_label || 'Support'}
                            </div>
                            <div className="text-xs text-[#DBDEE1] whitespace-pre-wrap leading-relaxed">
                              {(config.welcome_ticket_message || '').replace(/\{user\}/g, '@Member')}
                            </div>
                            <div className="pt-1 text-[10px] text-[#949BA4]">SABROBOT Support Desk</div>
                          </div>
                          <div className="flex flex-wrap gap-2 pt-1">
                            {config.support_can_claim !== 0 ? (
                              <span className="px-3 py-1.5 rounded text-xs font-semibold bg-[#5865F2] text-white">
                                {lang === 'zh' ? '认领工单' : lang === 'en' ? 'Claim Ticket' : 'استلام التذكرة'}
                              </span>
                            ) : null}
                            <span className="px-3 py-1.5 rounded text-xs font-semibold bg-[#DA373C] text-white">
                              {lang === 'zh' ? '关闭工单' : lang === 'en' ? 'Close Ticket' : 'إغلاق التذكرة'}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#382B10] leading-relaxed">
                  {lang === 'zh'
                    ? '提示：点击上方预览中的任意工单按钮，即可实时测试开启后的工单频道效果。'
                    : lang === 'en'
                      ? 'Tip: Click any ticket button inside the live preview above to simulate the opened ticket channel.'
                      : 'تلميح: اضغط على أي زر داخل المعاينة أعلاه لتجربة شكل التذكرة المفتوحة قبل النشر.'}
                </p>
              </LuxuryCard>
            </div>
          </div>

          {/* Real Tickets Table */}
          <LuxuryCard className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[#110D04]">
                {lang === 'zh' ? '工单记录' : lang === 'en' ? 'Ticket Log' : 'سجل التذاكر الفعلي'}
              </h2>
              <div className="flex items-center gap-1 p-1 bg-[#F5F0E4] rounded-xl self-start sm:self-auto">
                {(['all', 'open', 'closed'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      filter === tab
                        ? 'bg-white text-[#8F6300] shadow-xs'
                        : 'text-[#382B10] hover:text-[#110D04]'
                    }`}
                  >
                    {tab === 'all'
                      ? t('filterAll')
                      : tab === 'open'
                        ? lang === 'zh'
                          ? '开启中'
                          : lang === 'en'
                            ? 'Open'
                            : 'المفتوحة'
                        : lang === 'zh'
                          ? '已关闭'
                          : lang === 'en'
                            ? 'Closed'
                            : 'المغلقة'}
                  </button>
                ))}
              </div>
            </div>

            {tickets.length === 0 ? (
              <EmptyState
                title={lang === 'zh' ? '暂无工单' : lang === 'en' ? 'No Matching Tickets' : 'لا توجد تذاكر مطابقة'}
                description={
                  lang === 'zh'
                    ? '在频道发布工单面板后，成员开启的所有工单将在此实时显示。'
                    : lang === 'en'
                      ? 'Publish the ticket panel to a Discord channel; opened tickets will appear here immediately.'
                      : 'انشر لوحة التذاكر في إحدى قنوات Discord؛ وعندما يضغط أي عضو على زر فتح التذكرة ستظهر التذكرة هنا فوراً.'
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-start border-collapse">
                  <thead>
                    <tr className="border-b border-[#D4AF37] text-xs font-semibold text-[#382B10]">
                      <th className="py-3 px-3">#</th>
                      <th className="py-3 px-3">{lang === 'zh' ? '成员' : lang === 'en' ? 'Member' : 'العضو'}</th>
                      <th className="py-3 px-3">{lang === 'zh' ? '部门/主题' : lang === 'en' ? 'Department' : 'الموضوع / القسم'}</th>
                      <th className="py-3 px-3">{lang === 'zh' ? '负责人' : lang === 'en' ? 'Claimed By' : 'المستلم'}</th>
                      <th className="py-3 px-3">{lang === 'zh' ? '状态' : lang === 'en' ? 'Status' : 'الحالة'}</th>
                      <th className="py-3 px-3">{lang === 'zh' ? '创建时间' : lang === 'en' ? 'Created' : 'تاريخ الإنشاء'}</th>
                      <th className="py-3 px-3 text-end">{lang === 'zh' ? '操作' : lang === 'en' ? 'Action' : 'إجراء'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EED891]">
                    {tickets.map((tk) => (
                      <tr key={tk.id} className="hover:bg-[#FFFFFF]">
                        <td className="py-3 px-3 font-mono tabular-nums text-xs text-[#9E7006] font-bold">
                          #{tk.id}
                        </td>
                        <td className="py-3 px-3 font-semibold text-[#110D04] whitespace-nowrap">
                          {tk.username}
                        </td>
                        <td className="py-3 px-3 text-[#382B10]">{tk.subject}</td>
                        <td className="py-3 px-3 text-xs text-[#382B10] whitespace-nowrap">
                          {tk.claimed_by || '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-bold ${
                              tk.status === 'open' ? 'text-[#8F6300]' : 'text-[#382B10]'
                            }`}
                          >
                            {tk.status === 'open'
                              ? lang === 'zh'
                                ? '开启中'
                                : lang === 'en'
                                  ? 'Open'
                                  : 'مفتوحة'
                              : lang === 'zh'
                                ? '已关闭'
                                : lang === 'en'
                                  ? 'Closed'
                                  : 'مغلقة'}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-[#382B10] tabular-nums whitespace-nowrap">
                          {formatDate(tk.created_at)}
                        </td>
                        <td className="py-3 px-3 text-end whitespace-nowrap">
                          {tk.status === 'open' ? (
                            <button
                              type="button"
                              onClick={() => void handleCloseTicket(tk.id)}
                              disabled={closingId === tk.id}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9F1239] hover:underline cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>
                                {closingId === tk.id
                                  ? '...'
                                  : lang === 'zh'
                                    ? '关闭工单'
                                    : lang === 'en'
                                      ? 'Close Ticket'
                                      : 'إغلاق وحذف القناة'}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs text-[#7A5D1E]">
                              {lang === 'zh' ? '已归档' : lang === 'en' ? 'Archived' : 'مؤرشفة'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </LuxuryCard>
        </div>
      ) : null}
    </div>
  );
}
