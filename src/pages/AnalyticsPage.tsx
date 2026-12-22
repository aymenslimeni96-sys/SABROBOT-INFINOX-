import { useEffect, useState } from 'react';
import { Activity, Cpu, RefreshCw, Sparkles, Wifi } from 'lucide-react';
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
import type { ActivityDailyItem, ManageableGuild, MemberWalletItem, StoreAnalyticsData } from '../types.ts';

interface AnalyticsPayload {
  series: ActivityDailyItem[];
  topMembers: MemberWalletItem[];
  overview: {
    openTickets: number;
    closedTickets: number;
    announcementsSent: number;
    totalLogs: number;
  };
  storeStats: StoreAnalyticsData;
  botRuntime: {
    configured: boolean;
    online: boolean;
    tag: string | null;
    ping: number | null;
    uptimeMs?: number | null;
    guildsCount?: number;
    error: string | null;
  };
  aiConfigured: boolean;
}

function formatUptime(ms: number | null | undefined, isZh: boolean): string {
  if (!ms || ms <= 0) return '—';
  const totalSec = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return isZh ? `${hrs}小时 ${mins}分` : `${hrs}س ${mins}د`;
  if (mins > 0) return isZh ? `${mins}分 ${secs}秒` : `${mins}د ${secs}ث`;
  return isZh ? `${secs}秒` : `${secs}ث`;
}

