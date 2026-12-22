import { useEffect, useState } from 'react';
import { Coins, Plus, Save, ShoppingCart, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { LANG_META, useI18n } from '../lib/i18n.tsx';
import {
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
  DiscordRoleItem,
  EconomyConfigData,
  EconomyShopItemData,
  ManageableGuild,
  MemberWalletItem,
} from '../types.ts';

export function EconomyPage({ guild }: { guild: ManageableGuild }) {
  const { tx, lang } = useI18n();
  const [config, setConfig] = useState<EconomyConfigData | null>(null);
  const [leaderboard, setLeaderboard] = useState<MemberWalletItem[]>([]);
  const [shopItems, setShopItems] = useState<EconomyShopItemData[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPrice, setItemPrice] = useState('250');
  const [itemRoleId, setItemRoleId] = useState('');

  const [adjUserId, setAdjUserId] = useState('');
  const [adjUsername, setAdjUsername] = useState('');
  const [adjBalance, setAdjBalance] = useState('500');

  const loadData = async () => {
    setLoading(true);
    try {
      const [eco, res] = await Promise.all([
        apiFetch<{
          config: EconomyConfigData;
          leaderboard: MemberWalletItem[];
          shopItems: EconomyShopItemData[];
        }>(`/api/guilds/${guild.id}/economy?sort=balance`),
        apiFetch<{ roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({ roles: [] })),
      ]);
      setConfig(eco.config);
      setLeaderboard(eco.leaderboard);
      setShopItems(eco.shopItems);
      setRoles(res.roles);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل نظام الاقتصاد.', '无法加载经济系统。') });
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
      setFeedback({ type: 'success', message: tx('تم حفظ إعدادات العملة والاقتصاد بنجاح.', '货币与经济系统设置已保存。') });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ الإعدادات.', '无法保存设置。') });
    } finally {
      setSaving(false);
    }
  };

  const handleAddShopItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    try {
      await apiFetch(`/api/guilds/${guild.id}/economy/shop-items`, {
        method: 'POST',
        body: JSON.stringify({
          name: itemName.trim(),
          description: itemDesc.trim(),
          price: Number(itemPrice || 100),
          roleId: itemRoleId,
          stock: -1,
        }),
      });
      setItemName('');
      setItemDesc('');
      setItemRoleId('');
      setFeedback({
        type: 'success',
        message: tx('تمت إضافة العنصر للمتجر الداخلي (يُشترى عبر !buy).', '物品已添加到内部商店（可通过 !buy 购买）。'),
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إضافة العنصر.', '无法添加物品。') });
    }
  };

  const handleDeleteShopItem = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/economy/shop-items/${id}`, { method: 'DELETE' });
    await loadData();
  };

  const handleAdjustBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjUserId.trim()) return;
    try {
      await apiFetch(`/api/guilds/${guild.id}/economy/wallet/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          userId: adjUserId.trim(),
          username: adjUsername.trim() || adjUserId.trim(),
          deltaBalance: Number(adjBalance || 0),
          deltaXp: 0,
        }),
      });
      setAdjUserId('');
      setAdjUsername('');
      setFeedback({ type: 'success', message: tx('تم تعديل رصيد العضو بنجاح.', '已成功调整成员余额。') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تعديل الرصيد.', '无法调整余额。') });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام النقاط والعملات والمتجر الداخلي', '积分、虚拟货币与内部商店')}
        description={tx(
          'إدارة العملة الافتراضية للسيرفر والمكافأة اليومية (!daily) وعناصر المتجر الداخلي (!shop / !buy).',
          '管理服务器虚拟货币、每日签到奖励 (!daily) 以及内部商店物品 (!shop / !buy)。',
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
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إعدادات العملة الافتراضية', '虚拟货币设置')}</h2>
                <LuxuryToggle
                  checked={Boolean(config.currency_enabled)}
                  onChange={(v) => setConfig({ ...config, currency_enabled: v ? 1 : 0 })}
                  label={tx('تفعيل نظام الاقتصاد والنقاط', '启用经济与积分系统')}
                  hint={tx('يدعم أوامر !balance و !daily و !shop و !buy داخل Discord.', '支持在 Discord 中使用 !balance、!daily、!shop 和 !buy 指令。')}
                />
                <div className="grid grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('اسم العملة', '货币名称')}</span>
                    <input
                      type="text"
                      value={config.currency_name}
                      onChange={(e) => setConfig({ ...config, currency_name: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('الرمز', '货币符号')}</span>
                    <input
                      type="text"
                      value={config.currency_symbol}
                      onChange={(e) => setConfig({ ...config, currency_symbol: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('المكافأة اليومية (!daily)', '每日奖励 (!daily)')}</span>
                    <input
                      type="number"
                      min={1}
                      value={config.daily_reward}
                      onChange={(e) => setConfig({ ...config, daily_reward: Number(e.target.value) })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('نقاط لكل رسالة', '每条消息积分')}</span>
                    <input
                      type="number"
                      min={0}
                      value={config.points_per_message}
                      onChange={(e) => setConfig({ ...config, points_per_message: Number(e.target.value) })}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                    />
                  </label>
                </div>
                <GoldButton type="submit" loading={saving}>
                  <Save className="w-4 h-4" />
                  <span>{tx('حفظ إعدادات الاقتصاد', '保存经济设置')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>

            <LuxuryCard className="lg:col-span-6 space-y-4">
              <h2 className="font-display text-base font-bold text-[#110D04]">{tx('عناصر المتجر الداخلي (!shop / !buy)', '内部商店物品 (!shop / !buy)')}</h2>
              <form onSubmit={handleAddShopItem} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block sm:col-span-2">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1">{tx('اسم العنصر', '物品名称')}</span>
                    <input
                      type="text"
                      required
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder={tx('مثال: رتبة داعم ذهبي', '示例：黄金赞助者身份组')}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1">{tx('السعر', '价格')}</span>
                    <input
                      type="number"
                      min={1}
                      value={itemPrice}
                      onChange={(e) => setItemPrice(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <RoleSelect label={tx('رتبة تُمنح عند الشراء', '购买后授予的身份组')} value={itemRoleId} onChange={setItemRoleId} roles={roles} />
                  <GoldButton type="submit" className="w-full">
                    <Plus className="w-4 h-4" />
                    <span>{tx('إضافة للمتجر الداخلي', '添加到内部商店')}</span>
                  </GoldButton>
                </div>
              </form>

              {shopItems.length === 0 ? (
                <EmptyState
                  title={tx('المتجر الداخلي فارغ', '内部商店暂无物品')}
                  description={tx('أضف رتباً أو عناصر يشتريها الأعضاء بنقاطهم.', '添加可用积分兑换的身份组或商品。')}
                />
              ) : (
                <div className="divide-y divide-[#EED891]">
                  {shopItems.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#110D04] flex items-center gap-1.5">
                          <ShoppingCart className="w-3.5 h-3.5 text-[#9E7006]" />
                          <span>#{item.id} — {item.name}</span>
                        </div>
                        <div className="text-xs text-[#9E7006] font-semibold">
                          {item.price} {config.currency_name}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteShopItem(item.id)}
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
              <h2 className="font-display text-base font-bold text-[#110D04]">
                {tx('أغنى الأعضاء', '财富排行榜')} ({config.currency_name})
              </h2>
              {leaderboard.length === 0 ? (
                <EmptyState
                  title={tx('لا توجد أرصدة بعد', '暂无余额记录')}
                  description={tx('سيتم عرض الأعضاء فور كسبهم للنقاط أو استخدام !daily.', '成员获取积分或使用 !daily 签到后将在此显示。')}
                />
              ) : (
                <div className="divide-y divide-[#EED891]">
                  {leaderboard.map((m, idx) => (
                    <div key={m.user_id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="flex items-center gap-2.5">
                        <span className="font-bold text-[#9E7006] tabular-nums">#{idx + 1}</span>
                        <span className="font-semibold text-[#110D04]">{m.username}</span>
                      </div>
                      <span className="font-display font-bold text-[#9E7006] tabular-nums">
                        {m.balance.toLocaleString(LANG_META[lang].locale)} {config.currency_symbol}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </LuxuryCard>

            <LuxuryCard className="lg:col-span-4">
              <form onSubmit={handleAdjustBalance} className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('تعديل رصيد عضو', '调整成员余额')}</h2>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1">{tx('معرف العضو (User ID)', '成员 ID (User ID)')}</span>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={adjUserId}
                    onChange={(e) => setAdjUserId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1">{tx('اسم العضو', '成员名称')}</span>
                  <input
                    type="text"
                    value={adjUsername}
                    onChange={(e) => setAdjUsername(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1">{tx('المبلغ (+ أو -)', '增减金额（+ 或 -）')}</span>
                  <input
                    type="number"
                    value={adjBalance}
                    onChange={(e) => setAdjBalance(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                  />
                </label>
                <GoldButton type="submit" className="w-full">
                  <Coins className="w-4 h-4" />
                  <span>{tx('تعديل الرصيد', '调整余额')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>
          </div>
        </div>
      )}
    </div>
  );
}
