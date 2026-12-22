import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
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
import type {
  BackupRestoreLogData,
  BackupScheduleData,
  ManageableGuild,
  RestoreExecuteResult,
  RestorePreviewData,
  ServerBackupItem,
} from '../types.ts';

export function BackupsPage({
  guild,
  initialPreviewBackupId,
  onClearInitialPreview,
}: {
  guild: ManageableGuild;
  initialPreviewBackupId?: number | null;
  onClearInitialPreview?: () => void;
}) {
  const { t, lang, formatDate, tx } = useI18n();
  const [backups, setBackups] = useState<ServerBackupItem[]>([]);
  const [schedule, setSchedule] = useState<BackupScheduleData | null>(null);
  const [restoreLogs, setRestoreLogs] = useState<BackupRestoreLogData[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [name, setName] = useState('');

  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);
  const [previewData, setPreviewData] = useState<RestorePreviewData | null>(null);
  const [restoreOptions, setRestoreOptions] = useState({
    restoreRoles: true,
    restoreChannels: true,
    restorePermissions: true,
    restoreGuildSettings: true,
    restoreBotConfig: true,
    safeMode: true,
  });
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<RestoreExecuteResult | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        backups: ServerBackupItem[];
        schedule: BackupScheduleData;
        restoreLogs: BackupRestoreLogData[];
      }>(`/api/guilds/${guild.id}/backups`);
      setBackups(res.backups);
      setSchedule(res.schedule);
      setRestoreLogs(res.restoreLogs);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل النسخ الاحتياطية.', '无法加载服务器备份。') });
    } finally {
      setLoading(false);
    }
  }, [guild.id, tx]);

  const handlePreviewRestore = useCallback(
    async (backupId: number) => {
      setPreviewLoadingId(backupId);
      setRestoreResult(null);
      setFeedback(null);
      try {
        const res = await apiFetch<{ preview: RestorePreviewData }>(
          `/api/guilds/${guild.id}/backups/${backupId}/preview`,
          { method: 'POST' },
        );
        setPreviewData(res.preview);
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : tx('تعذر معاينة التغييرات قبل الاستعادة.', '恢复前预览变更失败。'),
        });
      } finally {
        setPreviewLoadingId(null);
      }
    },
    [guild.id, tx],
  );

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  useEffect(() => {
    if (initialPreviewBackupId) {
      void handlePreviewRestore(initialPreviewBackupId);
      onClearInitialPreview?.();
    }
  }, [initialPreviewBackupId, handlePreviewRestore, onClearInitialPreview]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/backups`, {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() || undefined }),
      });
      setName('');
      setFeedback({
        type: 'success',
        message:
          lang === 'zh'
            ? '已成功创建完整服务器备份（频道、分类、身份组、权限覆盖与设置）！'
            : lang === 'en'
              ? 'Full server backup captured (channels, categories, roles, overwrites & guild settings)!'
              : 'تم إنشاء نسخة احتياطية كاملة للسيرفر (القنوات، التصنيفات، الرتب، الصلاحيات، والإعدادات) بنجاح!',
      });
      await loadBackups();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إنشاء النسخة الاحتياطية.', '无法创建服务器备份。') });
    } finally {
      setCreating(false);
    }
  };

  const handleSaveSchedule = async () => {
    if (!schedule) return;
    setSavingSchedule(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ schedule: BackupScheduleData }>(`/api/guilds/${guild.id}/backups/schedule`, {
        method: 'PUT',
        body: JSON.stringify(schedule),
      });
      setSchedule(res.schedule);
      setFeedback({
        type: 'success',
        message:
          lang === 'zh'
            ? '自动定期备份计划已保存。'
            : lang === 'en'
              ? 'Automatic periodic backup schedule saved.'
              : 'تم حفظ إعدادات النسخ الاحتياطي التلقائي والدوري.',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر حفظ الجدولة.', '无法保存备份计划。') });
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleExecuteRestore = async () => {
    if (!previewData) return;
    setRestoring(true);
    setRestoreResult(null);
    setFeedback(null);
    try {
      const res = await apiFetch<RestoreExecuteResult>(
        `/api/guilds/${guild.id}/backups/${previewData.backupId}/restore`,
        {
          method: 'POST',
          body: JSON.stringify(restoreOptions),
        },
      );
      setRestoreResult(res);
      setFeedback({
        type: res.summary.failedCount > 0 ? 'info' : 'success',
        message:
          lang === 'zh'
            ? `安全恢复已完成：创建身份组 ${res.summary.rolesCreated}，分类 ${res.summary.categoriesCreated}，频道 ${res.summary.channelsCreated}，权限更新 ${res.summary.permissionsUpdated}。`
            : lang === 'en'
              ? `Safe restore completed: ${res.summary.rolesCreated} roles, ${res.summary.categoriesCreated} categories, ${res.summary.channelsCreated} channels created; ${res.summary.permissionsUpdated} permissions updated.`
              : `اكتملت الاستعادة الآمنة: تم إنشاء ${res.summary.rolesCreated} رتبة، ${res.summary.categoriesCreated} تصنيف، ${res.summary.channelsCreated} قناة، وتحديث ${res.summary.permissionsUpdated} صلاحية بدون تكرار.`,
      });
      await loadBackups();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر استعادة النسخة.', '无法恢复此备份。') });
    } finally {
      setRestoring(false);
    }
  };

  const handleDownload = (bk: ServerBackupItem) => {
    const blob = new Blob([bk.snapshot_json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sabrobot-backup-${guild.id}-${bk.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/backups/${id}`, { method: 'DELETE' });
    if (previewData?.backupId === id) {
      setPreviewData(null);
      setRestoreResult(null);
    }
    await loadBackups();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('backupTitle')}
        description={t('backupDesc')}
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="space-y-6">
          {/* Interactive Restore Preview & Safe Execution Center */}
          {previewData ? (
            <LuxuryCard className="space-y-5 border-[#D4AF37] bg-gradient-to-b from-[#FFFDF7] to-white">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#D4AF37] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-[#9E7006] font-display font-extrabold text-lg">
                    <ShieldCheck className="w-5 h-5" />
                    <span>
                      {lang === 'zh'
                        ? `恢复前差异预览：${previewData.backupName}`
                        : lang === 'en'
                          ? `Pre-Restore Preview: ${previewData.backupName}`
                          : `معاينة التغييرات قبل الاستعادة: ${previewData.backupName}`}
                    </span>
                  </div>
                  <p className="text-xs text-[#382B10] mt-1 tabular-nums">
                    {formatDate(previewData.createdAt)} · {lang === 'zh' ? '安全防重复模式已激活' : 'Safe Duplicate-Prevention Active'}
                  </p>
                </div>
                <GoldButton
                  variant="secondary"
                  onClick={() => {
                    setPreviewData(null);
                    setRestoreResult(null);
                  }}
                >
                  {t('close')}
                </GoldButton>
              </div>

              {/* Diff Summary Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-white">
                  <div className="text-xs text-[#382B10]">
                    {lang === 'zh' ? '待重建身份组' : lang === 'en' ? 'Roles to Create' : 'رتب سيتم إنشاؤها'}
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-[#9E7006] tabular-nums">
                    +{previewData.rolesToCreate.length}
                  </div>
                  <div className="text-[11px] text-[#382B10] tabular-nums">
                    {lang === 'zh'
                      ? `跳过已存在 ${previewData.rolesMatchedExisting.length}`
                      : lang === 'en'
                        ? `${previewData.rolesMatchedExisting.length} matched (no duplicate)`
                        : `تطابق ${previewData.rolesMatchedExisting.length} بدون تكرار`}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-white">
                  <div className="text-xs text-[#382B10]">
                    {lang === 'zh' ? '待重建分类' : lang === 'en' ? 'Categories to Create' : 'تصنيفات سيتم إنشاؤها'}
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-[#9E7006] tabular-nums">
                    +{previewData.categoriesToCreate.length}
                  </div>
                  <div className="text-[11px] text-[#382B10] tabular-nums">
                    {lang === 'zh'
                      ? `跳过已存在 ${previewData.categoriesMatchedExisting.length}`
                      : lang === 'en'
                        ? `${previewData.categoriesMatchedExisting.length} matched`
                        : `تطابق ${previewData.categoriesMatchedExisting.length} موجود`}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-white">
                  <div className="text-xs text-[#382B10]">
                    {lang === 'zh' ? '待重建频道' : lang === 'en' ? 'Channels to Create' : 'قنوات سيتم إنشاؤها'}
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-[#9E7006] tabular-nums">
                    +{previewData.channelsToCreate.length}
                  </div>
                  <div className="text-[11px] text-[#382B10] tabular-nums">
                    {lang === 'zh'
                      ? `跳过已存在 ${previewData.channelsMatchedExisting.length}`
                      : lang === 'en'
                        ? `${previewData.channelsMatchedExisting.length} matched (no duplicate)`
                        : `تطابق ${previewData.channelsMatchedExisting.length} بدون تكرار`}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-white">
                  <div className="text-xs text-[#382B10]">
                    {lang === 'zh' ? '权限覆盖规则' : lang === 'en' ? 'Overwrites & Settings' : 'قواعد الصلاحيات والإعدادات'}
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-[#110D04] tabular-nums">
                    {previewData.overwritesCount}
                  </div>
                  <div className="text-[11px] text-[#382B10] tabular-nums">
                    {previewData.guildSettingsToApply.length} {lang === 'zh' ? '项服务器设置' : 'API Guild Settings'}
                  </div>
                </div>
              </div>

              {/* Preview Missing Items Lists */}
              {(previewData.rolesToCreate.length > 0 || previewData.channelsToCreate.length > 0) ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] space-y-2">
                    <div className="font-bold text-[#110D04]">
                      {lang === 'zh'
                        ? '将重新创建的缺失身份组'
                        : lang === 'en'
                          ? 'Missing Roles to Recreate'
                          : 'الرتب المحذوفة التي ستُستعاد'}
                    </div>
                    {previewData.rolesToCreate.length === 0 ? (
                      <div className="text-[#382B10]">{tx('لا توجد رتب مفقودة.', '没有缺失的身份组。')}</div>
                    ) : (
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {previewData.rolesToCreate.map((r, i) => (
                          <div key={i} className="text-[#382B10]">@{r.name}</div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] space-y-2">
                    <div className="font-bold text-[#110D04]">
                      {lang === 'zh'
                        ? '将重新创建的缺失频道'
                        : lang === 'en'
                          ? 'Missing Channels to Recreate'
                          : 'القنوات المحذوفة التي ستُستعاد'}
                    </div>
                    {previewData.channelsToCreate.length === 0 ? (
                      <div className="text-[#382B10]">{tx('لا توجد قنوات مفقودة.', '没有缺失的频道。')}</div>
                    ) : (
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {previewData.channelsToCreate.map((c, i) => (
                          <div key={i} className="text-[#382B10]">
                            #{c.name} {c.categoryName ? `(${c.categoryName})` : ''}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {/* Honest Discord API Scope Disclosure */}
              <div className="rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-4 flex items-start gap-3 text-xs text-[#5C4507]">
                <AlertTriangle className="w-4 h-4 text-[#B8860B] shrink-0 mt-0.5" />
                <div className="space-y-1 leading-relaxed">
                  <div className="font-bold">
                    {lang === 'zh'
                      ? 'Discord API 安全恢复边界说明：'
                      : lang === 'en'
                        ? 'Discord API Restore Scope & Safe Mode:'
                        : 'نطاق الاستعادة المسموح به عبر Discord API ووضع الأمان:'}
                  </div>
                  <p>
                    {lang === 'zh'
                      ? '安全恢复模式不会删除现有频道或身份组，并自动匹配已有名称防止重复创建。Discord API 不允许恢复已离开成员或已删除的聊天消息记录。'
                      : lang === 'en'
                        ? 'Safe Mode never deletes existing channels or roles and matches existing items by name to prevent duplicates. Discord API does not permit restoring departed members or deleted message histories.'
                        : 'وضع الاستعادة الآمن لا يحذف أي قنوات أو رتب حالية، ويطابق الأسماء لمنع التكرار. لا تسمح Discord API باستعادة عضوية الأعضاء المغادرين أو الرسائل المحذوفة.'}
                  </p>
                </div>
              </div>

              {/* Granular Restore Checkboxes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                {[
                  {
                    key: 'restoreRoles' as const,
                    label:
                      lang === 'zh'
                        ? '恢复身份组及排序'
                        : lang === 'en'
                          ? 'Restore Roles & Hierarchy'
                          : 'استعادة الرتب وترتيبها',
                  },
                  {
                    key: 'restoreChannels' as const,
                    label:
                      lang === 'zh'
                        ? '恢复分类与频道结构'
                        : lang === 'en'
                          ? 'Restore Categories & Channels'
                          : 'استعادة التصنيفات والقنوات',
                  },
                  {
                    key: 'restorePermissions' as const,
                    label:
                      lang === 'zh'
                        ? '恢复频道与身份组权限'
                        : lang === 'en'
                          ? 'Restore Permission Overwrites'
                          : 'استعادة صلاحيات القنوات والرتب',
                  },
                  {
                    key: 'restoreGuildSettings' as const,
                    label:
                      lang === 'zh'
                        ? '恢复 API 支持的服务器设置'
                        : lang === 'en'
                          ? 'Restore Discord Guild Settings'
                          : 'استعادة إعدادات السيرفر المسموحة',
                  },
                  {
                    key: 'restoreBotConfig' as const,
                    label:
                      lang === 'zh'
                        ? '恢复 SABROBOT 面板设置'
                        : lang === 'en'
                          ? 'Restore SABROBOT Configs'
                          : 'استعادة إعدادات لوحة SABROBOT',
                  },
                  {
                    key: 'safeMode' as const,
                    label:
                      lang === 'zh'
                        ? '启用安全防重复模式'
                        : lang === 'en'
                          ? 'Safe Mode (Prevent Duplicates)'
                          : 'وضع الاستعادة الآمن (منع التكرار)',
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2.5 p-3 rounded-xl border border-[#D4AF37] bg-white cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={restoreOptions[opt.key]}
                      onChange={(e) =>
                        setRestoreOptions({ ...restoreOptions, [opt.key]: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#B8860B]"
                    />
                    <span className="text-xs font-semibold text-[#110D04]">{opt.label}</span>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <GoldButton onClick={() => void handleExecuteRestore()} loading={restoring}>
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {lang === 'zh'
                      ? '确认并执行安全恢复'
                      : lang === 'en'
                        ? 'Confirm & Execute Safe Restore'
                        : 'تأكيد وتنفيذ الاستعادة الآمنة الآن'}
                  </span>
                </GoldButton>
              </div>

              {/* Live Step-by-Step Execution Result */}
              {restoreResult ? (
                <div className="border-t border-[#D4AF37] pt-4 space-y-3">
                  <div className="flex items-center gap-2 font-display text-sm font-bold text-[#8F6300]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {lang === 'zh'
                        ? '恢复执行详细报告'
                        : lang === 'en'
                          ? 'Restore Execution Report'
                          : 'سجل تفاصيل عملية الاستعادة'}
                    </span>
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-[#EED891] rounded-xl border border-[#D4AF37] bg-white px-4">
                    {restoreResult.logs.map((step, idx) => (
                      <div key={idx} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <span className="font-bold text-[#110D04]">{step.target}</span>
                          <span className="text-[#382B10] ms-2">{step.detail}</span>
                        </div>
                        <span
                          className={`font-mono font-bold uppercase shrink-0 ${
                            step.action === 'failed'
                              ? 'text-[#BE123C]'
                              : step.action === 'created'
                                ? 'text-[#8F6300]'
                                : 'text-[#382B10]'
                          }`}
                        >
                          {step.action}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </LuxuryCard>
          ) : null}

          {/* Top Grid: Manual Backup + Auto Scheduler + Backups List */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 space-y-6">
              {/* Manual Backup */}
              <LuxuryCard>
                <form onSubmit={handleCreate} className="space-y-4">
                  <h2 className="font-display text-base font-bold text-[#110D04]">
                    {lang === 'zh'
                      ? '创建手动备份'
                      : lang === 'en'
                        ? 'Create Manual Backup'
                        : 'إنشاء نسخة احتياطية يدوية'}
                  </h2>
                  <p className="text-xs text-[#382B10] leading-relaxed">
                    {lang === 'zh'
                      ? '立即快照所有频道、分类、排序、身份组、权限及服务器设置。'
                      : lang === 'en'
                        ? 'Captures channels, categories, order, roles, permission overwrites, and guild settings.'
                        : 'ينسخ جميع القنوات والتصنيفات والرتب وصلاحياتها وترتيبها وإعدادات السيرفر فوراً.'}
                  </p>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {lang === 'zh' ? '备份名称（可选）' : lang === 'en' ? 'Backup Name (Optional)' : 'اسم النسخة (اختياري)'}
                    </span>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={lang === 'zh' ? '例如：安全更新前备份' : lang === 'en' ? 'e.g. Pre-Update Snapshot' : 'مثال: نسخة سليمة قبل التعديلات'}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                    />
                  </label>
                  <GoldButton type="submit" loading={creating} className="w-full">
                    <Plus className="w-4 h-4" />
                    <span>
                      {lang === 'zh' ? '立即创建备份' : lang === 'en' ? 'Create Backup Now' : 'إنشاء نسخة احتياطية الآن'}
                    </span>
                  </GoldButton>
                </form>
              </LuxuryCard>

              {/* Automatic Periodic Schedule */}
              {schedule ? (
                <LuxuryCard className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#B8860B]" />
                    <h2 className="font-display text-base font-bold text-[#110D04]">
                      {lang === 'zh'
                        ? '自动定期备份计划'
                        : lang === 'en'
                          ? 'Automatic Periodic Backups'
                          : 'النسخ الاحتياطي التلقائي والدوري'}
                    </h2>
                  </div>

                  <LuxuryToggle
                    checked={schedule.enabled === 1}
                    onChange={(v) => setSchedule({ ...schedule, enabled: v ? 1 : 0 })}
                    label={
                      lang === 'zh'
                        ? '启用自动定时备份'
                        : lang === 'en'
                          ? 'Enable Auto Backups'
                          : 'تفعيل النسخ التلقائي الدوري'
                    }
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                        {lang === 'zh' ? '间隔周期' : lang === 'en' ? 'Interval' : 'كل كم ساعة'}
                      </span>
                      <select
                        value={schedule.interval_hours}
                        onChange={(e) =>
                          setSchedule({ ...schedule, interval_hours: Number(e.target.value) || 24 })
                        }
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                      >
                        <option value={6}>6h</option>
                        <option value={12}>12h</option>
                        <option value={24}>24h</option>
                        <option value={72}>72h</option>
                        <option value={168}>168h (7d)</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                        {lang === 'zh' ? '最大保留份数' : lang === 'en' ? 'Max Retained' : 'الاحتفاظ بـ'}
                      </span>
                      <select
                        value={schedule.max_keep}
                        onChange={(e) => setSchedule({ ...schedule, max_keep: Number(e.target.value) || 5 })}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-sm"
                      >
                        <option value={3}>3</option>
                        <option value={5}>5</option>
                        <option value={10}>10</option>
                        <option value={20}>20</option>
                      </select>
                    </label>
                  </div>

                  {schedule.next_backup_at > 0 && schedule.enabled === 1 ? (
                    <div className="text-[11px] font-mono text-[#382B10] tabular-nums">
                      {lang === 'zh' ? '下次备份：' : 'Next: '}{formatDate(schedule.next_backup_at)}
                    </div>
                  ) : null}

                  <GoldButton
                    variant="secondary"
                    onClick={() => void handleSaveSchedule()}
                    loading={savingSchedule}
                    className="w-full"
                  >
                    <span>
                      {lang === 'zh' ? '保存自动备份计划' : lang === 'en' ? 'Save Schedule' : 'حفظ جدولة النسخ'}
                    </span>
                  </GoldButton>
                </LuxuryCard>
              ) : null}
            </div>

            {/* Saved Backups List */}
            <div className="lg:col-span-8 space-y-6">
              <LuxuryCard className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">
                  {lang === 'zh'
                    ? `已保存备份 (${backups.length})`
                    : lang === 'en'
                      ? `Saved Backups (${backups.length})`
                      : `قائمة النسخ الاحتياطية (${backups.length})`}
                </h2>
                {backups.length === 0 ? (
                  <EmptyState
                    title={lang === 'zh' ? '暂无备份记录' : lang === 'en' ? 'No Backups Yet' : 'لا توجد نسخ احتياطية بعد'}
                    description={
                      lang === 'zh'
                        ? '创建您的第一个服务器备份，以便随时预览和恢复频道、身份组及权限。'
                        : lang === 'en'
                          ? 'Create your first backup to preview and safely restore channels, roles, and permissions.'
                          : 'أنشئ أول نسخة احتياطية لحفظ بنية السيرفر الكاملة ومعاينتها واستعادتها عند الحاجة.'
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {backups.map((bk) => (
                      <div
                        key={bk.id}
                        className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="font-display text-sm font-bold text-[#110D04] flex items-center gap-2">
                            <ArchiveRestore className="w-4 h-4 text-[#9E7006] shrink-0" />
                            <span className="truncate">{bk.name}</span>
                            <span className="text-[11px] font-mono text-[#9E7006]">
                              · {bk.backup_type === 'auto' ? (lang === 'zh' ? '自动' : 'Auto') : (lang === 'zh' ? '手动' : 'Manual')}
                            </span>
                          </div>
                          <div className="text-xs text-[#382B10] tabular-nums">
                            {bk.categories_count ?? 0} {lang === 'zh' ? '个分类' : 'Categories'} · {bk.channels_count} {lang === 'zh' ? '个频道' : 'Channels'} · {bk.roles_count} {lang === 'zh' ? '个身份组' : 'Roles'} · {bk.created_by}
                          </div>
                          <div className="text-[11px] font-mono text-[#382B10] tabular-nums">
                            {formatDate(bk.created_at)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <GoldButton
                            variant="secondary"
                            loading={previewLoadingId === bk.id}
                            onClick={() => void handlePreviewRestore(bk.id)}
                          >
                            <Eye className="w-3.5 h-3.5 text-[#9E7006]" />
                            <span>
                              {lang === 'zh'
                                ? '预览并恢复'
                                : lang === 'en'
                                  ? 'Preview & Restore'
                                  : 'معاينة واستعادة'}
                            </span>
                          </GoldButton>
                          <button
                            type="button"
                            onClick={() => handleDownload(bk)}
                            className="min-h-[44px] px-3 rounded-xl border border-[#D4AF37] bg-white text-[#9E7006] hover:bg-[#FFFFFF] cursor-pointer inline-flex items-center justify-center"
                            title="JSON"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(bk.id)}
                            className="min-h-[44px] px-3 rounded-xl text-[#9F1239] hover:bg-[#FFF5F7] cursor-pointer inline-flex items-center justify-center"
                            title={t('delete')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </LuxuryCard>

              {/* Restore Operations History */}
              <LuxuryCard className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">
                  {lang === 'zh'
                    ? '历史恢复操作日志'
                    : lang === 'en'
                      ? 'Restore Operation History'
                      : 'سجل عمليات الاستعادة المنفذة'}
                </h2>
                {restoreLogs.length === 0 ? (
                  <p className="text-xs text-[#382B10]">
                    {lang === 'zh'
                      ? '暂无恢复操作记录。'
                      : lang === 'en'
                        ? 'No restore operations executed yet.'
                        : 'لم يتم تنفيذ أي عملية استعادة بعد.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[#EED891]">
                    {restoreLogs.map((rl) => {
                      let summaryText = rl.status;
                      try {
                        const parsed = JSON.parse(rl.summary_json) as {
                          summary?: RestoreExecuteResult['summary'];
                        };
                        if (parsed.summary) {
                          summaryText = `+${parsed.summary.rolesCreated} Roles · +${parsed.summary.categoriesCreated} Cats · +${parsed.summary.channelsCreated} Channels · ${parsed.summary.permissionsUpdated} Perms`;
                        }
                      } catch {
                        // ignore
                      }
                      return (
                        <div key={rl.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-bold text-[#110D04]">
                              {rl.backup_name} · {rl.actor_name}
                            </div>
                            <div className="text-[#382B10] tabular-nums mt-0.5">{summaryText}</div>
                          </div>
                          <div className="font-mono text-[#382B10] tabular-nums shrink-0">
                            {formatDate(rl.created_at)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </LuxuryCard>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
