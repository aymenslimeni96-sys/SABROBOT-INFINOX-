import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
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
import type {
  AuthUser,
  ManageableGuild,
  OwnerSecretPreflightData,
  OwnerSecretStatusData,
  ServerResetExecuteResponse,
  ServerResetLogItem,
} from '../types.ts';

export function OwnerSecretZonePage({
  guild,
  user,
}: {
  guild: ManageableGuild;
  user: AuthUser;
}) {
  const { tx, formatDate } = useI18n();
  const [status, setStatus] = useState<OwnerSecretStatusData | null>(null);
  const [preflight, setPreflight] = useState<OwnerSecretPreflightData | null>(null);
  const [logs, setLogs] = useState<ServerResetLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [preflightLoading, setPreflightLoading] = useState(false);

  const [unlockKey, setUnlockKey] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [confirmSecretKey, setConfirmSecretKey] = useState('');
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [executingReset, setExecutingReset] = useState(false);
  const [lastResult, setLastResult] = useState<ServerResetExecuteResponse['result'] | null>(null);
  const [showProtectedRoles, setShowProtectedRoles] = useState(false);

  const loadPreflight = useCallback(async () => {
    setPreflightLoading(true);
    try {
      const data = await apiFetch<{ preflight: OwnerSecretPreflightData; logs: ServerResetLogItem[] }>(
        `/api/guilds/${guild.id}/owner-secret/preflight`,
      );
      setPreflight(data.preflight);
      setLogs(data.logs);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر فحص جاهزية السيرفر.', '无法检查服务器重置就绪状态。'),
      });
    } finally {
      setPreflightLoading(false);
    }
  }, [guild.id, tx]);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const st = await apiFetch<OwnerSecretStatusData>(`/api/guilds/${guild.id}/owner-secret/status`);
      setStatus(st);
      if (st.unlocked) {
        await loadPreflight();
      } else {
        setPreflight(null);
        setLogs([]);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('غير مصرح بالوصول إلى OWNER SECRET ZONE.', '无权访问 OWNER SECRET ZONE。'),
      });
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [guild.id, loadPreflight, tx]);

  useEffect(() => {
    setModalOpen(false);
    setConfirmSecretKey('');
    setConfirmPhrase('');
    setLastResult(null);
    setFeedback(null);
    void loadStatus();
  }, [loadStatus]);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!unlockKey.trim()) return;
    setUnlocking(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/owner-secret/unlock`, {
        method: 'POST',
        body: JSON.stringify({ secretKey: unlockKey }),
      });
      setUnlockKey('');
      await loadStatus();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('كلمة السر السرية للمالك غير صحيحة.', '所有者密钥不正确。'),
      });
    } finally {
      setUnlocking(false);
    }
  };

  const handleLock = async () => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/owner-secret/lock`, { method: 'POST' });
    } catch {
      // ignore lock error
    }
    setPreflight(null);
    setLogs([]);
    setModalOpen(false);
    setConfirmSecretKey('');
    setConfirmPhrase('');
    await loadStatus();
  };

  const handleExecuteReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirmSecretKey.trim() || confirmPhrase !== 'RESET SERVER') return;
    setExecutingReset(true);
    setFeedback(null);
    try {
      const res = await apiFetch<ServerResetExecuteResponse>(
        `/api/guilds/${guild.id}/owner-secret/reset-server`,
        {
          method: 'POST',
          body: JSON.stringify({
            secretKey: confirmSecretKey,
            confirmText: confirmPhrase,
          }),
        },
      );
      setLastResult(res.result);
      setPreflight(res.preflight);
      setLogs(res.logs);
      setModalOpen(false);
      setConfirmSecretKey('');
      setConfirmPhrase('');
      setFeedback({
        type: res.result.log.status === 'completed' ? 'success' : 'error',
        message:
          res.result.log.status === 'completed'
            ? tx(
                `تم تنفيذ SERVER RESET بنجاح: حُذفت ${res.result.channelsDeleted} قناة و ${res.result.rolesDeleted} رتبة.`,
                `SERVER RESET 执行成功：已删除 ${res.result.channelsDeleted} 个频道和 ${res.result.rolesDeleted} 个身份组。`,
              )
            : tx(
                `انتهت العملية بحالة (${res.result.log.status}): حُذفت ${res.result.channelsDeleted} قناة (فشل ${res.result.channelsFailed}) و ${res.result.rolesDeleted} رتبة (فشل ${res.result.rolesFailed}).`,
                `操作完成，状态为 (${res.result.log.status})：已删除 ${res.result.channelsDeleted} 个频道（失败 ${res.result.channelsFailed}）和 ${res.result.rolesDeleted} 个身份组（失败 ${res.result.rolesFailed}）。`,
              ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل تنفيذ عملية SERVER RESET.', '执行 SERVER RESET 操作失败。'),
      });
    } finally {
      setExecutingReset(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="OWNER SECRET ZONE"
          description={tx('المنطقة السرية الحصرية لمالك البوت للتحكم الحرج في بنية السيرفر.', '机器人所有者专属私密控制区，用于服务器结构的关键重置管理。')}
        />
        <SkeletonRows rows={4} />
      </div>
    );
  }

  if (!status) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="OWNER SECRET ZONE"
          description={tx('المنطقة السرية الحصرية لمالك البوت للتحكم الحرج في بنية السيرفر.', '机器人所有者专属私密控制区，用于服务器结构的关键重置管理。')}
        />
        {feedback ? <StatusAlert type={feedback.type} message={feedback.message} /> : null}
      </div>
    );
  }

  if (!status.unlocked) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="OWNER SECRET ZONE"
          description={tx(
            'قسم سري محصور على مالك البوت الرسمي المحدد في إعدادات الخادم ويتطلب التحقق بكلمة السر السرية.',
            '仅限服务器配置中指定的官方机器人所有者访问，需要密钥验证。',
          )}
        />

        {feedback ? (
          <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
        ) : null}

        <div className="max-w-xl mx-auto">
          <LuxuryCard className="space-y-5 border-[#F43F5E]/40">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#9F1239] text-white flex items-center justify-center shrink-0">
                <LockKeyhole className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-extrabold text-[#110D04]">
                  {tx('بوابة التحقق السرية للمالك', '所有者秘密验证门户')}
                </h2>
                <p className="text-sm font-medium text-[#382B10] leading-relaxed">
                  {tx('تم التحقق من هويتك كمالك البوت', '已验证您的机器人所有者身份')} (
                  <span className="font-mono font-bold">@{user.username}</span>).{' '}
                  {tx('أدخل كلمة السر الخاصة بالمالك للمتابعة إلى أدوات التحكم الحساسة.', '请输入所有者密钥以继续访问高危控制工具。')}
                </p>
              </div>
            </div>

            {!status.secretKeyConfigured ? (
              <div className="rounded-xl border border-[#F59E0B]/60 bg-[#FFFBEB] p-4 space-y-2 text-sm text-[#78350F]">
                <div className="font-extrabold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{tx('مطلوب إعداد متغير البيئة على الخادم', '需要在服务器上配置环境变量')}</span>
                </div>
                <p className="font-medium leading-relaxed">
                  {tx('لم يتم تعيين', '尚未在密钥 (Secrets) 配置中设置')}{' '}
                  <span dir="ltr" className="font-mono font-bold">OWNER_SECRET_KEY</span>{' '}
                  {tx('في إعدادات الأسرار (Secrets) بعد. أضف المتغير على الخادم ثم أعد المحاولة.', '，请在服务器端添加该环境变量后重试。')}
                </p>
              </div>
            ) : (
              <form onSubmit={handleUnlock} className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-[#382B10] mb-1.5">
                    {tx('كلمة السر السرية للمالك (OWNER_SECRET_KEY)', '所有者密钥 (OWNER_SECRET_KEY)')}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#9F1239] absolute start-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={unlockKey}
                      onChange={(e) => setUnlockKey(e.target.value)}
                      placeholder={tx('أدخل كلمة السر السرية...', '输入所有者密钥...')}
                      autoComplete="off"
                      required
                      className="w-full min-h-[44px] ps-10 pe-4 py-2 rounded-xl border-[1.5px] border-[#D4AF37] bg-white text-sm font-bold text-[#110D04] focus:outline-none focus:border-[#9F1239]"
                    />
                  </div>
                </div>

                <GoldButton type="submit" loading={unlocking} className="w-full py-3">
                  <LockKeyhole className="w-4 h-4" />
                  <span>{tx('فتح OWNER SECRET ZONE', '解锁 OWNER SECRET ZONE')}</span>
                </GoldButton>
              </form>
            )}
          </LuxuryCard>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="OWNER SECRET ZONE"
        description={tx(
          `إدارة السيرفر الحساسة: ${guild.name} — محمية بالتحقق المزدوج من الخادم.`,
          `服务器高危操作管理：${guild.name} — 受服务器端双重验证保护。`,
        )}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <GoldButton
              variant="secondary"
              onClick={() => void loadPreflight()}
              loading={preflightLoading}
              className="px-4 py-2 text-xs"
            >
              <RefreshCw className="w-4 h-4 text-[#B8860B]" />
              <span>{tx('تحديث الفحص', '刷新检查')}</span>
            </GoldButton>
            <GoldButton
              variant="danger"
              onClick={() => void handleLock()}
              className="px-4 py-2 text-xs"
            >
              <Lock className="w-4 h-4" />
              <span>{tx('قفل القسم', '锁定区域')}</span>
            </GoldButton>
          </div>
        }
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {/* Live Discord & Permission Preflight Checks */}
      {preflightLoading && !preflight ? (
        <SkeletonRows rows={3} />
      ) : preflight ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <LuxuryCard className="space-y-1.5">
              <div className="text-xs font-extrabold text-[#9E7006]">
                {tx('مالك السيرفر في Discord', 'Discord 服务器所有者')}
              </div>
              <div className="flex items-center gap-2 text-sm font-extrabold">
                {preflight.isServerOwner ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="text-[#166534]">{tx('متحقق (مالك السيرفر)', '已验证（服务器所有者）')}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                    <span className="text-[#991B1B]">{tx('لست مالك هذا السيرفر', '您不是此服务器的所有者')}</span>
                  </>
                )}
              </div>
            </LuxuryCard>

            <LuxuryCard className="space-y-1.5">
              <div className="text-xs font-extrabold text-[#9E7006]">
                {tx('صلاحية القنوات للبوت', '机器人频道权限')}
              </div>
              <div className="flex items-center gap-2 text-sm font-extrabold">
                {preflight.botCanManageChannels ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="text-[#166534]">{tx('Manage Channels مفعّلة', '管理频道权限已启用')}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                    <span className="text-[#991B1B]">{tx('ناقصة', '缺失')}</span>
                  </>
                )}
              </div>
            </LuxuryCard>

            <LuxuryCard className="space-y-1.5">
              <div className="text-xs font-extrabold text-[#9E7006]">
                {tx('صلاحية الرتب للبوت', '机器人身份组权限')}
              </div>
              <div className="flex items-center gap-2 text-sm font-extrabold">
                {preflight.botCanManageRoles ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="text-[#166534]">{tx('Manage Roles مفعّلة', '管理身份组权限已启用')}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                    <span className="text-[#991B1B]">{tx('ناقصة', '缺失')}</span>
                  </>
                )}
              </div>
            </LuxuryCard>

            <LuxuryCard className="space-y-1.5">
              <div className="text-xs font-extrabold text-[#9E7006]">
                {tx('الجاهزية الكلية', '整体就绪状态')}
              </div>
              <div className="flex items-center gap-2 text-sm font-extrabold">
                {preflight.ready ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="text-[#166534]">{tx('جاهز للتنفيذ الفعلي', '已准备好实际执行')}</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0" />
                    <span className="text-[#991B1B]">{tx('توجد متطلبات ناقصة', '存在未满足的前置条件')}</span>
                  </>
                )}
              </div>
            </LuxuryCard>
          </div>

          {!preflight.ready && preflight.blockers.length > 0 ? (
            <LuxuryCard className="border-[#DC2626]/45 bg-[#FEF2F2] space-y-2">
              <div className="text-sm font-extrabold text-[#991B1B] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{tx('المتطلبات الناقصة قبل السماح بالتنفيذ', '允许执行前缺失的条件')}</span>
              </div>
              <ul className="list-disc ps-5 space-y-1 text-xs font-bold text-[#7F1D1D]">
                {preflight.blockers.map((b, idx) => (
                  <li key={idx}>{b}</li>
                ))}
              </ul>
            </LuxuryCard>
          ) : null}

          {/* Inventory & Protected Roles Summary */}
          <LuxuryCard className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#110D04]">
                  {tx('نطاق إعادة التعيين المباشر في Discord', 'Discord 实时重置范围')}
                </h2>
                <p className="text-xs font-medium text-[#382B10]">
                  {tx(
                    'يعرض العناصر الفعلية التي سيتم حذفها والعناصر المحمية التي سيتم استثناؤها.',
                    '显示将被实际删除的项目以及将被排除保护的项目。',
                  )}
                </p>
              </div>
              {preflight.botTag ? (
                <span className="text-xs font-mono font-bold text-[#9E7006]">
                  Bot: {preflight.botTag} (Rank #{preflight.botHighestRolePosition})
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-[#D4AF37]/40 py-4 text-center">
              <div>
                <div className="text-xl font-extrabold text-[#110D04] tabular-nums">
                  {preflight.nonCategoryChannelsCount}
                </div>
                <div className="text-xs font-bold text-[#382B10]">
                  {tx('قنوات نصية/صوتية/منتديات', '文字/语音/论坛频道')}
                </div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-[#110D04] tabular-nums">
                  {preflight.categoriesCount}
                </div>
                <div className="text-xs font-bold text-[#382B10]">
                  {tx('فئات (Categories)', '频道分类 (Categories)')}
                </div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-[#DC2626] tabular-nums">
                  {preflight.deletableRolesCount}
                </div>
                <div className="text-xs font-bold text-[#382B10]">
                  {tx('رتب مخصصة قابلة للحذف', '可删除的自定义身份组')}
                </div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-[#16A34A] tabular-nums">
                  {preflight.protectedRolesCount}
                </div>
                <div className="text-xs font-bold text-[#382B10]">
                  {tx('رتب مستثناة ومحمية', '受保护且排除的身份组')}
                </div>
              </div>
            </div>

            {preflight.protectedRoles.length > 0 ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowProtectedRoles((v) => !v)}
                  className="text-xs font-extrabold text-[#9E7006] hover:text-[#7A5402] cursor-pointer"
                >
                  {showProtectedRoles
                    ? tx('إخفاء قائمة الرتب المستثناة والمحمية', '隐藏受保护身份组列表')
                    : tx(
                        `عرض الرتب المستثناة والمحمية (${preflight.protectedRoles.length})`,
                        `查看受保护且排除的身份组 (${preflight.protectedRoles.length})`,
                      )}
                </button>
                {showProtectedRoles ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {preflight.protectedRoles.map((r) => (
                      <div
                        key={r.id}
                        className="px-3 py-2 rounded-xl border border-[#D4AF37]/40 bg-[#FFFDF8] flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-bold text-[#110D04] truncate">{r.name}</span>
                        <span className="text-[#382B10] truncate">{r.reason}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </LuxuryCard>

          {/* Danger Action Box: RESET SERVER */}
          <LuxuryCard className="border-2 border-[#DC2626]/65 bg-[#FEF2F2]/60 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#DC2626]">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{tx('إجراء حرج لا يمكن التراجع عنه', '不可撤销的高危操作')}</span>
                </div>
                <h2 className="font-display text-xl font-extrabold text-[#7F1D1D]">
                  {tx('إعادة تعيين السيرفر بالكامل (SERVER RESET)', '完全重置服务器 (SERVER RESET)')}
                </h2>
                <p className="text-sm font-medium text-[#7F1D1D] leading-relaxed max-w-2xl">
                  {tx(
                    'سيؤدي هذا الإجراء إلى حذف جميع القنوات والفئات والقنوات الصوتية والنصية والمنتديات وحذف جميع الرتب المخصصة القابلة للحذف عبر Discord API مع استثناء @everyone والرتب المحمية أو الأعلى من البوت.',
                    '此操作将通过 Discord API 删除所有文字、语音、论坛频道与分类，以及所有可删除的自定义身份组，同时自动排除 @everyone 和受保护或高于机器人层级的身份组。',
                  )}
                </p>
              </div>

              <button
                type="button"
                disabled={!preflight.ready}
                onClick={() => {
                  setConfirmSecretKey('');
                  setConfirmPhrase('');
                  setModalOpen(true);
                }}
                className="min-h-[48px] px-7 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] active:bg-[#991B1B] text-white font-display font-extrabold text-sm tracking-wide inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-[0_6px_18px_-6px_rgba(220,38,38,0.55)]"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>RESET SERVER</span>
              </button>
            </div>
          </LuxuryCard>
        </>
      ) : null}

      {/* Latest Execution Breakdown */}
      {lastResult ? (
        <LuxuryCard className="space-y-3 border-[#D4AF37]">
          <h3 className="font-display text-base font-extrabold text-[#110D04]">
            {tx('نتيجة آخر عملية RESET SERVER', '最近一次 RESET SERVER 执行结果')}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="p-3 rounded-xl border border-[#D4AF37]/40 bg-white">
              <div className="text-[#382B10] font-bold">{tx('قنوات محذوفة', '已删除频道')}</div>
              <div className="text-lg font-extrabold text-[#110D04] tabular-nums">{lastResult.channelsDeleted}</div>
            </div>
            <div className="p-3 rounded-xl border border-[#D4AF37]/40 bg-white">
              <div className="text-[#382B10] font-bold">{tx('قنوات تعذر حذفها', '删除失败频道')}</div>
              <div className="text-lg font-extrabold text-[#DC2626] tabular-nums">{lastResult.channelsFailed}</div>
            </div>
            <div className="p-3 rounded-xl border border-[#D4AF37]/40 bg-white">
              <div className="text-[#382B10] font-bold">{tx('رتب محذوفة', '已删除身份组')}</div>
              <div className="text-lg font-extrabold text-[#110D04] tabular-nums">{lastResult.rolesDeleted}</div>
            </div>
            <div className="p-3 rounded-xl border border-[#D4AF37]/40 bg-white">
              <div className="text-[#382B10] font-bold">{tx('رتب مستثناة محمية', '跳过受保护身份组')}</div>
              <div className="text-lg font-extrabold text-[#16A34A] tabular-nums">{lastResult.rolesSkippedProtected}</div>
            </div>
            <div className="p-3 rounded-xl border border-[#D4AF37]/40 bg-white">
              <div className="text-[#382B10] font-bold">{tx('رتب تعذر حذفها', '删除失败身份组')}</div>
              <div className="text-lg font-extrabold text-[#DC2626] tabular-nums">{lastResult.rolesFailed}</div>
            </div>
          </div>

          {lastResult.failedChannelDetails.length > 0 || lastResult.failedRoleDetails.length > 0 ? (
            <div className="text-xs space-y-1 text-[#991B1B] bg-[#FEF2F2] p-3 rounded-xl border border-[#DC2626]/30">
              {lastResult.failedChannelDetails.map((c) => (
                <div key={c.id}>{tx('قناة', '频道')} {c.name}: {c.reason}</div>
              ))}
              {lastResult.failedRoleDetails.map((r) => (
                <div key={r.id}>{tx('رتبة', '身份组')} {r.name}: {r.reason}</div>
              ))}
            </div>
          ) : null}
        </LuxuryCard>
      ) : null}

      {/* Execution Audit History */}
      <LuxuryCard className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#110D04]">
              {tx('سجل عمليات SERVER RESET', 'SERVER RESET 操作审计日志')}
            </h2>
            <p className="text-xs font-medium text-[#382B10]">
              {tx('توثيق هوية المنفذ ووقت التنفيذ والنتيجة الفعلية في قاعدة البيانات.', '在数据库中记录操作执行者身份、执行时间及实际结果。')}
            </p>
          </div>
        </div>

        {logs.length === 0 ? (
          <EmptyState
            title={tx('لا توجد عمليات مسجلة بعد', '暂无操作记录')}
            description={tx(
              'ستظهر هنا كل عملية إعادة تعيين يتم تنفيذها أو رفضها مع هوية المنفذ ووقتها ونتيجتها.',
              '每次执行或被拒绝的重置操作都会在此显示操作者、时间和结果。',
            )}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start border-collapse">
              <thead>
                <tr className="border-b border-[#D4AF37]/50 text-[#9E7006] font-extrabold">
                  <th className="py-2.5 px-3 text-start">{tx('المنفذ', '执行者')}</th>
                  <th className="py-2.5 px-3 text-start">{tx('التوقيت', '时间')}</th>
                  <th className="py-2.5 px-3 text-start">{tx('الحالة', '状态')}</th>
                  <th className="py-2.5 px-3 text-start">{tx('القنوات', '频道')}</th>
                  <th className="py-2.5 px-3 text-start">{tx('الرتب', '身份组')}</th>
                  <th className="py-2.5 px-3 text-start">{tx('ملاحظات', '备注')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/25">
                {logs.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FFFDF8]">
                    <td className="py-2.5 px-3 font-bold text-[#110D04] whitespace-nowrap">
                      <div>@{row.executor_username}</div>
                      <div className="font-mono text-[11px] text-[#382B10]">{row.executor_id}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[#382B10] whitespace-nowrap tabular-nums">
                      {formatDate(row.completed_at)}
                    </td>
                    <td className="py-2.5 px-3 font-extrabold whitespace-nowrap">
                      <span
                        className={
                          row.status === 'completed'
                            ? 'text-[#16A34A]'
                            : row.status === 'partial'
                              ? 'text-[#D97706]'
                              : 'text-[#DC2626]'
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      {row.channels_deleted} / {row.channels_total}
                      {row.channels_failed > 0 ? ` (${tx('فشل', '失败')} ${row.channels_failed})` : ''}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      {row.roles_deleted} {tx('حذف', '已删')} · {row.roles_skipped_protected} {tx('محمي', '受保护')}
                      {row.roles_failed > 0 ? ` · ${tx('فشل', '失败')} ${row.roles_failed}` : ''}
                    </td>
                    <td className="py-2.5 px-3 text-[#382B10] max-w-[260px] truncate">
                      {row.error_summary || tx('تمت بنجاح', '执行成功')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </LuxuryCard>

      {/* Final Confirmation Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#110D04]/55 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white border-2 border-[#DC2626] shadow-2xl p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#DC2626] text-white flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-extrabold text-[#7F1D1D]">
                  {tx('تأكيد نهائي: RESET SERVER', '最终确认：RESET SERVER')}
                </h3>
                <p className="text-xs font-bold text-[#991B1B] leading-relaxed">
                  {tx(
                    'تحذير: هذه العملية لا يمكن التراجع عنها إطلاقاً! سيتم حذف جميع القنوات والفئات والمنتديات والرتب المخصصة القابلة للحذف في السيرفر',
                    '警告：此操作绝对不可撤销！将通过 Discord API 删除服务器中的全部频道、分类、论坛及所有可删除的自定义身份组：',
                  )}{' '}
                  <span className="underline">{guild.name}</span>{' '}
                  {tx('عبر Discord API.', '。')}
                </p>
              </div>
            </div>

            <form onSubmit={handleExecuteReset} className="space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-[#110D04] mb-1.5">
                  {tx('1. أعد إدخال كلمة السر السرية للمالك (OWNER_SECRET_KEY)', '1. 重新输入所有者密钥 (OWNER_SECRET_KEY)')}
                </label>
                <input
                  type="password"
                  value={confirmSecretKey}
                  onChange={(e) => setConfirmSecretKey(e.target.value)}
                  placeholder="OWNER_SECRET_KEY"
                  autoComplete="off"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border-[1.5px] border-[#D4AF37] text-sm font-bold text-[#110D04] focus:outline-none focus:border-[#DC2626]"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#110D04] mb-1.5">
                  {tx('2. اكتب العبارة التالية حرفياً للتأكيد:', '2. 请原样输入以下短语以确认：')}{' '}
                  <span dir="ltr" className="font-mono text-[#DC2626]">
                    RESET SERVER
                  </span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={confirmPhrase}
                  onChange={(e) => setConfirmPhrase(e.target.value)}
                  placeholder="RESET SERVER"
                  autoComplete="off"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border-[1.5px] border-[#DC2626]/60 text-sm font-mono font-bold text-[#110D04] focus:outline-none focus:border-[#DC2626]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={executingReset}
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-5 py-2 rounded-xl border-[1.5px] border-[#D4AF37] bg-white text-sm font-extrabold text-[#110D04] hover:bg-[#FFFBF0] cursor-pointer"
                >
                  {tx('إلغاء', '取消')}
                </button>
                <button
                  type="submit"
                  disabled={
                    executingReset || !confirmSecretKey.trim() || confirmPhrase !== 'RESET SERVER'
                  }
                  className="min-h-[44px] px-6 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>
                    {executingReset
                      ? tx('جاري تنفيذ الحذف...', '正在执行删除...')
                      : tx('تنفيذ RESET SERVER الآن', '立即执行 RESET SERVER')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
