import { useEffect, useState } from 'react';
import { Check, Lightbulb, Save, Send, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { apiFetch, formatArabicDate } from '../lib/api.ts';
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
import type { DiscordChannelItem, ManageableGuild, SuggestionConfigData, SuggestionItem } from '../types.ts';

export function SuggestionsPage({ guild }: { guild: ManageableGuild }) {
  const { tx } = useI18n();
  const [config, setConfig] = useState<SuggestionConfigData | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sug, res] = await Promise.all([
        apiFetch<{ config: SuggestionConfigData; suggestions: SuggestionItem[] }>(`/api/guilds/${guild.id}/suggestions`),
        apiFetch<{ channels: DiscordChannelItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({ channels: [] })),
      ]);
      setConfig(sug.config);
      setSuggestions(sug.suggestions);
      setChannels(res.channels);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل الاقتراحات.', '无法加载建议列表。') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [guild.id]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    try {
      const updated = await apiFetch<SuggestionConfigData>(`/api/guilds/${guild.id}/suggestions/config`, {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(updated);
      setFeedback({ type: 'success', message: tx('تم حفظ إعدادات الاقتراحات بنجاح.', '建议系统设置已保存。') });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ الإعدادات.', '无法保存设置。') });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    try {
      await apiFetch(`/api/guilds/${guild.id}/suggestions`, {
        method: 'POST',
        body: JSON.stringify({ content: newContent.trim(), channelId: config?.channel_id }),
      });
      setNewContent('');
      setFeedback({ type: 'success', message: tx('تم نشر الاقتراح بأزرار التصويت في Discord.', '建议已附带投票按钮发布到 Discord。') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر نشر الاقتراح.', '无法发布建议。') });
    }
  };

  const handleReview = async (id: number, status: 'approved' | 'rejected') => {
    await apiFetch(`/api/guilds/${guild.id}/suggestions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام الاقتراحات والتصويت', '建议与投票系统')}
        description={tx(
          'جمع اقتراحات الأعضاء (عبر أمر !suggest أو اللوحة) مع أزرار تصويت تفاعلية في Discord ومراجعتها إدارياً.',
          '收集成员建议（通过 !suggest 指令或控制台），在 Discord 中附带交互式投票按钮并支持管理员审核。',
        )}
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading || !config ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <LuxuryCard>
              <form onSubmit={handleSaveConfig} className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إعدادات قناة الاقتراحات', '建议频道设置')}</h2>
                <LuxuryToggle
                  checked={Boolean(config.enabled)}
                  onChange={(v) => setConfig({ ...config, enabled: v ? 1 : 0 })}
                  label={tx('تفعيل نظام الاقتراحات (!suggest)', '启用建议系统 (!suggest)')}
                />
                <ChannelSelect
                  label={tx('قناة نشر الاقتراحات', '建议发布频道')}
                  value={config.channel_id}
                  onChange={(v) => setConfig({ ...config, channel_id: v })}
                  channels={channels}
                />
                <GoldButton type="submit" loading={saving} className="w-full">
                  <Save className="w-4 h-4" />
                  <span>{tx('حفظ الإعدادات', '保存设置')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>

            <LuxuryCard>
              <form onSubmit={handleSubmitSuggestion} className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('نشر اقتراح للتصويت', '发布新建议进行投票')}</h2>
                <textarea
                  rows={3}
                  required
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder={tx('اكتب الاقتراح لنشره مع أزرار موافق / معارض...', '输入建议内容，发布时将附带赞成/反对投票按钮...')}
                  className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                />
                <GoldButton type="submit" className="w-full">
                  <Send className="w-4 h-4" />
                  <span>{tx('نشر الاقتراح الآن', '立即发布建议')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>
          </div>

          <LuxuryCard className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">
              {tx('قائمة الاقتراحات', '建议列表')} ({suggestions.length})
            </h2>
            {suggestions.length === 0 ? (
              <EmptyState
                title={tx('لا توجد اقتراحات بعد', '暂无建议')}
                description={tx('يمكن للأعضاء إرسال !suggest أو نشر اقتراح من اللوحة.', '成员可使用 !suggest 指令或通过控制台发布建议。')}
              />
            ) : (
              <div className="space-y-3">
                {suggestions.map((s) => (
                  <div key={s.id} className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#9E7006]">
                        <Lightbulb className="w-4 h-4" />
                        <span>{tx(`اقتراح #${s.id}`, `建议 #${s.id}`)} · {s.author_name}</span>
                      </div>
                      <span className="text-xs font-mono text-[#382B10] tabular-nums">{formatArabicDate(s.created_at)}</span>
                    </div>
                    <p className="text-sm text-[#110D04] leading-relaxed">{s.content}</p>
                    <div className="flex items-center justify-between pt-2 border-t border-[#EED891]">
                      <div className="flex items-center gap-4 text-xs font-bold tabular-nums">
                        <span className="inline-flex items-center gap-1 text-[#8F6300]">
                          <ThumbsUp className="w-3.5 h-3.5" /> {s.upvotes}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#9F1239]">
                          <ThumbsDown className="w-3.5 h-3.5" /> {s.downvotes}
                        </span>
                        <span className="text-[#382B10]">
                          {tx('الحالة:', '状态：')}{' '}
                          {s.status === 'approved'
                            ? tx('مقبول', '已采纳')
                            : s.status === 'rejected'
                              ? tx('مرفوض', '已拒绝')
                              : tx('قيد التصويت', '投票中')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleReview(s.id, 'approved')}
                          className="p-1.5 rounded-lg text-[#8F6300] hover:bg-[#FFFFFF] cursor-pointer"
                          title={tx('قبول الاقتراح', '采纳建议')}
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReview(s.id, 'rejected')}
                          className="p-1.5 rounded-lg text-[#9F1239] hover:bg-[#FFF5F7] cursor-pointer"
                          title={tx('رفض الاقتراح', '拒绝建议')}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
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
