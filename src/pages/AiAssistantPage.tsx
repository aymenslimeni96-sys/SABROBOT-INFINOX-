import { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Copy, Send, Sparkles, Wand2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  ChannelSelect,
  GoldButton,
  LuxuryCard,
  SectionHeader,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type { AutoConfigRecommendation, DiscordChannelItem, ManageableGuild, SystemStatus } from '../types.ts';

type AiTaskMode = 'assistant' | 'announcement' | 'rules' | 'structure' | 'auto_config';

const TASKS: Array<{
  id: AiTaskMode;
  label: string;
  labelZh: string;
  hint: string;
  hintZh: string;
  placeholder: string;
  placeholderZh: string;
}> = [
  {
    id: 'assistant',
    label: 'مستشار إدارة السيرفر',
    labelZh: '服务器管理顾问',
    hint: 'اسأل عن أفضل طرق تنظيم السيرفر وزيادة التفاعل وحل مشكلات الإدارة.',
    hintZh: '咨询优化服务器结构、提升活跃度及解决管理难题的最佳方案。',
    placeholder: 'مثال: كيف أرفع تفاعل الأعضاء في سيرفر الألعاب وما هي المسابقات المناسبة؟',
    placeholderZh: '示例：如何提升游戏服务器成员的活跃度？适合举办哪些比赛活动？',
  },
  {
    id: 'announcement',
    label: 'كتابة إعلان احترافي',
    labelZh: '撰写专业公告',
    hint: 'أنشئ صياغة إعلان فاخرة وأرسلها مباشرة إلى أي قناة في Discord.',
    hintZh: '生成高水准公告文案，并直接发送至 Discord 指定频道。',
    placeholder: 'مثال: أعلن عن فتح التقديم للإدارة وافتتاح متجر الرتب بخصم 20% لمدة يومين.',
    placeholderZh: '示例：宣布开放管理团队申请，并开启身份组商店限时两天 8 折优惠。',
  },
  {
    id: 'rules',
    label: 'إنشاء قوانين السيرفر',
    labelZh: '生成服务器规则',
    hint: 'توليد قوانين متكاملة وعادلة جاهزة للنشر في قناة القوانين.',
    hintZh: '生成完整公正的社区规则，可直接发布至规则频道。',
    placeholder: 'مثال: قوانين لسيرفر مجتمع ومتجر تحظر النصب والسبام وتنظم التعامل في التذاكر.',
    placeholderZh: '示例：适用于社区与商店服务器的规则，禁止诈骗和刷屏并规范工单沟通。',
  },
  {
    id: 'structure',
    label: 'اقتراح تنظيم القنوات والرتب',
    labelZh: '频道与身份组优化建议',
    hint: 'تحليل القنوات والرتب الحالية في سيرفرك واقتراح تحسينات عملية.',
    hintZh: '分析服务器现有频道与身份组，提供可落地的结构优化方案。',
    placeholder: 'مثال: راجع القنوات والرتب الحالية واقترح تقسيماً أوضح للإدارة والأعضاء.',
    placeholderZh: '示例：分析当前频道与身份组，建议更清晰的管理与成员分区方式。',
  },
  {
    id: 'auto_config',
    label: 'ضبط الأنظمة تلقائياً',
    labelZh: '智能自动配置系统',
    hint: 'توليد خطة إعدادات ذكية (الترحيب، التذاكر، الحماية، المستويات، الاقتصاد) وتطبيقها بضغطة واحدة.',
    hintZh: '一键生成并应用智能配置方案（欢迎、工单、防护、等级与经济系统）。',
    placeholder: 'مثال: سيرفر مجتمع متوسط النشاط يضم متجر خدمات ويحتاج حماية قوية من الروابط والسبام.',
    placeholderZh: '示例：中等活跃度的服务商店社区，需要针对外链和刷屏的强力防护。',
  },
];

export function AiAssistantPage({
  guild,
  systemStatus,
}: {
  guild: ManageableGuild;
  systemStatus: SystemStatus | null;
}) {
  const { tx, lang } = useI18n();
  const [task, setTask] = useState<AiTaskMode>('assistant');
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState('');
  const [autoPlan, setAutoPlan] = useState<AutoConfigRecommendation | null>(null);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [publishChannelId, setPublishChannelId] = useState('');
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [applyingPlan, setApplyingPlan] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  useEffect(() => {
    apiFetch<{ channels: DiscordChannelItem[] }>(`/api/guilds/${guild.id}/resources`)
      .then((res) => setChannels(res.channels))
      .catch(() => setChannels([]));
  }, [guild.id]);

  const activeTask = TASKS.find((t) => t.id === task) || TASKS[0];

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) {
      setFeedback({ type: 'error', message: tx('يرجى كتابة طلبك أولاً.', '请先输入您的需求。') });
      return;
    }
    setLoading(true);
    setFeedback(null);
    try {
      if (task === 'auto_config') {
        const res = await apiFetch<{ plan: AutoConfigRecommendation }>(`/api/guilds/${guild.id}/ai/auto-config`, {
          method: 'POST',
          body: JSON.stringify({ description: prompt.trim() }),
        });
        setAutoPlan(res.plan);
        setReply('');
      } else {
        const res = await apiFetch<{ reply: string }>(`/api/guilds/${guild.id}/ai/assistant`, {
          method: 'POST',
          body: JSON.stringify({ task, prompt: prompt.trim() }),
        });
        setReply(res.reply);
        setAutoPlan(null);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تنفيذ طلب الذكاء الاصطناعي.', '无法执行 AI 请求。'),
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePublishReplyToChannel = async () => {
    if (!publishChannelId || !reply.trim()) {
      setFeedback({ type: 'error', message: tx('يرجى اختيار القناة ووجود نص للنشر.', '请选择频道并确保有可发布的内容。') });
      return;
    }
    setPublishing(true);
    setFeedback(null);
    const chName = channels.find((c) => c.id === publishChannelId)?.name || publishChannelId;
    try {
      await apiFetch(`/api/guilds/${guild.id}/announcements/send`, {
        method: 'POST',
        body: JSON.stringify({
          channelId: publishChannelId,
          channelName: chName,
          title:
            task === 'rules'
              ? tx('قوانين السيرفر', '服务器规则')
              : task === 'announcement'
                ? tx('إعلان إداري', '管理公告')
                : tx('رسالة من SABROBOT', '来自 SABROBOT 的消息'),
          content: reply.trim(),
          useEmbed: true,
          mentionType: 'none',
          embedColor: '#D4AF37',
        }),
      });
      setFeedback({
        type: 'success',
        message: tx(`تم إرسال المحتوى إلى القناة #${chName} بنجاح!`, `内容已成功发送至频道 #${chName}！`),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر نشر المحتوى في Discord.', '无法发布内容到 Discord。'),
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleApplyAutoPlan = async () => {
    if (!autoPlan) return;
    setApplyingPlan(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/guilds/${guild.id}/ai/auto-config/apply`, {
        method: 'POST',
        body: JSON.stringify(autoPlan),
      });
      setFeedback({
        type: 'success',
        message: tx(
          'تم تطبيق خطة الإعدادات الذكية وحفظها في أنظمة الترحيب والتذاكر والحماية والاقتصاد بنجاح!',
          '已成功应用智能配置方案并保存至欢迎、工单、防护及经济系统！',
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل تطبيق خطة الإعدادات.', '应用配置方案失败。'),
      });
    } finally {
      setApplyingPlan(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('المساعد الذكي لإدارة السيرفر', 'AI 服务器管理助手')}
        description={tx(
          'كتابة رسائل وإعلانات احترافية، صياغة القوانين، اقتراح تنظيم القنوات والرتب، وضبط أنظمة البوت تلقائياً.',
          '撰写专业消息和公告、制定社区规则、优化频道与身份组结构，并自动配置机器人系统。',
        )}
      />

      {systemStatus && systemStatus.aiConfigured === false ? (
        <StatusAlert
          type="error"
          message={tx(
            'مفتاح GEMINI_API_KEY غير مضبوط حالياً في أسرار المشروع (Secrets). أضف GEMINI_API_KEY لتشغيل المساعد الذكي.',
            '项目环境变量中尚未配置 GEMINI_API_KEY，请添加以启用 AI 助手。',
          )}
        />
      ) : null}

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Modes & Prompt */}
        <LuxuryCard className="lg:col-span-5 space-y-5">
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#9E7006]">{tx('اختر وضع المساعد', '选择助手模式')}</div>
            <div className="space-y-1.5">
              {TASKS.map((tItem) => {
                const active = tItem.id === task;
                return (
                  <button
                    key={tItem.id}
                    type="button"
                    onClick={() => {
                      setTask(tItem.id);
                      setFeedback(null);
                    }}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-start transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F8F1DD] border-[#D4AF37] text-[#110D04]'
                        : 'bg-[#FFFFFF] border-[#D4AF37] text-[#382B10] hover:bg-[#FFFFFF]'
                    }`}
                  >
                    <div className="text-sm font-bold">{lang === 'zh' ? tItem.labelZh : tItem.label}</div>
                    <div className="text-xs text-[#382B10] mt-0.5">{lang === 'zh' ? tItem.hintZh : tItem.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleGenerate} className="space-y-4">
            <label className="block">
              <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                {tx('طلبك أو وصف المهمة', '您的要求或任务描述')}
              </span>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={lang === 'zh' ? activeTask.placeholderZh : activeTask.placeholder}
                className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
              />
            </label>
            <GoldButton type="submit" loading={loading} className="w-full">
              <Sparkles className="w-4 h-4" />
              <span>{tx('تنفيذ عبر الذكاء الاصطناعي', '使用 AI 生成')}</span>
            </GoldButton>
          </form>
        </LuxuryCard>

        {/* Result Workbench */}
        <LuxuryCard className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EED891]">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-[#9E7006]" />
              <h2 className="font-display text-base font-bold text-[#110D04]">{tx('المخرجات والمعاينة', '输出与预览')}</h2>
            </div>
            {reply ? (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(reply);
                  setFeedback({ type: 'info', message: tx('تم نسخ النص إلى الحافظة.', '文本已复制到剪贴板。') });
                }}
                className="text-xs font-semibold text-[#9E7006] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{tx('نسخ النص', '复制文本')}</span>
              </button>
            ) : null}
          </div>

          {autoPlan ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FAF8F0] border border-[#E4CE94] text-sm text-[#110D04] leading-relaxed">
                {autoPlan.summary}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-[#FFFFFF]">
                  <div className="text-xs font-semibold text-[#382B10]">{tx('رسالة الترحيب المقترحة', '建议的欢迎消息')}</div>
                  <div className="mt-1 font-medium text-[#110D04]">{autoPlan.welcomeMessage}</div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-[#FFFFFF]">
                  <div className="text-xs font-semibold text-[#382B10]">{tx('نظام التذاكر', '工单系统')}</div>
                  <div className="mt-1 font-bold text-[#110D04]">{autoPlan.ticketTitle}</div>
                  <div className="text-xs text-[#382B10] mt-0.5">{autoPlan.ticketDescription}</div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-[#FFFFFF]">
                  <div className="text-xs font-semibold text-[#382B10]">{tx('الحماية التلقائية', '自动防护')}</div>
                  <div className="mt-1 text-xs text-[#110D04] space-y-1">
                    <div>
                      {tx('مكافحة الغارات:', '防突袭：')}{' '}
                      {autoPlan.antiRaidEnabled
                        ? tx(`مفعلة (${autoPlan.raidThreshold} أعضاء)`, `已开启 (${autoPlan.raidThreshold} 人)`)
                        : tx('متوقفة', '已关闭')}
                    </div>
                    <div>
                      {tx('مكافحة السبام:', '防刷屏：')}{' '}
                      {autoPlan.antiSpamEnabled
                        ? tx(`مفعلة (${autoPlan.spamMaxMessages} رسائل)`, `已开启 (${autoPlan.spamMaxMessages} 条消息)`)
                        : tx('متوقفة', '已关闭')}
                    </div>
                    <div>
                      {tx('منع الروابط:', '禁止外链：')}{' '}
                      {autoPlan.antiLinksEnabled ? tx('مفعل', '已开启') : tx('متوقف', '已关闭')}
                    </div>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#D4AF37] bg-[#FFFFFF]">
                  <div className="text-xs font-semibold text-[#382B10]">{tx('المستويات والاقتصاد', '等级与经济')}</div>
                  <div className="mt-1 text-xs text-[#110D04] space-y-1">
                    <div>{tx('الخبرة لكل رسالة:', '每条消息经验：')} {autoPlan.xpPerMessage} XP</div>
                    <div>{tx('اسم العملة:', '货币名称：')} {autoPlan.currencyName}</div>
                    <div>{tx('المكافأة اليومية:', '每日奖励：')} {autoPlan.dailyReward}</div>
                  </div>
                </div>
              </div>

              <GoldButton onClick={() => void handleApplyAutoPlan()} loading={applyingPlan}>
                <CheckCircle2 className="w-4 h-4" />
                <span>{tx('تطبيق جميع الإعدادات على السيرفر الآن', '立即将所有配置应用到服务器')}</span>
              </GoldButton>
            </div>
          ) : reply ? (
            <div className="space-y-4">
              <textarea
                rows={12}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-4 text-sm text-[#110D04] leading-relaxed focus:border-[#B8860B] focus:bg-white focus:outline-none"
              />

              <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D4AF37] flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <ChannelSelect
                    label={tx('نشر النتيجة مباشرة في قناة Discord', '直接发布到 Discord 频道')}
                    value={publishChannelId}
                    onChange={setPublishChannelId}
                    channels={channels}
                  />
                </div>
                <GoldButton onClick={() => void handlePublishReplyToChannel()} loading={publishing}>
                  <Send className="w-4 h-4" />
                  <span>{tx('إرسال للقناة', '发送到频道')}</span>
                </GoldButton>
              </div>
            </div>
          ) : (
            <div className="py-16 text-center space-y-2 text-[#382B10]">
              <Wand2 className="w-9 h-9 mx-auto text-[#D4AF37]" />
              <div className="font-display text-sm font-bold text-[#110D04]">{tx('جاهز لمساعدتك', '随时为您效劳')}</div>
              <p className="text-xs max-w-md mx-auto leading-relaxed">
                {tx(
                  'اختر المهمة من القائمة الجانبية واكتب وصفاً مختصراً، وسيقوم SABROBOT بصياغة النص أو اقتراح الهيكلة وضبط الإعدادات فوراً.',
                  '从侧边列表选择任务并输入简短描述，SABROBOT 将立即为您撰写文案、建议结构或配置系统。',
                )}
              </p>
            </div>
          )}
        </LuxuryCard>
      </div>
    </div>
  );
}
