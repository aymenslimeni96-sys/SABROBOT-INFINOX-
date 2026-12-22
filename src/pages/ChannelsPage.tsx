import { useEffect, useState } from 'react';
import { Folder, Hash, Lock, Plus, RefreshCw, Trash2, Unlock, Volume2 } from 'lucide-react';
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
import type { DiscordChannelItem, ManageableGuild } from '../types.ts';

export function ChannelsPage({ guild }: { guild: ManageableGuild }) {
  const { tx } = useI18n();
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<number>(0);
  const [parentId, setParentId] = useState('');
  const [topic, setTopic] = useState('');
  const [slowmode, setSlowmode] = useState('0');

  const loadChannels = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ channels: DiscordChannelItem[] }>(`/api/guilds/${guild.id}/resources`);
      setChannels(res.channels);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر جلب القنوات من Discord.', '无法从 Discord 获取频道列表。'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChannels();
  }, [guild.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/channels`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          type,
          parentId: parentId || undefined,
          topic: topic.trim() || undefined,
          rateLimitPerUser: Number(slowmode || 0),
        }),
      });
      setName('');
      setTopic('');
      setSlowmode('0');
      setFeedback({ type: 'success', message: tx('تم إنشاء القناة في Discord بنجاح.', '已成功在 Discord 中创建频道。') });
      await loadChannels();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إنشاء القناة.', '无法创建频道。') });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleLock = async (ch: DiscordChannelItem, lock: boolean) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/channels/${ch.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ lockEveryone: lock }),
      });
      setFeedback({
        type: 'success',
        message: lock
          ? tx(`تم قفل الكتابة في #${ch.name} لرتبة @everyone.`, `已锁定 #${ch.name} 的 @everyone 发言权限。`)
          : tx(`تم فتح الكتابة في #${ch.name}.`, `已解锁 #${ch.name} 的发言权限。`),
      });
      await loadChannels();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تعديل صلاحية القناة.', '无法修改频道权限。'),
      });
    }
  };

  const handleDelete = async (ch: DiscordChannelItem) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/channels/${ch.id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', message: tx(`تم حذف القناة ${ch.name} من Discord.`, `已从 Discord 中删除频道 ${ch.name}。`) });
      await loadChannels();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حذف القناة.', '无法删除频道。') });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('إدارة القنوات والتصنيفات', '频道与分类管理')}
        description={tx(
          'إنشاء القنوات النصية والصوتية والتصنيفات، التحكم في القفل والفتح السريع، وحذف القنوات مباشرة في Discord.',
          '创建文字、语音与分类频道，一键锁定或解锁发言权限，并在 Discord 中实时管理频道。',
        )}
        action={
          <GoldButton variant="secondary" onClick={() => void loadChannels()} loading={loading}>
            <RefreshCw className="w-4 h-4 text-[#9E7006]" />
            <span>{tx('تحديث', '刷新')}</span>
          </GoldButton>
        }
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
                {tx('إنشاء قناة أو تصنيف', '创建频道或分类')}
              </h2>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('الاسم', '名称')}</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tx('مثال: شات-عام', '例如：综合聊天')}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('النوع', '类型')}</span>
                <select
                  value={type}
                  onChange={(e) => setType(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                >
                  <option value={0}>{tx('قناة نصية (Text)', '文字频道 (Text)')}</option>
                  <option value={2}>{tx('قناة صوتية (Voice)', '语音频道 (Voice)')}</option>
                  <option value={4}>{tx('تصنيف (Category)', '频道分类 (Category)')}</option>
                  <option value={5}>{tx('قناة إعلانات (Announcement)', '公告频道 (Announcement)')}</option>
                </select>
              </label>

              {type !== 4 ? (
                <ChannelSelect
                  label={tx('داخل التصنيف (اختياري)', '所属分类（可选）')}
                  value={parentId}
                  onChange={setParentId}
                  channels={channels}
                  filterType="category"
                />
              ) : null}

              {type === 0 || type === 5 ? (
                <>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('وصف القناة (Topic)', '频道主题说明 (Topic)')}
                    </span>
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('الوضع البطيء (Slowmode بالثواني)', '慢速模式（秒）')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={21600}
                      value={slowmode}
                      onChange={(e) => setSlowmode(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                    />
                  </label>
                </>
              ) : null}

              <GoldButton type="submit" loading={creating} className="w-full">
                <Plus className="w-4 h-4" />
                <span>{tx('إنشاء في Discord', '在 Discord 中创建')}</span>
              </GoldButton>
            </form>
          </LuxuryCard>

          <LuxuryCard className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">
              {tx(`القنوات الحالية (${channels.length})`, `当前频道 (${channels.length})`)}
            </h2>
            {channels.length === 0 ? (
              <EmptyState
                title={tx('لا توجد قنوات', '暂无频道')}
                description={tx(
                  'تأكد من وجود البوت في السيرفر وصلاحية Manage Channels.',
                  '请确认机器人已加入服务器并拥有“管理频道 (Manage Channels)”权限。',
                )}
              />
            ) : (
              <div className="max-h-[520px] overflow-y-auto divide-y divide-[#EED891]">
                {channels.map((ch) => {
                  const isLocked = ch.permission_overwrites?.some(
                    (ow) => ow.id === guild.id && (BigInt(ow.deny || '0') & 2048n) === 2048n,
                  );
                  return (
                    <div key={ch.id} className="py-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {ch.type === 4 ? (
                          <Folder className="w-4 h-4 text-[#9E7006] shrink-0" />
                        ) : ch.type === 2 || ch.type === 13 ? (
                          <Volume2 className="w-4 h-4 text-[#9E7006] shrink-0" />
                        ) : (
                          <Hash className="w-4 h-4 text-[#9E7006] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#110D04] truncate">{ch.name}</div>
                          {ch.topic ? <div className="text-xs text-[#382B10] truncate">{ch.topic}</div> : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {ch.type === 0 || ch.type === 5 ? (
                          <button
                            type="button"
                            onClick={() => void handleToggleLock(ch, !isLocked)}
                            title={isLocked ? tx('فتح القناة', '解锁频道') : tx('قفل القناة', '锁定频道')}
                            className="p-2 rounded-lg text-[#9E7006] hover:bg-[#FFFFFF] cursor-pointer"
                          >
                            {isLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleDelete(ch)}
                          title={tx('حذف القناة', '删除频道')}
                          className="p-2 rounded-lg text-[#9F1239] hover:bg-[#FFF5F7] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
