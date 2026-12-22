import { useEffect, useState } from 'react';
import { Plus, Power, Terminal, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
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
import type { CustomCommandItem, DiscordRoleItem, ManageableGuild } from '../types.ts';

export function CustomCommandsPage({ guild }: { guild: ManageableGuild }) {
  const { tx } = useI18n();
  const [items, setItems] = useState<CustomCommandItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [commandName, setCommandName] = useState('');
  const [description, setDescription] = useState('');
  const [responseText, setResponseText] = useState('');
  const [requiredRoleId, setRequiredRoleId] = useState('');
  const [useEmbed, setUseEmbed] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cmds, res] = await Promise.all([
        apiFetch<{ items: CustomCommandItem[] }>(`/api/guilds/${guild.id}/custom-commands`),
        apiFetch<{ roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({ roles: [] })),
      ]);
      setItems(cmds.items);
      setRoles(res.roles);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل الأوامر المخصصة.', '无法加载自定义指令。'),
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
    if (!commandName.trim() || !responseText.trim()) return;
    setSaving(true);
    try {
      await apiFetch(`/api/guilds/${guild.id}/custom-commands`, {
        method: 'POST',
        body: JSON.stringify({
          commandName: commandName.trim(),
          description: description.trim(),
          responseText: responseText.trim(),
          useEmbed,
          requiredRoleId,
        }),
      });
      setCommandName('');
      setDescription('');
      setResponseText('');
      setRequiredRoleId('');
      setFeedback({
        type: 'success',
        message: tx('تمت إضافة الأمر المخصص وتفعيله بالبادئة الحالية.', '自定义指令已添加并使用当前前缀生效。'),
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ الأمر.', '无法保存指令。') });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: CustomCommandItem) => {
    await apiFetch(`/api/guilds/${guild.id}/custom-commands/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: !item.enabled }),
    });
    await loadData();
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/custom-commands/${id}`, { method: 'DELETE' });
    await loadData();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام الأوامر المخصصة', '自定义指令系统')}
        description={tx(
          'إنشاء أوامر ببادئة السيرفر (مثل !link أو !prices) مع تحديد الرتبة المسموح لها بتنفيذ الأمر.',
          '使用服务器前缀创建自定义指令（如 !link 或 !prices），并可限制可执行身份组。',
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
                {tx('إنشاء أمر مخصص', '创建自定义指令')}
              </h2>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('اسم الأمر (بدون البادئة)', '指令名称（不含前缀）')}
                </span>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={commandName}
                  onChange={(e) => setCommandName(e.target.value)}
                  placeholder="prices"
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('وصف مختصر للأمر', '指令简短说明')}
                </span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tx('عرض قائمة أسعار المتجر', '查看商店价格列表')}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                />
              </label>
              <RoleSelect
                label={tx('الرتبة المطلوبة للتنفيذ (اختياري — للجميع إذا تُرك فارغاً)', '所需身份组（可选 — 留空则所有人可用）')}
                value={requiredRoleId}
                onChange={setRequiredRoleId}
                roles={roles}
              />
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('استجابة البوت', '机器人回复内容')}
                </span>
                <textarea
                  rows={4}
                  required
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder={tx('النص أو المعلومات التي سيرد بها البوت...', '输入机器人将回复的文字或说明...')}
                  className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                />
              </label>
              <LuxuryToggle
                checked={useEmbed}
                onChange={setUseEmbed}
                label={tx('عرض الرد داخل بطاقة Embed احترافية', '使用高级 Embed 卡片显示回复')}
              />
              <GoldButton type="submit" loading={saving} className="w-full">
                <Plus className="w-4 h-4" />
                <span>{tx('حفظ الأمر', '保存指令')}</span>
              </GoldButton>
            </form>
          </LuxuryCard>

          <LuxuryCard className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">
              {tx(`الأوامر المخصصة (${items.length})`, `自定义指令 (${items.length})`)}
            </h2>
            {items.length === 0 ? (
              <EmptyState
                title={tx('لا توجد أوامر مخصصة', '暂无自定义指令')}
                description={tx(
                  'أنشئ أمراً مخصصاً ليستجيب له البوت فوراً في القنوات.',
                  '创建自定义指令后，机器人将在频道中即时响应。',
                )}
              />
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <div key={item.id} className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 font-mono text-sm font-bold text-[#9E7006]">
                          <Terminal className="w-4 h-4" />
                          <span>!{item.command_name}</span>
                        </div>
                        {item.description ? <div className="text-xs text-[#382B10] mt-0.5">{item.description}</div> : null}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleToggle(item)}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            item.enabled ? 'text-[#8F6300] hover:bg-[#FFFFFF]' : 'text-[#7A5D1E] hover:bg-[#FFFBF0]'
                          }`}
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
                    <p className="text-xs text-[#110D04] whitespace-pre-wrap leading-relaxed">{item.response_text}</p>
                    <div className="text-[11px] text-[#382B10] tabular-nums">
                      {tx('الحالة', '状态')}: {item.enabled ? tx('مفعل', '已启用') : tx('متوقف', '已停用')} ·{' '}
                      {tx('الاستخدام', '使用次数')}: {item.uses_count}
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
