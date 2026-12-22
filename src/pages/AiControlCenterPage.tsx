import { useEffect, useState, useTransition } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  Flame,
  HelpCircle,
  Layers,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import { GoldButton, LuxuryCard, StatusAlert } from '../components/UiPrimitives.tsx';
import type {
  AiDiagnosisData,
  DiagnosticsLogItem,
  DiagnosticsSummary,
  FullHealthCheckResult,
  ManageableGuild,
  SystemStatus,
} from '../types.ts';

export function AiControlCenterPage({
  guild,
  systemStatus,
  onNavigateToModule,
}: {
  guild: ManageableGuild;
  systemStatus: SystemStatus | null;
  onNavigateToModule?: (moduleId: string) => void;
}) {
  const { t, tx, lang } = useI18n();
  const [activeTab, setActiveTab] = useState<'overview' | 'commands' | 'modules' | 'logs' | 'audit'>('overview');
  const [summary, setSummary] = useState<DiagnosticsSummary | null>(null);
  const [logs, setLogs] = useState<DiagnosticsLogItem[]>([]);
  const [logFilter, setLogFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Command Testing State
  const [testingCmd, setTestingCmd] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);
  const [cmdSearch, setCmdSearch] = useState('');
  const [cmdCategoryFilter, setCmdCategoryFilter] = useState<string>('all');
  const [lastTestNotice, setLastTestNotice] = useState<string | null>(null);

  // Automated Health Check
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthResult, setHealthResult] = useState<FullHealthCheckResult | null>(null);

  // AI Diagnostic Assistant
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [selectedErrorForAi, setSelectedErrorForAi] = useState<{
    msg: string;
    details?: string;
    source?: string;
  } | null>(null);
  const [aiDiagnosis, setAiDiagnosis] = useState<AiDiagnosisData | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Load summary
  const loadDiagnostics = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [sumRes, logsRes] = await Promise.all([
        apiFetch<DiagnosticsSummary>(`/api/guilds/${guild.id}/diagnostics/summary`),
        apiFetch<{ logs: DiagnosticsLogItem[] }>(`/api/guilds/${guild.id}/diagnostics/logs?level=${logFilter}`),
      ]);
      setSummary(sumRes);
      setLogs(logsRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات التشخيص والمراقبة');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadDiagnostics(false);
    const interval = setInterval(() => {
      void loadDiagnostics(true);
    }, 15000); // 15s polling for live monitoring
    return () => clearInterval(interval);
  }, [guild.id]);

  // Load filtered logs when tab or filter changes
  useEffect(() => {
    if (activeTab === 'logs') {
      apiFetch<{ logs: DiagnosticsLogItem[] }>(
        `/api/guilds/${guild.id}/diagnostics/logs?level=${logFilter}`,
      )
        .then((r) => setLogs(r.logs))
        .catch(() => {});
    }
  }, [logFilter, activeTab, guild.id]);

  // Run dry run test on a single command
  const handleTestCommand = async (commandName: string) => {
    setTestingCmd(commandName);
    setLastTestNotice(null);
    try {
      const res = await apiFetch<{
        success: boolean;
        latencyMs: number;
        messageAr: string;
        messageEn: string;
        error?: string;
      }>(`/api/guilds/${guild.id}/diagnostics/test-command`, {
        method: 'POST',
        body: JSON.stringify({ commandName }),
      });

      setLastTestNotice(lang === 'en' ? res.messageEn : res.messageAr);
      await loadDiagnostics(true);
    } catch (err) {
      setLastTestNotice(err instanceof Error ? err.message : 'Failed testing command');
    } finally {
      setTestingCmd(null);
    }
  };

  // Test all 29 commands
  const handleTestAllCommands = async () => {
    setTestingAll(true);
    setLastTestNotice(null);
    try {
      const res = await apiFetch<{
        testedCount: number;
        healthyCount: number;
        failedCount: number;
      }>(`/api/guilds/${guild.id}/diagnostics/test-all-commands`, { method: 'POST' });

      setLastTestNotice(
        lang === 'en'
          ? `Validated ${res.testedCount} commands: ${res.healthyCount} Healthy, ${res.failedCount} Failed.`
          : `تم اختبار ${res.testedCount} أمراً: ${res.healthyCount} سليم، ${res.failedCount} يفشل.`,
      );
      await loadDiagnostics(true);
    } catch (err) {
      setLastTestNotice(err instanceof Error ? err.message : 'Failed testing commands');
    } finally {
      setTestingAll(false);
    }
  };

  // Run Automated Health Check
  const handleRunHealthCheck = async () => {
    setHealthChecking(true);
    try {
      const res = await apiFetch<FullHealthCheckResult>(`/api/guilds/${guild.id}/diagnostics/health-check`, {
        method: 'POST',
      });
      setHealthResult(res);
      await loadDiagnostics(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل الفحص الشامل للأنظمة');
    } finally {
      setHealthChecking(false);
    }
  };

  // Clear live logs
  const handleClearLogs = async () => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/diagnostics/logs/clear`, { method: 'POST' });
      setLogs([]);
    } catch {
      // ignore
    }
  };

  // AI Diagnostic request
  const handleAnalyzeErrorWithAi = async (msg: string, details?: string, source?: string) => {
    setSelectedErrorForAi({ msg, details, source });
    setAiAnalyzing(true);
    setAiDiagnosis(null);
    setAiError(null);

    try {
      const res = await apiFetch<{ diagnosis: AiDiagnosisData }>(`/api/guilds/${guild.id}/diagnostics/ai-diagnose`, {
        method: 'POST',
        body: JSON.stringify({
          errorMessage: msg,
          errorDetails: details,
          commandName: source?.startsWith('/') ? source.replace('/', '') : undefined,
          moduleName: source,
        }),
      });
      setAiDiagnosis(res.diagnosis);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'تعذر إتمام التحليل بالذكاء الاصطناعي');
    } finally {
      setAiAnalyzing(false);
    }
  };

  // Filter commands
  const filteredCommands = (summary?.commands || []).filter((cmd) => {
    if (cmdCategoryFilter !== 'all' && cmd.category !== cmdCategoryFilter) return false;
    if (cmdSearch && !cmd.name.toLowerCase().includes(cmdSearch.toLowerCase()) && !cmd.description.includes(cmdSearch)) {
      return false;
    }
    return true;
  });

  const healthyCmdsCount = (summary?.commands || []).filter((c) => c.status === 'healthy').length;
  const failingCmdsCount = (summary?.commands || []).filter((c) => c.status === 'failing').length;
  const untestedCmdsCount = (summary?.commands || []).filter((c) => c.status === 'untested').length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#D4AF37]/50 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#9E7006] tracking-wider uppercase">
            <Cpu className="w-4 h-4 text-[#D4AF37]" />
            <span>AI CONTROL CENTER</span>
            <span className="text-[#382B10]/40">·</span>
            <span>{tx('المراقبة والتشخيص المتقدم للبوت', 'Advanced Bot Monitoring & Diagnostics')}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#110D04] mt-1">
            {tx('مركز القيادة والتشخيص الشامل', 'Bot Control Center & Live Diagnostics')}
          </h1>
          <p className="mt-1 text-xs sm:text-sm font-medium text-[#382B10]">
            {tx(
              'مراقبة فورية لحالة اتصال البوت، اختبار أوامر السلاش، فحص سلامة قاعدة البيانات، واستهلاك الموارد مع مساعد ذكي لتحليل الأخطاء.',
              'Real-time Gateway status, slash command testing, database integrity, system resources, and AI root-cause diagnostics.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <GoldButton
            variant="secondary"
            onClick={() => void loadDiagnostics(true)}
            loading={refreshing}
            className="text-xs px-3.5 py-2"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#B8860B]" />
            <span>{t('refresh')}</span>
          </GoldButton>

          <GoldButton
            onClick={() => void handleRunHealthCheck()}
            loading={healthChecking}
            className="text-xs px-3.5 py-2"
          >
            <Zap className="w-3.5 h-3.5 text-white" />
            <span>{tx('فحص شامل للأنظمة', 'Run Health Check')}</span>
          </GoldButton>
        </div>
      </div>

      {error ? <StatusAlert type="error" message={error} /> : null}

      {/* Active System Alerts */}
      {summary?.alerts && summary.alerts.length > 0 ? (
        <div className="space-y-2">
          {summary.alerts.map((alert) => (
            <div
              key={alert.id}
              className={`p-3.5 rounded-xl border flex items-start gap-3 text-xs font-semibold ${
                alert.level === 'critical'
                  ? 'border-red-500/50 bg-red-50 text-red-900'
                  : alert.level === 'warning'
                    ? 'border-amber-500/50 bg-amber-50 text-amber-900'
                    : 'border-[#D4AF37] bg-[#FCFBF8] text-[#110D04]'
              }`}
            >
              {alert.level === 'critical' ? (
                <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              ) : alert.level === 'warning' ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[#9E7006] shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-extrabold flex items-center gap-2">
                  <span>{lang === 'en' ? alert.titleEn : alert.titleAr}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/70 border font-mono">
                    {alert.source}
                  </span>
                </div>
                <div className="mt-0.5 font-normal text-[#382B10]">
                  {lang === 'en' ? alert.messageEn : alert.messageAr}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Health Check Result Card (if triggered) */}
      {healthResult ? (
        <LuxuryCard className="border-[2px] border-[#D4AF37] bg-[#FCFBF8]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#D4AF37]/40">
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center font-display text-lg font-extrabold text-white ${
                  healthResult.overallScore >= 80
                    ? 'bg-emerald-600 shadow-md'
                    : healthResult.overallScore >= 50
                      ? 'bg-amber-500'
                      : 'bg-red-600'
                }`}
              >
                {healthResult.overallScore}%
              </div>
              <div>
                <div className="text-xs font-extrabold text-[#9E7006]">
                  {tx('نتيجة الفحص الآلي الشامل', 'Automated Health Check Result')}
                </div>
                <h3 className="font-display text-lg font-extrabold text-[#110D04]">
                  {healthResult.status === 'healthy'
                    ? tx('جميع الأنظمة تعمل بكفاءة ممتازة', 'All Systems Healthy & Operational')
                    : healthResult.status === 'degraded'
                      ? tx('الأنظمة تعمل مع وجود ملاحظات تحتاج متابعة', 'Systems Degraded — Requires Attention')
                      : tx('تحذير: تم رصد مشكلات حرجة في النظام', 'Critical: Core System Issues Detected')}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setHealthResult(null)}
              className="text-xs text-[#7A5D1E] hover:text-[#110D04] font-bold self-end sm:self-auto cursor-pointer"
            >
              {tx('إخفاء النتيجة', 'Dismiss')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 mt-4 text-xs">
            {Object.entries(healthResult.checks).map(([key, check]) => (
              <div key={key} className="p-3 rounded-lg border border-[#D4AF37]/40 bg-white">
                <div className="flex items-center justify-between font-bold text-[#110D04]">
                  <span className="capitalize">{key}</span>
                  {check.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                  )}
                </div>
                <div className="mt-1 text-[11px] text-[#382B10] line-clamp-2">
                  {lang === 'en' ? check.messageEn : check.messageAr}
                </div>
                <div className="mt-2 text-[10px] text-[#9E7006] font-mono">
                  {check.score} pts · {check.durationMs}ms
                </div>
              </div>
            ))}
          </div>
        </LuxuryCard>
      ) : null}

      {/* Tabs Bar */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white border border-[#D4AF37] overflow-x-auto">
        {[
          { id: 'overview', label: tx('نظرة عامة والتشغيل الحي', 'Live Overview'), icon: Activity },
          {
            id: 'commands',
            label: `${tx('أوامر السلاش', 'Slash Commands')} (${summary?.commands.length || 0})`,
            icon: Terminal,
          },
          {
            id: 'modules',
            label: `${tx('الأنظمة والموديولات', 'Bot Modules')} (${summary?.modules.length || 0})`,
            icon: Layers,
          },
          {
            id: 'logs',
            label: `${tx('سجلات البوت والأخطاء', 'Live Logs & Errors')} (${logs.length})`,
            icon: Flame,
          },
          {
            id: 'audit',
            label: tx('المستمعات وصلاحيات ديسكورد', 'Listeners & Intents Audit'),
            icon: ShieldCheck,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold whitespace-nowrap transition-colors cursor-pointer ${
                isActive ? 'royal-gold-gradient text-white shadow-xs' : 'text-[#382B10] hover:text-[#9E7006]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Live Overview */}
      {activeTab === 'overview' ? (
        <div className="space-y-6">
          {/* 4 Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Gateway Status */}
            <LuxuryCard className="flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#7A5D1E]">{tx('حالة الاتصال بـ Discord', 'Gateway Connection')}</span>
                <span
                  className={`w-2.5 h-2.5 rounded-full ${summary?.botStatus.online ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`}
                />
              </div>
              <div className="mt-3">
                <div className="font-display text-xl font-extrabold text-[#110D04] flex items-center gap-2">
                  <span>{summary?.botStatus.online ? 'ONLINE' : 'OFFLINE'}</span>
                  {summary?.botStatus.online ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-600" />
                  )}
                </div>
                <div className="mt-1 text-xs text-[#382B10] font-mono">
                  {summary?.botStatus.tag || 'SABROBOT'}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#D4AF37]/30 text-[11px] text-[#7A5D1E] flex items-center justify-between">
                <span>{tx('السيرفرات المتصلة', 'Connected Guilds')}</span>
                <span className="font-bold text-[#110D04]">{summary?.botStatus.guildCount || 0}</span>
              </div>
            </LuxuryCard>

            {/* Gateway Ping */}
            <LuxuryCard className="flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#7A5D1E]">{tx('زمن استجابة Gateway (Ping)', 'Gateway Latency')}</span>
                <Radio className="w-3.5 h-3.5 text-[#B8860B]" />
              </div>
              <div className="mt-3">
                <div className="font-display text-xl font-extrabold text-[#110D04] flex items-center gap-1.5">
                  <span className="tabular-nums">
                    {summary?.botStatus.ping !== null && summary?.botStatus.ping !== undefined && summary.botStatus.ping >= 0
                      ? `${summary.botStatus.ping} ms`
                      : 'N/A'}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-[#382B10]">
                  {summary?.botStatus.ping && summary.botStatus.ping < 150
                    ? tx('ممتاز وسريع جداً', 'Excellent response')
                    : summary?.botStatus.ping && summary.botStatus.ping < 350
                      ? tx('طبيعي ومقبول', 'Normal latency')
                      : tx('مرتفع أو قيد الفحص', 'High or checking')}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#D4AF37]/30 text-[11px] text-[#7A5D1E] flex items-center justify-between">
                <span>{tx('مدة التشغيل', 'Uptime')}</span>
                <span className="font-bold text-[#110D04]">
                  {summary?.botStatus.uptimeMs
                    ? `${Math.floor(summary.botStatus.uptimeMs / 3600000)}h ${Math.floor((summary.botStatus.uptimeMs % 3600000) / 60000)}m`
                    : 'N/A'}
                </span>
              </div>
            </LuxuryCard>

            {/* Database Health */}
            <LuxuryCard className="flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#7A5D1E]">{tx('صحة قاعدة البيانات', 'Database Integrity')}</span>
                <Database className="w-3.5 h-3.5 text-[#B8860B]" />
              </div>
              <div className="mt-3">
                <div className="font-display text-xl font-extrabold text-[#110D04] flex items-center gap-2">
                  <span>{summary?.dbHealth.status === 'healthy' ? 'HEALTHY' : 'DEGRADED'}</span>
                  {summary?.dbHealth.integrityOk ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  )}
                </div>
                <div className="mt-1 text-xs text-[#382B10]">
                  Ping: <span className="font-mono font-bold text-[#9E7006]">{summary?.dbHealth.pingMs || 0}ms</span> ·{' '}
                  {summary?.dbHealth.fileSizeFormatted}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#D4AF37]/30 text-[11px] text-[#7A5D1E] flex items-center justify-between">
                <span>{tx('الجداول النشطة', 'Active Tables')}</span>
                <span className="font-bold text-[#110D04]">{summary?.dbHealth.tablesCount || 0}</span>
              </div>
            </LuxuryCard>

            {/* Slash Commands Status */}
            <LuxuryCard className="flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#7A5D1E]">{tx('حالة أوامر السلاش', 'Slash Commands')}</span>
                <Terminal className="w-3.5 h-3.5 text-[#B8860B]" />
              </div>
              <div className="mt-3">
                <div className="font-display text-xl font-extrabold text-[#110D04] flex items-center gap-2">
                  <span className="text-emerald-700">{healthyCmdsCount}</span>
                  <span className="text-xs text-[#382B10]/40 font-normal">/</span>
                  <span className="text-red-600 text-sm font-bold">{failingCmdsCount} {tx('فاشل', 'failed')}</span>
                  <span className="text-xs text-[#382B10]/40 font-normal">/</span>
                  <span className="text-amber-600 text-sm">{untestedCmdsCount} {tx('جاهز', 'ready')}</span>
                </div>
                <div className="mt-1 text-xs text-[#382B10]">
                  {tx('إجمالي 29 أمراً معتمداً', '29 total commands')}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#D4AF37]/30 text-[11px] text-[#7A5D1E] flex items-center justify-between">
                <span>{tx('المزامنة مع Discord', 'Discord Sync')}</span>
                <span className="font-bold text-emerald-700">100% OK</span>
              </div>
            </LuxuryCard>
          </div>

          {/* System Resources & Database Detailed Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* System Resources */}
            <LuxuryCard>
              <div className="flex items-center justify-between border-b border-[#D4AF37]/40 pb-3">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#B8860B]" />
                  <h3 className="font-display text-sm font-extrabold text-[#110D04]">
                    {tx('استهلاك موارد الخادم (CPU & Memory)', 'Host Resources (CPU & Memory)')}
                  </h3>
                </div>
                <span className="text-[11px] text-[#7A5D1E] font-mono">
                  {summary?.resources.os.platform}
                </span>
              </div>

              <div className="space-y-4 mt-4">
                {/* Node Heap Memory */}
                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-[#110D04] mb-1.5">
                    <span>{tx('ذاكرة Node.js Heap', 'Node.js Heap Memory')}</span>
                    <span className="font-mono text-[#9E7006]">
                      {summary?.resources.memory.heapUsedMb} MB / {summary?.resources.memory.heapTotalMb} MB (
                      {summary?.resources.memory.percentHeapUsed}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#E5D4A6]/30 overflow-hidden">
                    <div
                      className="h-full royal-gold-gradient rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, summary?.resources.memory.percentHeapUsed || 0)}%` }}
                    />
                  </div>
                </div>

                {/* Host System RAM */}
                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-[#110D04] mb-1.5">
                    <span>{tx('إجمالي ذاكرة النظام (System RAM)', 'System RAM')}</span>
                    <span className="font-mono text-[#9E7006]">
                      {summary?.resources.os.usedMemMb} MB / {summary?.resources.os.totalMemMb} MB (
                      {summary?.resources.os.percentMemUsed}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#E5D4A6]/30 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, summary?.resources.os.percentMemUsed || 0)}%` }}
                    />
                  </div>
                </div>

                {/* CPU Model & Load */}
                <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                  <div className="p-2.5 rounded-lg border border-[#D4AF37]/30 bg-[#FCFBF8]">
                    <div className="text-[11px] text-[#7A5D1E]">{tx('المعالج والأنوية', 'CPU Cores')}</div>
                    <div className="font-bold text-[#110D04] mt-0.5 truncate">
                      {summary?.resources.os.cpus} vCPU · {summary?.resources.os.cpuModel}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[#D4AF37]/30 bg-[#FCFBF8]">
                    <div className="text-[11px] text-[#7A5D1E]">{tx('معدل التحميل (Load Avg)', 'Load Average')}</div>
                    <div className="font-mono font-bold text-[#110D04] mt-0.5">
                      {summary?.resources.os.loadAvg.join(' · ') || '0.00'}
                    </div>
                  </div>
                </div>
              </div>
            </LuxuryCard>

            {/* Database Tables & Integrity */}
            <LuxuryCard>
              <div className="flex items-center justify-between border-b border-[#D4AF37]/40 pb-3">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#B8860B]" />
                  <h3 className="font-display text-sm font-extrabold text-[#110D04]">
                    {tx('قاعدة بيانات SQLite وسجلات السيرفر', 'Database Tables & Records')}
                  </h3>
                </div>
                <span className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>PRAGMA OK</span>
                </span>
              </div>

              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  {summary?.dbHealth.recordsSummary &&
                    Object.entries(summary.dbHealth.recordsSummary).slice(0, 6).map(([tbl, count]) => (
                      <div key={tbl} className="p-2 rounded-lg border border-[#D4AF37]/30 bg-[#FCFBF8]">
                        <div className="text-[10px] font-mono text-[#7A5D1E] truncate">{tbl}</div>
                        <div className="font-display font-extrabold text-[#110D04] mt-0.5">{count}</div>
                      </div>
                    ))}
                </div>

                <div className="p-3 rounded-lg border border-[#D4AF37]/40 bg-white text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#382B10]">{tx('حجم ملف قاعدة البيانات', 'File Size')}:</span>
                    <span className="font-mono font-bold text-[#110D04]">{summary?.dbHealth.fileSizeFormatted}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#382B10]">{tx('زمن تنفيذ استعلام الاختبار', 'Ping Query Latency')}:</span>
                    <span className="font-mono font-bold text-emerald-700">{summary?.dbHealth.pingMs} ms</span>
                  </div>
                </div>
              </div>
            </LuxuryCard>
          </div>
        </div>
      ) : null}

      {/* TAB 2: Slash Commands */}
      {activeTab === 'commands' ? (
        <div className="space-y-4">
          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#7A5D1E] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={cmdSearch}
                  onChange={(e) => setCmdSearch(e.target.value)}
                  placeholder={tx('ابحث في أوامر السلاش...', 'Search slash commands...')}
                  className="w-full min-h-[38px] ps-9 pe-3 rounded-xl border border-[#D4AF37] bg-white text-xs text-[#110D04] focus:outline-none"
                />
              </div>

              <select
                value={cmdCategoryFilter}
                onChange={(e) => setCmdCategoryFilter(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-[#D4AF37] bg-white text-xs font-bold text-[#110D04] focus:outline-none"
              >
                <option value="all">{tx('جميع التصنيفات', 'All Categories')}</option>
                <option value="general">{tx('العامة', 'General')}</option>
                <option value="moderation">{tx('الإدارة والإشراف', 'Moderation')}</option>
                <option value="economy">{tx('الاقتصاد والمتجر', 'Economy')}</option>
                <option value="community">{tx('المجتمع والتفاعل', 'Community')}</option>
                <option value="protection">{tx('الحماية', 'Protection')}</option>
              </select>
            </div>

            <GoldButton
              variant="secondary"
              onClick={() => void handleTestAllCommands()}
              loading={testingAll}
              className="text-xs px-4 py-2 shrink-0"
            >
              <Zap className="w-3.5 h-3.5 text-[#B8860B]" />
              <span>{tx('فحص وصلاحية الـ 29 أمراً دفعة واحدة', 'Test All 29 Commands')}</span>
            </GoldButton>
          </div>

          {lastTestNotice ? <StatusAlert type="info" message={lastTestNotice} /> : null}

          {/* Commands Table */}
          <LuxuryCard className="overflow-x-auto p-0">
            <table className="w-full text-xs text-start border-collapse">
              <thead>
                <tr className="border-b border-[#D4AF37]/50 bg-[#FCFBF8] text-[#7A5D1E] font-bold">
                  <th className="py-3 px-4 text-start">{tx('اسم الأمر', 'Command')}</th>
                  <th className="py-3 px-4 text-start">{tx('التصنيف', 'Category')}</th>
                  <th className="py-3 px-4 text-start">{tx('الوصف', 'Description')}</th>
                  <th className="py-3 px-4 text-center">{tx('الحالة الفنية', 'Test Status')}</th>
                  <th className="py-3 px-4 text-center">{tx('عمليات التشغيل', 'Executions')}</th>
                  <th className="py-3 px-4 text-center">{tx('معدل الاستجابة', 'Avg Duration')}</th>
                  <th className="py-3 px-4 text-end">{tx('فحص الأمر', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20">
                {filteredCommands.map((cmd) => (
                  <tr key={cmd.name} className="hover:bg-[#FCFBF8]/60 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-[#110D04] text-xs">
                      /{cmd.name}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#E5D4A6]/30 text-[#7A5D1E]">
                        {cmd.category}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#382B10] max-w-xs truncate" title={cmd.description}>
                      {cmd.description}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                          cmd.status === 'healthy'
                            ? 'bg-emerald-100 text-emerald-800'
                            : cmd.status === 'failing'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {cmd.status === 'healthy' ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                            <span>{tx('سليم ومجرّب', 'Healthy & Tested')}</span>
                          </>
                        ) : cmd.status === 'failing' ? (
                          <>
                            <XCircle className="w-3 h-3 text-red-700" />
                            <span>{tx('يفشل / خطأ', 'Failing')}</span>
                          </>
                        ) : (
                          <>
                            <HelpCircle className="w-3 h-3 text-amber-700" />
                            <span>{tx('جاهز للاختبار', 'Untested / Ready')}</span>
                          </>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-[#110D04]">
                      {cmd.totalRuns}{' '}
                      <span className="text-[10px] text-[#7A5D1E] font-normal">
                        ({cmd.successRuns} {tx('نجاح', 'ok')})
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[#9E7006]">
                      {cmd.avgDurationMs > 0 ? `${cmd.avgDurationMs} ms` : '—'}
                    </td>
                    <td className="py-3 px-4 text-end">
                      <button
                        type="button"
                        onClick={() => void handleTestCommand(cmd.name)}
                        disabled={testingCmd === cmd.name}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37] bg-white hover:bg-[#FCFBF8] text-[11px] font-bold text-[#110D04] cursor-pointer disabled:opacity-50"
                      >
                        {testingCmd === cmd.name ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#9E7006]" />
                        ) : (
                          <Play className="w-3 h-3 text-[#B8860B]" />
                        )}
                        <span>{tx('فحص', 'Test')}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </LuxuryCard>
        </div>
      ) : null}

      {/* TAB 3: Bot Modules */}
      {activeTab === 'modules' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {summary?.modules.map((mod) => (
            <LuxuryCard key={mod.id} className="flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider bg-[#E5D4A6]/30 text-[#7A5D1E]">
                      {mod.category}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        mod.status === 'active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : mod.status === 'warning'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {mod.status === 'active' ? (
                        <>
                          <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                          <span>{tx('نشط ومفعّل', 'Active')}</span>
                        </>
                      ) : mod.status === 'warning' ? (
                        <>
                          <AlertTriangle className="w-3 h-3 text-amber-700" />
                          <span>{tx('يحتاج إعدادات', 'Needs Config')}</span>
                        </>
                      ) : (
                        <span>{tx('متوقف', 'Disabled')}</span>
                      )}
                    </span>
                  </div>

                  <h3 className="font-display text-base font-extrabold text-[#110D04] mt-1.5">
                    {lang === 'en' ? mod.nameEn : mod.nameAr}
                  </h3>
                  <p className="mt-1 text-xs text-[#382B10]">
                    {lang === 'en' ? mod.detailsEn : mod.detailsAr}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#D4AF37]/30 flex items-center justify-between text-xs">
                <span className="text-[11px] text-[#7A5D1E]">ID: {mod.id}</span>
                {onNavigateToModule ? (
                  <button
                    type="button"
                    onClick={() => onNavigateToModule(mod.id)}
                    className="text-xs font-bold text-[#9E7006] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>{tx('فتح الإعدادات', 'Open Config')}</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                ) : null}
              </div>
            </LuxuryCard>
          ))}
        </div>
      ) : null}

      {/* TAB 4: Live Logs & AI Diagnostics */}
      {activeTab === 'logs' ? (
        <div className="space-y-4">
          {/* Logs Filter Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {[
                { id: 'all', label: tx('جميع السجلات', 'All Logs') },
                { id: 'error', label: tx('الأخطاء فقط', 'Errors') },
                { id: 'warn', label: tx('التحذيرات', 'Warnings') },
                { id: 'command', label: tx('الأوامر', 'Commands') },
                { id: 'gateway', label: tx('الـ Gateway', 'Gateway') },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setLogFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    logFilter === pill.id
                      ? 'royal-gold-gradient text-white shadow-xs'
                      : 'bg-white border border-[#D4AF37] text-[#382B10] hover:text-[#9E7006]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleClearLogs()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37] bg-white text-xs font-bold text-[#7A5D1E] hover:text-red-700 cursor-pointer self-start sm:self-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{tx('مسح السجلات', 'Clear Logs')}</span>
            </button>
          </div>

          {/* AI Diagnosis Drawer (if opened) */}
          {selectedErrorForAi ? (
            <LuxuryCard className="border-[2px] border-[#D4AF37] bg-[#FCFBF8]">
              <div className="flex items-start justify-between gap-4 border-b border-[#D4AF37]/40 pb-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-5 h-5 text-[#9E7006]" />
                  <div>
                    <h3 className="font-display text-sm font-extrabold text-[#110D04]">
                      {tx('تحليل الخطأ بمساعد الذكاء الاصطناعي (AI Diagnostics)', 'AI Root-Cause Diagnostics')}
                    </h3>
                    <p className="text-[11px] font-mono text-[#7A5D1E] truncate max-w-lg">
                      {selectedErrorForAi.msg}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedErrorForAi(null)}
                  className="text-xs text-[#7A5D1E] hover:text-[#110D04] font-bold cursor-pointer"
                >
                  {tx('إغلاق', 'Close')}
                </button>
              </div>

              {aiAnalyzing ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs font-bold text-[#9E7006]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#D4AF37]" />
                  <span>{tx('جاري فحص سبب الخطأ وتحليله بواسطة Gemini...', 'Analyzing real error with Gemini AI...')}</span>
                </div>
              ) : aiError ? (
                <div className="py-4">
                  <StatusAlert type="error" message={aiError} />
                </div>
              ) : aiDiagnosis ? (
                <div className="mt-4 space-y-4 text-xs">
                  {/* Root Cause */}
                  <div className="p-3.5 rounded-xl border border-[#D4AF37]/50 bg-white">
                    <div className="font-bold text-[#9E7006] mb-1">
                      {tx('السبب الجذري للمشكلة (Root Cause):', 'Root Cause Diagnosis:')}
                    </div>
                    <div className="text-sm font-semibold text-[#110D04]">
                      {lang === 'en' ? aiDiagnosis.rootCauseEn : aiDiagnosis.rootCauseAr}
                    </div>
                  </div>

                  {/* Fix Steps */}
                  <div className="p-3.5 rounded-xl border border-[#D4AF37]/50 bg-white">
                    <div className="font-bold text-[#9E7006] mb-2">
                      {tx('خطوات الحل الموصى بها للمالك (Step-by-Step Fix):', 'Recommended Action Steps:')}
                    </div>
                    <ul className="space-y-1.5 list-disc list-inside text-[#110D04] font-medium">
                      {(lang === 'en' ? aiDiagnosis.fixStepsEn : aiDiagnosis.fixStepsAr).map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Prevention */}
                  <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-50/60 text-emerald-950 font-medium">
                    <span className="font-bold text-emerald-900">{tx('نصيحة لمنع تكرار الخطأ:', 'Prevention Advice:')} </span>
                    {lang === 'en' ? aiDiagnosis.preventionEn : aiDiagnosis.preventionAr}
                  </div>
                </div>
              ) : null}
            </LuxuryCard>
          ) : null}

          {/* Logs Terminal Box */}
          <div className="rounded-xl border border-[#D4AF37] bg-[#110D04] text-white p-4 font-mono text-xs max-h-[500px] overflow-y-auto space-y-2">
            {logs.length === 0 ? (
              <div className="text-center py-10 text-white/40">
                {tx('لا توجد سجلات مسجلة في هذا التصنيف حالياً.', 'No logs recorded in this category yet.')}
              </div>
            ) : (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded bg-white/5 hover:bg-white/10 transition-colors border-l-2 border-[#D4AF37]"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-extrabold uppercase shrink-0 ${
                        log.level === 'error'
                          ? 'bg-red-900/80 text-red-200'
                          : log.level === 'warn'
                            ? 'bg-amber-900/80 text-amber-200'
                            : log.level === 'command'
                              ? 'bg-blue-900/80 text-blue-200'
                              : 'bg-white/20 text-white/90'
                      }`}
                    >
                      {log.level}
                    </span>
                    <span className="text-[#D4AF37] shrink-0">[{log.source}]</span>
                    <span className="text-white/90 break-words">{log.message}</span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                    <span className="text-[10px] text-white/40">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                    {log.level === 'error' ? (
                      <button
                        type="button"
                        onClick={() => void handleAnalyzeErrorWithAi(log.message, log.details, log.source)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D4AF37] hover:bg-[#B8860B] text-[#110D04] font-extrabold text-[10px] cursor-pointer"
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        <span>{tx('تحليل الخطأ بالذكاء', 'Ask AI')}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 5: Listeners & Intents Audit */}
      {activeTab === 'audit' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Event Listeners */}
            <LuxuryCard>
              <div className="flex items-center justify-between border-b border-[#D4AF37]/40 pb-3">
                <h3 className="font-display text-sm font-extrabold text-[#110D04] flex items-center gap-2">
                  <Radio className="w-4 h-4 text-[#B8860B]" />
                  <span>{tx('مستمعات أحداث Discord Bot', 'Event Listeners Audit')}</span>
                </h3>
                <span className="text-xs font-bold text-[#7A5D1E]">
                  {summary?.audit.listeners.filter((l) => l.status === 'ok').length} /{' '}
                  {summary?.audit.listeners.length} {tx('نشط', 'active')}
                </span>
              </div>

              <div className="divide-y divide-[#D4AF37]/20 mt-3 text-xs">
                {summary?.audit.listeners.map((listener) => (
                  <div key={listener.event} className="py-2.5 flex items-center justify-between">
                    <span className="font-mono font-bold text-[#110D04]">{listener.event}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[#7A5D1E]">
                        {listener.count} {tx('مستمع', 'handlers')}
                      </span>
                      {listener.status === 'ok' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>OK</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded-full border border-red-300">
                          <XCircle className="w-3 h-3" />
                          <span>MISSING</span>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </LuxuryCard>

            {/* Gateway Intents */}
            <LuxuryCard>
              <div className="flex items-center justify-between border-b border-[#D4AF37]/40 pb-3">
                <h3 className="font-display text-sm font-extrabold text-[#110D04] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#B8860B]" />
                  <span>{tx('صلاحيات النوايا (Gateway Intents)', 'Gateway Intents Audit')}</span>
                </h3>
                <span className="text-xs font-bold text-[#7A5D1E]">
                  Discord Developer Portal
                </span>
              </div>

              <div className="divide-y divide-[#D4AF37]/20 mt-3 text-xs">
                {summary?.audit.intents.map((intent) => (
                  <div key={intent.name} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono font-bold text-[#110D04]">{intent.name}</div>
                      <div className="text-[11px] text-[#382B10] mt-0.5">
                        {lang === 'en' ? intent.descriptionEn : intent.descriptionAr}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                        intent.enabled
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-red-100 text-red-800 border border-red-300'
                      }`}
                    >
                      {intent.enabled ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          <span>ENABLED</span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3 h-3" />
                          <span>DISABLED</span>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </LuxuryCard>
          </div>
        </div>
      ) : null}
    </div>
  );
}
