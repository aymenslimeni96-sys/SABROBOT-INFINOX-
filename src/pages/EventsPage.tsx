import { useEffect, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { apiFetch, formatArabicDate } from '../lib/api.ts';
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
import type { DiscordChannelItem, DiscordRoleItem, ManageableGuild, ServerEventItem } from '../types.ts';

export function EventsPage({ guild }: { guild: ManageableGuild }) {
  const { tx } = useI18n();
  const [events, setEvents] = useState<ServerEventItem[]>([]);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [channelId, setChannelId] = useState('');
  const [mentionRoleId, setMentionRoleId] = useState('');
  const [eventDatetime, setEventDatetime] = useState('');
  const [remindBeforeMinutes, setRemindBeforeMinutes] = useState('15');
  const [createDiscordEvent, setCreateDiscordEvent] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [ev, res] = await Promise.all([
        apiFetch<{ events: ServerEventItem[] }>(`/api/guilds/${guild.id}/events`),
        apiFetch<{ channels: DiscordChannelItem[]; roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({
          channels: [],
          roles: [],
        })),
      ]);
      setEvents(ev.events);
      setChannels(res.channels);
      setRoles(res.roles);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل المناسبات.', '无法加载活动列表。') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [guild.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !channelId || !eventDatetime) {
      setFeedback({ type: 'error', message: tx('يرجى تحديد عنوان المناسبة والقناة والموعد.', '请填写活动标题、频道和时间。') });
      return;
    }
    const ts = new Date(eventDatetime).getTime();
    if (!Number.isFinite(ts)) {
      setFeedback({ type: 'error', message: tx('تاريخ المناسبة غير صالح.', '活动时间无效。') });
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/api/guilds/${guild.id}/events`, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          channelId,
          mentionRoleId,
          eventAt: ts,
          remindBeforeMinutes: Number(remindBeforeMinutes || 15),
          createDiscordEvent,
        }),
      });
      setTitle('');
      setDescription('');
      setEventDatetime('');
      setFeedback({ type: 'success', message: tx('تمت جدولة المناسبة والتذكير التلقائي بنجاح!', '活动日程与自动提醒已成功安排！') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ المناسبة.', '无法保存活动。') });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/events/${id}`, { method: 'DELETE' });
    await loadData();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام المناسبات والتذكيرات', '活动日程与提醒系统')}
        description={tx(
          'تنظيم فعاليات السيرفر وإنشاء أحداث Discord المجدولة مع إرسال تذكير تلقائي قبل الموعد.',
          '安排服务器活动并同步创建 Discord 预定活动，在开始前自动发送提醒。',
        )}
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <LuxuryCard className="lg:col-span-5">
            <form onSubmit={handleCreate} className="space-y-4">
              <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إضافة مناسبة وتذكير', '添加活动与提醒')}</h2>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('عنوان المناسبة', '活动标题')}</span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={tx('مثال: بطولة المجتمع الأسبوعية', '示例：社区每周锦标赛')}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                />
              </label>
              <ChannelSelect label={tx('قناة التذكير', '提醒频道')} value={channelId} onChange={setChannelId} channels={channels} />
              <RoleSelect
                label={tx('رتبة يتم منشنها عند التذكير (اختياري)', '提醒时 @ 提及的身份组（可选）')}
                value={mentionRoleId}
                onChange={setMentionRoleId}
                roles={roles}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('موعد المناسبة', '活动时间')}</span>
                  <input
                    type="datetime-local"
                    required
                    value={eventDatetime}
                    onChange={(e) => setEventDatetime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('التذكير قبل (دقيقة)', '提前提醒（分钟）')}</span>
                  <input
                    type="number"
                    min={0}
                    value={remindBeforeMinutes}
                    onChange={(e) => setRemindBeforeMinutes(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('التفاصيل', '活动详情')}</span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                />
              </label>
              <LuxuryToggle
                checked={createDiscordEvent}
                onChange={setCreateDiscordEvent}
                label={tx('إنشاء فعالية رسمية داخل Discord Events', '同时在 Discord 活动中创建官方日程')}
              />
              <GoldButton type="submit" loading={saving} className="w-full">
                <Plus className="w-4 h-4" />
                <span>{tx('جدولة المناسبة', '安排活动')}</span>
              </GoldButton>
            </form>
          </LuxuryCard>

          <LuxuryCard className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">
              {tx('المناسبات المجدولة', '已安排活动')} ({events.length})
            </h2>
            {events.length === 0 ? (
              <EmptyState
                title={tx('لا توجد مناسبات مجدولة', '暂无预定活动')}
                description={tx('أضف فعالية ليقوم البوت بتذكير الأعضاء في الوقت المحدد.', '添加一个活动，机器人将在设定时间提醒成员。')}
              />
            ) : (
              <div className="space-y-3">
                {events.map((ev) => (
                  <div key={ev.id} className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-display text-sm font-bold text-[#110D04] flex items-center gap-2">
                        <CalendarClock className="w-4 h-4 text-[#9E7006]" />
                        <span>{ev.title}</span>
                      </div>
                      {ev.description ? <p className="text-xs text-[#382B10]">{ev.description}</p> : null}
                      <div className="text-xs text-[#382B10] tabular-nums">
                        {tx('الموعد:', '时间：')} {formatArabicDate(ev.event_at)} ·{' '}
                        {tx(`التذكير قبل ${ev.remind_before_minutes} دقيقة`, `提前 ${ev.remind_before_minutes} 分钟提醒`)} ·{' '}
                        <span className="font-bold text-[#9E7006]">
                          {ev.reminder_sent ? tx('تم إرسال التذكير', '已发送提醒') : tx('بانتظار الموعد', '等待开始')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDelete(ev.id)}
                      className="p-2 text-[#9F1239] hover:bg-[#FFF5F7] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </LuxuryCard>
        </div>
      )}
    </div>
  );
}
