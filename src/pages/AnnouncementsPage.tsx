import { useEffect, useState } from 'react';
import { CalendarClock, Send, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  ChannelSelect,
  EmptyState,
  GoldButton,
  LuxuryCard,
  LuxuryToggle,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type {
  AnnouncementItem,
  DiscordChannelItem,
  ManageableGuild,
  ScheduledAnnouncementItem,
} from '../types.ts';

export function AnnouncementsPage({ guild }: { guild: ManageableGuild }) {
  const { tx, formatDate } = useI18n();
  const [tab, setTab] = useState<'instant' | 'scheduled'>('instant');
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [history, setHistory] = useState<AnnouncementItem[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledAnnouncementItem[]>([]);
  const [channelId, setChannelId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [useEmbed, setUseEmbed] = useState(true);
  const [mentionType, setMentionType] = useState<'none' | 'everyone' | 'here'>('none');
  const [embedColor, setEmbedColor] = useState('#D4AF37');
  const [scheduledDatetime, setScheduledDatetime] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [histRes, schedRes, res] = await Promise.all([
        apiFetch<{ announcements: AnnouncementItem[] }>(`/api/guilds/${guild.id}/announcements`),
        apiFetch<{ scheduled: ScheduledAnnouncementItem[] }>(`/api/guilds/${guild.id}/announcements/scheduled`),
        apiFetch<{ channels: DiscordChannelItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({
          channels: [],
        })),
      ]);
      setHistory(histRes.announcements);
      setScheduled(schedRes.scheduled);
      setChannels(res.channels);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل سجل الإعلانات.', '无法加载公告记录。'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [guild.id]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channelId || !content.trim()) {
      setFeedback({ type: 'error', message: tx('يرجى اختيار القناة وكتابة نص الرسالة.', '请选择频道并输入公告内容。') });
      return;
    }
    const chName = channels.find((c) => c.id === channelId)?.name || channelId;

    if (tab === 'scheduled') {
      if (!scheduledDatetime) {
        setFeedback({ type: 'error', message: tx('يرجى تحديد تاريخ ووقت الجدولة.', '请设置定时发送的日期和时间。') });
        return;
      }
      const ts = new Date(scheduledDatetime).getTime();
      if (!Number.isFinite(ts) || ts <= Date.now()) {
        setFeedback({ type: 'error', message: tx('يجب أن يكون موعد الجدولة في المستقبل.', '定时发送时间必须在未来。') });
        return;
      }
      setSending(true);
      setFeedback(null);
      try {
        await apiFetch(`/api/guilds/${guild.id}/announcements/scheduled`, {
          method: 'POST',
          body: JSON.stringify({
            channelId,
            channelName: chName,
            title,
            content,
            useEmbed,
            mentionType,
            embedColor,
            scheduledAt: ts,
          }),
        });
        setTitle('');
        setContent('');
        setScheduledDatetime('');
        setFeedback({
          type: 'success',
          message: tx(`تمت جدولة الإعلان بنجاح للقناة #${chName}!`, `已成功为频道 #${chName} 创建定时公告！`),
        });
        await loadData();
      } catch (err) {
        setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر جدولة الإعلان.', '无法创建定时公告。') });
      } finally {
        setSending(false);
      }
      return;
    }

    setSending(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/announcements/send`, {
        method: 'POST',
        body: JSON.stringify({
          channelId,
          channelName: chName,
          title,
          content,
          useEmbed,
          mentionType,
          embedColor,
        }),
      });
      setTitle('');
      setContent('');
      setFeedback({
        type: 'success',
        message: tx(`تم إرسال الرسالة بنجاح إلى القناة #${chName}!`, `消息已成功发送至频道 #${chName}！`),
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل إرسال الرسالة إلى Discord.', '发送消息到 Discord 失败。'),
      });
      await loadData();
    } finally {
      setSending(false);
    }
  };

  const handleDeleteScheduled = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/announcements/scheduled/${id}`, { method: 'DELETE' });
    await loadData();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('إرسال الرسائل وجدولة الإعلانات', '公告发布与定时推送')}
        description={tx(
          'إرسال إعلانات ورسائل Embed منسقة مباشرة أو جدولتها لتُرسل تلقائياً في الموعد المحدد.',
          '立即发送精美 Embed 公告，或设置定时任务在指定时间自动发布。',
        )}
        action={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('instant')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border cursor-pointer ${
                tab === 'instant'
                  ? 'bg-[#F8F1DD] border-[#D4AF37] text-[#8F6300]'
                  : 'bg-white border-[#D4AF37] text-[#382B10]'
              }`}
            >
              {tx('إرسال فوري', '立即发送')}
            </button>
            <button
              type="button"
              onClick={() => setTab('scheduled')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border cursor-pointer ${
                tab === 'scheduled'
                  ? 'bg-[#F8F1DD] border-[#D4AF37] text-[#8F6300]'
                  : 'bg-white border-[#D4AF37] text-[#382B10]'
              }`}
            >
              {tx('جدولة الإعلانات', '定时公告')} ({scheduled.filter((s) => s.status === 'scheduled').length})
            </button>
          </div>
        }
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Composer */}
            <LuxuryCard className="lg:col-span-7">
              <form onSubmit={handleSend} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <ChannelSelect
                    label={tx('القناة المستهدفة', '目标频道')}
                    value={channelId}
                    onChange={setChannelId}
                    channels={channels}
                  />
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('نوع التنبيه (Mention)', '提及方式 (Mention)')}
                    </span>
                    <select
                      value={mentionType}
                      onChange={(e) => setMentionType(e.target.value as 'none' | 'everyone' | 'here')}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    >
                      <option value="none">{tx('بدون منشن', '不提及任何人')}</option>
                      <option value="here">{tx('@here (المتصلون الآن)', '@here（当前在线成员）')}</option>
                      <option value="everyone">{tx('@everyone (جميع الأعضاء)', '@everyone（所有成员）')}</option>
                    </select>
                  </label>
                </div>

                {tab === 'scheduled' ? (
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('موعد الإرسال المجدول', '定时发送时间')}
                    </span>
                    <input
                      type="datetime-local"
                      required
                      value={scheduledDatetime}
                      onChange={(e) => setScheduledDatetime(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                    />
                  </label>
                ) : null}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <LuxuryToggle
                    checked={useEmbed}
                    onChange={setUseEmbed}
                    label={tx('إرسال داخل بطاقة Embed احترافية', '使用高级 Embed 卡片发送')}
                  />
                  {useEmbed ? (
                    <label className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-semibold text-[#382B10]">{tx('لون البطاقة:', '卡片颜色：')}</span>
                      <input
                        type="color"
                        value={embedColor}
                        onChange={(e) => setEmbedColor(e.target.value)}
                        className="h-9 w-12 rounded-lg border border-[#D4AF37] bg-white p-0.5 cursor-pointer"
                      />
                    </label>
                  ) : null}
                </div>

                {useEmbed ? (
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('عنوان الإعلان (اختياري)', '公告标题（可选）')}
                    </span>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={tx('مثال: تحديث جديد في السيرفر', '例如：服务器新版本更新公告')}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    />
                  </label>
                ) : null}

                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('محتوى الرسالة أو الإعلان', '公告正文内容')}
                  </span>
                  <textarea
                    rows={5}
                    required
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={tx('اكتب نص الإعلان الذي سيرسله البوت إلى القناة...', '输入机器人将发送到频道的公告内容...')}
                    className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                  />
                </label>

                <GoldButton type="submit" loading={sending} className="w-full sm:w-auto">
                  {tab === 'scheduled' ? <CalendarClock className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                  <span>{tab === 'scheduled' ? tx('جدولة الإعلان الآن', '立即创建定时公告') : tx('إرسال الإعلان الآن', '立即发送公告')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>

            {/* Live Preview */}
            <LuxuryCard className="lg:col-span-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#110D04]">{tx('معاينة الإعلان', '公告预览')}</h2>
              <div className="rounded-xl bg-[#FFFBF0] border border-[#E5D7B7] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#9E7006]">
                  <span>SABROBOT</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#382B10] font-normal">
                    {channelId ? `#${channels.find((c) => c.id === channelId)?.name || ''}` : tx('اختر قناة', '请选择频道')}
                  </span>
                </div>

                {mentionType !== 'none' ? (
                  <div className="text-xs font-mono font-bold text-[#9E7006]">
                    {mentionType === 'everyone' ? '@everyone' : '@here'}
                  </div>
                ) : null}

                {useEmbed ? (
                  <div
                    className="rounded-xl bg-white border border-[#DEC98A] p-4 space-y-2"
                    style={{ borderTopWidth: '3px', borderTopColor: embedColor }}
                  >
                    {title.trim() ? (
                      <div className="font-display text-sm font-bold text-[#110D04]">{title}</div>
                    ) : null}
                    <p className="text-sm text-[#382B10] whitespace-pre-wrap leading-relaxed">
                      {content.trim() || tx('سيظهر نص الإعلان هنا أثناء الكتابة...', '输入内容时将在此处实时预览公告...')}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-[#110D04] whitespace-pre-wrap leading-relaxed">
                    {content.trim() || tx('سيظهر نص الرسالة هنا أثناء الكتابة...', '输入内容时将在此处实时预览消息...')}
                  </p>
                )}
              </div>
            </LuxuryCard>
          </div>

          {tab === 'scheduled' ? (
            <LuxuryCard className="space-y-4">
              <h2 className="font-display text-lg font-bold text-[#110D04]">{tx('الإعلانات المجدولة', '定时公告队列')}</h2>
              {scheduled.length === 0 ? (
                <EmptyState
                  title={tx('لا توجد إعلانات مجدولة', '暂无定时公告')}
                  description={tx('جدول أي إعلان ليتم إرساله تلقائياً في الموعد المحدد.', '安排定时公告后，系统将在指定时间自动发送。')}
                />
              ) : (
                <div className="divide-y divide-[#EED891]">
                  {scheduled.map((s) => (
                    <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#110D04]">
                          #{s.channel_name} {s.title ? `— ${s.title}` : ''}
                        </div>
                        <div className="text-xs text-[#382B10] truncate">{s.content}</div>
                        <div className="text-[11px] font-mono text-[#382B10] mt-0.5 tabular-nums">
                          {tx('الموعد:', '预定时间：')} {formatDate(s.scheduled_at)} · {tx('الحالة:', '状态：')}{' '}
                          {s.status === 'sent'
                            ? tx('تم الإرسال', '已发送')
                            : s.status === 'failed'
                              ? tx('فشل', '失败')
                              : tx('مجدول', '待发送')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteScheduled(s.id)}
                        className="p-2 text-[#9F1239] hover:bg-[#FFF5F7] rounded-lg cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </LuxuryCard>
          ) : (
            <LuxuryCard className="space-y-4">
              <h2 className="font-display text-lg font-bold text-[#110D04]">{tx('سجل الإعلانات المرسلة', '已发送公告记录')}</h2>
              {history.length === 0 ? (
                <EmptyState
                  title={tx('لم يتم إرسال أي إعلانات بعد', '尚未发送任何公告')}
                  description={tx(
                    'عند إرسال أول إعلان من هذه الصفحة سيُحفظ هنا مع معرف الرسالة في Discord وحالة التسليم.',
                    '从此页面发送的第一条公告将与 Discord 消息 ID 及送达状态一起保存于此。',
                  )}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-start border-collapse">
                    <thead>
                      <tr className="border-b border-[#D4AF37] text-xs font-semibold text-[#382B10]">
                        <th className="py-3 px-3">{tx('القناة', '频道')}</th>
                        <th className="py-3 px-3">{tx('العنوان / المحتوى', '标题 / 内容')}</th>
                        <th className="py-3 px-3">{tx('الحالة', '状态')}</th>
                        <th className="py-3 px-3">{tx('المرسل', '发送者')}</th>
                        <th className="py-3 px-3 text-end">{tx('التاريخ', '日期')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EED891]">
                      {history.map((item) => (
                        <tr key={item.id} className="hover:bg-[#FFFFFF]">
                          <td className="py-3 px-3 font-semibold text-[#9E7006] whitespace-nowrap">
                            #{item.channel_name}
                          </td>
                          <td className="py-3 px-3 text-[#110D04] max-w-sm truncate">
                            {item.title ? `${item.title} — ` : ''}
                            {item.content}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`text-xs font-bold ${
                                item.status === 'sent' ? 'text-[#8F6300]' : 'text-[#9F1239]'
                              }`}
                            >
                              {item.status === 'sent' ? tx('تم الإرسال', '已发送') : tx('فشل', '失败')}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-xs text-[#382B10] whitespace-nowrap">
                            {item.sent_by_username}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-[#382B10] tabular-nums whitespace-nowrap text-end">
                            {formatDate(item.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </LuxuryCard>
          )}
        </div>
      )}
    </div>
  );
}
