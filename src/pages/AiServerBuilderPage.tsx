import { useState } from 'react';
import {
  BookOpen,
  Check,
  Download,
  Eye,
  Gamepad2,
  Globe,
  Hash,
  Lock,
  Plus,
  Rocket,
  Shield,
  Sparkles,
  Store,
  Trash2,
  Users,
  Video,
  Volume2,
  Wand2,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  GoldButton,
  LuxuryCard,
  LuxuryToggle,
  SectionHeader,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type { ManageableGuild, ServerBlueprint, SystemStatus } from '../types.ts';

const TEMPLATES = [
  {
    id: 'سيرفر ألعاب وبطولات (Gaming)',
    label: 'سيرفر ألعاب',
    labelZh: '游戏与电竞服务器',
    subtitle: 'بطولات، رومات صوتية، فرق، تذاكر',
    subtitleZh: '锦标赛、语音频道、战队、工单',
    icon: Gamepad2,
    samplePrompt: 'سيرفر ألعاب تنافسي لبطولات فالورانت وفيفا مع رومات سكواد صوتية ونظام تذاكر وتقديم للكلان.',
    samplePromptZh: '用于无畏契约和 FIFA 赛事的竞技游戏服务器，包含小队语音频道、工单系统和战队申请。',
  },
  {
    id: 'سيرفر متجر إلكتروني (Store)',
    label: 'سيرفر متجر',
    labelZh: '在线商店服务器',
    subtitle: 'عروض، طلبات، تقييمات، دعم',
    subtitleZh: '优惠活动、订单、评价、客服',
    icon: Store,
    samplePrompt: 'متجر رقمي لبيع الاشتراكات والتصاميم مع قنوات تقييمات وعروض ورتب عملاء وتذاكر شراء.',
    samplePromptZh: '销售订阅与设计服务的数字商店，含客户评价频道、优惠区、VIP 身份组和购买工单。',
  },
  {
    id: 'سيرفر مجتمع عام (Community)',
    label: 'سيرفر مجتمع',
    labelZh: '综合社区服务器',
    subtitle: 'دردشة، فعاليات، اقتراحات، مستويات',
    subtitleZh: '聊天、活动、建议、等级系统',
    icon: Globe,
    samplePrompt: 'مجتمع ثقافي وتقني متفاعل يحتوي قنوات نقاش، مسابقات، اقتراحات، وصوتيات عامة.',
    samplePromptZh: '活跃的文化与科技社区，包含讨论频道、竞赛活动、建议区和公共语音频道。',
  },
  {
    id: 'سيرفر شركة وفريق عمل (Business)',
    label: 'سيرفر شركة',
    labelZh: '企业与团队协作',
    subtitle: 'أقسام العمل، اجتماعات، مهام، إدارة',
    subtitleZh: '工作部门、会议室、任务、管理',
    icon: Users,
    samplePrompt: 'سيرفر شركة برمجة وتسويق رقمي بأقسام المبرمجين والمصممين والاجتماعات وسجلات الإدارة.',
    samplePromptZh: '软件研发与数字营销公司服务器，包含开发部、设计部、会议室和管理日志。',
  },
  {
    id: 'سيرفر يوتيوبر وستريمر (Creator)',
    label: 'صانع محتوى',
    labelZh: '主播与创作者社区',
    subtitle: 'إشعارات بث، ميمز، شات متابعين، VIP',
    subtitleZh: '开播通知、趣图、粉丝聊天、VIP',
    icon: Video,
    samplePrompt: 'سيرفر يوتيوبر وستريمر لمتابعي البث المباشر مع إشعارات الفيديو، شات الميمز، ورتب المشتركين المميزين.',
    samplePromptZh: '面向直播观众的创作者与主播服务器，含视频开播通知、梗图频道及 VIP 订阅身份组。',
  },
  {
    id: 'سيرفر دراسة وأكاديمية (Education)',
    label: 'أكاديمية ودراسة',
    labelZh: '学习与学院社区',
    subtitle: 'شروحات، أسئلة، مجموعات مذاكرة، مكتبة',
    subtitleZh: '教程、答疑、自习小组、资料库',
    icon: BookOpen,
    samplePrompt: 'أكاديمية تعليمية للبرمجة واللغات تحتوي قاعات محاضرات صوتية، قنوات أسئلة، ومكتبة ملفات.',
    samplePromptZh: '编程与语言学习学院，包含语音讲堂、问答频道和学习资料库。',
  },
] as const;

export function AiServerBuilderPage({
  guild,
  systemStatus,
}: {
  guild: ManageableGuild;
  systemStatus: SystemStatus | null;
}) {
  const { tx, lang } = useI18n();
  const [templateType, setTemplateType] = useState<string>(TEMPLATES[0].id);
  const [description, setDescription] = useState('');
  const [serverLanguage, setServerLanguage] = useState<'ar' | 'en' | 'bilingual'>('ar');
  const [scale, setScale] = useState<'compact' | 'standard' | 'mega'>('standard');
  const [includeEmojis, setIncludeEmojis] = useState(true);
  const [includeVoiceRooms, setIncludeVoiceRooms] = useState(true);

  const [blueprint, setBlueprint] = useState<ServerBlueprint | null>(null);
  const [refineInstruction, setRefineInstruction] = useState('');
  const [showDiscordPreview, setShowDiscordPreview] = useState(true);

  const [applyConfigs, setApplyConfigs] = useState(true);
  const [publishRules, setPublishRules] = useState(true);
  const [skipExisting, setSkipExisting] = useState(true);
  const [autoBackupBeforeBuild, setAutoBackupBeforeBuild] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [refining, setRefining] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [execErrors, setExecErrors] = useState<string[]>([]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setFeedback({ type: 'error', message: tx('يرجى كتابة وصف السيرفر الذي تريد بناءه.', '请填写您想要构建的服务器描述。') });
      return;
    }
    setGenerating(true);
    setFeedback(null);
    setExecErrors([]);
    try {
      const res = await apiFetch<{ blueprint: ServerBlueprint }>(`/api/guilds/${guild.id}/ai/blueprint`, {
        method: 'POST',
        body: JSON.stringify({
          description: description.trim(),
          templateType,
          options: {
            serverLanguage,
            includeEmojis,
            scale,
            includeVoiceRooms,
          },
        }),
      });
      setBlueprint(res.blueprint);
      setFeedback({
        type: 'info',
        message: tx(
          'تم توليد مخطط السيرفر بنجاح. يمكنك تعديله يدوياً أو بالذكاء الاصطناعي أدناه قبل تنفيذه في Discord.',
          '服务器蓝图已成功生成。在 Discord 执行前，您可以在下方手动编辑或使用 AI 进行调整。',
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر توليد المخطط عبر الذكاء الاصطناعي.', '无法通过 AI 生成蓝图。'),
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleRefine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blueprint || !refineInstruction.trim()) return;
    setRefining(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ blueprint: ServerBlueprint }>(
        `/api/guilds/${guild.id}/ai/refine-blueprint`,
        {
          method: 'POST',
          body: JSON.stringify({
            blueprint,
            instruction: refineInstruction.trim(),
          }),
        },
      );
      setBlueprint(res.blueprint);
      setRefineInstruction('');
      setFeedback({
        type: 'success',
        message: tx('تم تحديث المخطط حسب طلبك بنجاح! راجع التعديلات أدناه.', '蓝图已按您的要求更新！请在下方查看修改内容。'),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تعديل المخطط بالذكاء الاصطناعي.', '无法通过 AI 修改蓝图。'),
      });
    } finally {
      setRefining(false);
    }
  };

  const handleExecute = async () => {
    if (!blueprint) return;
    setExecuting(true);
    setFeedback(null);
    setExecErrors([]);
    try {
      const res = await apiFetch<{
        ok: boolean;
        createdRolesCount: number;
        createdChannelsCount: number;
        skippedCount?: number;
        backupId?: number | null;
        errors: string[];
      }>(`/api/guilds/${guild.id}/ai/execute-blueprint`, {
        method: 'POST',
        body: JSON.stringify({
          blueprint,
          applyConfigs,
          publishRules,
          skipExisting,
          autoBackupBeforeBuild,
        }),
      });
      setExecErrors(res.errors || []);
      const skippedText = res.skippedCount
        ? tx(` وتخطي ${res.skippedCount} عنصر موجود مسبقاً`, `，并跳过了 ${res.skippedCount} 个已存在项目`)
        : '';
      const backupText = res.backupId ? tx(' (مع حفظ نسخة احتياطية قبل البدء)', '（已提前保存备份）') : '';
      setFeedback({
        type: 'success',
        message:
          lang === 'zh'
            ? `已成功在 Discord 中构建服务器！创建了 ${res.createdRolesCount} 个身份组和 ${res.createdChannelsCount} 个频道${skippedText}${backupText}。`
            : `تم بناء السيرفر في Discord بنجاح! أُنشئت ${res.createdRolesCount} رتبة و ${res.createdChannelsCount} قناة${skippedText}${backupText}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل تنفيذ المخطط على السيرفر.', '在服务器上执行蓝图失败。'),
      });
    } finally {
      setExecuting(false);
    }
  };

  const handleExportJson = () => {
    if (!blueprint) return;
    const blob = new Blob([JSON.stringify(blueprint, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sabrobot-blueprint-${guild.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const removeRole = (idx: number) => {
    if (!blueprint) return;
    setBlueprint({ ...blueprint, roles: blueprint.roles.filter((_, i) => i !== idx) });
  };

  const addCustomRole = () => {
    if (!blueprint) return;
    setBlueprint({
      ...blueprint,
      roles: [
        ...blueprint.roles,
        { name: tx('رتبة جديدة', '新身份组'), colorHex: '#D4AF37', hoist: true, mentionable: false },
      ],
    });
  };

  const addCustomCategory = () => {
    if (!blueprint) return;
    setBlueprint({
      ...blueprint,
      categories: [
        ...blueprint.categories,
        {
          name: tx('📂・قسم جديد', '📂・新分类'),
          isPrivateStaff: false,
          channels: [{ name: tx('قناة-جديدة', '新频道'), type: 'text', topic: tx('قناة مضافة يدوياً', '手动添加的频道') }],
        },
      ],
    });
  };

  const removeCategory = (catIdx: number) => {
    if (!blueprint) return;
    setBlueprint({
      ...blueprint,
      categories: blueprint.categories.filter((_, i) => i !== catIdx),
    });
  };

  const removeChannel = (catIdx: number, chIdx: number) => {
    if (!blueprint) return;
    const nextCats = blueprint.categories.map((cat, i) =>
      i === catIdx ? { ...cat, channels: cat.channels.filter((_, j) => j !== chIdx) } : cat,
    );
    setBlueprint({ ...blueprint, categories: nextCats });
  };

  const addChannelToCategory = (catIdx: number) => {
    if (!blueprint) return;
    const nextCats = blueprint.categories.map((cat, i) =>
      i === catIdx
        ? {
            ...cat,
            channels: [
              ...cat.channels,
              { name: tx('قناة-جديدة', '新频道'), type: 'text' as const, topic: tx('قناة مضافة قبل التنفيذ', '执行前添加的频道') },
            ],
          }
        : cat,
    );
    setBlueprint({ ...blueprint, categories: nextCats });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('إنشاء السيرفر بالذكاء الاصطناعي', 'AI 智能搭建服务器')}
        description={tx(
          'صمّم سيرفر Discord متكاملاً بالقنوات والتصنيفات والرتب والصلاحيات والقوانين والترحيب والتذاكر مع معاينة حيّة وتعديل ذكي قبل التنفيذ.',
          '使用 AI 设计完整的 Discord 服务器结构（频道、分类、身份组、权限、规则、欢迎语及工单），支持实时预览与智能微调。',
        )}
      />

      {systemStatus && systemStatus.aiConfigured === false ? (
        <StatusAlert
          type="error"
          message={tx(
            'مفتاح GEMINI_API_KEY غير مضبوط حالياً في أسرار المشروع (Secrets). أضف GEMINI_API_KEY لتفعيل التوليد الذكي.',
            '项目环境变量中尚未配置 GEMINI_API_KEY，请添加以启用 AI 生成功能。',
          )}
        />
      ) : null}

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {execErrors.length > 0 ? (
        <LuxuryCard className="border-[#E5B4BC] bg-[#FFF9FA]">
          <div className="text-sm font-bold text-[#881337] mb-2">
            {tx('ملاحظات أثناء التنفيذ في Discord:', 'Discord 执行期间的提示：')}
          </div>
          <ul className="list-disc list-inside text-xs text-[#881337] space-y-1">
            {execErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </LuxuryCard>
      ) : null}

      {/* Step 1: Template, Options & Description */}
      <LuxuryCard className="space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-[#110D04]">
            {tx('1. اختر القالب وإعدادات البناء', '1. 选择模板与构建设置')}
          </h2>
          <p className="text-xs text-[#382B10] mt-1">
            {tx(
              'اختر قالباً جاهزاً أو صف فكرتك بحرية ليقوم الذكاء الاصطناعي ببناء الهيكل المناسب.',
              '选择预设模板或自由描述您的需求，AI 将自动构建合适的服务器架构。',
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {TEMPLATES.map((tpl) => {
            const Icon = tpl.icon;
            const active = templateType === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setTemplateType(tpl.id);
                  if (!description.trim()) setDescription(lang === 'zh' ? tpl.samplePromptZh : tpl.samplePrompt);
                }}
                className={`p-4 rounded-xl border text-start transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F8F1DD] border-[#D4AF37]'
                    : 'bg-[#FFFFFF] border-[#E5D9BA] hover:bg-[#FFFDF7]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon className={`w-5 h-5 ${active ? 'text-[#9E7006]' : 'text-[#7A5D1E]'}`} />
                  {active ? <Check className="w-4 h-4 text-[#9E7006]" /> : null}
                </div>
                <div className="mt-2 font-display text-sm font-bold text-[#110D04]">
                  {lang === 'zh' ? tpl.labelZh : tpl.label}
                </div>
                <div className="mt-0.5 text-xs text-[#382B10]">{lang === 'zh' ? tpl.subtitleZh : tpl.subtitle}</div>
              </button>
            );
          })}
        </div>

        {/* Customization Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <label className="block">
            <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
              {tx('لغة القنوات والرتب', '频道与身份组语言')}
            </span>
            <select
              value={serverLanguage}
              onChange={(e) => setServerLanguage(e.target.value as 'ar' | 'en' | 'bilingual')}
              className="w-full min-h-[42px] rounded-xl border border-[#D4AF37] bg-white px-3 text-xs font-bold text-[#110D04]"
            >
              <option value="ar">{tx('العربية بالكامل', '全阿拉伯语')}</option>
              <option value="en">English Only</option>
              <option value="bilingual">{tx('ثنائي اللغة (عربي + إنجليزي)', '双语 (阿拉伯语 + 英语)')}</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('حجم السيرفر', '服务器规模')}</span>
            <select
              value={scale}
              onChange={(e) => setScale(e.target.value as 'compact' | 'standard' | 'mega')}
              className="w-full min-h-[42px] rounded-xl border border-[#D4AF37] bg-white px-3 text-xs font-bold text-[#110D04]"
            >
              <option value="compact">{tx('خفيف وسريع (أساسي)', '轻量基础版')}</option>
              <option value="standard">{tx('قياسي متوازن', '标准均衡版')}</option>
              <option value="mega">{tx('ضخم ومتكامل', '大型完整版')}</option>
            </select>
          </label>

          <LuxuryToggle
            checked={includeEmojis}
            onChange={setIncludeEmojis}
            label={tx('إيموجي القنوات', '频道表情符号')}
            hint={tx('إضافة رمز معبّر قبل أسماء القنوات.', '在频道名称前添加表情图标。')}
          />

          <LuxuryToggle
            checked={includeVoiceRooms}
            onChange={setIncludeVoiceRooms}
            label={tx('رومات صوتية', '语音频道')}
            hint={tx('إنشاء غرف صوتية مناسبة للنشاط.', '根据社区主题创建合适的语音频道。')}
          />
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <label className="block">
            <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
              {tx('وصف السيرفر المطلوب بالتفصيل', '详细描述所需的服务器')}
            </span>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tx(
                'مثال: أريد سيرفر متجر رقمي يضم قسم عروض، قسم طلبات وتذاكر، قسم تقييمات العملاء، رومات دعم، ورتب للإدارة والعملاء المميزين...',
                '示例：我需要一个数字商店服务器，包含优惠区、订单工单区、客户评价区、客服语音室以及管理员和 VIP 身份组...',
              )}
              className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <GoldButton type="submit" loading={generating}>
              <Sparkles className="w-4 h-4" />
              <span>{tx('توليد ومعاينة المخطط', '生成并预览蓝图')}</span>
            </GoldButton>
            <GoldButton
              variant="secondary"
              onClick={() => {
                const tpl = TEMPLATES.find((x) => x.id === templateType);
                if (tpl) setDescription(lang === 'zh' ? tpl.samplePromptZh : tpl.samplePrompt);
              }}
            >
              {tx('استخدام وصف القالب', '使用模板示例描述')}
            </GoldButton>
          </div>
        </form>
      </LuxuryCard>

      {/* Step 2: Blueprint Preview, AI Refine & Execution */}
      {blueprint ? (
        <div className="space-y-6">
          <LuxuryCard className="space-y-5 border-[#DFC785] bg-[#FFFEFA]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#110D04]">
                  {tx('2. معاينة المخطط قبل التنفيذ', '2. 执行前蓝图预览')}
                </h2>
                <p className="text-sm text-[#382B10] mt-1">{blueprint.serverSummary}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <GoldButton
                  variant="secondary"
                  onClick={() => setShowDiscordPreview((v) => !v)}
                >
                  <Eye className="w-4 h-4" />
                  <span>
                    {showDiscordPreview
                      ? tx('إخفاء محاكي Discord', '隐藏 Discord 模拟器')
                      : tx('عرض محاكي Discord', '显示 Discord 模拟器')}
                  </span>
                </GoldButton>
                <GoldButton variant="secondary" onClick={handleExportJson}>
                  <Download className="w-4 h-4" />
                  <span>{tx('تصدير JSON', '导出 JSON')}</span>
                </GoldButton>
                <GoldButton onClick={() => void handleExecute()} loading={executing}>
                  <Rocket className="w-4 h-4" />
                  <span>{tx('تنفيذ وبناء السيرفر في Discord', '在 Discord 中执行并搭建')}</span>
                </GoldButton>
              </div>
            </div>

            {/* Iterative AI Refinement Bar */}
            <form
              onSubmit={handleRefine}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-3 border-t border-[#EED891]"
            >
              <input
                type="text"
                value={refineInstruction}
                onChange={(e) => setRefineInstruction(e.target.value)}
                placeholder={tx(
                  'اطلب تعديلاً بالذكاء على المخطط الحالي (مثال: أضف قسم بطولات ورتبة VIP و3 رومات صوتية)...',
                  '向 AI 发送修改指令（例如：添加赛事分类、VIP 身份组和 3 个语音频道）...',
                )}
                className="flex-1 min-h-[42px] rounded-xl border border-[#D4AF37] bg-white px-3.5 text-xs sm:text-sm text-[#110D04] focus:border-[#B8860B] focus:outline-none"
              />
              <GoldButton type="submit" variant="secondary" loading={refining}>
                <Wand2 className="w-4 h-4 text-[#9E7006]" />
                <span>{tx('تعديل المخطط بالذكاء', 'AI 智能调整蓝图')}</span>
              </GoldButton>
            </form>

            {/* Execution Options */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#EED891]">
              <LuxuryToggle
                checked={skipExisting}
                onChange={setSkipExisting}
                label={tx('تخطي القنوات والرتب الموجودة (منع التكرار)', '跳过已存在的频道和身份组（防止重复）')}
                hint={tx('يحفظ سيرفرك من إنشاء قنوات أو رتب مكررة إذا كانت موجودة مسبقاً.', '避免在服务器中重复创建已有的频道或身份组。')}
              />
              <LuxuryToggle
                checked={autoBackupBeforeBuild}
                onChange={setAutoBackupBeforeBuild}
                label={tx('أخذ نسخة احتياطية قبل البناء', '构建前自动备份')}
                hint={tx('يحفظ لقطة احتياطية فورية في مركز النسخ الاحتياطي قبل التعديل.', '在修改前立即在备份中心保存当前服务器快照。')}
              />
              <LuxuryToggle
                checked={publishRules}
                onChange={setPublishRules}
                label={tx('نشر رسالة القوانين تلقائياً', '自动发布规则消息')}
                hint={tx('ينشر البوت Embed القوانين في قناة القوانين فور إنشائها.', '在创建规则频道后立即发布规则 Embed 消息。')}
              />
              <LuxuryToggle
                checked={applyConfigs}
                onChange={setApplyConfigs}
                label={tx('ربط الترحيب والتذاكر والسجلات تلقائياً', '自动关联欢迎、工单与日志频道')}
                hint={tx('يحفظ قنوات الترحيب والتذاكر والسجلات في إعدادات SABROBOT مباشرة.', '自动将新建的欢迎、工单和日志频道保存至 SABROBOT 设置。')}
              />
            </div>
          </LuxuryCard>

          {/* Live Discord Sidebar Preview */}
          {showDiscordPreview ? (
            <LuxuryCard className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EED891]">
                <h3 className="font-display text-base font-bold text-[#110D04]">
                  {tx('معاينة شكل السيرفر داخل Discord', 'Discord 服务器结构预览')}
                </h3>
                <span className="text-xs font-semibold text-[#9E7006]">
                  {blueprint.categories.length} {tx('أقسام', '个分类')} ·{' '}
                  {blueprint.categories.reduce((acc, c) => acc + c.channels.length, 0)} {tx('قناة', '个频道')} ·{' '}
                  {blueprint.roles.length} {tx('رتبة', '个身份组')}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Simulated Discord Channel Tree */}
                <div className="lg:col-span-7 rounded-2xl bg-[#1E1F22] text-[#DBDEE1] p-4 space-y-3 border border-[#D4AF37]/60">
                  <div className="text-xs font-bold text-white pb-2 border-b border-white/10 flex items-center justify-between">
                    <span>{guild.name}</span>
                    <span className="text-[11px] text-[#D4AF37]">{tx('معاينة حية', '实时预览')}</span>
                  </div>
                  <div className="space-y-3 max-h-80 overflow-y-auto pe-1">
                    {blueprint.categories.map((cat, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#949BA4] flex items-center gap-1.5">
                          {cat.isPrivateStaff ? <Lock className="w-3 h-3 text-[#D4AF37]" /> : null}
                          <span>{cat.name}</span>
                        </div>
                        <div className="space-y-0.5 ps-2">
                          {cat.channels.map((ch, j) => (
                            <div
                              key={j}
                              className="flex items-center gap-2 px-2 py-1 rounded-md text-xs text-[#B5BAC1] hover:bg-white/5"
                            >
                              {ch.type === 'voice' ? (
                                <Volume2 className="w-3.5 h-3.5 text-[#80848E] shrink-0" />
                              ) : (
                                <Hash className="w-3.5 h-3.5 text-[#80848E] shrink-0" />
                              )}
                              <span className="truncate">{ch.name}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Simulated Roles List */}
                <div className="lg:col-span-5 rounded-2xl bg-[#2B2D31] text-white p-4 space-y-3 border border-[#D4AF37]/60">
                  <div className="text-xs font-bold text-white pb-2 border-b border-white/10">
                    {tx('تسلسل الرتب وألوانها', '身份组层级与颜色')}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {blueprint.roles.map((r, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1E1F22] text-xs font-bold border border-white/10"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: r.colorHex || '#D4AF37' }}
                        />
                        <span>{r.name}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </LuxuryCard>
          ) : null}

          {/* Roles Editor */}
          <LuxuryCard className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-bold text-[#110D04]">
                {tx('تعديل الرتب المقترحة', '编辑建议的身份组')} ({blueprint.roles.length})
              </h3>
              <GoldButton variant="secondary" onClick={addCustomRole}>
                <Plus className="w-4 h-4 text-[#9E7006]" />
                <span>{tx('إضافة رتبة', '添加身份组')}</span>
              </GoldButton>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {blueprint.roles.map((role, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <input
                      type="color"
                      value={role.colorHex || '#D4AF37'}
                      onChange={(e) => {
                        const next = [...blueprint.roles];
                        next[idx] = { ...role, colorHex: e.target.value };
                        setBlueprint({ ...blueprint, roles: next });
                      }}
                      className="w-7 h-7 rounded border border-[#D4AF37] bg-white p-0.5 shrink-0 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={role.name}
                      onChange={(e) => {
                        const next = [...blueprint.roles];
                        next[idx] = { ...role, name: e.target.value };
                        setBlueprint({ ...blueprint, roles: next });
                      }}
                      className="min-w-0 flex-1 bg-transparent text-sm font-bold text-[#110D04] focus:outline-none border-b border-transparent focus:border-[#D4AF37]"
                    />
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title={
                        role.isAdmin
                          ? tx('رتبة إدارة عليا', '高级管理身份组')
                          : role.isStaff
                            ? tx('رتبة طاقم', '团队成员身份组')
                            : tx('رتبة عادية', '普通身份组')
                      }
                      onClick={() => {
                        const next = [...blueprint.roles];
                        if (role.isAdmin) {
                          next[idx] = { ...role, isAdmin: false, isStaff: true };
                        } else if (role.isStaff) {
                          next[idx] = { ...role, isAdmin: false, isStaff: false };
                        } else {
                          next[idx] = { ...role, isAdmin: true, isStaff: true };
                        }
                        setBlueprint({ ...blueprint, roles: next });
                      }}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        role.isAdmin || role.isStaff ? 'text-[#9E7006] bg-[#FAF4E1]' : 'text-[#7A5D1E]'
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRole(idx)}
                      aria-label={tx('حذف الرتبة', '删除身份组')}
                      className="p-1.5 text-[#7A5D1E] hover:text-[#9F1239] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </LuxuryCard>

          {/* Categories & Channels Editor */}
          <LuxuryCard className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-bold text-[#110D04]">
                {tx('تعديل التصنيفات والقنوات', '编辑分类与频道')} ({blueprint.categories.length})
              </h3>
              <GoldButton variant="secondary" onClick={addCustomCategory}>
                <Plus className="w-4 h-4 text-[#9E7006]" />
                <span>{tx('إضافة تصنيف', '添加分类')}</span>
              </GoldButton>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {blueprint.categories.map((cat, catIdx) => (
                <div
                  key={catIdx}
                  className="p-4 rounded-2xl border border-[#D4AF37] bg-[#FFFFFF] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EED891]">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <input
                        type="text"
                        value={cat.name}
                        onChange={(e) => {
                          const nextCats = blueprint.categories.map((c, i) =>
                            i === catIdx ? { ...c, name: e.target.value } : c,
                          );
                          setBlueprint({ ...blueprint, categories: nextCats });
                        }}
                        className="font-display text-sm font-bold text-[#110D04] bg-transparent focus:outline-none border-b border-transparent focus:border-[#D4AF37] flex-1 min-w-0"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const nextCats = blueprint.categories.map((c, i) =>
                            i === catIdx ? { ...c, isPrivateStaff: !c.isPrivateStaff } : c,
                          );
                          setBlueprint({ ...blueprint, categories: nextCats });
                        }}
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border shrink-0 cursor-pointer ${
                          cat.isPrivateStaff
                            ? 'bg-[#FAF4E1] border-[#D4AF37] text-[#9E7006]'
                            : 'bg-white border-[#E5D9BA] text-[#7A5D1E]'
                        }`}
                      >
                        {cat.isPrivateStaff ? tx('خاص بالإدارة', '仅限管理') : tx('عام', '公开')}
                      </button>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => addChannelToCategory(catIdx)}
                        className="text-xs font-semibold text-[#9E7006] hover:underline px-2 py-1 cursor-pointer"
                      >
                        {tx('+ قناة', '+ 频道')}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCategory(catIdx)}
                        className="p-1.5 text-[#7A5D1E] hover:text-[#9F1239] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {cat.channels.map((ch, chIdx) => (
                      <div
                        key={chIdx}
                        className="p-2.5 rounded-xl bg-[#FFFFFF] border border-[#EED891] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <button
                            type="button"
                            title={tx('تبديل نوع القناة (نصية / صوتية)', '切换频道类型（文字/语音）')}
                            onClick={() => {
                              const nextCats = blueprint.categories.map((c, i) =>
                                i === catIdx
                                  ? {
                                      ...c,
                                      channels: c.channels.map((x, j) =>
                                        j === chIdx
                                          ? {
                                              ...x,
                                              type: (x.type === 'voice' ? 'text' : 'voice') as 'text' | 'voice',
                                            }
                                          : x,
                                      ),
                                    }
                                  : c,
                              );
                              setBlueprint({ ...blueprint, categories: nextCats });
                            }}
                            className="p-1 rounded-lg hover:bg-[#FAF4E1] text-[#9E7006] shrink-0 cursor-pointer"
                          >
                            {ch.type === 'voice' ? (
                              <Volume2 className="w-4 h-4" />
                            ) : (
                              <Hash className="w-4 h-4" />
                            )}
                          </button>
                          <input
                            type="text"
                            value={ch.name}
                            onChange={(e) => {
                              const nextCats = blueprint.categories.map((c, i) =>
                                i === catIdx
                                  ? {
                                      ...c,
                                      channels: c.channels.map((x, j) =>
                                        j === chIdx ? { ...x, name: e.target.value } : x,
                                      ),
                                    }
                                  : c,
                              );
                              setBlueprint({ ...blueprint, categories: nextCats });
                            }}
                            className="text-sm font-semibold text-[#110D04] bg-transparent focus:outline-none min-w-0 flex-1"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeChannel(catIdx, chIdx)}
                          className="p-1 text-[#7A5D1E] hover:text-[#9F1239] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </LuxuryCard>

          {/* Rules, Welcome, Tickets Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <LuxuryCard className="space-y-2">
              <div className="font-display text-sm font-bold text-[#110D04]">{tx('القوانين المقترحة', '建议的服务器规则')}</div>
              <textarea
                rows={6}
                value={blueprint.rulesText}
                onChange={(e) => setBlueprint({ ...blueprint, rulesText: e.target.value })}
                className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-xs text-[#110D04] focus:border-[#B8860B] focus:outline-none"
              />
            </LuxuryCard>
            <LuxuryCard className="space-y-2">
              <div className="font-display text-sm font-bold text-[#110D04]">{tx('رسالة الترحيب', '欢迎消息')}</div>
              <textarea
                rows={6}
                value={blueprint.welcomeMessage}
                onChange={(e) => setBlueprint({ ...blueprint, welcomeMessage: e.target.value })}
                className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-xs text-[#110D04] focus:border-[#B8860B] focus:outline-none"
              />
            </LuxuryCard>
            <LuxuryCard className="space-y-2">
              <div className="font-display text-sm font-bold text-[#110D04]">{tx('لوحة التذاكر', '工单面板')}</div>
              <input
                type="text"
                value={blueprint.ticketTitle}
                onChange={(e) => setBlueprint({ ...blueprint, ticketTitle: e.target.value })}
                className="w-full min-h-[40px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3 text-xs font-bold text-[#110D04] focus:border-[#B8860B] focus:outline-none"
              />
              <textarea
                rows={4}
                value={blueprint.ticketDescription}
                onChange={(e) => setBlueprint({ ...blueprint, ticketDescription: e.target.value })}
                className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-xs text-[#110D04] focus:border-[#B8860B] focus:outline-none"
              />
            </LuxuryCard>
          </div>
        </div>
      ) : null}
    </div>
  );
}
