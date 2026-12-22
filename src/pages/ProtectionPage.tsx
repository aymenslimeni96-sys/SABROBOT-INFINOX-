import { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  ArchiveRestore,
  CheckCircle2,
  Lock,
  Save,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserX,
  Zap,
} from 'lucide-react';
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
import type {
  DiscordRoleItem,
  ManageableGuild,
  ProtectionConfigData,
  SecurityIncidentData,
  ServerBackupItem,
} from '../types.ts';

export function ProtectionPage({
  guild,
  onNavigateBackupPreview,
}: {
  guild: ManageableGuild;
  onNavigateBackupPreview?: (backupId: number) => void;
}) {
  const { t, tx, lang, formatDate } = useI18n();
  const [config, setConfig] = useState<ProtectionConfigData | null>(null);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [incidents, setIncidents] = useState<SecurityIncidentData[]>([]);
  const [latestBackup, setLatestBackup] = useState<ServerBackupItem | null>(null);
  const [isGuildOwner, setIsGuildOwner] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const [mitigateTarget, setMitigateTarget] = useState<SecurityIncidentData | null>(null);
  const [mitigateMode, setMitigateMode] = useState<'strip_admin_roles' | 'quarantine'>('strip_admin_roles');
  const [mitigateBusy, setMitigateBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, res, incRes] = await Promise.all([
        apiFetch<ProtectionConfigData>(`/api/guilds/${guild.id}/protection`),
        apiFetch<{ roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({
          roles: [],
        })),
        apiFetch<{
          incidents: SecurityIncidentData[];
          latestHealthyBackup: ServerBackupItem | null;
          isGuildOwner: boolean;
        }>(`/api/guilds/${guild.id}/protection/incidents`),
      ]);
      setConfig(cfg);
      setRoles(res.roles);
      setIncidents(incRes.incidents);
      setLatestBackup(incRes.latestHealthyBackup);
      setIsGuildOwner(incRes.isGuildOwner);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل إعدادات الحماية.', '无法加载安全防护配置。'),
      });
    } finally {
      setLoading(false);
    }
  }, [guild.id]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<ProtectionConfigData>(`/api/guilds/${guild.id}/protection`, {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(updated);
      setFeedback({
        type: 'success',
        message:
          lang === 'zh'
            ? '反破坏与安全规则已保存并即时生效。'
            : lang === 'en'
              ? 'Protection & Anti-Nuke rules saved and activated.'
              : 'تم حفظ قواعد الحماية ومكافحة التخريب وتفعيلها فوراً.',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('فشل الحفظ.', '保存失败。') });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickActivateAntiHackers = async () => {
    if (!config) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Partial<ProtectionConfigData> = {
        ...config,
        anti_hackers_enabled: 1,
        anti_hackers_restore_channels: 1,
        anti_nuke_enabled: 1,
        anti_nuke_role_protection: 1,
        notify_owner_dm: 1,
        auto_lockdown_on_nuke: 1,
      };
      const updated = await apiFetch<ProtectionConfigData>(`/api/guilds/${guild.id}/protection`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setConfig(updated);
      setFeedback({
        type: 'success',
        message: tx(
          '🛡️ تم تشغيل زر ونظام مكافحة الهكرز بنجاح! السيرفر الآن محمي 100% ضد حذف القنوات وسحب الرتب.',
          '🛡️ 防黑客护盾已成功开启！服务器现已 100% 免疫删频道破坏。',
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل تفعيل مكافحة الهكرز.', '开启防黑客失败。'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleEmergencyToggle = async () => {
    if (!config) return;
    setLockBusy(true);
    setFeedback(null);
    try {
      if (config.emergency_locked === 1) {
        const res = await apiFetch<{ unlockedChannelsCount: number; config: ProtectionConfigData }>(
          `/api/guilds/${guild.id}/protection/emergency-unlock`,
          { method: 'POST' },
        );
        setConfig(res.config);
        setFeedback({
          type: 'success',
          message:
            lang === 'zh'
              ? `已解除紧急锁定，恢复了 ${res.unlockedChannelsCount} 个频道的先前权限。`
              : lang === 'en'
                ? `Emergency Lockdown lifted. Restored prior permissions on ${res.unlockedChannelsCount} channels.`
                : `تم رفع القفل الطارئ واستعادة صلاحيات الإرسال لـ ${res.unlockedChannelsCount} قناة.`,
        });
      } else {
        const res = await apiFetch<{ lockedChannelsCount: number; dmSent: boolean; config: ProtectionConfigData }>(
          `/api/guilds/${guild.id}/protection/emergency-lock`,
          { method: 'POST', body: JSON.stringify({ reason: tx('تفعيل يدوي للقفل الطارئ من لوحة الحماية', '从安全防护面板手动开启紧急锁定') }) },
        );
        setConfig(res.config);
        setFeedback({
          type: 'info',
          message:
            lang === 'zh'
              ? `已启用紧急锁定！已临时限制 ${res.lockedChannelsCount} 个公开频道发言。`
              : lang === 'en'
                ? `Emergency Lockdown activated! Locked ${res.lockedChannelsCount} public text channels.`
                : `تم تفعيل القفل الطارئ وإغلاق الإرسال مؤقتاً في ${res.lockedChannelsCount} قناة عامة لحماية السيرفر.`,
        });
      }
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تنفيذ القفل الطارئ.', '无法执行紧急锁定。') });
    } finally {
      setLockBusy(false);
    }
  };

  const handleResolveIncident = async (id: number) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/protection/incidents/${id}/resolve`, { method: 'POST' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحديث الحالة.', '无法更新状态。') });
    }
  };

  const handleConfirmActorMitigation = async () => {
    if (!mitigateTarget) return;
    setMitigateBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/protection/incidents/${mitigateTarget.id}/mitigate-actor`, {
        method: 'POST',
        body: JSON.stringify({ mode: mitigateMode, confirm: true }),
      });
      setMitigateTarget(null);
      setFeedback({
        type: 'success',
        message:
          lang === 'zh'
            ? '已在服主确认下对该异常操作者执行单独权限限制。'
            : lang === 'en'
              ? 'Owner-confirmed single-actor mitigation executed.'
              : 'تم تنفيذ الإجراء اليدوي المؤكد من المالك على المنفذ المحدد وتسجيله.',
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تنفيذ الإجراء.', '无法执行此操作。') });
    } finally {
      setMitigateBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('protectionTitle')}
        description={t('protectionDesc')}
        action={
          <GoldButton onClick={handleSave} loading={saving} disabled={!config}>
            <Save className="w-4 h-4" />
            <span>{t('saveChanges')}</span>
          </GoldButton>
        }
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading || !config ? (
        <SkeletonRows rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Anti-Hackers Ultimate Defense Banner & Dedicated Button */}
          <LuxuryCard className="border-2 border-[#D4AF37] bg-gradient-to-r from-[#FFFDF5] via-[#FFF9E6] to-[#FAF2D4] p-5 sm:p-6 shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="p-2 rounded-xl royal-gold-gradient text-white shadow-xs">
                    <ShieldCheck className="w-5 h-5" />
                  </span>
                  <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#110D04]">
                    {tx('زر ونظام مكافحة الهكرز (Anti-Hackers)', '防黑客反破坏专属护盾 (Anti-Hackers)')}
                  </h2>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-extrabold border ${
                      config.anti_hackers_enabled !== 0
                        ? 'bg-[#10B981]/10 text-[#047857] border-[#10B981]/30'
                        : 'bg-[#9F1239]/10 text-[#9F1239] border-[#9F1239]/30'
                    }`}
                  >
                    {config.anti_hackers_enabled !== 0
                      ? tx('🛡️ درع مكافحة الهكرز مفعّل ونشط', '🛡️ 防黑客护盾已激活')
                      : tx('⚠️ مكافحة الهكرز متوقفة', '⚠️ 防黑客护盾已暂停')}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#382B10] leading-relaxed max-w-2xl font-medium">
                  {tx(
                    'حتى لو دخل مخرب برتبة إدارية عالية وحاول حذف القنوات؛ يتصدى له البوت فوراً: يستعيد القناة المحذوفة بنفس الاسم والصلاحيات والمكان، ويسحب جميع رتبه الإدارية ويعزله بالتايم آوت فوراً 28 يوماً!',
                    '即使恶意破坏者拥有高级管理身份组尝试删除频道或身份组，机器人也将即刻拦截：立即原位恢复该频道及其完整权限，并剥夺破坏者的全部管理权限且禁言28天！',
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = config.anti_hackers_enabled !== 0 ? 0 : 1;
                    setConfig({ ...config, anti_hackers_enabled: nextVal });
                  }}
                  className={`min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md ${
                    config.anti_hackers_enabled !== 0
                      ? 'royal-gold-gradient text-white border border-[#8F6300]'
                      : 'bg-white text-[#110D04] border-[1.5px] border-[#D4AF37] hover:bg-[#FFFBF0]'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 text-white" />
                  <span>
                    {config.anti_hackers_enabled !== 0
                      ? tx('زر مكافحة الهكرز: [ شغال ✓ ]', '防黑客按钮：[ 运行中 ✓ ]')
                      : tx('زر مكافحة الهكرز: [ اضغط للتشغيل ]', '防黑客按钮：[ 点击开启 ]')}
                  </span>
                </button>

                {config.anti_hackers_enabled === 0 ? (
                  <GoldButton
                    variant="primary"
                    loading={saving}
                    onClick={() => void handleQuickActivateAntiHackers()}
                  >
                    <Zap className="w-4 h-4" />
                    <span>{tx('تشغيل مكافحة الهكرز فوراً', '立即开启防黑客')}</span>
                  </GoldButton>
                ) : null}
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-[#D4AF37]/40 grid grid-cols-1 md:grid-cols-2 gap-4">
              <LuxuryToggle
                checked={config.anti_hackers_restore_channels !== 0}
                onChange={(v) => setConfig({ ...config, anti_hackers_restore_channels: v ? 1 : 0 })}
                label={tx('استعادة القنوات المحذوفة فوراً بنفس الصلاحيات والموقع', '秒级自动原位恢复被删频道与完整权限')}
                hint={tx(
                  'عندما يحذف أي مخرب قناة، يعيد البوت إنشاءها فوراً بنفس الاسم والصلاحيات والتصنيف.',
                  '任何非信任成员删除频道时，机器人立即自动重建同名、同权限与同分类频道。',
                )}
              />
              <LuxuryToggle
                checked={config.anti_nuke_role_protection !== 0}
                onChange={(v) => setConfig({ ...config, anti_nuke_role_protection: v ? 1 : 0 })}
                label={tx('سحب رتب المخرب تلقائياً وعزله بالتايم آوت 28 يوماً', '自动剥夺破坏者身份组并封锁禁言28天')}
                hint={tx(
                  'يجرد المخرب من كافة الصلاحيات الحساسة لمنعه من إحداث أي ضرر إضافي للسيرفر.',
                  '迅速剥夺破坏者的管理员与管理频道等高危权限，防止进一步破坏。',
                )}
              />
            </div>
          </LuxuryCard>

          {/* Emergency Lockdown & Instant Structure Recovery Banner */}
          <LuxuryCard
            className={`border-2 ${
              config.emergency_locked === 1
                ? 'border-[#BE123C] bg-[#FFF8F8]'
                : 'border-[#D4AF37] bg-gradient-to-l from-[#FFFDF7] to-[#FAF4E1]'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 font-display text-lg font-extrabold text-[#110D04]">
                  {config.emergency_locked === 1 ? (
                    <AlertOctagon className="w-5 h-5 text-[#BE123C]" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-[#9E7006]" />
                  )}
                  <span>
                    {config.emergency_locked === 1
                      ? lang === 'zh'
                        ? '服务器当前处于【紧急锁定】状态'
                        : lang === 'en'
                          ? 'EMERGENCY LOCKDOWN ACTIVE'
                          : 'القفل الطارئ للسيرفر مفعّل حالياً'
                      : lang === 'zh'
                        ? '紧急安全锁定与快速结构恢复'
                        : lang === 'en'
                          ? 'Emergency Lockdown & Healthy Backup Recovery'
                          : 'القفل الطارئ والاستعادة السريعة من آخر نسخة سليمة'}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#382B10] leading-relaxed">
                  {config.emergency_locked === 1
                    ? `${
                        lang === 'zh'
                          ? '锁定时间：'
                          : lang === 'en'
                            ? 'Locked at: '
                            : 'تم قفل القنوات العامة في: '
                      }${config.emergency_locked_at ? formatDate(config.emergency_locked_at) : ''}`
                    : lang === 'zh'
                      ? '检测到可疑删频道/删身份组时，可一键暂时冻结公开频道，或直接预览并恢复最近一次健康备份。'
                      : lang === 'en'
                        ? 'Temporarily lock public text channels during suspicious activity or jump straight to preview/restore your last healthy backup.'
                        : 'أوقف العمليات المشبوهة مؤقتاً بقفل القنوات العامة، أو انتقل فوراً لمعاينة واستعادة بنية السيرفر من آخر نسخة سليمة.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <GoldButton
                  variant={config.emergency_locked === 1 ? 'primary' : 'danger'}
                  loading={lockBusy}
                  onClick={() => void handleEmergencyToggle()}
                >
                  {config.emergency_locked === 1 ? (
                    <>
                      <Unlock className="w-4 h-4" />
                      <span>
                        {lang === 'zh'
                          ? '解除紧急锁定'
                          : lang === 'en'
                            ? 'Unlock Server'
                            : 'رفع القفل الطارئ'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>
                        {lang === 'zh'
                          ? '紧急锁定服务器'
                          : lang === 'en'
                            ? 'Emergency Lock'
                            : 'قفل طارئ فوري'}
                      </span>
                    </>
                  )}
                </GoldButton>

                {latestBackup && onNavigateBackupPreview ? (
                  <GoldButton
                    variant="secondary"
                    onClick={() => onNavigateBackupPreview(latestBackup.id)}
                  >
                    <ArchiveRestore className="w-4 h-4 text-[#9E7006]" />
                    <span>
                      {lang === 'zh'
                        ? '从最近健康备份恢复'
                        : lang === 'en'
                          ? 'Restore Last Healthy Backup'
                          : 'استعادة من آخر نسخة سليمة'}
                    </span>
                  </GoldButton>
                ) : null}
              </div>
            </div>
          </LuxuryCard>

          {/* Protection Rules Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Enhanced Anti-Nuke */}
            <LuxuryCard className="space-y-4">
              <LuxuryToggle
                checked={config.anti_nuke_enabled === 1}
                onChange={(v) => setConfig({ ...config, anti_nuke_enabled: v ? 1 : 0 })}
                label={
                  lang === 'zh'
                    ? '反破坏安全护盾 (Anti-Nuke)'
                    : lang === 'en'
                      ? 'Anti-Nuke Sabotage Protection'
                      : 'مكافحة التخريب الإداري (Anti-Nuke)'
                }
                hint={
                  lang === 'zh'
                    ? '自动监控大量删除频道/身份组、频繁封禁以及高危权限变更。'
                    : lang === 'en'
                      ? 'Monitors mass channel/role deletions, rapid bans, and dangerous role permission escalations.'
                      : 'يكتشف الحذف غير الطبيعي للقنوات والرتب والتغييرات الخطيرة في الصلاحيات.'
                }
              />

              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {lang === 'zh' ? '每分钟封禁阈值' : lang === 'en' ? 'Max Bans / Min' : 'حد الحظر الأقصى / دقيقة'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={config.anti_nuke_max_bans}
                    onChange={(e) =>
                      setConfig({ ...config, anti_nuke_max_bans: Number(e.target.value) || 3 })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm tabular-nums text-[#110D04]"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {lang === 'zh' ? '每分钟删频道/身份组阈值' : lang === 'en' ? 'Max Deletes / Min' : 'حد حذف القنوات والرتب / دقيقة'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={config.anti_nuke_max_deletes}
                    onChange={(e) =>
                      setConfig({ ...config, anti_nuke_max_deletes: Number(e.target.value) || 2 })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm tabular-nums text-[#110D04]"
                  />
                </label>
              </div>

              <div className="space-y-1 pt-2 border-t border-[#EED891]">
                <LuxuryToggle
                  checked={config.anti_nuke_role_protection !== 0}
                  onChange={(v) => setConfig({ ...config, anti_nuke_role_protection: v ? 1 : 0 })}
                  label={
                    lang === 'zh'
                      ? '检测高危权限变更 (Admin / Manage Guild/Roles)'
                      : lang === 'en'
                        ? 'Detect Dangerous Role Permission Escalations'
                        : 'اكتشاف التغييرات الخطيرة في صلاحيات الرتب'
                  }
                />
                <LuxuryToggle
                  checked={config.notify_owner_dm !== 0}
                  onChange={(v) => setConfig({ ...config, notify_owner_dm: v ? 1 : 0 })}
                  label={
                    lang === 'zh'
                      ? '立即私信通知服务器所有者'
                      : lang === 'en'
                        ? 'Immediate DM Alert to Server Owner'
                        : 'إرسال تنبيه فوري في الخاص لمالك السيرفر'
                  }
                />
                <LuxuryToggle
                  checked={config.auto_lockdown_on_nuke === 1}
                  onChange={(v) => setConfig({ ...config, auto_lockdown_on_nuke: v ? 1 : 0 })}
                  label={
                    lang === 'zh'
                      ? '检测到大规模破坏时自动开启紧急锁定'
                      : lang === 'en'
                        ? 'Auto-Trigger Emergency Lock on Mass Sabotage'
                        : 'تفعيل القفل الطارئ تلقائياً عند رصد تخريب جماعي'
                  }
                />
              </div>
            </LuxuryCard>

            {/* Anti-Raid */}
            <LuxuryCard className="space-y-4">
              <LuxuryToggle
                checked={config.anti_raid_enabled === 1}
                onChange={(v) => setConfig({ ...config, anti_raid_enabled: v ? 1 : 0 })}
                label={tx('مكافحة الغارات (Anti-Raid)', '反突袭防护 (Anti-Raid)')}
                hint={tx(
                  'يراقب موجة انضمام الحسابات المفاجئة ويعزل الحسابات المتجاوزة للحد.',
                  '实时监控突发账号涌入并自动隔离超出阈值的账号。',
                )}
              />
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('حد الانضمام', '加入人数上限')}
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={config.raid_join_threshold}
                    onChange={(e) =>
                      setConfig({ ...config, raid_join_threshold: Number(e.target.value) || 10 })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm tabular-nums text-[#110D04]"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('خلال (ثانية)', '时间窗口（秒）')}
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={config.raid_window_seconds}
                    onChange={(e) =>
                      setConfig({ ...config, raid_window_seconds: Number(e.target.value) || 30 })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm tabular-nums text-[#110D04]"
                  />
                </label>
              </div>
              <RoleSelect
                label={tx('رتبة العزل المؤقت (Quarantine Role)', '临时隔离身份组 (Quarantine Role)')}
                value={config.quarantine_role_id}
                onChange={(val) => setConfig({ ...config, quarantine_role_id: val })}
                roles={roles}
                placeholder={tx('— اختر رتبة العزل —', '— 请选择隔离身份组 —')}
              />
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('معرفات الأعضاء المستثنين (Whitelist IDs)', '白名单成员 ID 列表 (Whitelist IDs)')}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  value={config.whitelist_user_ids}
                  onChange={(e) => setConfig({ ...config, whitelist_user_ids: e.target.value })}
                  placeholder="123456789012345678, ..."
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm font-mono text-[#110D04]"
                />
              </label>
            </LuxuryCard>

            {/* Anti-Spam */}
            <LuxuryCard className="space-y-4">
              <LuxuryToggle
                checked={config.anti_spam_enabled === 1}
                onChange={(v) => setConfig({ ...config, anti_spam_enabled: v ? 1 : 0 })}
                label={tx('مكافحة السبام وتكرار الرسائل (Anti-Spam)', '反刷屏防护 (Anti-Spam)')}
                hint={tx(
                  'يحذف الرسائل المتتالية السريعة تلقائياً ويسجل المخالفة في السجلات.',
                  '自动删除高频刷屏消息并记录违规到安全日志。',
                )}
              />
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('أقصى عدد رسائل', '最大消息数')}
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={50}
                    value={config.spam_max_messages}
                    onChange={(e) =>
                      setConfig({ ...config, spam_max_messages: Number(e.target.value) || 5 })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm tabular-nums text-[#110D04]"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('المدة (ثانية)', '时间窗口（秒）')}
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={config.spam_window_seconds}
                    onChange={(e) =>
                      setConfig({ ...config, spam_window_seconds: Number(e.target.value) || 5 })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm tabular-nums text-[#110D04]"
                  />
                </label>
              </div>
            </LuxuryCard>

            {/* Anti-Links & Bad Words */}
            <LuxuryCard className="space-y-4">
              <LuxuryToggle
                checked={config.anti_links_enabled === 1}
                onChange={(v) => setConfig({ ...config, anti_links_enabled: v ? 1 : 0 })}
                label={tx('منع الروابط الخارجية (Anti-Links)', '外部链接拦截 (Anti-Links)')}
                hint={tx(
                  'يحذف أي رابط خارجي ما لم يكن ضمن النطاقات المسموحة أدناه.',
                  '自动删除未列入下方允许域名的所有外部链接。',
                )}
              />
              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                  {tx('النطاقات المسموحة (مفصولة بفاصلة)', '允许的域名（逗号分隔）')}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  value={config.allowed_domains}
                  onChange={(e) => setConfig({ ...config, allowed_domains: e.target.value })}
                  placeholder="youtube.com, discord.com, twitch.tv"
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm font-mono text-[#110D04]"
                />
              </label>

              <div className="pt-2 border-t border-[#EED891]">
                <LuxuryToggle
                  checked={config.bad_words_enabled === 1}
                  onChange={(v) => setConfig({ ...config, bad_words_enabled: v ? 1 : 0 })}
                  label={tx('تصفية الكلمات المحظورة', '违禁词过滤')}
                />
                <textarea
                  rows={2}
                  value={config.bad_words_list}
                  onChange={(e) => setConfig({ ...config, bad_words_list: e.target.value })}
                  placeholder={tx('اكتب الكلمات المحظورة مفصولة بفاصلة أو سطر جديد...', '输入违禁词，使用逗号或换行分隔...')}
                  className="mt-2 w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#110D04]"
                />
              </div>
            </LuxuryCard>
          </div>

          {/* Security Incidents Log */}
          <LuxuryCard className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#110D04]">
                  {lang === 'zh'
                    ? `安全事件记录 (${incidents.length})`
                    : lang === 'en'
                      ? `Security & Anti-Nuke Incidents (${incidents.length})`
                      : `سجلات حوادث التخريب والحماية (${incidents.length})`}
                </h2>
                <p className="text-xs text-[#382B10]">
                  {lang === 'zh'
                    ? '记录真实执行者、时间与变更详情。敏感成员操作需由服务器所有者手动逐一确认，绝不批量踢人或封禁。'
                    : lang === 'en'
                      ? 'Logs executor identity, timestamp, and exact change. Sensitive member actions are strictly manual and owner-confirmed — never bulk kick/ban.'
                      : 'يسجل اسم المنفذ والوقت والتغييرات بدقة. أي إجراء على الأعضاء يدوياً ومؤكداً من مالك السيرفر فقط دون طرد أو حظر جماعي.'}
                </p>
              </div>
            </div>

            {incidents.length === 0 ? (
              <EmptyState
                title={
                  lang === 'zh'
                    ? '暂无异常安全事件'
                    : lang === 'en'
                      ? 'No Security Incidents Recorded'
                      : 'السيرفر آمن — لا توجد حوادث مسجلة'
                }
                description={
                  lang === 'zh'
                    ? '一旦检测到批量删频道、删身份组或高危权限升级，事件与操作者将立即在此记录。'
                    : lang === 'en'
                      ? 'Any mass deletion, dangerous permission change, or emergency lock will be logged here with executor identity.'
                      : 'عند رصد حذف غير طبيعي للقنوات أو الرتب أو تعديل صلاحيات خطير سيظهر اسم المنفذ والتفاصيل هنا فوراً.'
                }
              />
            ) : (
              <div className="divide-y divide-[#EED891]">
                {incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-bold uppercase ${
                            inc.severity === 'critical' ? 'text-[#BE123C]' : 'text-[#9E7006]'
                          }`}
                        >
                          {inc.severity}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-bold text-[#110D04]">{inc.event_type}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#382B10] font-mono tabular-nums">
                          {formatDate(inc.created_at)}
                        </span>
                      </div>

                      <div className="text-sm font-bold text-[#110D04]">
                        {inc.target_name} — <span className="text-[#9E7006]">{inc.actor_name}</span>
                        {inc.actor_id ? (
                          <span className="ms-2 font-mono text-xs text-[#382B10]">({inc.actor_id})</span>
                        ) : null}
                      </div>

                      <p className="text-xs text-[#382B10] leading-relaxed">{inc.details}</p>
                      <div className="text-xs font-semibold text-[#8F6300]">
                        {inc.action_taken}
                        {inc.resolved ? ` · Resolved (${inc.resolved_by || 'Owner'})` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!inc.resolved ? (
                        <button
                          type="button"
                          onClick={() => void handleResolveIncident(inc.id)}
                          className="min-h-[38px] px-3 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] text-xs font-semibold text-[#110D04] hover:bg-[#FFFBF0] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#9E7006]" />
                          <span>
                            {lang === 'zh' ? '标记已处理' : lang === 'en' ? 'Mark Resolved' : 'تمت المراجعة'}
                          </span>
                        </button>
                      ) : null}

                      {isGuildOwner && inc.actor_id && /^\d{15,22}$/.test(inc.actor_id) ? (
                        <button
                          type="button"
                          onClick={() => setMitigateTarget(inc)}
                          className="min-h-[38px] px-3 rounded-xl border border-[#E8C5CC] bg-white text-xs font-semibold text-[#9F1239] hover:bg-[#FFF5F7] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'zh'
                              ? '服主确认处理此人'
                              : lang === 'en'
                                ? 'Owner Review Actor'
                                : 'إجراء المالك ضد المنفذ'}
                          </span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </LuxuryCard>
        </div>
      )}

      {/* Owner-Confirmed Single-Actor Mitigation Modal */}
      {mitigateTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#110D04]/45 backdrop-blur-[1px]">
          <div className="royal-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-lg font-extrabold text-[#110D04]">
              {lang === 'zh'
                ? '服主确认：单独限制该操作者权限'
                : lang === 'en'
                  ? 'Owner Confirmation: Single-Actor Mitigation'
                  : 'تأكيد مالك السيرفر: إجراء فردي ضد المنفذ'}
            </h3>
            <p className="text-xs text-[#382B10] leading-relaxed">
              {mitigateTarget.actor_name} ({mitigateTarget.actor_id}) — {mitigateTarget.details}
            </p>

            <div className="space-y-2 text-sm">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#D4AF37] bg-white cursor-pointer">
                <input
                  type="radio"
                  name="mitigateMode"
                  checked={mitigateMode === 'strip_admin_roles'}
                  onChange={() => setMitigateMode('strip_admin_roles')}
                  className="mt-1 accent-[#B8860B]"
                />
                <div>
                  <div className="font-bold text-[#110D04]">
                    {lang === 'zh'
                      ? '仅移除高危管理身份组'
                      : lang === 'en'
                        ? 'Strip Administrative Roles Only'
                        : 'سحب الرتب الإدارية الخطيرة فقط'}
                  </div>
                  <div className="text-xs text-[#382B10]">
                    {lang === 'zh'
                      ? '不踢出也不封禁成员，仅撤销其管理员权限。'
                      : lang === 'en'
                        ? 'Removes admin/manage roles without kicking or banning.'
                        : 'يبقى العضو في السيرفر دون طرد أو حظر مع سحب صلاحيات الإدارة.'}
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#D4AF37] bg-white cursor-pointer">
                <input
                  type="radio"
                  name="mitigateMode"
                  checked={mitigateMode === 'quarantine'}
                  onChange={() => setMitigateMode('quarantine')}
                  className="mt-1 accent-[#B8860B]"
                />
                <div>
                  <div className="font-bold text-[#110D04]">
                    {lang === 'zh'
                      ? '赋予隔离身份组 (Quarantine)'
                      : lang === 'en'
                        ? 'Assign Quarantine Role'
                        : 'منح رتبة العزل المؤقت (Quarantine)'}
                  </div>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <GoldButton variant="secondary" onClick={() => setMitigateTarget(null)}>
                {t('cancel')}
              </GoldButton>
              <GoldButton
                variant="danger"
                loading={mitigateBusy}
                onClick={() => void handleConfirmActorMitigation()}
              >
                {lang === 'zh'
                  ? '服主确认执行'
                  : lang === 'en'
                    ? 'Confirm Action'
                    : 'تأكيد وتنفيذ الإجراء'}
              </GoldButton>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
