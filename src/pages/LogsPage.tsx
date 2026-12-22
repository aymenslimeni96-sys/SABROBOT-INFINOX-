import { useEffect, useState } from 'react';
import { RefreshCw, Save, Search } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  ChannelSelect,
  EmptyState,
  GoldButton,
  LuxuryCard,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type { AuditLogItem, DiscordChannelItem, LogConfigData, ManageableGuild } from '../types.ts';

const CATEGORY_LABELS: Record<string, { ar: string; zh: string }> = {
  all: { ar: 'الكل', zh: '全部' },
  protection: { ar: 'الحماية', zh: '安全防护' },
  tickets: { ar: 'التذاكر', zh: '工单系统' },
  roles: { ar: 'الرتب', zh: '身份组' },
  members: { ar: 'الأعضاء', zh: '成员动态' },
  messages: { ar: 'الرسائل', zh: '消息记录' },
  announcements: { ar: 'الإعلانات', zh: '公告发送' },
  settings: { ar: 'الإعدادات', zh: '系统设置' },
  owner_secret: { ar: 'OWNER SECRET ZONE', zh: 'OWNER SECRET ZONE' },
};

export function LogsPage({ guild }: { guild: ManageableGuild }) {
  const { tx, lang, formatDate } = useI18n();
  const [tab, setTab] = useState<'events' | 'channels'>('events');
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [logConfig, setLogConfig] = useState<LogConfigData | null>(null);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadLogs = async (cat = category, q = search) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ category: cat, search: q });
      const [logsRes, cfg, res] = await Promise.all([
        apiFetch<{ logs: AuditLogItem[] }>(`/api/guilds/${guild.id}/logs?${params.toString()}`),
        apiFetch<LogConfigData>(`/api/guilds/${guild.id}/logs/config`),
        apiFetch<{ channels: DiscordChannelItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({
          channels: [],
        })),
      ]);
      setLogs(logsRes.logs);
      setLogConfig(cfg);
      setChannels(res.channels);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل السجلات.', '无法加载日志。'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs(category, search);
  }, [guild.id, category]);

  const handleSaveChannels = async () => {
    if (!logConfig) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<LogConfigData>(`/api/guilds/${guild.id}/logs/config`, {
        method: 'PUT',
        body: JSON.stringify(logConfig),
      });
      setLogConfig(updated);
      setFeedback({ type: 'success', message: tx('تم حفظ قنوات السجلات بنجاح.', '日志频道配置已保存。') });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('فشل الحفظ.', '保存失败。') });
    } finally {
      setSaving(false);
    }
  };

  const getCategoryLabel = (key: string) => {
    const entry = CATEGORY_LABELS[key];
    if (!entry) return key;
    return lang === 'zh' ? entry.zh : entry.ar;
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('السجلات', '日志记录')}
        description={tx(
          'تتبع كافة الأحداث والتغييرات في السيرفر وربط قنوات Discord المخصصة لكل نوع من السجلات.',
          '追踪服务器内所有事件与配置变更，并为各类日志绑定专属 Discord 频道。',
        )}
        action={
          <div className="flex items-center gap-1 p-1 bg-[#F5F0E4] rounded-xl">
            <button
              type="button"
              onClick={() => setTab('events')}
              className={`min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'events' ? 'bg-white text-[#8F6300] shadow-xs' : 'text-[#382B10]'
              }`}
            >
              {tx('سجل الأحداث', '事件日志')}
            </button>
            <button
              type="button"
              onClick={() => setTab('channels')}
              className={`min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'channels' ? 'bg-white text-[#8F6300] shadow-xs' : 'text-[#382B10]'
              }`}
            >
              {tx('قنوات السجلات', '日志频道')}
            </button>
          </div>
        }
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {tab === 'events' ? (
        <LuxuryCard className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.keys(CATEGORY_LABELS).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategory(key)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    category === key
                      ? 'bg-[#FFFFFF] text-[#8F6300] border border-[#DEC98A]'
                      : 'bg-[#FFFFFF] text-[#382B10] border border-[#EED891] hover:text-[#110D04]'
                  }`}
                >
                  {getCategoryLabel(key)}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadLogs(category, search);
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-[#7A5D1E] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tx('بحث في السجلات...', '搜索日志记录...')}
                  className="w-full min-h-[40px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] ps-9 pe-3 py-1.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                />
              </div>
              <GoldButton type="submit" variant="secondary" className="px-3.5 min-h-[40px] py-1.5">
                <RefreshCw className="w-4 h-4 text-[#9E7006]" />
              </GoldButton>
            </form>
          </div>

          {loading ? (
            <SkeletonRows rows={5} />
          ) : logs.length === 0 ? (
            <EmptyState
              title={tx('لا توجد سجلات مطابقة', '暂无匹配日志')}
              description={tx(
                'تُسجل هنا كل عمليات الحماية، التذاكر، الرتب، الإعلانات، وتعديلات لوحة التحكم.',
                '此处将记录所有安全防护、工单、身份组、公告以及控制面板修改操作。',
              )}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-start border-collapse">
                <thead>
                  <tr className="border-b border-[#D4AF37] text-xs font-semibold text-[#382B10]">
                    <th className="py-3 px-3">{tx('التصنيف', '分类')}</th>
                    <th className="py-3 px-3">{tx('الحدث', '事件')}</th>
                    <th className="py-3 px-3">{tx('المنفذ', '执行者')}</th>
                    <th className="py-3 px-3">{tx('التفاصيل', '详情')}</th>
                    <th className="py-3 px-3 text-end">{tx('الوقت', '时间')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EED891]">
                  {logs.map((item) => (
                    <tr key={item.id} className="hover:bg-[#FFFFFF]">
                      <td className="py-3 px-3 text-xs font-semibold text-[#9E7006] whitespace-nowrap">
                        {getCategoryLabel(item.category)}
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#110D04] whitespace-nowrap">
                        {item.action}
                      </td>
                      <td className="py-3 px-3 text-[#382B10] whitespace-nowrap">
                        {item.actor_name || tx('النظام', '系统')}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#382B10] max-w-xs truncate">
                        {item.details || '—'}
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
      ) : logConfig ? (
        <LuxuryCard className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EED891] pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#110D04]">
                {tx('توجيه السجلات إلى قنوات Discord', '将日志推送至 Discord 频道')}
              </h2>
              <p className="text-xs text-[#382B10] mt-0.5">
                {tx(
                  'اختر القناة التي سيرسل إليها البوت تنبيهات كل حدث فور وقوعه.',
                  '为每种事件选择接收通知的 Discord 频道，事件发生时立即推送。',
                )}
              </p>
            </div>
            <GoldButton onClick={handleSaveChannels} loading={saving}>
              <Save className="w-4 h-4" />
              <span>{tx('حفظ قنوات السجلات', '保存日志频道')}</span>
            </GoldButton>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ChannelSelect
              label={tx('سجل حذف الرسائل', '消息删除日志')}
              value={logConfig.message_delete_channel_id}
              onChange={(val) => setLogConfig({ ...logConfig, message_delete_channel_id: val })}
              channels={channels}
            />
            <ChannelSelect
              label={tx('سجل تعديل الرسائل', '消息编辑日志')}
              value={logConfig.message_edit_channel_id}
              onChange={(val) => setLogConfig({ ...logConfig, message_edit_channel_id: val })}
              channels={channels}
            />
            <ChannelSelect
              label={tx('سجل دخول وخروج الأعضاء', '成员加入与离开日志')}
              value={logConfig.member_join_leave_channel_id}
              onChange={(val) => setLogConfig({ ...logConfig, member_join_leave_channel_id: val })}
              channels={channels}
            />
            <ChannelSelect
              label={tx('سجل تعديلات الرتب', '身份组变更日志')}
              value={logConfig.role_update_channel_id}
              onChange={(val) => setLogConfig({ ...logConfig, role_update_channel_id: val })}
              channels={channels}
            />
            <ChannelSelect
              label={tx('سجل القنوات', '频道变更日志')}
              value={logConfig.channel_update_channel_id}
              onChange={(val) => setLogConfig({ ...logConfig, channel_update_channel_id: val })}
              channels={channels}
            />
            <ChannelSelect
              label={tx('سجل الإشراف والحماية', '管理与安全防护日志')}
              value={logConfig.moderation_channel_id}
              onChange={(val) => setLogConfig({ ...logConfig, moderation_channel_id: val })}
              channels={channels}
            />
            <ChannelSelect
              label={tx('سجل القنوات الصوتية', '语音频道活动日志')}
              value={logConfig.voice_activity_channel_id}
              onChange={(val) => setLogConfig({ ...logConfig, voice_activity_channel_id: val })}
              channels={channels}
            />
          </div>
        </LuxuryCard>
      ) : (
        <SkeletonRows rows={4} />
      )}
    </div>
  );
}
