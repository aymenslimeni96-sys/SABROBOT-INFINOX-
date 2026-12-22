import { useEffect, useState } from 'react';
import { Check, ClipboardList, Plus, Send, Trash2, X } from 'lucide-react';
import { apiFetch, formatArabicDate } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  ChannelSelect,
  EmptyState,
  GoldButton,
  LuxuryCard,
  RoleSelect,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type {
  ApplicationFormItem,
  ApplicationSubmissionItem,
  DiscordChannelItem,
  DiscordRoleItem,
  ManageableGuild,
} from '../types.ts';

export function ApplicationsPage({ guild }: { guild: ManageableGuild }) {
  const { tx, lang } = useI18n();
  const [forms, setForms] = useState<ApplicationFormItem[]>([]);
  const [submissions, setSubmissions] = useState<ApplicationSubmissionItem[]>([]);
  const [channels, setChannels] = useState<DiscordChannelItem[]>([]);
  const [roles, setRoles] = useState<DiscordRoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questionsText, setQuestionsText] = useState(
    lang === 'zh'
      ? '你的年龄是多少？\n你有哪些相关管理经验？\n你为什么想加入团队？'
      : 'ما هو عمرك؟\nما هي خبرتك السابقة؟\nلماذا ترغب في الانضمام؟',
  );
  const [panelChannelId, setPanelChannelId] = useState('');
  const [reviewChannelId, setReviewChannelId] = useState('');
  const [rewardRoleId, setRewardRoleId] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [apps, res] = await Promise.all([
        apiFetch<{ forms: ApplicationFormItem[]; submissions: ApplicationSubmissionItem[] }>(
          `/api/guilds/${guild.id}/applications`,
        ),
        apiFetch<{ channels: DiscordChannelItem[]; roles: DiscordRoleItem[] }>(`/api/guilds/${guild.id}/resources`).catch(() => ({
          channels: [],
          roles: [],
        })),
      ]);
      setForms(apps.forms);
      setSubmissions(apps.submissions);
      setChannels(res.channels);
      setRoles(res.roles);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحميل التقديمات.', '无法加载申请列表。') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [guild.id]);

  const handleCreateForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const questions = questionsText
      .split('\n')
      .map((q) => q.trim())
      .filter(Boolean);
    try {
      await apiFetch(`/api/guilds/${guild.id}/applications/forms`, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          questions,
          panelChannelId,
          reviewChannelId,
          rewardRoleId,
        }),
      });
      setTitle('');
      setDescription('');
      setFeedback({ type: 'success', message: tx('تم إنشاء نموذج التقديم بنجاح.', '申请表单创建成功。') });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر إنشاء النموذج.', '无法创建申请表单。') });
    }
  };

  const handlePublishForm = async (id: number) => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/applications/forms/${id}/publish`, { method: 'POST' });
      setFeedback({ type: 'success', message: tx('تم نشر إعلان التقديم في قناة Discord بنجاح!', '申请公告已成功发布到 Discord 频道！') });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر النشر في Discord.', '无法发布到 Discord。') });
    }
  };

  const handleDeleteForm = async (id: number) => {
    await apiFetch(`/api/guilds/${guild.id}/applications/forms/${id}`, { method: 'DELETE' });
    await loadData();
  };

  const handleReviewSubmission = async (id: number, status: 'accepted' | 'rejected') => {
    try {
      await apiFetch(`/api/guilds/${guild.id}/applications/submissions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback({
        type: 'success',
        message:
          status === 'accepted'
            ? tx('تم قبول الطلب ومنح الرتبة المحددة (إن وجدت).', '已批准申请并自动发放对应身份组（如有设置）。')
            : tx('تم رفض الطلب.', '已拒绝申请。'),
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : tx('تعذر تحديث الطلب.', '无法更新申请状态。') });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('نظام التقديمات والنماذج', '申请与表单系统')}
        description={tx(
          'إنشاء نماذج التقديم للإدارة أو الفرق، نشرها في قنوات Discord، ومراجعة الطلبات مع منح الرتبة تلقائياً عند القبول.',
          '创建管理或团队申请表单、发布到 Discord 频道、审核申请并在通过时自动发放身份组。',
        )}
      />

      {feedback ? (
        <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      ) : null}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <LuxuryCard className="lg:col-span-5">
              <form onSubmit={handleCreateForm} className="space-y-4">
                <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إنشاء نموذج تقديم', '创建申请表单')}</h2>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('عنوان التقديم', '申请标题')}</span>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={tx('مثال: التقديم للإشراف العام', '示例：管理员招募申请')}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('الوصف والشروط', '说明与申请条件')}</span>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm"
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <ChannelSelect label={tx('قناة النشر', '发布频道')} value={panelChannelId} onChange={setPanelChannelId} channels={channels} />
                  <ChannelSelect label={tx('قناة المراجعة', '审核频道')} value={reviewChannelId} onChange={setReviewChannelId} channels={channels} />
                </div>
                <RoleSelect label={tx('رتبة تُمنح عند القبول', '通过后授予的身份组')} value={rewardRoleId} onChange={setRewardRoleId} roles={roles} />
                <label className="block">
                  <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                    {tx('الأسئلة (سؤال في كل سطر)', '申请问题（每行一个问题）')}
                  </span>
                  <textarea
                    rows={4}
                    value={questionsText}
                    onChange={(e) => setQuestionsText(e.target.value)}
                    className="w-full rounded-xl border border-[#D4AF37] bg-[#FFFFFF] p-3 text-sm"
                  />
                </label>
                <GoldButton type="submit" className="w-full">
                  <Plus className="w-4 h-4" />
                  <span>{tx('حفظ النموذج', '保存表单')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>

            <LuxuryCard className="lg:col-span-7 space-y-4">
              <h2 className="font-display text-base font-bold text-[#110D04]">
                {tx('النماذج المتاحة', '已有表单')} ({forms.length})
              </h2>
              {forms.length === 0 ? (
                <EmptyState
                  title={tx('لا توجد نماذج تقديم', '暂无申请表单')}
                  description={tx('أنشئ نموذج تقديم جديداً لبدء استقبال الطلبات.', '创建新的申请表单以开始接收提交。')}
                />
              ) : (
                <div className="space-y-3">
                  {forms.map((f) => {
                    const qs = (() => {
                      try {
                        return JSON.parse(f.questions_json) as string[];
                      } catch {
                        return [];
                      }
                    })();
                    return (
                      <div key={f.id} className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-display text-sm font-bold text-[#110D04] flex items-center gap-2">
                              <ClipboardList className="w-4 h-4 text-[#9E7006]" />
                              <span>{f.title}</span>
                            </div>
                            <div className="text-xs text-[#382B10] mt-0.5">{qs.length} {tx('أسئلة', '个问题')}</div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <GoldButton variant="secondary" onClick={() => void handlePublishForm(f.id)}>
                              <Send className="w-3.5 h-3.5" />
                              <span>{tx('نشر', '发布')}</span>
                            </GoldButton>
                            <button
                              type="button"
                              onClick={() => void handleDeleteForm(f.id)}
                              className="p-2 text-[#9F1239] hover:bg-[#FFF5F7] rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </LuxuryCard>
          </div>

          <LuxuryCard className="space-y-4">
            <h2 className="font-display text-base font-bold text-[#110D04]">
              {tx('الطلبات المقدمة', '收到的申请')} ({submissions.length})
            </h2>
            {submissions.length === 0 ? (
              <EmptyState
                title={tx('لا توجد طلبات تقديم مستلمة', '暂无申请记录')}
                description={tx('ستظهر هنا طلبات المتقدمين فور إرسالها.', '成员提交申请后将立即显示在此处。')}
              />
            ) : (
              <div className="space-y-3">
                {submissions.map((sub) => (
                  <div key={sub.id} className="p-4 rounded-xl border border-[#D4AF37] bg-[#FFFFFF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-sm text-[#110D04]">
                        {sub.applicant_name} — <span className="text-[#9E7006]">{sub.form_title}</span>
                      </div>
                      <div className="text-xs text-[#382B10] mt-0.5">
                        {tx('الحالة:', '状态：')}{' '}
                        {sub.status === 'accepted'
                          ? tx('مقبول', '已通过')
                          : sub.status === 'rejected'
                            ? tx('مرفوض', '已拒绝')
                            : tx('بانتظار المراجعة', '待审核')}{' '}
                        · {formatArabicDate(sub.created_at)}
                      </div>
                    </div>
                    {sub.status === 'pending' ? (
                      <div className="flex items-center gap-2">
                        <GoldButton variant="secondary" onClick={() => void handleReviewSubmission(sub.id, 'accepted')}>
                          <Check className="w-4 h-4" />
                          <span>{tx('قبول', '通过')}</span>
                        </GoldButton>
                        <GoldButton variant="danger" onClick={() => void handleReviewSubmission(sub.id, 'rejected')}>
                          <X className="w-4 h-4" />
                          <span>{tx('رفض', '拒绝')}</span>
                        </GoldButton>
                      </div>
                    ) : null}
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
