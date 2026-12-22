import { useEffect, useState } from 'react';
import { Check, Edit3, FolderPlus, Package, Plus, Send, ShoppingBag, Trash2, X } from 'lucide-react';
import { apiFetch, formatArabicDate } from '../lib/api.ts';
import { LANG_META, useI18n } from '../lib/i18n.tsx';
import { sanitizeExternalHttpUrl } from '../../shared/urlSafety.ts';
import {
  ChannelSelect,
  EmptyState,
  GoldButton,
  LuxuryCard,
  RoleSelect,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type {
  DiscordChannelItem,
  DiscordRoleItem,
  ManageableGuild,
  StoreAnalyticsData,
  StoreCategoryItem,
  StoreOrderItem,
  StoreProductItem,
} from '../types.ts';

interface StorePayload {
  categories: StoreCategoryItem[];
  products: StoreProductItem[];
  orders: StoreOrderItem[];
  analytics: StoreAnalyticsData;
}

export function StorePage({ guild }: { guild: ManageableGuild }) {
  const { tx, lang } = useI18n();
  const [tab, setTab] = useState<'products' | 'categories' | 'orders'>('products');
  const [data, setData] = useState<StorePayload | null>(null);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Product form
  const [editingId, setEditingId] = useState<number | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('50');
  const [prodCurrency, setProdCurrency] = useState('SAR');
  const [prodStock, setProdStock] = useState('10');
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodRoleReward, setProdRoleReward] = useState('');
  const [prodDesc, setProdDesc] = useState('');

  // Category form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Order form
  const [orderProductId, setOrderProductId] = useState('');
  const [orderBuyerId, setOrderBuyerId] = useState('');
  const [orderBuyerName, setOrderBuyerName] = useState('');
  const [orderQty, setOrderQty] = useState('1');
  const [orderNotes, setOrderNotes] = useState('');

  // Publish to Discord
  const [publishChannelId, setPublishChannelId] = useState('');
  const [publishing, setPublishing] = useState(false);

  const loadStore = async () => {
    setLoading(true);
    try {
      const [storeRes, res] = await Promise.all([
        apiFetch<StorePayload>(`/api/guilds/${guild.id}/store`),
        apiFetch<{ channels: DiscordChannelItem[]; roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({
          channels: [],
          roles: [],
        })),
      ]);
      setData(storeRes);
      setChannels(res.channels);
      setRoles(res.roles);
      if (!orderProductId && storeRes.products.length > 0) {
        setOrderProductId(String(storeRes.products[0].id));
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل بيانات المتجر.', '无法加载商店数据。') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStore();
  }, [guild.id]);

  const resetProductForm = () => {
    setEditingId(null);
    setProdName('');
    setProdPrice('50');
    setProdCurrency('SAR');
    setProdStock('10');
    setProdCategoryId('');
    setProdImageUrl('');
    setProdRoleReward('');
    setProdDesc('');
  };

  const startEditProduct = (p: StoreProductItem) => {
    setEditingId(p.id);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdCurrency(p.currency);
    setProdStock(String(p.stock));
    setProdCategoryId(p.category_id ? String(p.category_id) : '');
    setProdImageUrl(p.image_url);
    setProdRoleReward(p.role_reward_id);
    setProdDesc(p.description);
    setTab('products');
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) return;
    setSaving(true);
    setFeedback(null);
    const payload = {
      name: prodName.trim(),
      price: Number(prodPrice || 0),
      currency: prodCurrency.trim() || 'SAR',
      stock: Number(prodStock || 0),
      category_id: prodCategoryId ? Number(prodCategoryId) : null,
      image_url: prodImageUrl.trim(),
      role_reward_id: prodRoleReward,
      description: prodDesc.trim(),
    };
    try {
      if (editingId) {
        await apiFetch(`/api/guilds/${guild.id}/store/products/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'success', message: tx('تم تحديث بيانات المنتج بنجاح.', '商品信息更新成功。') });
      } else {
        await apiFetch(`/api/guilds/${guild.id}/store/products`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'success', message: tx('تمت إضافة المنتج إلى المتجر بنجاح.', '商品已成功添加到商店。') });
      }
      resetProductForm();
      await loadStore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ المنتج.', '无法保存商品。') });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (id: number) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/store/products/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', message: tx('تم حذف المنتج.', '商品已删除。') });
      await loadStore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حذف المنتج.', '无法删除商品。') });
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSaving(true);
    try {
      await apiFetch(`/api/guilds/${guild.id}/store/categories`, {
        method: 'POST',
        body: JSON.stringify({ name: catName.trim(), description: catDesc.trim() }),
      });
      setCatName('');
      setCatDesc('');
      setFeedback({ type: 'success', message: tx('تم إنشاء التصنيف بنجاح.', '分类创建成功。') });
      await loadStore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إنشاء التصنيف.', '无法创建分类。') });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (id: number) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/store/categories/${id}`, { method: 'DELETE' });
      await loadStore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حذف التصنيف.', '无法删除分类。') });
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderProductId) return;
    setSaving(true);
    try {
      await apiFetch(`/api/guilds/${guild.id}/store/orders`, {
        method: 'POST',
        body: JSON.stringify({
          productId: Number(orderProductId),
          buyerUserId: orderBuyerId.trim(),
          buyerUsername: orderBuyerName.trim(),
          quantity: Number(orderQty || 1),
          notes: orderNotes.trim(),
        }),
      });
      setOrderBuyerId('');
      setOrderBuyerName('');
      setOrderNotes('');
      setFeedback({ type: 'success', message: tx('تم تسجيل الطلب في سجل المبيعات.', '订单已记录到销售记录。') });
      await loadStore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إنشاء الطلب.', '无法创建订单。') });
    } finally {
      setSaving(false);
    }
  };

  const handleOrderStatus = async (orderId: number, status: 'completed' | 'cancelled') => {
    try {
      const res = await apiFetch<{ roleDelivered: boolean }>(`/api/guilds/${guild.id}/store/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback({
        type: 'success',
        message:
          status === 'completed'
            ? res.roleDelivered
              ? tx('تم إتمام الطلب وتسليم الرتبة للعميل في Discord تلقائياً!', '订单已完成，并在 Discord 中自动向客户发放身份组！')
              : tx('تم إتمام الطلب وتحديث المخزون والمبيعات.', '订单已完成，库存与销量已更新。')
            : tx('تم إلغاء الطلب.', '订单已取消。'),
      });
      await loadStore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحديث الطلب.', '无法更新订单状态。') });
    }
  };

  const handlePublishCatalog = async () => {
    if (!publishChannelId) {
      setFeedback({ type: 'error', message: tx('يرجى تحديد قناة نشر المتجر أولاً.', '请先选择要发布商店的频道。') });
      return;
    }
    setPublishing(true);
    try {
      await apiFetch(`/api/guilds/${guild.id}/store/publish`, {
        method: 'POST',
        body: JSON.stringify({ channelId: publishChannelId }),
      });
      setFeedback({ type: 'success', message: tx('تم نشر كتالوج المتجر في قناة Discord بنجاح!', '商店目录已成功发布到 Discord 频道！') });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر نشر المتجر في Discord.', '无法将商店发布到 Discord。') });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('المتجر المتكامل', '综合商店系统')}
        description={tx(
          'إدارة المنتجات والتصنيفات والمخزون والطلبات مع تسليم الرتب تلقائياً ونشر واجهة المتجر داخل Discord.',
          '管理商品、分类、库存和订单，支持自动发放身份组并在 Discord 频道中发布商店目录。',
        )}
        action={
          <div className="flex flex-wrap gap-2">
            {(['products', 'categories', 'orders'] as const).map((tTab) => (
              <button
                key={tTab}
                type="button"
                onClick={() => setTab(tTab)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  tab === tTab
                    ? 'bg-[#F8F1DD] border-[#D4AF37] text-[#8F6300]'
                    : 'bg-white border-[#D4AF37] text-[#382B10] hover:bg-[#FFFBF0]'
                }`}
              >
                {tTab === 'products'
                  ? tx('المنتجات', '商品管理')
                  : tTab === 'categories'
                    ? tx('التصنيفات', '商品分类')
                    : tx('الطلبات والمبيعات', '订单与销售')}
              </button>
            ))}
          </div>
        }
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading || !data ? (
        <SkeletonRows rows={5} />
      ) : (
        <>
          {/* Store Analytics KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <LuxuryCard>
              <div className="text-xs font-semibold text-[#382B10]">{tx('إجمالي الإيرادات', '总收入')}</div>
              <div className="mt-2 font-display text-2xl font-extrabold text-[#9E7006] tabular-nums">
                {data.analytics.totalRevenue.toLocaleString(LANG_META[lang].locale)}
              </div>
              <div className="mt-1 text-xs text-[#382B10]">
                {tx(`من ${data.analytics.completedOrders} طلب مكتمل`, `来自 ${data.analytics.completedOrders} 笔已完成订单`)}
              </div>
            </LuxuryCard>
            <LuxuryCard>
              <div className="text-xs font-semibold text-[#382B10]">{tx('المنتجات النشطة', '在售商品')}</div>
              <div className="mt-2 font-display text-2xl font-extrabold text-[#110D04] tabular-nums">
                {data.analytics.activeProducts} / {data.analytics.totalProducts}
              </div>
              <div className="mt-1 text-xs text-[#382B10]">{tx('تصنيفات:', '分类数：')} {data.categories.length}</div>
            </LuxuryCard>
            <LuxuryCard>
              <div className="text-xs font-semibold text-[#382B10]">{tx('طلبات قيد المراجعة', '待处理订单')}</div>
              <div className="mt-2 font-display text-2xl font-extrabold text-[#110D04] tabular-nums">
                {data.analytics.pendingOrders}
              </div>
              <div className="mt-1 text-xs text-[#382B10]">{tx('إجمالي الطلبات:', '总订单数：')} {data.analytics.totalOrders}</div>
            </LuxuryCard>
            <LuxuryCard>
              <div className="text-xs font-semibold text-[#382B10]">{tx('تنبيهات المخزون المنخفض', '低库存预警')}</div>
              <div className="mt-2 font-display text-2xl font-extrabold text-[#110D04] tabular-nums">
                {data.analytics.lowStockCount}
              </div>
              <div className="mt-1 text-xs text-[#382B10]">{tx('منتجات بمخزون 3 أو أقل', '库存 ≤ 3 件的商品')}</div>
            </LuxuryCard>
          </div>

          {/* Publish Store to Discord */}
          <LuxuryCard className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-[#FFFFFF]">
            <div className="flex-1">
              <ChannelSelect
                label={tx('نشر كتالوج المتجر في قناة Discord', '发布商店目录到 Discord 频道')}
                value={publishChannelId}
                onChange={setPublishChannelId}
                channels={channels}
              />
            </div>
            <GoldButton onClick={() => void handlePublishCatalog()} loading={publishing}>
              <Send className="w-4 h-4" />
              <span>{tx('نشر المتجر في Discord', '发布商店到 Discord')}</span>
            </GoldButton>
          </LuxuryCard>

          {tab === 'products' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <LuxuryCard className="lg:col-span-5">
                <form onSubmit={handleSaveProduct} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-[#110D04]">
                      {editingId ? tx('تعديل المنتج', '编辑商品') : tx('إضافة منتج جديد', '添加新商品')}
                    </h2>
                    {editingId ? (
                      <button type="button" onClick={resetProductForm} className="text-xs text-[#9F1239] hover:underline cursor-pointer">
                        {tx('إلغاء التعديل', '取消编辑')}
                      </button>
                    ) : null}
                  </div>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('اسم المنتج', '商品名称')}</span>
                    <input
                      type="text"
                      required
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      placeholder={tx('مثال: عضوية VIP الشهرية', '示例：VIP 月度会员')}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-3 gap-3">
                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('السعر', '价格')}</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={prodPrice}
                        onChange={(e) => setProdPrice(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('العملة', '货币')}</span>
                      <input
                        type="text"
                        value={prodCurrency}
                        onChange={(e) => setProdCurrency(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('المخزون', '库存')}</span>
                      <input
                        type="number"
                        min={0}
                        value={prodStock}
                        onChange={(e) => setProdStock(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('التصنيف', '分类')}</span>
                      <select
                        value={prodCategoryId}
                        onChange={(e) => setProdCategoryId(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                      >
                        <option value="">{tx('— بدون تصنيف —', '— 无分类 —')}</option>
                        {data.categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <RoleSelect
                      label={tx('رتبة تُمنح عند إتمام الشراء (اختياري)', '购买完成后授予的身份组（可选）')}
                      value={prodRoleReward}
                      onChange={setProdRoleReward}
                      roles={roles}
                    />
                  </div>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('رابط صورة المنتج (اختياري)', '商品图片链接（可选）')}
                    </span>
                    <input
                      type="url"
                      dir="ltr"
                      value={prodImageUrl}
                      onChange={(e) => setProdImageUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('وصف المنتج', '商品描述')}</span>
                    <textarea
                      rows={3}
                      value={prodDesc}
                      onChange={(e) => setProdDesc(e.target.value)}
                      placeholder={tx('مميزات المنتج وشروط التسليم...', '商品特色与交付说明...')}
                      className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                    />
                  </label>

                  <GoldButton type="submit" loading={saving} className="w-full">
                    <Plus className="w-4 h-4" />
                    <span>{editingId ? tx('حفظ التعديلات', '保存修改') : tx('إضافة المنتج', '添加商品')}</span>
                  </GoldButton>
                </form>
              </LuxuryCard>

              <div className="lg:col-span-7 space-y-4">
                {data.products.length === 0 ? (
                  <EmptyState
                    title={tx('المتجر فارغ حالياً', '商店暂无商品')}
                    description={tx(
                      'أضف أول منتج من النموذج المجاور ليظهر في المتجر وداخل قناة Discord.',
                      '从旁边的表单添加第一件商品，即可在商店和 Discord 频道中展示。',
                    )}
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {data.products.map((p) => {
                      const cat = data.categories.find((c) => c.id === p.category_id);
                      return (
                        <LuxuryCard key={p.id} className="flex flex-col justify-between gap-3">
                          <div className="space-y-2">
                            {(() => {
                              const safeImg = sanitizeExternalHttpUrl(p.image_url, 500);
                              return safeImg ? (
                                <img
                                  src={safeImg}
                                  alt={p.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-36 object-cover rounded-xl border border-[#EED891]"
                                />
                              ) : null;
                            })()}
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h3 className="font-display text-base font-bold text-[#110D04]">{p.name}</h3>
                                {cat ? <div className="text-xs text-[#9E7006]">{cat.name}</div> : null}
                              </div>
                              <div className="font-display font-extrabold text-[#9E7006] tabular-nums whitespace-nowrap">
                                {p.price} {p.currency}
                              </div>
                            </div>
                            {p.description ? (
                              <p className="text-xs text-[#382B10] leading-relaxed">{p.description}</p>
                            ) : null}
                          </div>

                          <div className="pt-3 border-t border-[#EED891] flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#382B10] tabular-nums">
                              {tx('المخزون:', '库存：')} <strong className="text-[#110D04]">{p.stock}</strong> ·{' '}
                              {tx('المبيعات:', '销量：')} <strong className="text-[#110D04]">{p.sales_count}</strong>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditProduct(p)}
                                className="p-2 rounded-lg text-[#9E7006] hover:bg-[#FFFFFF] cursor-pointer"
                                title={tx('تعديل', '编辑')}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteProduct(p.id)}
                                className="p-2 rounded-lg text-[#9F1239] hover:bg-[#FFF5F7] cursor-pointer"
                                title={tx('حذف', '删除')}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </LuxuryCard>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'categories' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <LuxuryCard className="lg:col-span-5">
                <form onSubmit={handleCreateCategory} className="space-y-4">
                  <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إضافة تصنيف منتجات', '添加商品分类')}</h2>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('اسم التصنيف', '分类名称')}</span>
                    <input
                      type="text"
                      required
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      placeholder={tx('مثال: رتب VIP / خدمات تصميم', '示例：VIP 身份组 / 设计服务')}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('وصف مختصر', '简短描述')}</span>
                    <textarea
                      rows={3}
                      value={catDesc}
                      onChange={(e) => setCatDesc(e.target.value)}
                      className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                    />
                  </label>
                  <GoldButton type="submit" loading={saving} className="w-full">
                    <FolderPlus className="w-4 h-4" />
                    <span>{tx('إضافة التصنيف', '添加分类')}</span>
                  </GoldButton>
                </form>
              </LuxuryCard>

              <LuxuryCard className="lg:col-span-7 space-y-3">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('التصنيفات الحالية', '当前分类')}</h2>
                {data.categories.length === 0 ? (
                  <EmptyState
                    title={tx('لا توجد تصنيفات بعد', '暂无分类')}
                    description={tx('أنشئ تصنيفاً لتنظيم منتجات المتجر.', '创建分类以整理商店商品。')}
                  />
                ) : (
                  <div className="divide-y divide-[#EED891]">
                    {data.categories.map((cat) => (
                      <div key={cat.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-bold text-sm text-[#110D04]">{cat.name}</div>
                          {cat.description ? <div className="text-xs text-[#382B10]">{cat.description}</div> : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(cat.id)}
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
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <LuxuryCard className="lg:col-span-4">
                <form onSubmit={handleCreateOrder} className="space-y-4">
                  <h2 className="font-display text-base font-bold text-[#110D04]">{tx('تسجيل طلب شراء جديد', '登记新购买订单')}</h2>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('المنتج', '商品')}</span>
                    <select
                      value={orderProductId}
                      onChange={(e) => setOrderProductId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                    >
                      {data.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.price} {p.currency})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('معرف المشتري في Discord (اختياري)', '买家 Discord ID（可选）')}
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      value={orderBuyerId}
                      onChange={(e) => setOrderBuyerId(e.target.value)}
                      placeholder="Discord User ID"
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('اسم المشتري', '买家名称')}</span>
                    <input
                      type="text"
                      value={orderBuyerName}
                      onChange={(e) => setOrderBuyerName(e.target.value)}
                      placeholder={tx('اسم العميل', '客户名称')}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('الكمية', '数量')}</span>
                    <input
                      type="number"
                      min={1}
                      value={orderQty}
                      onChange={(e) => setOrderQty(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('ملاحظات الطلب', '订单备注')}</span>
                    <input
                      type="text"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                    />
                  </label>
                  <GoldButton type="submit" loading={saving} disabled={data.products.length === 0} className="w-full">
                    <ShoppingBag className="w-4 h-4" />
                    <span>{tx('إنشاء الطلب', '创建订单')}</span>
                  </GoldButton>
                </form>
              </LuxuryCard>

              <LuxuryCard className="lg:col-span-8 space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('سجل الطلبات والمبيعات', '订单与销售记录')}</h2>
                {data.orders.length === 0 ? (
                  <EmptyState
                    title={tx('لا توجد طلبات مسجلة', '暂无订单记录')}
                    description={tx('ستظهر هنا جميع الطلبات مع حالة الدفع والتسليم.', '所有订单及付款、交付状态将显示在此处。')}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-start border-collapse">
                      <thead>
                        <tr className="border-b border-[#D4AF37] text-xs font-semibold text-[#382B10]">
                          <th className="py-3 px-2">#</th>
                          <th className="py-3 px-2">{tx('المنتج', '商品')}</th>
                          <th className="py-3 px-2">{tx('المشتري', '买家')}</th>
                          <th className="py-3 px-2">{tx('الإجمالي', '总计')}</th>
                          <th className="py-3 px-2">{tx('الحالة', '状态')}</th>
                          <th className="py-3 px-2">{tx('التاريخ', '日期')}</th>
                          <th className="py-3 px-2 text-end">{tx('إجراء', '操作')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EED891]">
                        {data.orders.map((ord) => (
                          <tr key={ord.id}>
                            <td className="py-3 px-2 font-mono text-xs tabular-nums">#{ord.id}</td>
                            <td className="py-3 px-2 font-semibold text-[#110D04]">
                              {ord.product_name} × {ord.quantity}
                            </td>
                            <td className="py-3 px-2 text-xs text-[#382B10]">{ord.buyer_username}</td>
                            <td className="py-3 px-2 font-bold text-[#9E7006] tabular-nums">
                              {ord.total_price} {ord.currency}
                            </td>
                            <td className="py-3 px-2 text-xs font-bold">
                              {ord.status === 'completed' ? (
                                <span className="text-[#8F6300]">{tx('مكتمل', '已完成')}</span>
                              ) : ord.status === 'cancelled' ? (
                                <span className="text-[#9F1239]">{tx('ملغي', '已取消')}</span>
                              ) : (
                                <span className="text-[#382B10]">{tx('قيد الانتظار', '待处理')}</span>
                              )}
                            </td>
                            <td className="py-3 px-2 text-xs text-[#382B10] font-mono tabular-nums whitespace-nowrap">
                              {formatArabicDate(ord.created_at)}
                            </td>
                            <td className="py-3 px-2 text-end whitespace-nowrap">
                              {ord.status === 'pending' ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleOrderStatus(ord.id, 'completed')}
                                    className="p-1.5 rounded-lg text-[#8F6300] hover:bg-[#FFFFFF] cursor-pointer"
                                    title={tx('إتمام وتسليم الرتبة', '完成并交付身份组')}
                                  >
                                    <Check className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleOrderStatus(ord.id, 'cancelled')}
                                    className="p-1.5 rounded-lg text-[#9F1239] hover:bg-[#FFF5F7] cursor-pointer"
                                    title={tx('إلغاء الطلب', '取消订单')}
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <Package className="w-4 h-4 inline text-[#B8860B]" />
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
          )}
        </>
      )}
    </div>
  );
}
