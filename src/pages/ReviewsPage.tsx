import { useEffect, useState } from 'react';
import { Save, Send, Star } from 'lucide-react';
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
import type { DiscordChannelItem, ManageableGuild, ReviewConfigData, ReviewItem } from '../types.ts';

export function ReviewsPage({ guild }: { guild: ManageableGuild }) {
  const { tx, lang } = useI18n();
  const [config, setConfig] = useState<ReviewConfigData | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [averageRating, setAverageRating] = useState(0);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [rating, setRating] = useState(5);
  const [targetLabel, setTargetLabel] = useState(lang === 'zh' ? '商店与服务器服务' : 'خدمة المتجر والسيرفر');
  const [comment, setComment] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [rev, res] = await Promise.all([
        apiFetch<{ config: ReviewConfigData; reviews: ReviewItem[]; averageRating: number }>(
          `/api/guilds/${guild.id}/reviews`,
        ),
        apiFetch<{ channels: DiscordChannelItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({ channels: [] })),
      ]);
      setConfig(rev.config);
      setReviews(rev.reviews);
      setAverageRating(rev.averageRating);
      setChannels(res.channels);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل التقييمات.', '无法加载评价列表。') });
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
      const updated = await apiFetch<ReviewConfigData>(`/api/guilds/${guild.id}/reviews/config`, {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(updated);
      setFeedback({ type: 'success', message: tx('تم حفظ إعدادات قناة التقييمات.', '评价频道设置已保存。') });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ الإعدادات.', '无法保存设置。') });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;
    try {
      await apiFetch(`/api/guilds/${guild.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment: comment.trim(), targetLabel: targetLabel.trim() }),
      });
      setComment('');
      setFeedback({
        type: 'success',
        message: tx('تم تسجيل التقييم ونشره في قناة التقييمات (إذا كانت مفعلة).', '评价已保存并发布至评价频道（若已启用）。'),
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ التقييم.', '无法保存评价。') });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام التقييمات', '评价与评分系统')}
        description={tx(
          'توثيق آراء وتقييمات الأعضاء والعملاء بالنجوم (عبر أمر !rate أو اللوحة) ونشرها تلقائياً في قناة التقييمات.',
          '通过 !rate 指令或控制台收集成员与客户的星级评价，并自动发布到评价频道。',
        )}
        action={
          <div className="px-4 py-2 rounded-xl bg-[#FFFFFF] border border-[#E4CE94] text-sm font-bold text-[#9E7006] tabular-nums">
            {tx('المتوسط العام:', '综合平均分：')} {averageRating} / 5 ★
          </div>
        }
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
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إعدادات نشر التقييمات', '评价发布设置')}</h2>
                <LuxuryToggle
                  checked={Boolean(config.enabled)}
                  onChange={(v) => setConfig({ ...config, enabled: v ? 1 : 0 })}
                  label={tx('نشر التقييمات تلقائياً في Discord (!rate)', '自动将评价发布到 Discord (!rate)')}
                />
                <ChannelSelect
                  label={tx('قناة التقييمات', '评价频道')}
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
              <form onSubmit={handleSubmitReview} className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إضافة تقييم', '添加评价')}</h2>
                <div>
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('التقييم بالنجوم', '星级评分')}</span>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRating(n)}
                        className="p-1.5 cursor-pointer"
                      >
                        <Star
                          className={`w-6 h-6 ${n <= rating ? 'fill-[#D4AF37] text-[#D4AF37]' : 'text-[#D4AF37]'}`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('الخدمة أو القسم', '服务或板块')}</span>
                  <input
                    type="text"
                    value={targetLabel}
                    onChange={(e) => setTargetLabel(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('نص التقييم', '评价内容')}</span>
                  <textarea
                    rows={3}
                    required
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                  />
                </label>
                <GoldButton type="submit" className="w-full">
                  <Send className="w-4 h-4" />
                  <span>{tx('إرسال التقييم', '提交评价')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>
          </div>

          <LuxuryCard className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">
              {tx('سجل التقييمات', '评价记录')} ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <EmptyState
                title={tx('لا توجد تقييمات مسجلة', '暂无评价记录')}
                description={tx('استخدم !rate 5 <تعليقك> في Discord أو أضف تقييماً هنا.', '在 Discord 中使用 !rate 5 <评语> 或直接在此添加评价。')}
              />
            ) : (
              <div className="space-y-3">
                {reviews.map((r) => (
                  <div key={r.id} className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-sm text-[#110D04]">
                        {r.author_name} <span className="text-xs font-normal text-[#382B10]">· {r.target_label}</span>
                      </div>
                      <div className="text-sm text-[#D4AF37]">{'★'.repeat(r.rating)}</div>
                    </div>
                    <p className="text-sm text-[#382B10] leading-relaxed">{r.comment}</p>
                    <div className="text-[11px] font-mono text-[#382B10] tabular-nums">{formatArabicDate(r.created_at)}</div>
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
