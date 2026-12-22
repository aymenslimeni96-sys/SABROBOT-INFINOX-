import { useEffect, useState } from 'react';
import { Ban, Clock, Plus, Search, ShieldAlert, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  EmptyState,
  GoldButton,
  LuxuryCard,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type { DiscordMemberItem, DiscordRoleItem, ManageableGuild, WarningItem } from '../types.ts';

export function ModerationPage({ guild }: { guild: ManageableGuild }) {
  const { tx, formatDate } = useI18n();
  const [members, setMembers] = useState<DiscordMemberItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [warnings, setWarnings] = useState<WarningItem[]>([]);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedMember, setSelectedMember] = useState<DiscordMemberItem | null>(null);
  const [roleToAssign, setRoleToAssign] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sanction Form
  const [targetUserId, setTargetUserId] = useState('');
  const [targetUsername, setTargetUsername] = useState('');
  const [action, setAction] = useState<'warn' | 'timeout' | 'kick' | 'ban'>('warn');
  const [timeoutMinutes, setTimeoutMinutes] = useState('15');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [warnRes, resRes, memRes] = await Promise.all([
        apiFetch<{ warnings: WarningItem[] }>(`/api/guilds/${guild.id}/warnings`),
        apiFetch<{ roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({ roles: [] })),
        apiFetch<{ members: DiscordMemberItem[]; error?: string }>(`/api/guilds/${guild.id}/members`).catch((e: Error) => ({
          members: [],
          error: e.message,
        })),
      ]);
      setWarnings(warnRes.warnings);
      setRoles(resRes.roles);
      setMembers(memRes.members);
      setMembersError(memRes.error || null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل بيانات الأعضاء.', '无法加载成员数据。'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [guild.id]);

  const handleSanction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserId.trim() || !reason.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/warnings`, {
        method: 'POST',
        body: JSON.stringify({
          userId: targetUserId.trim(),
          username: targetUsername.trim() || targetUserId.trim(),
          reason: reason.trim(),
          action,
          timeoutMinutes: Number(timeoutMinutes || 15),
        }),
      });
      setReason('');
      setFeedback({
        type: 'success',
        message: tx(`تم تنفيذ الإجراء (${action}) وحفظه في السجل.`, `已执行操作 (${action}) 并记录到日志。`),
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تنفيذ العقوبة.', '无法执行该处罚操作。'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignRole = async () => {
    if (!selectedMember || !roleToAssign) return;
    try {
      await apiFetch(`/api/guilds/${guild.id}/members/${selectedMember.id}/roles/${roleToAssign}`, {
        method: 'POST',
      });
      setFeedback({ type: 'success', message: tx('تم منح الرتبة للعضو في Discord.', '已在 Discord 中为成员授予身份组。') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر منح الرتبة.', '无法授予身份组。') });
    }
  };

  const handleRemoveRole = async (userId: string, roleId: string) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/members/${userId}/roles/${roleId}`, {
        method: 'DELETE',
      });
      setFeedback({ type: 'success', message: tx('تم سحب الرتبة من العضو في Discord.', '已在 Discord 中移除成员身份组。') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر سحب الرتبة.', '无法移除身份组。') });
    }
  };

  const handleDeleteWarning = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/warnings/${id}`, { method: 'DELETE' });
    await loadData();
  };

  const filteredMembers = members.filter(
    (m) =>
      m.displayName.toLowerCase().includes(search.toLowerCase()) ||
      m.username.toLowerCase().includes(search.toLowerCase()) ||
      m.id.includes(search),
  );

  const assignableRoles = roles.filter((r) => r.name !== '@everyone' && !r.managed);

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('إدارة الأعضاء والتحذيرات والعقوبات', '成员管理、警告与处罚')}
        description={tx(
          'تصفح أعضاء السيرفر، إدارة رتبهم وصلاحياتهم، وتنفيذ التحذيرات والإسكات والطرد والحظر مباشرة عبر Discord API.',
          '浏览服务器成员、管理身份组，并直接通过 Discord API 执行警告、禁言、踢出与封禁。',
        )}
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {membersError ? <StatusAlert type="info" message={membersError} /> : null}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Members Directory */}
            <LuxuryCard className="lg:col-span-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-[#110D04]">
                  {tx(`أعضاء السيرفر (${filteredMembers.length})`, `服务器成员 (${filteredMembers.length})`)}
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-[#7A5D1E] absolute start-3 top-3" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={tx('ابحث بالاسم أو ID...', '按名称或 ID 搜索...')}
                    className="w-full min-h-[40px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] ps-9 pe-3 text-xs"
                  />
                </div>
              </div>

              {filteredMembers.length === 0 ? (
                <EmptyState
                  title={tx('لم يتم جلب أعضاء', '未获取到成员列表')}
                  description={tx(
                    'تأكد من تفعيل Server Members Intent في Discord Developer Portal لإظهار قائمة الأعضاء.',
                    '请确认已在 Discord Developer Portal 启用 Server Members Intent 以显示成员列表。',
                  )}
                />
              ) : (
                <div className="max-h-[420px] overflow-y-auto divide-y divide-[#EED891]">
                  {filteredMembers.map((m) => (
                    <div key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {m.avatarUrl ? (
                          <img
                            src={m.avatarUrl}
                            alt={m.displayName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full border border-[#D4AF37] shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-[#FFFFFF] flex items-center justify-center text-xs font-bold text-[#9E7006] shrink-0">
                            {m.displayName.slice(0, 1)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#110D04] truncate">{m.displayName}</div>
                          <div className="text-[11px] font-mono text-[#382B10] truncate">
                            @{m.username} · {m.id}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMember(m);
                          setTargetUserId(m.id);
                          setTargetUsername(m.displayName);
                        }}
                        className="min-h-[36px] px-3 rounded-lg border border-[#E4CE94] bg-[#FFFFFF] text-xs font-bold text-[#8F6300] hover:bg-[#FFF9E5] cursor-pointer shrink-0"
                      >
                        {tx('تحديد للإدارة', '选择管理')}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {selectedMember ? (
                <div className="p-4 rounded-xl border border-[#DFC785] bg-[#FAF8F0] space-y-3">
                  <div className="text-sm font-bold text-[#110D04]">
                    {tx('إدارة رتب العضو:', '管理成员身份组：')} {selectedMember.displayName}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedMember.roles.map((rid) => {
                      const r = roles.find((x) => x.id === rid);
                      if (!r) return null;
                      return (
                        <button
                          key={rid}
                          type="button"
                          onClick={() => void handleRemoveRole(selectedMember.id, rid)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-[#D4AF37] text-xs font-semibold text-[#110D04] hover:border-[#9F1239] hover:text-[#9F1239] cursor-pointer"
                          title={tx('انقر لسحب الرتبة', '点击移除该身份组')}
                        >
                          @{r.name} ×
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={roleToAssign}
                      onChange={(e) => setRoleToAssign(e.target.value)}
                      className="flex-1 min-h-[40px] rounded-xl border border-[#D4AF37] bg-white px-3 text-xs"
                    >
                      <option value="">{tx('— اختر رتبة لمنحها —', '— 选择要授予的身份组 —')}</option>
                      {assignableRoles.map((r) => (
                        <option key={r.id} value={r.id}>
                          @{r.name}
                        </option>
                      ))}
                    </select>
                    <GoldButton onClick={() => void handleAssignRole()}>
                      <UserPlus className="w-4 h-4" />
                      <span>{tx('منح الرتبة', '授予身份组')}</span>
                    </GoldButton>
                  </div>
                </div>
              ) : null}
            </LuxuryCard>

            {/* Moderation Action Form */}
            <LuxuryCard className="lg:col-span-5">
              <form onSubmit={handleSanction} className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">
                  {tx('تنفيذ تحذير أو عقوبة', '执行警告或处罚')}
                </h2>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('معرف العضو (User ID)', '成员 ID (User ID)')}
                  </span>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={targetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    placeholder={tx('اختر عضواً من القائمة أو اكتب ID', '从列表选择成员或直接输入 ID')}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('اسم العضو', '成员名称')}
                  </span>
                  <input
                    type="text"
                    value={targetUsername}
                    onChange={(e) => setTargetUsername(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'warn', label: tx('تحذير مسجل', '记录警告'), icon: ShieldAlert },
                    { id: 'timeout', label: tx('إسكات (Timeout)', '禁言 (Timeout)'), icon: Clock },
                    { id: 'kick', label: tx('طرد (Kick)', '踢出 (Kick)'), icon: UserMinus },
                    { id: 'ban', label: tx('حظر (Ban)', '封禁 (Ban)'), icon: Ban },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = action === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAction(opt.id as 'warn' | 'timeout' | 'kick' | 'ban')}
                        className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer ${
                          active
                            ? 'bg-[#F8F1DD] border-[#D4AF37] text-[#8F6300]'
                            : 'bg-[#FFFFFF] border-[#D4AF37] text-[#382B10]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {action === 'timeout' ? (
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('مدة الإسكات (بالدقائق)', '禁言时长（分钟）')}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={40320}
                      value={timeoutMinutes}
                      onChange={(e) => setTimeoutMinutes(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm tabular-nums"
                    />
                  </label>
                ) : null}

                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('سبب الإجراء', '处罚原因')}
                  </span>
                  <textarea
                    rows={3}
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={tx('اكتب السبب الواضح للمخالفة...', '请输入明确的违规原因...')}
                    className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                  />
                </label>

                <GoldButton
                  type="submit"
                  variant={action === 'ban' || action === 'kick' ? 'danger' : 'primary'}
                  loading={submitting}
                  className="w-full"
                >
                  <Plus className="w-4 h-4" />
                  <span>{tx('تنفيذ الإجراء', '执行操作')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>
          </div>

          <LuxuryCard className="space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">
              {tx(`سجل التحذيرات والعقوبات (${warnings.length})`, `警告与处罚记录 (${warnings.length})`)}
            </h2>
            {warnings.length === 0 ? (
              <EmptyState
                title={tx('سجل نظيف', '记录干净')}
                description={tx(
                  'لم يتم تسجيل أي تحذيرات أو عقوبات في هذا السيرفر حتى الآن.',
                  '该服务器目前尚未记录任何警告或处罚。',
                )}
              />
            ) : (
              <div className="divide-y divide-[#EED891]">
                {warnings.map((w) => (
                  <div key={w.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#110D04]">
                        {w.username}{' '}
                        <span className="text-xs font-semibold text-[#9E7006]">({w.action_taken})</span>
                      </div>
                      <div className="text-xs text-[#382B10] mt-0.5">{w.reason}</div>
                      <div className="text-[11px] text-[#382B10] mt-0.5">
                        {tx('بواسطة:', '执行人：')} {w.moderator_name}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono text-[#382B10] tabular-nums">{formatDate(w.created_at)}</span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteWarning(w.id)}
                        className="p-1.5 text-[#9F1239] hover:bg-[#FFF5F7] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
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
