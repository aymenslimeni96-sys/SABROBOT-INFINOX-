import { useEffect, useState } from 'react';
import { MessageSquareReply, Plus, Power, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  EmptyState,
  GoldButton,
  LuxuryCard,
  LuxuryToggle,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type { AutoReplyItem, ManageableGuild } from '../types.ts';

export function AutoRepliesPage({ guild }: { guild: ManageableGuild }) {
  const { tx } = useI18n();
  const [items, setItems] = useState<AutoReplyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [triggerText, setTriggerText] = useState('');
  const [matchType, setMatchType] = useState<'contains' | 'exact'>('contains');
  const [responseText, setResponseText] = useState('');
  const [useEmbed, setUseEmbed] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: AutoReplyItem[] }>(`/api/guilds/${guild.id}/auto-replies`);
      setItems(res.items);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل الردود التلقائية.', '无法加载自动回复列表。'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [guild.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!triggerText.trim() || !responseText.trim()) return;
    setSaving(true);
    try {
      await apiFetch(`/api/guilds/${guild.id}/auto-replies`, {
        method: 'POST',
        body: JSON.stringify({
          triggerText: triggerText.trim(),
          matchType,
          responseText: responseText.trim(),
          useEmbed,
        }),
      });
      setTriggerText('');
      setResponseText('');
      setFeedback({
        type: 'success',
        message: tx('تم حفظ الرد التلقائي وتفعيله فوراً في البوت.', '自动回复已保存并立即在机器人中生效。'),
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر حفظ الرد التلقائي.', '无法保存自动回复。'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: AutoReplyItem) => {
    await apiFetch(`/api/guilds/${guild.id}/auto-replies/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: !item.enabled }),
    });
    await loadData();
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/auto-replies/${id}`, { method: 'DELETE' });
    await loadData();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام الردود التلقائية', '自动回复系统')}
        description={tx(
          'الرد التلقائي المباشر من البوت على كلمات أو عبارات محددة في الدردشة (يدعم المتغير {user}).',
          '当聊天中出现指定关键词或短语时自动回复（支持变量 {user}）。',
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
              <h2 className="font-display text-base font-bold text-[#110D04]">
                {tx('إضافة رد تلقائي جديد', '添加新自动回复')}
              </h2>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('الكلمة أو الجملة المحفزة', '触发词或短语')}
                </span>
                <input
                  type="text"
                  required
                  value={triggerText}
                  onChange={(e) => setTriggerText(e.target.value)}
                  placeholder={tx('مثال: السلام عليكم / متى يفتح المتجر', '例如：你好 / 商店什么时候营业')}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('نمط المطابقة', '匹配模式')}
                </span>
                <select
                  value={matchType}
                  onChange={(e) => setMatchType(e.target.value as 'contains' | 'exact')}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                >
                  <option value="contains">{tx('يحتوي على الكلمة (Contains)', '包含关键词 (Contains)')}</option>
                  <option value="exact">{tx('مطابقة تامة للرسالة (Exact)', '完全匹配整条消息 (Exact)')}</option>
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('نص الرد', '回复内容')}
                </span>
                <textarea
                  rows={4}
                  required
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder={tx('مثال: وعليكم السلام {user}! أهلاً بك في سيرفرنا.', '例如：你好 {user}！欢迎来到我们的服务器。')}
                  className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                />
              </label>
              <LuxuryToggle
                checked={useEmbed}
                onChange={setUseEmbed}
                label={tx('إرسال الرد داخل بطاقة Embed ذهبية', '使用金色 Embed 卡片发送回复')}
              />
              <GoldButton type="submit" loading={saving} className="w-full">
                <Plus className="w-4 h-4" />
                <span>{tx('إضافة الرد التلقائي', '添加自动回复')}</span>
              </GoldButton>
            </form>
          </LuxuryCard>

          <LuxuryCard className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">
              {tx(`الردود المحفوظة (${items.length})`, `已保存的自动回复 (${items.length})`)}
            </h2>
            {items.length === 0 ? (
              <EmptyState
                title={tx('لا توجد ردود تلقائية', '暂无自动回复')}
                description={tx(
                  'أضف كلمات التفعيل والردود المناسبة ليعمل البوت تلقائياً.',
                  '添加触发词与对应回复，机器人将自动响应成员消息。',
                )}
              />
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <div key={item.id} className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#110D04]">
                        <MessageSquareReply className="w-4 h-4 text-[#9E7006]" />
                        <span>{item.trigger_text}</span>
                        <span className="text-xs font-normal text-[#382B10]">
                          ({item.match_type === 'exact' ? tx('مطابق تماماً', '精确匹配') : tx('يحتوي', '包含匹配')})
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleToggle(item)}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            item.enabled ? 'text-[#8F6300] hover:bg-[#FFFFFF]' : 'text-[#7A5D1E] hover:bg-[#FFFBF0]'
                          }`}
                          title={item.enabled ? tx('إيقاف', '停用') : tx('تفعيل', '启用')}
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          className="p-1.5 rounded-lg text-[#9F1239] hover:bg-[#FFF5F7] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#382B10] whitespace-pre-wrap leading-relaxed">{item.response_text}</p>
                    <div className="text-[11px] text-[#382B10] tabular-nums">
                      {tx('الحالة', '状态')}: {item.enabled ? tx('مفعل', '已启用') : tx('متوقف', '已停用')} ·{' '}
                      {tx('مرات الاستخدام', '触发次数')}: {item.uses_count}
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
