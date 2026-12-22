import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Cpu,
  Hash,
  HelpCircle,
  Layers,
  ListFilter,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  Volume2,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import { GoldButton, LuxuryCard, StatusAlert } from '../components/UiPrimitives.tsx';
import type {
  ActionExecutionResult,
  AuthUser,
  DiscordChannelItem,
  DiscordRoleItem,
  ManageableGuild,
  ServerManagerPlanData,
} from '../types.ts';

export function AiServerManagerPage({
  guild,
  user,
}: {
  guild: ManageableGuild;
  user: AuthUser;
}) {
  const { t, tx, lang } = useI18n();

  // Natural language prompt input
  const [promptInput, setPromptInput] = useState('');
  const [planning, setPlanning] = useState(false);
  const [activePlan, setActivePlan] = useState<ServerManagerPlanData | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  // Execution state
  const [confirmed, setConfirmed] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [executionResults, setExecutionResults] = useState<{
    success: boolean;
    executedCount: number;
    failedCount: number;
    results: ActionExecutionResult[];
  } | null>(null);

  // Live Server Resources for Context Inspection
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [loadingResources, setLoadingResources] = useState(false);
  const [showChannelsList, setShowChannelsList] = useState(false);
  const [showRolesList, setShowRolesList] = useState(false);

  // Load guild channels and roles for inspection
  const loadGuildResources = async () => {
    setLoadingResources(true);
    try {
      const res = await apiFetch<{ channels: DiscordChannelItem[]; roles: DiscordRoleItem[] }>(
        `/api/guilds/${guild.id}/resources`,
      );
      setChannels(res.channels);
      setRoles(res.roles);
    } catch {
      // ignore
    } finally {
      setLoadingResources(false);
    }
  };

  useEffect(() => {
    void loadGuildResources();
  }, [guild.id]);

  // Submit prompt to Gemini AI Manager
  const handleGeneratePlan = async (instructionText?: string) => {
    const textToSubmit = instructionText || promptInput;
    if (!textToSubmit.trim()) return;

    setPlanning(true);
    setPlanError(null);
    setActivePlan(null);
    setExecutionResults(null);
    setConfirmed(false);

    try {
      const res = await apiFetch<{ plan: ServerManagerPlanData }>(`/api/guilds/${guild.id}/ai-manager/plan`, {
        method: 'POST',
        body: JSON.stringify({ prompt: textToSubmit.trim(), lang }),
      });
      setActivePlan(res.plan);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'تعذر تحليل الأمر وإنشاء الخطة بالذكاء الاصطناعي');
    } finally {
      setPlanning(false);
    }
  };

  // Execute the confirmed plan
  const handleExecutePlan = async () => {
    if (!activePlan) return;
    if (activePlan.requiresConfirmation && !confirmed) {
      setPlanError(tx('يرجى تأكيد الموافقة على العملية قبل التنفيذ نظراً لتأثيرها المباشر على السيرفر.', 'Please check the confirmation box before executing destructive or bulk operations.'));
      return;
    }

    setExecuting(true);
    setPlanError(null);

    try {
      const res = await apiFetch<{
        success: boolean;
        executedCount: number;
        failedCount: number;
        results: ActionExecutionResult[];
      }>(`/api/guilds/${guild.id}/ai-manager/execute`, {
        method: 'POST',
        body: JSON.stringify({ planId: activePlan.planId }),
      });
      setExecutionResults(res);
      await loadGuildResources();
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'فشل تنفيذ العمليات في Discord');
    } finally {
      setExecuting(false);
    }
  };

  // Quick prompt suggestions
  const QUICK_PROMPTS = [
    {
      labelAr: '👑 إنشاء رتبة VIP ذهبية',
      labelEn: '👑 Create golden VIP role',
      prompt: lang === 'en' ? 'Create a role named VIP with gold color, displayed separately.' : 'أنشئ رتبة باسم VIP بلون ذهبي وتمييزها في قائمة الأعضاء.',
    },
    {
      labelAr: '🔒 قفل القناة العامة',
      labelEn: '🔒 Lock general channel',
      prompt: lang === 'en' ? 'Lock the general channel to prevent regular members from sending messages.' : 'أقفل القناة العامة لمنع رسائل الأعضاء العاديين.',
    },
    {
      labelAr: '📢 فتح وإتاحة قناة الإعلانات',
      labelEn: '📢 Open announcements channel',
      prompt: lang === 'en' ? 'Open the announcements channel and ensure it is visible for everyone.' : 'افتح قناة الإعلانات واجعلها مرئية لجميع الأعضاء.',
    },
    {
      labelAr: '🎮 تصنيف ألعاب مع 4 قنوات',
      labelEn: '🎮 Gaming category with 4 channels',
      prompt: lang === 'en' ? 'Create a category named Gaming with 4 gaming channels: general-gaming, clips, looking-for-group, and voice lounge.' : 'أنشئ تصنيفاً باسم الألعاب وبداخله 4 قنوات: شات-الألعاب، لقطات، تجمعات، وديوانية صوتية.',
    },
    {
      labelAr: '⏱️ تفعيل الوضع البطيء (10 ثوانٍ)',
      labelEn: '⏱️ Set 10s slowmode',
      prompt: lang === 'en' ? 'Set slowmode to 10 seconds in the main chat channel.' : 'اضبط الوضع البطيء لقناة الشات العام على 10 ثوانٍ لمنع السبام.',
    },
    {
      labelAr: '👥 توزيع رتبة Member جماعياً',
      labelEn: '👥 Bulk assign Member role',
      prompt: lang === 'en' ? 'Assign the Member role to all eligible server members.' : 'قم بتوزيع رتبة Member على جميع أعضاء السيرفر المؤهلين.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#D4AF37]/50 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#9E7006] tracking-wider uppercase">
            <Wrench className="w-4 h-4 text-[#D4AF37]" />
            <span>AI SERVER MANAGER</span>
            <span className="text-[#382B10]/40">·</span>
            <span>{tx('الإدارة الشاملة بالسياق الطبيعي', 'Natural Language Discord Administration')}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#110D04] mt-1">
            {tx('مدير السيرفر بالذكاء الاصطناعي', 'AI Discord Server Manager')}
          </h1>
          <p className="mt-1 text-xs sm:text-sm font-medium text-[#382B10]">
            {tx(
              'أدِر سيرفرك بالكامل عبر الأوامر والتعليمات الطبيعية: إنشاء وحذف الرتب والقنوات، قفل وفتح الصلاحيات، التوزيع الجماعي للرتب، مع شرح وتأكيد مسبق لكل عملية.',
              'Manage your Discord server with natural language: create & delete roles and channels, lock/unlock permissions, bulk role assignments, with clear previews and confirmation safeguards.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <GoldButton
            variant="secondary"
            onClick={() => void loadGuildResources()}
            loading={loadingResources}
            className="text-xs px-3.5 py-2"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#B8860B]" />
            <span>{tx('تحديث موارد السيرفر', 'Sync Discord')}</span>
          </GoldButton>
        </div>
      </div>

      {planError ? <StatusAlert type="error" message={planError} /> : null}

      {/* Main Command Input Box */}
      <LuxuryCard className="border-[2px] border-[#D4AF37] p-5">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[#9E7006] mb-2">
          <Sparkles className="w-4 h-4 text-[#D4AF37]" />
          <span>{tx('اكتب ما ترغب بإنجازه في السيرفر (بالعربية أو الإنجليزية):', 'Describe the action you want to perform in plain English or Arabic:')}</span>
        </div>

        <div className="relative">
          <textarea
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            rows={3}
            placeholder={tx(
              'مثال: أنشئ رتبة VIP بلون ذهبي ووزعها على الأعضاء، أو اقفل القناة العامة، أو أنشئ 5 قنوات ألعاب تحت تصنيف الألعاب...',
              'E.g. Create a VIP role with gold color and assign it to members, or lock general channel, or create 5 channels under Gaming category...',
            )}
            className="w-full rounded-xl border border-[#D4AF37] bg-white p-3.5 text-xs sm:text-sm font-medium text-[#110D04] focus:outline-none focus:border-[#9E7006] resize-none"
          />
        </div>

        {/* Quick Suggestion Chips */}
        <div className="flex items-center gap-2 mt-3 overflow-x-auto pb-1">
          <span className="text-[11px] font-bold text-[#7A5D1E] whitespace-nowrap flex items-center gap-1">
            <Zap className="w-3 h-3 text-[#B8860B]" />
            <span>{tx('أوامر سريعة:', 'Quick prompts:')}</span>
          </span>
          {QUICK_PROMPTS.map((q, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setPromptInput(q.prompt);
                void handleGeneratePlan(q.prompt);
              }}
              className="px-2.5 py-1 rounded-lg border border-[#D4AF37]/50 bg-[#FCFBF8] hover:bg-[#E5D4A6]/30 text-[11px] font-bold text-[#382B10] whitespace-nowrap transition-colors cursor-pointer"
            >
              {lang === 'en' ? q.labelEn : q.labelAr}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 mt-4 pt-3 border-t border-[#D4AF37]/30">
          <div className="text-[11px] text-[#7A5D1E] flex items-center gap-1">
            <Shield className="w-3.5 h-3.5 text-[#B8860B]" />
            <span>{tx('العمليات تتطلب تأكيداً مسبقاً وتخضع لصلاحياتك الفعلية في السيرفر', 'All actions require confirmation and obey your real Discord admin hierarchy')}</span>
          </div>

          <GoldButton
            onClick={() => void handleGeneratePlan()}
            loading={planning}
            disabled={!promptInput.trim()}
            className="text-xs px-5 py-2.5"
          >
            <Sparkles className="w-4 h-4 text-white" />
            <span>{tx('تحليل وإنشاء الخطة بالذكاء', 'Generate AI Action Plan')}</span>
          </GoldButton>
        </div>
      </LuxuryCard>

      {/* Generated AI Action Plan Card */}
      {activePlan && !executionResults ? (
        <LuxuryCard className="border-[2px] border-[#D4AF37] bg-[#FCFBF8] space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-[#D4AF37]/40 pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#9E7006] uppercase">
                <Bot className="w-4 h-4 text-[#D4AF37]" />
                <span>{tx('خطة الإدارة المقترحة من SABROBOT AI', 'SABROBOT AI Action Proposal')}</span>
              </div>
              <h3 className="font-display text-lg font-extrabold text-[#110D04] mt-1">
                {lang === 'en' ? activePlan.summaryEn : activePlan.summaryAr}
              </h3>
              <p className="mt-1 text-xs text-[#382B10]">
                {lang === 'en' ? activePlan.explanationEn : activePlan.explanationAr}
              </p>
            </div>

            {/* Affected Counts Pill */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 rounded-lg border border-[#D4AF37] bg-white text-xs font-bold text-[#110D04]">
                {activePlan.affectedCount.channels} {tx('قنوات', 'channels')} · {activePlan.affectedCount.roles} {tx('رتب', 'roles')}
              </span>
            </div>
          </div>

          {/* Action Steps List */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-[#9E7006]">
              {tx('الخطوات التنفيذية بالتفصيل:', 'Planned Execution Steps:')}
            </div>

            <div className="space-y-2">
              {activePlan.actions.map((act, index) => (
                <div
                  key={index}
                  className="p-3 rounded-xl border border-[#D4AF37]/50 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#E5D4A6]/40 flex items-center justify-center font-mono font-extrabold text-[#9E7006] text-[11px] shrink-0 mt-0.5">
                      {index + 1}
                    </span>
                    <div>
                      <div className="font-bold text-[#110D04]">
                        {lang === 'en' ? act.titleEn : act.titleAr}
                      </div>
                      <div className="text-[11px] text-[#382B10] mt-0.5">
                        {lang === 'en' ? act.descriptionEn : act.descriptionAr}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#E5D4A6]/30 text-[#7A5D1E]">
                      {act.type}
                    </span>
                    {act.requiresConfirmation ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                        {tx('يتطلب تأكيداً', 'Needs Confirm')}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Explicit Confirmation Checkbox (if required) */}
          {activePlan.requiresConfirmation ? (
            <div className="p-3.5 rounded-xl border border-amber-500/50 bg-amber-50/70 text-xs space-y-2">
              <div className="flex items-center gap-2 font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                <span>{tx('تنبيه الأمان والتأكيد الصريح:', 'Safety Confirmation Required:')}</span>
              </div>
              <p className="text-[11px] text-amber-800">
                {tx(
                  'تحتوي هذه الخطة على إجراءات مؤثرة (مثل حذف رتبة/قناة أو تعديل جماعي). يرجى مراجعة الخطوات وتفعيل خيار الموافقة أدناه قبل التنفيذ.',
                  'This plan involves impactful operations (e.g. deletion or bulk changes). Please review and check confirmation below.',
                )}
              </p>
              <label className="flex items-center gap-2 pt-1 font-bold text-[#110D04] cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="rounded text-[#9E7006] focus:ring-[#D4AF37] cursor-pointer"
                />
                <span>{tx('أنا موافق ومتأكد من تنفيذ هذه العمليات في سيرفر Discord الآن.', 'I confirm and authorize executing these operations on Discord.')}</span>
              </label>
            </div>
          ) : null}

          {/* Execute Button */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#D4AF37]/30">
            <button
              type="button"
              onClick={() => setActivePlan(null)}
              className="text-xs font-bold text-[#7A5D1E] hover:text-[#110D04] cursor-pointer"
            >
              {tx('إلغاء الخطة', 'Discard Plan')}
            </button>

            <GoldButton
              onClick={() => void handleExecutePlan()}
              loading={executing}
              disabled={activePlan.requiresConfirmation && !confirmed}
              className="text-xs px-6 py-2.5"
            >
              <Play className="w-3.5 h-3.5 text-white" />
              <span>{tx('تأكيد وتنفيذ العمليات في Discord فوراً', 'Confirm & Execute on Discord')}</span>
            </GoldButton>
          </div>
        </LuxuryCard>
      ) : null}

      {/* Execution Results View */}
      {executionResults ? (
        <LuxuryCard className="border-[2px] border-[#D4AF37] space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-[#D4AF37]/40 pb-3">
            <div className="flex items-center gap-2.5">
              {executionResults.success ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              )}
              <div>
                <h3 className="font-display text-base font-extrabold text-[#110D04]">
                  {executionResults.success
                    ? tx('تم تنفيذ جميع العمليات بنجاح تام في Discord!', 'All operations executed successfully on Discord!')
                    : tx('تم التنفيذ مع وجود بعض الإخفاقات', 'Operations executed with partial failures')}
                </h3>
                <div className="text-xs text-[#7A5D1E]">
                  {executionResults.executedCount} {tx('عمليات ناجحة', 'successful')} · {executionResults.failedCount} {tx('إخفاقات', 'failed')}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setExecutionResults(null);
                setActivePlan(null);
                setPromptInput('');
              }}
              className="text-xs font-bold text-[#9E7006] hover:underline cursor-pointer"
            >
              {tx('إجراء أمر جديد', 'New Command')}
            </button>
          </div>

          <div className="space-y-2">
            {executionResults.results.map((res, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl border flex items-start justify-between gap-3 text-xs ${
                  res.success ? 'border-emerald-400/50 bg-emerald-50/50' : 'border-red-400/50 bg-red-50/50'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {res.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-bold text-[#110D04]">
                      {lang === 'en' ? res.actionTitleEn : res.actionTitleAr}
                    </div>
                    <div className="text-[11px] text-[#382B10] mt-0.5">
                      {res.success ? res.details : `الخطأ: ${res.error}`}
                    </div>
                  </div>
                </div>

                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                    res.success ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                  }`}
                >
                  {res.success ? 'CONFIRMED' : 'FAILED'}
                </span>
              </div>
            ))}
          </div>
        </LuxuryCard>
      ) : null}

      {/* Discord Server Resource Inspector (Channels & Roles Foldable Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Live Channels View */}
        <LuxuryCard>
          <div
            onClick={() => setShowChannelsList((v) => !v)}
            className="flex items-center justify-between cursor-pointer select-none border-b border-[#D4AF37]/30 pb-3"
          >
            <div className="flex items-center gap-2">
              <Hash className="w-4 h-4 text-[#B8860B]" />
              <h3 className="font-display text-sm font-extrabold text-[#110D04]">
                {tx('قنوات وتصنيفات السيرفر الحالية', 'Current Discord Channels')}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-[#9E7006]">
                {channels.length} {tx('قناة', 'channels')}
              </span>
              {showChannelsList ? <ChevronUp className="w-4 h-4 text-[#7A5D1E]" /> : <ChevronDown className="w-4 h-4 text-[#7A5D1E]" />}
            </div>
          </div>

          {showChannelsList ? (
            <div className="mt-3 max-h-60 overflow-y-auto space-y-1.5 text-xs">
              {channels.length === 0 ? (
                <div className="text-center py-4 text-[#7A5D1E]">
                  {tx('لم يتم العثور على قنوات أو البوت غير متصل.', 'No channels found or bot offline.')}
                </div>
              ) : (
                channels.map((ch) => (
                  <div key={ch.id} className="p-2 rounded-lg border border-[#D4AF37]/30 bg-[#FCFBF8] flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      {ch.type === 4 ? (
                        <Layers className="w-3.5 h-3.5 text-[#9E7006] shrink-0" />
                      ) : ch.type === 2 ? (
                        <Volume2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      ) : (
                        <Hash className="w-3.5 h-3.5 text-[#B8860B] shrink-0" />
                      )}
                      <span className="font-bold text-[#110D04] truncate">{ch.name}</span>
                    </div>
                    <span className="font-mono text-[10px] text-[#7A5D1E] shrink-0">
                      ID: {ch.id}
                    </span>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="mt-3 text-xs text-[#7A5D1E]">
              {tx('اضغط لعرض وتفقد قنوات السيرفر والتصنيفات الحالية.', 'Click to inspect server channels and categories.')}
            </div>
          )}
        </LuxuryCard>

        {/* Live Roles View */}
        <LuxuryCard>
          <div
            onClick={() => setShowRolesList((v) => !v)}
            className="flex items-center justify-between cursor-pointer select-none border-b border-[#D4AF37]/30 pb-3"
          >
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#B8860B]" />
              <h3 className="font-display text-sm font-extrabold text-[#110D04]">
                {tx('رتب وصلاحيات السيرفر الحالية', 'Current Server Roles')}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-[#9E7006]">
                {roles.length} {tx('رتبة', 'roles')}
              </span>
              {showRolesList ? <ChevronUp className="w-4 h-4 text-[#7A5D1E]" /> : <ChevronDown className="w-4 h-4 text-[#7A5D1E]" />}
            </div>
          </div>

          {showRolesList ? (
            <div className="mt-3 max-h-60 overflow-y-auto space-y-1.5 text-xs">
              {roles.length === 0 ? (
                <div className="text-center py-4 text-[#7A5D1E]">
                  {tx('لم يتم العثور على رتب أو البوت غير متصل.', 'No roles found or bot offline.')}
                </div>
              ) : (
                roles.map((r) => (
                  <div key={r.id} className="p-2 rounded-lg border border-[#D4AF37]/30 bg-[#FCFBF8] flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : '#C9A227' }}
                      />
                      <span className="font-bold text-[#110D04] truncate">{r.name}</span>
                      {r.hoist ? (
                        <span className="text-[10px] px-1 rounded bg-[#E5D4A6]/30 text-[#7A5D1E]">
                          {tx('مميّز', 'hoist')}
                        </span>
                      ) : null}
                    </div>
                    <span className="font-mono text-[10px] text-[#7A5D1E] shrink-0">
                      pos: {r.position}
                    </span>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="mt-3 text-xs text-[#7A5D1E]">
              {tx('اضغط لعرض ترتيب الرتب والألوان الحالية في السيرفر.', 'Click to inspect server roles and hierarchy.')}
            </div>
          )}
        </LuxuryCard>
      </div>
    </div>
  );
}
