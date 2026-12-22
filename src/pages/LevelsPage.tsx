import { useEffect, useState } from 'react';
import { Award, Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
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
  EconomyConfigData,
  LevelRoleRewardItem,
  ManageableGuild,
  MemberWalletItem,
} from '../types.ts';

export function LevelsPage({ guild }: { guild: ManageableGuild }) {
  const { tx } = useI18n();
  const [config, setConfig] = useState<EconomyConfigData | null>(null);
  const [leaderboard, setLeaderboard] = useState<MemberWalletItem[]>([]);
  const [rewards, setRewards] = useState<LevelRoleRewardItem[]>([]);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [rewardLevel, setRewardLevel] = useState('5');
  const [rewardRoleId, setRewardRoleId] = useState('');

  const [adjustUserId, setAdjustUserId] = useState('');
  const [adjustUsername, setAdjustUsername] = useState('');
  const [adjustXp, setAdjustXp] = useState('100');

  const loadData = async () => {
    setLoading(true);
    try {
      const [eco, res] = await Promise.all([
        apiFetch<{
          config: EconomyConfigData;
          leaderboard: MemberWalletItem[];
          levelRewards: LevelRoleRewardItem[];
        }>(`/api/guilds/${guild.id}/economy?sort=xp`),
        apiFetch<{ channels: DiscordChannelItem[]; roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({
          channels: [],
          roles: [],
        })),
      ]);
      setConfig(eco.config);
      setLeaderboard(eco.leaderboard);
      setRewards(eco.levelRewards);
      setChannels(res.channels);
      setRoles(res.roles);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل نظام المستويات.', '无法加载等级系统。') });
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
      const updated = await apiFetch<EconomyConfigData>(`/api/guilds/${guild.id}/economy/config`, {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(updated);
      setFeedback({ type: 'success', message: tx('تم حفظ إعدادات المستويات والخبرة XP بنجاح.', '等级与经验 (XP) 设置已保存。') });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ الإعدادات.', '无法保存设置。') });
    } finally {
      setSaving(false);
    }
  };

  const handleAddReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rewardRoleId || !rewardLevel) return;
    const roleName = roles.find((r) => r.id === rewardRoleId)?.name || rewardRoleId;
    try {
      await apiFetch(`/api/guilds/${guild.id}/economy/level-rewards`, {
        method: 'POST',
        body: JSON.stringify({ level: Number(rewardLevel), roleId: rewardRoleId, roleName }),
      });
      setRewardRoleId('');
      setFeedback({ type: 'success', message: tx('تم ربط مكافأة الرتبة بالمستوى المحدد.', '已将身份组奖励绑定到指定等级。') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إضافة المكافأة.', '无法添加等级奖励。') });
    }
  };

  const handleDeleteReward = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/economy/level-rewards/${id}`, { method: 'DELETE' });
    await loadData();
  };

  const handleAdjustXp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustUserId.trim()) return;
    try {
      await apiFetch(`/api/guilds/${guild.id}/economy/wallet/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          userId: adjustUserId.trim(),
          username: adjustUsername.trim() || adjustUserId.trim(),
          deltaXp: Number(adjustXp || 0),
          deltaBalance: 0,
        }),
      });
      setAdjustUserId('');
      setAdjustUsername('');
      setFeedback({ type: 'success', message: tx('تم تعديل نقاط الخبرة للعضو بنجاح.', '已成功调整成员经验值。') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تعديل الخبرة.', '无法调整经验值。') });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام المستويات والخبرة XP', '等级与经验 (XP) 系统')}
        description={tx(
          'احتساب الخبرة التلقائي في الرسائل، إعلانات الترقية، رتب المكافآت عند الوصول لمستويات محددة، وقائمة المتصدرين.',
          '自动统计消息经验值、升级播报、达到指定等级自动发放身份组奖励及排行榜。',
        )}
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading || !config ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <LuxuryCard className="lg:col-span-6">
              <form onSubmit={handleSaveConfig} className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إعدادات الخبرة والترقية', '经验与升级设置')}</h2>
                <LuxuryToggle
                  checked={Boolean(config.xp_enabled)}
                  onChange={(v) => setConfig({ ...config, xp_enabled: v ? 1 : 0 })}
                  label={tx('تفعيل احتساب XP في السيرفر', '启用服务器经验值统计')}
                  hint={tx('يكسب الأعضاء نقاط خبرة عند إرسال الرسائل ويدعمون أوامر !rank و !level.', '成员发送消息时可获得经验，并支持 !rank 和 !level 指令。')}
                />
                <div className="grid grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('XP لكل رسالة', '每条消息 XP')}</span>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={config.xp_per_message}
                      onChange={(e) => setConfig({ ...config, xp_per_message: Number(e.target.value) })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('مهلة الانتظار (ثانية)', '冷却时间（秒）')}</span>
                    <input
                      type="number"
                      min={5}
                      max={600}
                      value={config.xp_cooldown_seconds}
                      onChange={(e) => setConfig({ ...config, xp_cooldown_seconds: Number(e.target.value) })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                    />
                  </label>
                </div>

                <ChannelSelect
                  label={tx('قناة تهنئة الترقية (اختياري — اتركه فارغاً للإرسال في نفس القناة)', '升级播报频道（可选 — 留空则在当前频道发送）')}
                  value={config.levelup_channel_id}
                  onChange={(v) => setConfig({ ...config, levelup_channel_id: v })}
                  channels={channels}
                />

                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('رسالة الترقية (المتغيرات: {user} {level})', '升级祝贺消息（可用变量: {user} {level}）')}
                  </span>
                  <input
                    type="text"
                    value={config.levelup_message}
                    onChange={(e) => setConfig({ ...config, levelup_message: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                  />
                </label>

                <GoldButton type="submit" loading={saving}>
                  <Save className="w-4 h-4" />
                  <span>{tx('حفظ إعدادات المستويات', '保存等级设置')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>

            <LuxuryCard className="lg:col-span-6 space-y-4">
              <h2 className="font-display text-base font-bold text-[#110D04]">{tx('رتب مكافآت المستويات', '等级身份组奖励')}</h2>
              <form onSubmit={handleAddReward} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <label className="block sm:col-span-3">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('المستوى', '等级')}</span>
                  <input
                    type="number"
                    min={1}
                    value={rewardLevel}
                    onChange={(e) => setRewardLevel(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                  />
                </label>
                <div className="sm:col-span-6">
                  <RoleSelect label={tx('الرتبة الممنوحة', '奖励身份组')} value={rewardRoleId} onChange={setRewardRoleId} roles={roles} />
                </div>
                <div className="sm:col-span-3">
                  <GoldButton type="submit" className="w-full">
                    <Plus className="w-4 h-4" />
                    <span>{tx('إضافة', '添加')}</span>
                  </GoldButton>
                </div>
              </form>

              {rewards.length === 0 ? (
                <EmptyState
                  title={tx('لا توجد مكافآت مستويات', '暂无等级奖励')}
                  description={tx('اربط أي مستوى برتبة يمنحها البوت تلقائياً.', '将任意等级绑定身份组，达到后由机器人自动发放。')}
                />
              ) : (
                <div className="divide-y divide-[#EED891]">
                  {rewards.map((rw) => (
                    <div key={rw.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm">
                        <Award className="w-4 h-4 text-[#9E7006]" />
                        <span className="font-bold text-[#110D04]">{tx(`المستوى ${rw.level}`, `等级 ${rw.level}`)}</span>
                        <span className="text-[#382B10]">→ @{rw.role_name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteReward(rw.id)}
                        className="p-1.5 text-[#9F1239] hover:bg-[#FFF5F7] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </LuxuryCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <LuxuryCard className="lg:col-span-8 space-y-4">
              <h2 className="font-display text-base font-bold text-[#110D04]">{tx('لوحة المتصدرين (XP)', '经验值排行榜 (XP)')}</h2>
              {leaderboard.length === 0 ? (
                <EmptyState
                  title={tx('لا توجد نقاط خبرة مسجلة بعد', '暂无经验值记录')}
                  description={tx(
                    'بمجرد تفاعل الأعضاء في القنوات سيبدأ البوت بتسجيل مستوياتهم هنا.',
                    '成员在频道内发言互动后，系统将自动在此记录其等级。',
                  )}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-start border-collapse">
                    <thead>
                      <tr className="border-b border-[#D4AF37] text-xs font-semibold text-[#382B10]">
                        <th className="py-2.5 px-2">{tx('الترتيب', '排名')}</th>
                        <th className="py-2.5 px-2">{tx('العضو', '成员')}</th>
                        <th className="py-2.5 px-2">{tx('المستوى', '等级')}</th>
                        <th className="py-2.5 px-2">{tx('الخبرة XP', '经验 XP')}</th>
                        <th className="py-2.5 px-2">{tx('الرسائل', '消息数')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EED891]">
                      {leaderboard.map((m, idx) => (
                        <tr key={m.user_id}>
                          <td className="py-2.5 px-2 font-bold text-[#9E7006] tabular-nums">#{idx + 1}</td>
                          <td className="py-2.5 px-2 font-semibold text-[#110D04]">{m.username}</td>
                          <td className="py-2.5 px-2 font-bold tabular-nums">{m.level}</td>
                          <td className="py-2.5 px-2 font-mono tabular-nums text-[#9E7006]">{m.xp}</td>
                          <td className="py-2.5 px-2 tabular-nums text-[#382B10]">{m.messages_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </LuxuryCard>

            <LuxuryCard className="lg:col-span-4">
              <form onSubmit={handleAdjustXp} className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('تعديل XP عضو يدوياً', '手动调整成员 XP')}</h2>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('معرف العضو (User ID)', '成员 ID (User ID)')}</span>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={adjustUserId}
                    onChange={(e) => setAdjustUserId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('اسم العضو (اختياري)', '成员名称（可选）')}</span>
                  <input
                    type="text"
                    value={adjustUsername}
                    onChange={(e) => setAdjustUsername(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('مقدار التغيير (+ أو -)', '增减数值（+ 或 -）')}</span>
                  <input
                    type="number"
                    value={adjustXp}
                    onChange={(e) => setAdjustXp(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                  />
                </label>
                <GoldButton type="submit" className="w-full">
                  {tx('تطبيق التعديل', '应用调整')}
                </GoldButton>
              </form>
            </LuxuryCard>
          </div>
        </div>
      )}
    </div>
  );
}
