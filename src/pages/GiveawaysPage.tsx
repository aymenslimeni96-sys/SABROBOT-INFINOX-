import { useEffect, useState } from 'react';
import { Gift, Trophy } from 'lucide-react';
import { apiFetch, formatArabicDate } from '../lib/api.ts';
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
import type { DiscordChannelItem, GiveawayItem, ManageableGuild } from '../types.ts';

export function GiveawaysPage({ guild }: { guild: ManageableGuild }) {
  const { tx } = useI18n();
  const [giveaways, setGiveaways] = useState<GiveawayItem[]>([]);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [channelId, setChannelId] = useState('');
  const [prize, setPrize] = useState('');
  const [description, setDescription] = useState('');
  const [winnersCount, setWinnersCount] = useState('1');
  const [durationMinutes, setDurationMinutes] = useState('60');

  const loadData = async () => {
    setLoading(true);
    try {
      const [gw, res] = await Promise.all([
        apiFetch<{ giveaways: GiveawayItem[] }>(`/api/guilds/${guild.id}/giveaways`),
        apiFetch<{ channels: DiscordChannelItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({ channels: [] })),
      ]);
      setGiveaways(gw.giveaways);
      setChannels(res.channels);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل السحوبات.', '无法加载抽奖列表。') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [guild.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channelId || !prize.trim()) {
      setFeedback({ type: 'error', message: tx('يرجى تحديد القناة واسم الجائزة.', '请选择频道并输入奖品名称。') });
      return;
    }
    setCreating(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/giveaways`, {
        method: 'POST',
        body: JSON.stringify({
          channelId,
          prize: prize.trim(),
          description: description.trim(),
          winnersCount: Number(winnersCount || 1),
          durationMinutes: Number(durationMinutes || 60),
        }),
      });
      setPrize('');
      setDescription('');
      setFeedback({ type: 'success', message: tx('تم نشر السحب التفاعلي في Discord بنجاح!', '互动抽奖已成功发布到 Discord！') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إنشاء السحب.', '无法创建抽奖。') });
    } finally {
      setCreating(false);
    }
  };

  const handleDrawNow = async (id: number) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/giveaways/${id}/end`, { method: 'POST' });
      setFeedback({ type: 'success', message: tx('تم سحب الفائزين وإعلانهم في قناة السحب!', '已抽取获奖者并在抽奖频道公布！') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إنهاء السحب.', '无法结束抽奖。') });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام السحوبات والهدايا', '抽奖与福利系统')}
        description={tx(
          'إنشاء سحوبات هدايا بأزرار اشتراك حقيقية في Discord وسحب الفائزين تلقائياً أو يدوياً.',
          '在 Discord 中创建带真实参与按钮的抽奖活动，支持自动或手动开奖。',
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
              <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إطلاق سحب جديد', '发起新抽奖')}</h2>
              <ChannelSelect label={tx('قناة السحب', '抽奖频道')} value={channelId} onChange={setChannelId} channels={channels} />
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('الجائزة', '奖品名称')}</span>
                <input
                  type="text"
                  required
                  value={prize}
                  onChange={(e) => setPrize(e.target.value)}
                  placeholder={tx('مثال: اشتراك Discord Nitro شهري', '示例：Discord Nitro 月度会员')}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('عدد الفائزين', '获奖人数')}</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={winnersCount}
                    onChange={(e) => setWinnersCount(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('المدة (بالدقائق)', '持续时间（分钟）')}</span>
                  <input
                    type="number"
                    min={1}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('تفاصيل وشروط السحب', '抽奖详情与参与条件')}</span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                />
              </label>
              <GoldButton type="submit" loading={creating} className="w-full">
                <Gift className="w-4 h-4" />
                <span>{tx('نشر السحب في Discord', '在 Discord 发布抽奖')}</span>
              </GoldButton>
            </form>
          </LuxuryCard>

          <LuxuryCard className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">{tx('السحوبات النشطة والمنتهية', '进行中与已结束的抽奖')}</h2>
            {giveaways.length === 0 ? (
              <EmptyState
                title={tx('لا توجد سحوبات بعد', '暂无抽奖活动')}
                description={tx('أنشئ أول سحب من النموذج المجاور.', '使用左侧表单创建第一个抽奖活动。')}
              />
            ) : (
              <div className="space-y-3">
                {giveaways.map((gw) => {
                  const winners = (() => {
                    try {
                      return JSON.parse(gw.winner_ids_json) as string[];
                    } catch {
                      return [];
                    }
                  })();
                  return (
                    <div
                      key={gw.id}
                      className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="font-display text-sm font-bold text-[#110D04] flex items-center gap-2">
                          <Trophy className="w-4 h-4 text-[#9E7006]" />
                          <span>{gw.prize}</span>
                        </div>
                        <div className="text-xs text-[#382B10] tabular-nums">
                          {tx('المشاركون:', '参与人数：')} {gw.entries_count ?? 0} · {tx('الفائزون:', '获奖名额：')} {gw.winners_count} ·{' '}
                          {tx('ينتهي:', '结束时间：')} {formatArabicDate(gw.ends_at)}
                        </div>
                        {gw.status === 'ended' ? (
                          <div className="text-xs font-semibold text-[#8F6300]">
                            {tx('الفائزون:', '获奖者：')}{' '}
                            {winners.length > 0 ? winners.map((w) => `@${w}`).join(' ، ') : tx('لا يوجد مشاركون', '无参与者')}
                          </div>
                        ) : null}
                      </div>
                      {gw.status === 'active' ? (
                        <GoldButton variant="secondary" onClick={() => void handleDrawNow(gw.id)}>
                          {tx('سحب وإنهاء الآن', '立即开奖并结束')}
                        </GoldButton>
                      ) : (
                        <span className="text-xs font-bold text-[#382B10]">{tx('منتهي', '已结束')}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </LuxuryCard>
        </div>
      )}
    </div>
  );
}
