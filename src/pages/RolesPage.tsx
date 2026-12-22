import { useEffect, useState } from 'react';
import { Pencil, Plus, Save, Trash2 } from 'lucide-react';
import {
  DISCORD_PERMISSION_FLAGS,
  apiFetch,
  hasPermissionBit,
  intToHexColor,
  togglePermissionBit,
} from '../lib/api.ts';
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
import type { DiscordRoleItem, ManageableGuild, RoleAutomationData } from '../types.ts';

export function RolesPage({ guild }: { guild: ManageableGuild }) {
  const { tx, lang } = useI18n();
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [autoConfig, setAutoConfig] = useState<RoleAutomationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingAuto, setSavingAuto] = useState(false);

  // Create/Edit Role State
  const [editingRole, setEditingRole] = useState<DiscordRoleItem | null>(null);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#D4AF37');
  const [newHoist, setNewHoist] = useState(false);
  const [newMentionable, setNewMentionable] = useState(false);
  const [newPermissions, setNewPermissions] = useState('0');
  const [mutatingRole, setMutatingRole] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cfg, res] = await Promise.all([
        apiFetch<RoleAutomationData>(`/api/guilds/${guild.id}/roles/config`),
        apiFetch<{ roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({
          roles: [],
        })),
      ]);
      setAutoConfig(cfg);
      setRoles(res.roles);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل الرتب.', '无法加载身份组。'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [guild.id]);

  const handleSaveAutomation = async () => {
    if (!autoConfig) return;
    setSavingAuto(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<RoleAutomationData>(`/api/guilds/${guild.id}/roles/config`, {
        method: 'PUT',
        body: JSON.stringify(autoConfig),
      });
      setAutoConfig(updated);
      setFeedback({ type: 'success', message: tx('تم حفظ إعدادات الرتب التلقائية.', '自动身份组设置已保存。') });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('فشل الحفظ.', '保存失败。') });
    } finally {
      setSavingAuto(false);
    }
  };

  const resetRoleForm = () => {
    setEditingRole(null);
    setNewName('');
    setNewColor('#D4AF37');
    setNewHoist(false);
    setNewMentionable(false);
    setNewPermissions('0');
  };

  const startEditRole = (role: DiscordRoleItem) => {
    setEditingRole(role);
    setNewName(role.name);
    setNewColor(intToHexColor(role.color));
    setNewHoist(role.hoist);
    setNewMentionable(role.mentionable);
    setNewPermissions(role.permissions || '0');
  };

  const handleSubmitRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setMutatingRole(true);
    setFeedback(null);
    try {
      if (editingRole) {
        await apiFetch(`/api/guilds/${guild.id}/roles/${editingRole.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: newName.trim(),
            colorHex: newColor,
            hoist: newHoist,
            mentionable: newMentionable,
            permissions: newPermissions,
          }),
        });
        setFeedback({
          type: 'success',
          message: tx(`تم تعديل الرتبة "${newName}" في Discord بنجاح.`, `已成功在 Discord 中更新身份组 “${newName}”。`),
        });
      } else {
        await apiFetch(`/api/guilds/${guild.id}/roles`, {
          method: 'POST',
          body: JSON.stringify({
            name: newName.trim(),
            colorHex: newColor,
            hoist: newHoist,
            mentionable: newMentionable,
            permissions: newPermissions,
          }),
        });
        setFeedback({
          type: 'success',
          message: tx(`تم إنشاء الرتبة "${newName}" في Discord بنجاح.`, `已成功在 Discord 中创建身份组 “${newName}”。`),
        });
      }
      resetRoleForm();
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل تنفيذ العملية على الرتبة.', '执行身份组操作失败。'),
      });
    } finally {
      setMutatingRole(false);
    }
  };

  const handleDeleteRole = async (role: DiscordRoleItem) => {
    setMutatingRole(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/roles/${role.id}`, { method: 'DELETE' });
      if (editingRole?.id === role.id) resetRoleForm();
      setFeedback({
        type: 'success',
        message: tx(`تم حذف الرتبة "${role.name}" من Discord.`, `已从 Discord 中删除身份组 “${role.name}”。`),
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر حذف الرتبة.', '无法删除身份组。'),
      });
    } finally {
      setMutatingRole(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('إدارة الرتب والصلاحيات', '身份组与权限管理')}
        description={tx(
          'إنشاء وتعديل وحذف رتب Discord الحقيقية وضبط صلاحياتها والرتب التلقائية للأعضاء الجدد.',
          '创建、编辑与删除真实的 Discord 身份组，精细配置权限及新成员自动身份组。',
        )}
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Auto-Role Config */}
          {autoConfig ? (
            <LuxuryCard className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <LuxuryToggle
                  checked={autoConfig.auto_role_enabled === 1}
                  onChange={(v) => setAutoConfig({ ...autoConfig, auto_role_enabled: v ? 1 : 0 })}
                  label={tx('تفعيل الرتبة التلقائية عند دخول الأعضاء', '成员加入时自动授予身份组')}
                  hint={tx(
                    'يمنح البوت هذه الرتبة تلقائياً لكل عضو بشري ينضم إلى السيرفر.',
                    '每当新成员加入服务器时，机器人将自动赋予此身份组。',
                  )}
                />
                <GoldButton onClick={handleSaveAutomation} loading={savingAuto}>
                  <Save className="w-4 h-4" />
                  <span>{tx('حفظ الأتمتة', '保存自动配置')}</span>
                </GoldButton>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <RoleSelect
                  label={tx('الرتبة التلقائية للأعضاء', '普通成员自动身份组')}
                  value={autoConfig.auto_role_id}
                  onChange={(val) => setAutoConfig({ ...autoConfig, auto_role_id: val })}
                  roles={roles}
                />
                <RoleSelect
                  label={tx('الرتبة التلقائية للبوتات', '机器人自动身份组')}
                  value={autoConfig.bot_auto_role_id}
                  onChange={(val) => setAutoConfig({ ...autoConfig, bot_auto_role_id: val })}
                  roles={roles}
                />
              </div>
            </LuxuryCard>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Create / Edit Role Form */}
            <LuxuryCard className="lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#110D04]">
                  {editingRole
                    ? tx(`تعديل الرتبة: ${editingRole.name}`, `编辑身份组：${editingRole.name}`)
                    : tx('إنشاء رتبة جديدة في Discord', '创建新 Discord 身份组')}
                </h2>
                {editingRole ? (
                  <button
                    type="button"
                    onClick={resetRoleForm}
                    className="text-xs font-semibold text-[#9E7006] hover:underline cursor-pointer"
                  >
                    {tx('إلغاء التعديل', '取消编辑')}
                  </button>
                ) : null}
              </div>

              <form onSubmit={handleSubmitRole} className="space-y-4">
                <div className="flex items-end gap-3">
                  <label className="flex-1 block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx('اسم الرتبة', '身份组名称')}
                    </span>
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={tx('مثال: عضو مميز', '例如：VIP 成员')}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('اللون', '颜色')}</span>
                    <input
                      type="color"
                      value={newColor}
                      onChange={(e) => setNewColor(e.target.value)}
                      className="h-[44px] w-14 rounded-xl border border-[#D4AF37] bg-white p-1 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center gap-2 text-sm text-[#110D04] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newHoist}
                      onChange={(e) => setNewHoist(e.target.checked)}
                      className="w-4 h-4 accent-[#B8860B]"
                    />
                    <span>{tx('إظهار منفصل', '成员列表分组显示')}</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-[#110D04] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newMentionable}
                      onChange={(e) => setNewMentionable(e.target.checked)}
                      className="w-4 h-4 accent-[#B8860B]"
                    />
                    <span>{tx('قابل للمنشن', '允许被 @ 提及')}</span>
                  </label>
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#382B10] mb-2">
                    {tx('الصلاحيات الأساسية', '核心权限设置')}
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                    {DISCORD_PERMISSION_FLAGS.map((perm) => {
                      const active = hasPermissionBit(newPermissions, perm.bit);
                      return (
                        <label
                          key={perm.key}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#EED891] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#110D04] cursor-pointer hover:border-[#DEC98A]"
                        >
                          <span>{lang === 'zh' && perm.labelZh ? perm.labelZh : perm.label}</span>
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() =>
                              setNewPermissions(togglePermissionBit(newPermissions, perm.bit))
                            }
                            className="w-4 h-4 accent-[#B8860B]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                <GoldButton type="submit" loading={mutatingRole} className="w-full">
                  {editingRole ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  <span>
                    {editingRole
                      ? tx('حفظ تعديل الرتبة في Discord', '保存并同步到 Discord')
                      : tx('إنشاء الرتبة في Discord', '在 Discord 中创建身份组')}
                  </span>
                </GoldButton>
              </form>
            </LuxuryCard>

            {/* Real Discord Roles List */}
            <LuxuryCard className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#110D04]">
                  {tx(`رتب السيرفر الحالية (${roles.length})`, `当前服务器身份组 (${roles.length})`)}
                </h2>
              </div>

              {roles.length === 0 ? (
                <EmptyState
                  title={tx('لا توجد رتب محملة', '未加载到身份组')}
                  description={tx(
                    'تأكد من إضافة البوت للسيرفر وضبط DISCORD_BOT_TOKEN لعرض وتعديل رتب السيرفر الحقيقية.',
                    '请确认机器人已加入服务器且已配置 DISCORD_BOT_TOKEN，以查看和编辑真实身份组。',
                  )}
                />
              ) : (
                <div className="divide-y divide-[#EED891]">
                  {roles.map((r) => {
                    const hex = intToHexColor(r.color);
                    const isEditable = r.name !== '@everyone' && !r.managed;
                    return (
                      <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-[#D8C89E] shrink-0"
                            style={{ backgroundColor: hex }}
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#110D04] truncate">{r.name}</div>
                            <div className="text-xs text-[#382B10] font-mono tabular-nums">
                              {r.managed
                                ? tx('رتبة بوت/تكامل', '机器人/集成身份组')
                                : r.name === '@everyone'
                                  ? tx('رتبة افتراضية', '默认身份组')
                                  : tx(`ترتيب ${r.position}`, `顺位 #${r.position}`)}
                            </div>
                          </div>
                        </div>

                        {isEditable ? (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditRole(r)}
                              className="min-h-[38px] px-3 rounded-lg border border-[#D4AF37] bg-[#FFFFFF] text-xs font-semibold text-[#110D04] hover:bg-[#F5EEDB] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#9E7006]" />
                              <span>{tx('تعديل', '编辑')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteRole(r)}
                              disabled={mutatingRole}
                              className="min-h-[38px] px-2.5 rounded-lg border border-[#E8C5CC] bg-white text-xs font-semibold text-[#9F1239] hover:bg-[#FFF5F7] inline-flex items-center cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </LuxuryCard>
          </div>
        </div>
      )}
    </div>
  );
}