export function AnalyticsPage({ guild }: { guild: ManageableGuild }) {
  const { tx, lang } = useI18n();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AnalyticsPayload>(`/api/guilds/${guild.id}/analytics`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر تحميل الإحصائيات.', '无法加载统计数据。'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, [guild.id]);

  const maxMessages = data?.series.reduce((m, s) => Math.max(m, s.messages_count), 1) || 1;

  return (
    <div className="space-y-6">
      <SectionHeader
        title={tx('الإحصائيات والنشاط ومراقبة البوت', '数据统计、活跃度与机器人监控')}
        description={tx(
          'متابعة حية لنشاط الأعضاء اليومي، أداء المتجر والتذاكر، وحالة اتصال البوت ووقت الاستجابة.',
          '实时追踪成员每日活跃度、商店与工单表现，以及机器人连接状态与响应延迟。',
        )}
        action={
          <GoldButton variant="secondary" onClick={() => void loadAnalytics()} loading={loading}>
            <RefreshCw className="w-4 h-4 text-[#9E7006]" />
            <span>{tx('تحديث', '刷新')}</span>
          </GoldButton>
        }
      />

      {error ? <StatusAlert type="error" message={error} /> : null}

      {loading || !data ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="space-y-6">
          {/* Bot Monitor Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <LuxuryCard>
              <div className="flex items-center justify-between text-xs font-semibold text-[#382B10]">
                <span>{tx('حالة البوت', '机器人状态')}</span>
                <Wifi className="w-4 h-4 text-[#9E7006]" />
              </div>
              <div className="mt-2 font-display text-xl font-extrabold text-[#110D04]">
                {data.botRuntime.online ? tx('متصل Online', '在线 Online') : tx('غير متصل', '离线')}
              </div>
              <div className="mt-1 text-xs text-[#382B10] truncate">{data.botRuntime.tag || 'SABROBOT'}</div>
            </LuxuryCard>

            <LuxuryCard>
              <div className="flex items-center justify-between text-xs font-semibold text-[#382B10]">
                <span>{tx('زمن الاستجابة (Ping)', '响应延迟 (Ping)')}</span>
                <Activity className="w-4 h-4 text-[#9E7006]" />
              </div>
              <div className="mt-2 font-display text-2xl font-extrabold text-[#9E7006] tabular-nums">
                {data.botRuntime.ping !== null ? `${data.botRuntime.ping} ms` : '—'}
              </div>
              <div className="mt-1 text-xs text-[#382B10]">
                {tx('مدة التشغيل:', '运行时长：')} {formatUptime(data.botRuntime.uptimeMs, lang === 'zh')}
              </div>
            </LuxuryCard>

            <LuxuryCard>
              <div className="flex items-center justify-between text-xs font-semibold text-[#382B10]">
                <span>{tx('السيرفرات النشطة', '活跃服务器')}</span>
                <Cpu className="w-4 h-4 text-[#9E7006]" />
              </div>
              <div className="mt-2 font-display text-2xl font-extrabold text-[#110D04] tabular-nums">
                {data.botRuntime.guildsCount ?? '—'}
              </div>
              <div className="mt-1 text-xs text-[#382B10]">
                {tx('إجمالي السجلات:', '总日志数：')} {data.overview.totalLogs}
              </div>
            </LuxuryCard>

            <LuxuryCard>
              <div className="flex items-center justify-between text-xs font-semibold text-[#382B10]">
                <span>{tx('محرك الذكاء الاصطناعي', 'AI 引擎')}</span>
                <Sparkles className="w-4 h-4 text-[#9E7006]" />
              </div>
              <div className="mt-2 font-display text-xl font-extrabold text-[#110D04]">
                {data.aiConfigured ? tx('مفعل وجاهز', '已启用就绪') : tx('يحتاج مفتاح', '需要配置密钥')}
              </div>
              <div className="mt-1 text-xs text-[#382B10]">
                {tx('مبيعات المتجر:', '商店销售额：')} {data.storeStats.totalRevenue}
              </div>
            </LuxuryCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Daily Activity Bars */}
            <LuxuryCard className="lg:col-span-7 space-y-4">
              <h2 className="font-display text-base font-bold text-[#110D04]">
                {tx('النشاط اليومي (آخر 14 يوماً)', '每日活跃统计（最近 14 天）')}
              </h2>
              {data.series.length === 0 ? (
                <EmptyState
                  title={tx('لا توجد بيانات نشاط يومية بعد', '暂无每日活跃数据')}
                  description={tx(
                    'عند بدء تفاعل الأعضاء في الرسائل والأوامر سيتم رسم النشاط اليومي هنا.',
                    '当成员开始发送消息或使用指令后，每日活跃图表将显示在此处。',
                  )}
                />
              ) : (
                <div className="space-y-3">
                  {data.series.map((day) => {
                    const pct = Math.max(6, Math.round((day.messages_count / maxMessages) * 100));
                    return (
                      <div key={day.day_key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-[#382B10]">{day.day_key}</span>
                          <span className="text-[#382B10] tabular-nums">
                            {day.messages_count} {tx('رسالة', '条消息')} · {day.commands_count} {tx('أمر', '次指令')} ·{' '}
                            {day.joins_count} {tx('انضمام', '人加入')}
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-[#F4EFE3] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-l from-[#B8860B] to-[#D4AF37]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </LuxuryCard>

            {/* Top Active Members */}
            <LuxuryCard className="lg:col-span-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#110D04]">{tx('أكثر الأعضاء نشاطاً', '最活跃成员')}</h2>
              {data.topMembers.length === 0 ? (
                <EmptyState
                  title={tx('لا يوجد متصدرون بعد', '暂无排行榜数据')}
                  description={tx('سيظهر الأعضاء الأكثر تفاعلاً هنا تلقائياً.', '最活跃的成员将自动显示在此处。')}
                />
              ) : (
                <div className="divide-y divide-[#EED891]">
                  {data.topMembers.map((m, idx) => (
                    <div key={m.user_id} className="py-2.5 flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#9E7006] tabular-nums">#{idx + 1}</span>
                        <span className="font-semibold text-[#110D04]">{m.username}</span>
                      </div>
                      <span className="text-xs font-mono text-[#382B10] tabular-nums">
                        Lv.{m.level} · {m.messages_count} {tx('رسالة', '条消息')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </LuxuryCard>
          </div>
        </div>
      )}
    </div>
  );
}
