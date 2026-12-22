import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  FileBarChart2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ScrollText,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatArabicDate } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import type {
  AutopilotAiAnalysisData,
  AutopilotEventItem,
  AutopilotOverviewData,
  AutopilotProposalItem,
  AutopilotReportItem,
  AutopilotRuleItem,
  AutopilotScanResult,
  ManageableGuild,
} from '../types.ts';

import { AntiNukeShieldPanel } from '../components/AntiNukeShieldPanel.tsx';

type AutopilotTab = 'overview' | 'anti-nuke' | 'events' | 'proposals' | 'rules' | 'reports';

export function AiAutopilotPage({
  guild,
  onBack,
}: {
  guild: ManageableGuild;
  onBack: () => void;
}) {
  const { tx, dir } = useI18n();
  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;

  const [activeTab, setActiveTab] = useState<AutopilotTab>('overview');
  const [overview, setOverview] = useState<AutopilotOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Live scan & AI analysis state
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<AutopilotScanResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [latestAnalysis, setLatestAnalysis] = useState<AutopilotAiAnalysisData | null>(null);

  // Config updates
  const [savingConfig, setSavingConfig] = useState(false);

  // Event filters
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Proposal execution confirmation modal
  const [confirmProposal, setConfirmProposal] = useState<AutopilotProposalItem | null>(null);
  const [executingProposalId, setExecutingProposalId] = useState<number | null>(null);

  // Manual proposal creator
  const [showNewProposal, setShowNewProposal] = useState(false);
  const [propAction, setPropAction] = useState<AutopilotProposalItem['action_type']>('emergency_lockdown');
  const [propTitle, setPropTitle] = useState('');
  const [propChannelId, setPropChannelId] = useState('');
  const [propSeconds, setPropSeconds] = useState(10);
  const [creatingProposal, setCreatingProposal] = useState(false);

  // Rule editor
  const [showNewRule, setShowNewRule] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState<AutopilotRuleItem['rule_type']>('spam_burst');
  const [ruleThreshold, setRuleThreshold] = useState(6);
  const [ruleWindow, setRuleWindow] = useState(30);
  const [ruleAction, setRuleAction] = useState<AutopilotRuleItem['action_type']>('alert_only');
  const [ruleConfirm, setRuleConfirm] = useState(true);
  const [savingRule, setSavingRule] = useState(false);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<AutopilotRuleItem | null>(null);

  // Reports
  const [generatingReport, setGeneratingReport] = useState<'daily' | 'weekly' | null>(null);
  const [includeAiReport, setIncludeAiReport] = useState(true);

  const loadOverview = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      if (isManual) setError(null);
      try {
        const data = await apiFetch<AutopilotOverviewData>(
          `/api/guilds/${guild.id}/autopilot/overview`,
        );
        setOverview(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : tx('تعذر تحميل بيانات AI Autopilot.', 'Failed to load AI Autopilot data.'),
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [guild.id, tx],
  );

  useEffect(() => {
    void loadOverview(false);
    const id = setInterval(() => {
      void loadOverview(true);
    }, 20000);
    return () => clearInterval(id);
  }, [loadOverview]);

  const handleUpdateConfig = async (patch: Record<string, unknown>) => {
    setSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/autopilot/config`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await loadOverview(true);
      setNotice(tx('تم حفظ الإعدادات ومزامنتها مع نظام الحماية.', 'Settings saved and synced with protection engine.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('فشل حفظ الإعدادات.', 'Failed to save settings.'));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleLiveScan = async () => {
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ scan: AutopilotScanResult; overview: AutopilotOverviewData }>(
        `/api/guilds/${guild.id}/autopilot/scan`,
        { method: 'POST' },
      );
      setScanResult(res.scan);
      setOverview(res.overview);
      if (res.scan.discordReachable) {
        setNotice(
          res.scan.auditLogAccessible
            ? tx(
                `اكتمل الفحص المباشر: ${res.scan.channelsCount} قناة · ${res.scan.rolesCount} رتبة · ${res.scan.recentAdminActionsCount} إجراء إداري مرصود.`,
                `Live scan complete: ${res.scan.channelsCount} channels · ${res.scan.rolesCount} roles · ${res.scan.recentAdminActionsCount} admin actions inspected.`,
              )
            : tx(
                `تم الوصول للسيرفر، لكن تعذر قراءة Audit Log: ${res.scan.error || 'صلاحية مفقودة'}`,
                `Server reached, but Audit Log unavailable: ${res.scan.error || 'Missing permission'}`,
              ),
        );
      } else {
        setError(res.scan.error || tx('تعذر الاتصال بـ Discord API.', 'Unable to reach Discord API.'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('فشل الفحص الأمني.', 'Security scan failed.'));
    } finally {
      setScanning(false);
    }
  };

  const handleAnalyze = async (eventId?: number) => {
    setAnalyzing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        analysis: AutopilotAiAnalysisData;
        createdProposals: AutopilotProposalItem[];
        overview: AutopilotOverviewData;
      }>(`/api/guilds/${guild.id}/autopilot/analyze`, {
        method: 'POST',
        body: JSON.stringify(eventId ? { eventId } : {}),
      });
      setLatestAnalysis(res.analysis);
      setOverview(res.overview);
      setNotice(
        res.createdProposals.length > 0
          ? tx(
              `اكتمل التحليل الذكي وتم إنشاء ${res.createdProposals.length} إجراء مقترح بانتظار المراجعة.`,
              `AI analysis complete with ${res.createdProposals.length} proposed action(s) awaiting review.`,
            )
          : tx('اكتمل التحليل الذكي للأحداث الحالية بنجاح.', 'AI security analysis completed.'),
      );
      if (eventId) setActiveTab('overview');
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر التحليل بالذكاء الاصطناعي.', 'AI analysis failed.'));
    } finally {
      setAnalyzing(false);
    }
  };

  const executeProposal = async (proposal: AutopilotProposalItem, confirmed: boolean) => {
    setExecutingProposalId(proposal.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/guilds/${guild.id}/autopilot/proposals/${proposal.id}/execute`,
        {
          method: 'POST',
          body: JSON.stringify({ confirmed }),
        },
      );
      setConfirmProposal(null);
      if (res.ok) setNotice(res.message);
      else setError(res.message);
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('فشل تنفيذ الإجراء عبر Discord API.', 'Failed to execute action.'));
      await loadOverview(true);
    } finally {
      setExecutingProposalId(null);
    }
  };

  const handleRejectProposal = async (proposalId: number) => {
    setError(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/autopilot/proposals/${proposalId}/reject`, {
        method: 'POST',
      });
      await loadOverview(true);
      setNotice(tx('تم رفض الإجراء المقترح.', 'Proposed action rejected.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر رفض الإجراء.', 'Failed to reject proposal.'));
    }
  };

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propTitle.trim()) return;
    setCreatingProposal(true);
    setError(null);
    try {
      const selectedChannel = scanResult?.channels.find((c) => c.id === propChannelId);
      await apiFetch(`/api/guilds/${guild.id}/autopilot/proposals`, {
        method: 'POST',
        body: JSON.stringify({
          title: propTitle.trim(),
          action_type: propAction,
          target_channel_id: propChannelId || undefined,
          target_channel_name: selectedChannel?.name || undefined,
          seconds: propAction === 'enable_slowmode' ? propSeconds : undefined,
        }),
      });
      setPropTitle('');
      setPropChannelId('');
      setShowNewProposal(false);
      await loadOverview(true);
      setNotice(tx('تمت إضافة الإجراء إلى قائمة المراجعة والتنفيذ.', 'Action added to approval queue.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر إضافة الإجراء.', 'Failed to add action.'));
    } finally {
      setCreatingProposal(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;
    setSavingRule(true);
    setError(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/autopilot/rules`, {
        method: 'POST',
        body: JSON.stringify({
          name: ruleName.trim(),
          rule_type: ruleType,
          threshold: ruleThreshold,
          window_seconds: ruleWindow,
          action_type: ruleAction,
          requires_confirmation: ruleConfirm,
          enabled: true,
        }),
      });
      setRuleName('');
      setShowNewRule(false);
      await loadOverview(true);
      setNotice(tx('تمت إضافة قاعدة الأتمتة الجديدة.', 'Automation rule created.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر إنشاء القاعدة.', 'Failed to create rule.'));
    } finally {
      setSavingRule(false);
    }
  };

  const handleToggleRule = async (rule: AutopilotRuleItem) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/autopilot/rules/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: rule.enabled !== 1 }),
      });
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر تحديث القاعدة.', 'Failed to update rule.'));
    }
  };

  const handleDeleteRule = async () => {
    if (!deleteRuleTarget) return;
    try {
      await apiFetch(`/api/guilds/${guild.id}/autopilot/rules/${deleteRuleTarget.id}`, {
        method: 'DELETE',
      });
      setDeleteRuleTarget(null);
      await loadOverview(true);
      setNotice(tx('تم حذف القاعدة.', 'Rule deleted.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر حذف القاعدة.', 'Failed to delete rule.'));
    }
  };

  const handleGenerateReport = async (period: 'daily' | 'weekly') => {
    setGeneratingReport(period);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/autopilot/reports/generate`, {
        method: 'POST',
        body: JSON.stringify({ period, withAi: includeAiReport }),
      });
      await loadOverview(true);
      setNotice(
        period === 'daily'
          ? tx('تم إنشاء التقرير اليومي من البيانات الفعلية.', 'Daily report generated from live data.')
          : tx('تم إنشاء التقرير الأسبوعي من البيانات الفعلية.', 'Weekly report generated from live data.'),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر توليد التقرير.', 'Failed to generate report.'));
    } finally {
      setGeneratingReport(null);
    }
  };

  const handleEventStatus = async (ev: AutopilotEventItem, status: 'mitigated' | 'dismissed') => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/autopilot/events/${ev.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر تحديث حالة الحدث.', 'Failed to update event.'));
    }
  };

  const filteredEvents = (overview?.events || []).filter((ev) => {
    if (severityFilter !== 'all' && ev.severity !== severityFilter) return false;
    if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
    return true;
  });

  const severityColor = (sev: string) => {
    if (sev === 'critical') return 'text-rose-400';
    if (sev === 'high') return 'text-amber-400';
    if (sev === 'medium') return 'text-[#E7BC5B]';
    return 'text-[#B9A782]';
  };

  const tabs: Array<{ id: AutopilotTab; label: string; icon: typeof Shield }> = [
    { id: 'overview', label: tx('نظرة عامة', 'Overview'), icon: Shield },
    { id: 'anti-nuke', label: tx('درع Anti-Nuke', 'Anti-Nuke Shield'), icon: ShieldAlert },
    { id: 'events', label: tx('السجل الأمني', 'Security Log'), icon: ScrollText },
    { id: 'proposals', label: tx('الإجراءات والموافقات', 'Actions'), icon: Lock },
    { id: 'rules', label: tx('قواعد الأتمتة', 'Rules'), icon: Sliders },
    { id: 'reports', label: tx('التقارير', 'Reports'), icon: FileBarChart2 },
  ];

  return (
    <div className="sbr-ap-root w-full" dir={dir}>
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
        {/* Top Standalone Navigation Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#D4A13A]/20">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="sbr-ap-btn-dark min-h-[44px] px-3.5 rounded-xl flex items-center gap-2 text-xs font-bold shrink-0 cursor-pointer"
            >
              <BackIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{tx('العودة للوحة', 'Dashboard')}</span>
            </button>

            <div className="w-11 h-11 rounded-xl border border-[#D4A13A]/50 bg-[#141008] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-[#E7BC5B]" />
            </div>

            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold sbr-ap-gold-text truncate">
                SABROBOT AI AUTOPILOT
              </h1>
              <div className="text-xs text-[#C7B898] flex items-center gap-2 flex-wrap">
                <span className="truncate font-semibold text-[#EFE2C5]">{guild.name}</span>
                <span aria-hidden="true">·</span>
                <span className={overview?.botStatus.online ? 'text-emerald-400' : 'text-rose-400'}>
                  {overview?.botStatus.online
                    ? `${tx('البوت متصل', 'Bot Online')} · ${overview.botStatus.ping ?? 0}ms`
                    : tx('البوت غير متصل', 'Bot Offline')}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {overview?.config.enabled === 1
                    ? tx('المراقبة مفعّلة', 'Monitoring On')
                    : tx('المراقبة متوقفة', 'Monitoring Off')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => void loadOverview(true)}
              disabled={refreshing}
              className="sbr-ap-btn-dark min-h-[44px] px-3.5 rounded-xl flex items-center gap-2 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{tx('تحديث', 'Refresh')}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLiveScan()}
              disabled={scanning}
              className="sbr-ap-btn-dark min-h-[44px] px-4 rounded-xl flex items-center gap-2 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Activity className="w-4 h-4" />}
              <span>{tx('فحص مباشر عبر Discord', 'Live Discord Scan')}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleAnalyze()}
              disabled={analyzing || !overview?.aiConfigured}
              className="sbr-ap-btn-gold min-h-[44px] px-4 rounded-xl flex items-center gap-2 text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
              <span>{tx('تحليل ذكي', 'AI Analysis')}</span>
            </button>
          </div>
        </header>

        {/* Honest Bot Status Warning if offline */}
        {overview && !overview.botStatus.online ? (
          <div className="sbr-ap-card rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-[#F3D58D] border-amber-500/40">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <strong className="text-amber-300">{tx('حالة البوت الحقيقية: غير متصل. ', 'Live Bot Status: Offline. ')}</strong>
              <span>
                {overview.botStatus.error || tx('تعذر الاتصال بـ Discord Gateway.', 'Unable to connect to Discord Gateway.')}{' '}
                {tx(
                  'تُعرض هنا البيانات الفعلية فقط؛ تنفيذ إجراءات Discord وقراءة Audit Log يتطلب توكن بوت صالحاً.',
                  'Only real data is shown here; Discord actions and Audit Log scans require a valid bot token.',
                )}
              </span>
            </div>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-[#1A0E10] px-4 py-3 text-xs text-rose-200 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => setError(null)} className="font-bold underline cursor-pointer shrink-0">
              {tx('إغلاق', 'Close')}
            </button>
          </div>
        ) : null}

        {notice ? (
          <div
            role="status"
            className="rounded-xl border border-[#D4A13A]/45 bg-[#151109] px-4 py-3 text-xs text-[#F5EBD4] flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#E7BC5B] shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
            <button type="button" onClick={() => setNotice(null)} className="font-bold underline cursor-pointer shrink-0 text-[#E7BC5B]">
              {tx('إغلاق', 'Close')}
            </button>
          </div>
        ) : null}

        {/* Interactive Segmented Tabs */}
        <nav className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#D4A13A]/15" aria-label="Autopilot sections">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'sbr-ap-btn-gold'
                    : 'text-[#CBB993] hover:text-[#F5EBD4] hover:bg-[#17130B] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.id === 'proposals' && (overview?.stats.pendingProposals || 0) > 0 ? (
                  <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-[#090806]' : 'text-[#E7BC5B]'}`}>
                    ({overview?.stats.pendingProposals})
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {loading && !overview ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#C7B898]">
            <Loader2 className="w-7 h-7 animate-spin text-[#E7BC5B]" />
            <span className="text-sm">{tx('جارٍ تحميل بيانات الحماية الفعلية...', 'Loading real security telemetry...')}</span>
          </div>
        ) : null}

        {/* ================= TAB 1: OVERVIEW ================= */}
        {overview && activeTab === 'overview' ? (
          <div className="space-y-6 sbr-ap-fade-in">
            {/* Real Metric Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="sbr-ap-card rounded-2xl p-5">
                <div className="text-xs font-semibold text-[#C7B898] flex items-center justify-between">
                  <span>{tx('حالة البوت والاتصال', 'Bot & Gateway')}</span>
                  <Activity className="w-4 h-4 text-[#E7BC5B]" />
                </div>
                <div className="mt-3 font-display text-2xl font-extrabold text-[#FAF2DE]">
                  {overview.botStatus.online ? tx('متصل', 'Online') : tx('غير متصل', 'Offline')}
                </div>
                <div className="mt-1.5 text-xs text-[#C7B898] tabular-nums">
                  {overview.botStatus.online
                    ? `Ping: ${overview.botStatus.ping ?? 0}ms · ${overview.botStatus.guildCount} ${tx('سيرفر', 'guilds')}`
                    : overview.botStatus.error
                      ? overview.botStatus.error.slice(0, 60)
                      : tx('بانتظار اتصال البوت', 'Awaiting bot login')}
                </div>
              </div>

              <div className="sbr-ap-card rounded-2xl p-5">
                <div className="text-xs font-semibold text-[#C7B898] flex items-center justify-between">
                  <span>{tx('الأحداث المفتوحة', 'Open Security Events')}</span>
                  <ShieldAlert className="w-4 h-4 text-[#E7BC5B]" />
                </div>
                <div className="mt-3 font-display text-2xl font-extrabold text-[#FAF2DE] tabular-nums">
                  {overview.stats.openEvents}
                </div>
                <div className="mt-1.5 text-xs text-[#C7B898] tabular-nums">
                  {overview.stats.critical24h} {tx('حرجة خلال 24 ساعة', 'critical in 24h')} · {overview.stats.totalEvents} {tx('إجمالي', 'total')}
                </div>
              </div>

              <div className="sbr-ap-card rounded-2xl p-5">
                <div className="text-xs font-semibold text-[#C7B898] flex items-center justify-between">
                  <span>{tx('بانتظار تأكيد المدير', 'Awaiting Approval')}</span>
                  <Lock className="w-4 h-4 text-[#E7BC5B]" />
                </div>
                <div className="mt-3 font-display text-2xl font-extrabold text-[#FAF2DE] tabular-nums">
                  {overview.stats.pendingProposals}
                </div>
                <div className="mt-1.5 text-xs text-[#C7B898]">
                  {overview.emergencyLocked
                    ? tx('القفل الطارئ مفعّل حالياً', 'Emergency lockdown active')
                    : tx('لا يتم تنفيذ أي إجراء حساس بلا تأكيد', 'Confirmation required for sensitive ops')}
                </div>
              </div>

              <div className="sbr-ap-card rounded-2xl p-5">
                <div className="text-xs font-semibold text-[#C7B898] flex items-center justify-between">
                  <span>{tx('قواعد الأتمتة النشطة', 'Active Rules')}</span>
                  <Sliders className="w-4 h-4 text-[#E7BC5B]" />
                </div>
                <div className="mt-3 font-display text-2xl font-extrabold text-[#FAF2DE] tabular-nums">
                  {overview.stats.activeRules} / {overview.stats.totalRules}
                </div>
                <div className="mt-1.5 text-xs text-[#C7B898]">
                  {tx('الوضع:', 'Mode:')} <span className="text-[#E7BC5B] font-bold uppercase">{overview.config.mode}</span>
                </div>
              </div>
            </div>

            {/* Latest AI Analysis Result */}
            {latestAnalysis ? (
              <div className="sbr-ap-card rounded-2xl p-5 sm:p-6 space-y-3 border-[#D4A13A]/45">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-sm font-extrabold text-[#F5EBD4]">
                    <Brain className="w-5 h-5 text-[#E7BC5B]" />
                    <span>{tx('نتيجة تحليل الذكاء الاصطناعي', 'AI Threat Analysis')}</span>
                  </div>
                  <span className={`text-xs font-extrabold uppercase ${severityColor(latestAnalysis.threatLevel)}`}>
                    {latestAnalysis.threatLevel}
                  </span>
                </div>
                <p className="text-sm text-[#EFE2C5] leading-relaxed">
                  {dir === 'rtl' ? latestAnalysis.summaryAr : latestAnalysis.summaryEn}
                </p>
                <p className="text-xs text-[#C7B898] leading-relaxed">
                  {dir === 'rtl' ? latestAnalysis.rootCauseAr : latestAnalysis.rootCauseEn}
                </p>
              </div>
            ) : null}

            {/* Master Controls + Protection Sync */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="sbr-ap-card rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#D4A13A]/20">
                  <div>
                    <h2 className="font-display text-base font-extrabold text-[#FAF2DE]">
                      {tx('التحكم المركزي بـ AI Autopilot', 'Autopilot Master Control')}
                    </h2>
                    <p className="text-xs text-[#C7B898] mt-0.5">
                      {tx('تتزامن إعدادات الحماية مباشرة مع محرك البوت الحالي.', 'Protection switches sync live with your bot defense engine.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => void handleUpdateConfig({ enabled: overview.config.enabled !== 1 })}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-extrabold cursor-pointer shrink-0 ${
                      overview.config.enabled === 1 ? 'sbr-ap-btn-gold' : 'sbr-ap-btn-dark'
                    }`}
                  >
                    {overview.config.enabled === 1 ? tx('مفعّل 24/7', 'Active') : tx('تفعيل الآن', 'Enable')}
                  </button>
                </div>

                {/* Mode selector */}
                <div className="space-y-2">
                  <span className="block text-xs font-bold text-[#E7BC5B]">
                    {tx('وضع التشغيل الأمني', 'Protection Mode')}
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(['assist', 'balanced', 'strict'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={savingConfig}
                        onClick={() => void handleUpdateConfig({ mode: m })}
                        className={`min-h-[44px] rounded-xl text-xs font-bold cursor-pointer transition-all ${
                          overview.config.mode === m ? 'sbr-ap-btn-gold' : 'sbr-ap-btn-dark'
                        }`}
                      >
                        {m === 'assist'
                          ? tx('مساعد (تنبيه)', 'Assist')
                          : m === 'balanced'
                            ? tx('متوازن', 'Balanced')
                            : tx('مشدد', 'Strict')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Synced toggles */}
                <div className="divide-y divide-[#D4A13A]/15 text-xs">
                  {[
                    { key: 'anti_raid_auto', val: overview.config.anti_raid_auto === 1, label: tx('حماية من الهجمات والـ Raid', 'Anti-Raid Protection') },
                    { key: 'anti_spam_auto', val: overview.config.anti_spam_auto === 1, label: tx('حماية من السبام والتكرار', 'Anti-Spam Protection') },
                    { key: 'anti_nuke_auto', val: overview.config.anti_nuke_auto === 1, label: tx('حماية Anti-Nuke ضد التخريب', 'Anti-Nuke Defense') },
                    { key: 'notify_owner_dm', val: overview.config.notify_owner_dm === 1, label: tx('إرسال تنبيه خاص لمالك السيرفر عند الخطر', 'DM Owner on Critical Alerts') },
                  ].map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      disabled={savingConfig}
                      onClick={() => void handleUpdateConfig({ [item.key]: !item.val })}
                      className="w-full min-h-[48px] flex items-center justify-between gap-3 text-start cursor-pointer hover:text-[#FAF2DE] transition-colors"
                    >
                      <span className="font-semibold text-[#EFE2C5]">{item.label}</span>
                      <span className={`font-extrabold ${item.val ? 'text-emerald-400' : 'text-[#8F8064]'}`}>
                        {item.val ? tx('مفعّل', 'ON') : tx('معطّل', 'OFF')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Emergency & Recent Events */}
              <div className="sbr-ap-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div>
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D4A13A]/20">
                    <h2 className="font-display text-base font-extrabold text-[#FAF2DE]">
                      {tx('آخر الأحداث الأمنية المرصودة', 'Recent Security Events')}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('events')}
                      className="text-xs font-bold text-[#E7BC5B] hover:underline cursor-pointer"
                    >
                      {tx('عرض الكل', 'View all')}
                    </button>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    {overview.events.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#C7B898]">
                        {tx(
                          'لا توجد أحداث أمنية مسجلة حالياً. اضغط "فحص مباشر عبر Discord" لجلب أحدث سجلات التدقيق.',
                          'No security events recorded yet. Run a Live Discord Scan to pull recent audit log activity.',
                        )}
                      </div>
                    ) : (
                      overview.events.slice(0, 5).map((ev) => (
                        <div key={ev.id} className="pb-2.5 border-b border-[#D4A13A]/10 last:border-0 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#FAF2DE] truncate">{ev.title}</span>
                            <span className={`font-bold uppercase shrink-0 ${severityColor(ev.severity)}`}>
                              {ev.severity}
                            </span>
                          </div>
                          <div className="text-[#C7B898] mt-0.5 truncate">{ev.description}</div>
                          <div className="text-[11px] text-[#9A8B6D] mt-0.5">
                            {formatArabicDate(ev.created_at)} · {ev.source}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#D4A13A]/20 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPropAction(overview.emergencyLocked ? 'emergency_unlock' : 'emergency_lockdown');
                      setPropTitle(
                        overview.emergencyLocked
                          ? tx('فك القفل الطارئ عن السيرفر', 'Lift Emergency Server Lockdown')
                          : tx('تفعيل القفل الطارئ للسيرفر', 'Activate Emergency Server Lockdown'),
                      );
                      setShowNewProposal(true);
                      setActiveTab('proposals');
                    }}
                    className="sbr-ap-btn-dark flex-1 min-h-[44px] px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {overview.emergencyLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    <span>
                      {overview.emergencyLocked
                        ? tx('طلب فك القفل الطارئ', 'Request Unlock')
                        : tx('طلب قفل طارئ', 'Request Lockdown')}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* ================= TAB: ANTI-NUKE & ANTI-ABUSE SHIELD ================= */}
        {activeTab === 'anti-nuke' ? <AntiNukeShieldPanel guildId={guild.id} /> : null}

        {/* ================= TAB 2: SECURITY EVENTS LOG ================= */}
        {overview && activeTab === 'events' ? (
          <div className="sbr-ap-card rounded-2xl p-5 sm:p-6 space-y-4 sbr-ap-fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#D4A13A]/20">
              <h2 className="font-display text-base font-extrabold text-[#FAF2DE]">
                {tx('السجل الأمني ومراقبة النشاط', 'Security & Activity Log')}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className="sbr-ap-input min-h-[40px] px-3 rounded-xl text-xs"
                >
                  <option value="all">{tx('كل الخطورات', 'All Severities')}</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="sbr-ap-input min-h-[40px] px-3 rounded-xl text-xs"
                >
                  <option value="all">{tx('كل الفئات', 'All Categories')}</option>
                  <option value="raid">Raid</option>
                  <option value="spam">Spam</option>
                  <option value="nuke">Nuke</option>
                  <option value="moderation">Moderation</option>
                  <option value="bot_health">Bot Health</option>
                  <option value="action">Action</option>
                </select>
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#C7B898]">
                {tx('لا توجد أحداث مطابقة للفلاتر الحالية.', 'No events match the current filters.')}
              </div>
            ) : (
              <div className="divide-y divide-[#D4A13A]/15">
                {filteredEvents.map((ev) => (
                  <div key={ev.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className={`font-extrabold uppercase ${severityColor(ev.severity)}`}>
                          {ev.severity}
                        </span>
                        <span className="text-[#D4A13A]/40">·</span>
                        <span className="text-[#C7B898] uppercase">{ev.category}</span>
                        <span className="text-[#D4A13A]/40">·</span>
                        <span className="text-[#9A8B6D]">{formatArabicDate(ev.created_at)}</span>
                      </div>
                      <div className="font-bold text-sm text-[#FAF2DE]">{ev.title}</div>
                      <p className="text-xs text-[#C7B898] leading-relaxed">{ev.description}</p>
                      <div className="text-[11px] text-[#9A8B6D]">
                        {ev.actor_name ? `${tx('الفاعل:', 'Actor:')} ${ev.actor_name} · ` : ''}
                        {tx('المصدر:', 'Source:')} {ev.source} · {tx('الحالة:', 'Status:')} {ev.status}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {overview.aiConfigured ? (
                        <button
                          type="button"
                          disabled={analyzing}
                          onClick={() => void handleAnalyze(ev.id)}
                          className="sbr-ap-btn-dark min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Brain className="w-3.5 h-3.5" />
                          <span>{tx('تحليل', 'Analyze')}</span>
                        </button>
                      ) : null}
                      {ev.status === 'open' ? (
                        <button
                          type="button"
                          onClick={() => void handleEventStatus(ev, 'mitigated')}
                          className="sbr-ap-btn-gold min-h-[40px] px-3 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          {tx('تمت المعالجة', 'Mark Resolved')}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* ================= TAB 3: PROPOSALS & CONFIRMATION GATE ================= */}
        {overview && activeTab === 'proposals' ? (
          <div className="space-y-5 sbr-ap-fade-in">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#FAF2DE]">
                  {tx('قائمة الإجراءات الأمنية والتأكيد', 'Action Proposals & Confirmation Gate')}
                </h2>
                <p className="text-xs text-[#C7B898]">
                  {tx(
                    'العمليات الحساسة والجماعية لا تُنفّذ أبداً بدون تأكيدك الصريح ومصادقة Discord API.',
                    'Sensitive and bulk operations never run without your explicit confirmation and Discord API verification.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewProposal((v) => !v)}
                className="sbr-ap-btn-gold min-h-[44px] px-4 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{tx('إجراء أمني جديد', 'New Action')}</span>
              </button>
            </div>

            {showNewProposal ? (
              <form onSubmit={handleCreateProposal} className="sbr-ap-card rounded-2xl p-5 space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="font-bold text-[#E7BC5B]">{tx('نوع الإجراء', 'Action Type')}</span>
                    <select
                      value={propAction}
                      onChange={(e) => setPropAction(e.target.value as AutopilotProposalItem['action_type'])}
                      className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl"
                    >
                      <option value="emergency_lockdown">{tx('قفل طارئ للسيرفر بالكامل (حساس)', 'Emergency Server Lockdown (Critical)')}</option>
                      <option value="emergency_unlock">{tx('فك القفل الطارئ للسيرفر (حساس)', 'Emergency Server Unlock (Critical)')}</option>
                      <option value="lock_channel">{tx('قفل قناة محددة', 'Lock Channel')}</option>
                      <option value="unlock_channel">{tx('فتح قناة محددة', 'Unlock Channel')}</option>
                      <option value="enable_slowmode">{tx('تفعيل Slowmode في قناة (آمن)', 'Enable Channel Slowmode (Safe)')}</option>
                      <option value="disable_slowmode">{tx('إيقاف Slowmode في قناة (آمن)', 'Disable Channel Slowmode (Safe)')}</option>
                    </select>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="font-bold text-[#E7BC5B]">{tx('عنوان أو سبب الإجراء', 'Title / Reason')}</span>
                    <input
                      type="text"
                      required
                      value={propTitle}
                      onChange={(e) => setPropTitle(e.target.value)}
                      placeholder={tx('مثال: حماية القنوات أثناء هجوم السبام', 'e.g. Protect channels during spam burst')}
                      className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl"
                    />
                  </label>

                  {propAction !== 'emergency_lockdown' && propAction !== 'emergency_unlock' ? (
                    <label className="block space-y-1.5">
                      <span className="font-bold text-[#E7BC5B]">{tx('القناة المستهدفة (معرّف Discord أو من الفحص)', 'Target Channel')}</span>
                      {scanResult?.channels.length ? (
                        <select
                          value={propChannelId}
                          onChange={(e) => setPropChannelId(e.target.value)}
                          required
                          className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl"
                        >
                          <option value="">{tx('اختر قناة...', 'Select channel...')}</option>
                          {scanResult.channels.map((c) => (
                            <option key={c.id} value={c.id}>
                              #{c.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          dir="ltr"
                          required
                          value={propChannelId}
                          onChange={(e) => setPropChannelId(e.target.value)}
                          placeholder="Discord Channel ID"
                          className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl font-mono"
                        />
                      )}
                    </label>
                  ) : null}

                  {propAction === 'enable_slowmode' ? (
                    <label className="block space-y-1.5">
                      <span className="font-bold text-[#E7BC5B]">{tx('مدة Slowmode (بالثواني)', 'Slowmode Seconds')}</span>
                      <input
                        type="number"
                        min={1}
                        max={21600}
                        value={propSeconds}
                        onChange={(e) => setPropSeconds(Number(e.target.value))}
                        className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl font-mono"
                      />
                    </label>
                  ) : null}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewProposal(false)}
                    className="sbr-ap-btn-dark min-h-[44px] px-4 rounded-xl font-bold cursor-pointer"
                  >
                    {tx('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={creatingProposal}
                    className="sbr-ap-btn-gold min-h-[44px] px-5 rounded-xl font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {creatingProposal ? tx('جارٍ الإضافة...', 'Adding...') : tx('إضافة للموافقة', 'Queue Action')}
                  </button>
                </div>
              </form>
            ) : null}

            <div className="sbr-ap-card rounded-2xl p-5 divide-y divide-[#D4A13A]/15">
              {overview.proposals.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#C7B898]">
                  {tx('لا توجد إجراءات مقترحة أو منفذة بعد.', 'No proposals queued or executed yet.')}
                </div>
              ) : (
                overview.proposals.map((p) => (
                  <div key={p.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className={`font-extrabold uppercase ${severityColor(p.risk_level === 'critical' ? 'critical' : p.risk_level === 'sensitive' ? 'high' : 'low')}`}>
                          {p.risk_level}
                        </span>
                        <span className="text-[#D4A13A]/40">·</span>
                        <span className="text-[#E7BC5B] font-mono">{p.action_type}</span>
                        <span className="text-[#D4A13A]/40">·</span>
                        <span className={
                          p.status === 'executed'
                            ? 'text-emerald-400 font-bold'
                            : p.status === 'failed'
                              ? 'text-rose-400 font-bold'
                              : p.status === 'rejected'
                                ? 'text-[#9A8B6D]'
                                : 'text-[#F3D58D] font-bold'
                        }>
                          {p.status}
                        </span>
                      </div>
                      <div className="font-bold text-sm text-[#FAF2DE]">{p.title}</div>
                      <p className="text-xs text-[#C7B898]">{p.description}</p>
                      {p.result_message ? (
                        <div className="text-xs text-[#E7BC5B]">{p.result_message}</div>
                      ) : null}
                      <div className="text-[11px] text-[#9A8B6D]">
                        {tx('بواسطة:', 'Requested by:')} {p.requested_by} · {formatArabicDate(p.created_at)}
                      </div>
                    </div>

                    {p.status === 'pending' ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleRejectProposal(p.id)}
                          className="sbr-ap-btn-dark min-h-[42px] px-3.5 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          {tx('رفض', 'Reject')}
                        </button>
                        <button
                          type="button"
                          disabled={executingProposalId === p.id}
                          onClick={() => {
                            if (p.requires_confirmation === 1) setConfirmProposal(p);
                            else void executeProposal(p, true);
                          }}
                          className="sbr-ap-btn-gold min-h-[42px] px-4 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
                        >
                          {executingProposalId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                          <span>{p.requires_confirmation === 1 ? tx('مراجعة وتأكيد', 'Review & Confirm') : tx('تنفيذ الآن', 'Execute')}</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}

        {/* ================= TAB 4: AUTOMATION RULES ================= */}
        {overview && activeTab === 'rules' ? (
          <div className="space-y-5 sbr-ap-fade-in">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#FAF2DE]">
                  {tx('قواعد الأتمتة القابلة للتعديل', 'Editable Automation Rules')}
                </h2>
                <p className="text-xs text-[#C7B898]">
                  {tx('فعّل أو عطّل أو أضف قواعد رصد واستجابة مخصصة لسيرفرك.', 'Enable, disable, or customize detection rules for your server.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewRule((v) => !v)}
                className="sbr-ap-btn-gold min-h-[44px] px-4 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{tx('قاعدة جديدة', 'Add Rule')}</span>
              </button>
            </div>

            {showNewRule ? (
              <form onSubmit={handleCreateRule} className="sbr-ap-card rounded-2xl p-5 space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <label className="block space-y-1.5">
                    <span className="font-bold text-[#E7BC5B]">{tx('اسم القاعدة', 'Rule Name')}</span>
                    <input
                      type="text"
                      required
                      value={ruleName}
                      onChange={(e) => setRuleName(e.target.value)}
                      className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="font-bold text-[#E7BC5B]">{tx('نوع الرصد', 'Trigger Type')}</span>
                    <select
                      value={ruleType}
                      onChange={(e) => setRuleType(e.target.value as AutopilotRuleItem['rule_type'])}
                      className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl"
                    >
                      <option value="raid_spike">Raid Spike</option>
                      <option value="spam_burst">Spam Burst</option>
                      <option value="nuke_deletes">Nuke Deletes</option>
                      <option value="ban_surge">Ban Surge</option>
                      <option value="role_tamper">Role Tamper</option>
                      <option value="bot_offline">Bot Offline</option>
                      <option value="high_ping">High Ping</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="font-bold text-[#E7BC5B]">{tx('الإجراء عند التحقق', 'Action')}</span>
                    <select
                      value={ruleAction}
                      onChange={(e) => setRuleAction(e.target.value as AutopilotRuleItem['action_type'])}
                      className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl"
                    >
                      <option value="alert_only">{tx('تنبيه فقط', 'Alert Only')}</option>
                      <option value="enable_slowmode">{tx('تفعيل Slowmode', 'Enable Slowmode')}</option>
                      <option value="recommend_lockdown">{tx('اقتراح قفل طارئ (بتأكيد)', 'Recommend Lockdown')}</option>
                      <option value="dm_owner">{tx('تنبيه المالك بالخاص', 'DM Owner')}</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="font-bold text-[#E7BC5B]">{tx('الحد الأقصى (Threshold)', 'Threshold')}</span>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={ruleThreshold}
                      onChange={(e) => setRuleThreshold(Number(e.target.value))}
                      className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl font-mono"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="font-bold text-[#E7BC5B]">{tx('النافذة الزمنية (ثانية)', 'Window (seconds)')}</span>
                    <input
                      type="number"
                      min={5}
                      max={3600}
                      value={ruleWindow}
                      onChange={(e) => setRuleWindow(Number(e.target.value))}
                      className="sbr-ap-input w-full min-h-[44px] px-3 rounded-xl font-mono"
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-5 cursor-pointer text-[#EFE2C5] font-bold">
                    <input
                      type="checkbox"
                      checked={ruleConfirm}
                      onChange={(e) => setRuleConfirm(e.target.checked)}
                      className="accent-[#D4A13A] w-4 h-4"
                    />
                    <span>{tx('تتطلب تأكيد المدير', 'Require confirmation')}</span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setShowNewRule(false)} className="sbr-ap-btn-dark min-h-[44px] px-4 rounded-xl font-bold cursor-pointer">
                    {tx('إلغاء', 'Cancel')}
                  </button>
                  <button type="submit" disabled={savingRule} className="sbr-ap-btn-gold min-h-[44px] px-5 rounded-xl font-extrabold cursor-pointer">
                    {savingRule ? tx('جارٍ الحفظ...', 'Saving...') : tx('حفظ القاعدة', 'Save Rule')}
                  </button>
                </div>
              </form>
            ) : null}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {overview.rules.map((rule) => (
                <div key={rule.id} className="sbr-ap-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-sm text-[#FAF2DE]">{rule.name}</h3>
                      <span className={`text-xs font-extrabold ${rule.enabled === 1 ? 'text-emerald-400' : 'text-[#8F8064]'}`}>
                        {rule.enabled === 1 ? tx('مفعّلة', 'ON') : tx('معطّلة', 'OFF')}
                      </span>
                    </div>
                    <div className="text-xs text-[#C7B898] tabular-nums">
                      {rule.rule_type} · {tx('الحد:', 'Threshold:')} {rule.threshold} / {rule.window_seconds}s · {rule.action_type}
                    </div>
                    <div className="text-[11px] text-[#9A8B6D] tabular-nums">
                      {rule.requires_confirmation === 1 ? tx('يتطلب تأكيد المدير', 'Requires confirmation') : tx('إجراء آمن مباشر', 'Safe action')}
                      {' · '}
                      {tx('عدد التفعيلات:', 'Triggers:')} {rule.trigger_count}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#D4A13A]/15">
                    <button
                      type="button"
                      onClick={() => void handleToggleRule(rule)}
                      className="sbr-ap-btn-dark min-h-[40px] px-4 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      {rule.enabled === 1 ? tx('إيقاف مؤقت', 'Pause') : tx('تفعيل', 'Enable')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteRuleTarget(rule)}
                      className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                      aria-label={tx('حذف القاعدة', 'Delete rule')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* ================= TAB 5: REPORTS ================= */}
        {overview && activeTab === 'reports' ? (
          <div className="space-y-5 sbr-ap-fade-in">
            <div className="sbr-ap-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#FAF2DE]">
                  {tx('التقارير الأمنية اليومية والأسبوعية', 'Daily & Weekly Security Reports')}
                </h2>
                <p className="text-xs text-[#C7B898] mt-0.5">
                  {tx('تُحسب جميع الأرقام مباشرة من سجلات SQLite الحقيقية للسيرفر.', 'All metrics are computed strictly from real SQLite records.')}
                </p>
                {overview.aiConfigured ? (
                  <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#EFE2C5] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAiReport}
                      onChange={(e) => setIncludeAiReport(e.target.checked)}
                      className="accent-[#D4A13A] w-4 h-4"
                    />
                    <span>{tx('تضمين ملخص تنفيذي بالذكاء الاصطناعي', 'Include AI narrative summary')}</span>
                  </label>
                ) : null}
              </div>

              <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                <button
                  type="button"
                  disabled={generatingReport !== null}
                  onClick={() => void handleGenerateReport('daily')}
                  className="sbr-ap-btn-gold min-h-[44px] px-4 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-2"
                >
                  {generatingReport === 'daily' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
                  <span>{tx('تقرير يومي (24س)', 'Daily Report')}</span>
                </button>
                <button
                  type="button"
                  disabled={generatingReport !== null}
                  onClick={() => void handleGenerateReport('weekly')}
                  className="sbr-ap-btn-dark min-h-[44px] px-4 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-2"
                >
                  {generatingReport === 'weekly' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileBarChart2 className="w-4 h-4" />}
                  <span>{tx('تقرير أسبوعي (7أيام)', 'Weekly Report')}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {overview.reports.length === 0 ? (
                <div className="sbr-ap-card rounded-2xl p-10 text-center text-xs text-[#C7B898] md:col-span-2">
                  {tx('لم يتم إنشاء تقارير بعد. اضغط على أحد الزرين بالأعلى لتوليد أول تقرير حقيقي.', 'No reports generated yet. Create your first real report above.')}
                </div>
              ) : (
                overview.reports.map((rep: AutopilotReportItem) => {
                  let sum: Record<string, unknown> = {};
                  try {
                    sum = JSON.parse(rep.summary_json) as Record<string, unknown>;
                  } catch {
                    sum = {};
                  }
                  return (
                    <div key={rep.id} className="sbr-ap-card rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#D4A13A]/15">
                        <span className="font-display text-sm font-extrabold text-[#FAF2DE]">
                          {rep.period === 'weekly' ? tx('تقرير أسبوعي', 'Weekly Report') : tx('تقرير يومي', 'Daily Report')}
                        </span>
                        <span className="text-[11px] text-[#C7B898]">{formatArabicDate(rep.created_at)}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
                        <div>
                          <div className="text-[#9A8B6D]">{tx('الأحداث', 'Events')}</div>
                          <div className="text-base font-extrabold text-[#FAF2DE]">{String(sum['totalEvents'] ?? 0)}</div>
                        </div>
                        <div>
                          <div className="text-[#9A8B6D]">{tx('حرجة', 'Critical')}</div>
                          <div className="text-base font-extrabold text-rose-400">{String(sum['criticalEvents'] ?? 0)}</div>
                        </div>
                        <div>
                          <div className="text-[#9A8B6D]">{tx('إجراءات منفذة', 'Executed')}</div>
                          <div className="text-base font-extrabold text-emerald-400">{String(sum['proposalsExecuted'] ?? 0)}</div>
                        </div>
                        <div>
                          <div className="text-[#9A8B6D]">Raid</div>
                          <div className="font-bold text-[#EFE2C5]">{String(sum['raidEvents'] ?? 0)}</div>
                        </div>
                        <div>
                          <div className="text-[#9A8B6D]">Spam</div>
                          <div className="font-bold text-[#EFE2C5]">{String(sum['spamEvents'] ?? 0)}</div>
                        </div>
                        <div>
                          <div className="text-[#9A8B6D]">Nuke</div>
                          <div className="font-bold text-[#EFE2C5]">{String(sum['nukeEvents'] ?? 0)}</div>
                        </div>
                      </div>
                      {rep.ai_summary_text ? (
                        <p className="text-xs text-[#EFE2C5] leading-relaxed pt-2 border-t border-[#D4A13A]/15">
                          {rep.ai_summary_text}
                        </p>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Confirmation Modal for Sensitive / Critical Actions */}
      {confirmProposal ? (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="sbr-ap-card w-full max-w-md rounded-2xl p-6 space-y-4 border-[#D4A13A]/60">
            <div className="flex items-center gap-2.5 text-base font-extrabold text-[#FAF2DE]">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
              <span>{tx('تأكيد تنفيذ إجراء حساس', 'Confirm Sensitive Action')}</span>
            </div>
            <p className="text-xs text-[#C7B898] leading-relaxed">
              {tx(
                `أنت على وشك تنفيذ "${confirmProposal.title}" (${confirmProposal.action_type}) على سيرفر "${guild.name}" عبر Discord API مباشرة.`,
                `You are about to execute "${confirmProposal.title}" (${confirmProposal.action_type}) on "${guild.name}" via Discord API.`,
              )}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmProposal(null)}
                className="sbr-ap-btn-dark min-h-[44px] px-4 rounded-xl text-xs font-bold cursor-pointer"
              >
                {tx('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={executingProposalId === confirmProposal.id}
                onClick={() => void executeProposal(confirmProposal, true)}
                className="sbr-ap-btn-gold min-h-[44px] px-5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-2"
              >
                {executingProposalId === confirmProposal.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>{tx('تأكيد والتنفيذ', 'Confirm & Execute')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirmation Modal for Deleting a Rule */}
      {deleteRuleTarget ? (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="sbr-ap-card w-full max-w-md rounded-2xl p-6 space-y-4 border-[#D4A13A]/60">
            <div className="flex items-center gap-2.5 text-base font-extrabold text-[#FAF2DE]">
              <Trash2 className="w-5 h-5 text-rose-400 shrink-0" />
              <span>{tx('تأكيد حذف القاعدة', 'Confirm Rule Deletion')}</span>
            </div>
            <p className="text-xs text-[#C7B898]">
              {tx(`هل تريد حذف قاعدة "${deleteRuleTarget.name}" نهائياً؟`, `Delete rule "${deleteRuleTarget.name}" permanently?`)}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteRuleTarget(null)}
                className="sbr-ap-btn-dark min-h-[44px] px-4 rounded-xl text-xs font-bold cursor-pointer"
              >
                {tx('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteRule()}
                className="min-h-[44px] px-5 rounded-xl text-xs font-extrabold bg-rose-700 hover:bg-rose-600 text-white cursor-pointer"
              >
                {tx('حذف نهائي', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
