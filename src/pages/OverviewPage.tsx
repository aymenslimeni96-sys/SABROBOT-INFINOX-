import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { LANG_META, useI18n } from '../lib/i18n.tsx';
import {
  EmptyState,
  GoldButton,
  LuxuryCard,
  SectionHeader,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type { DashboardPageId, GuildOverviewResponse, ManageableGuild } from '../types.ts';

export function OverviewPage({
  guild,
  onNavigate,
}: {
  guild: ManageableGuild;
  onNavigate: (page: DashboardPageId) => void;
}) {
  const { t, tx, lang, formatDate } = useI18n();
  const [data, setData] = useState<GuildOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<GuildOverviewResponse>(`/api/guilds/${guild.id}/overview`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر تحميل بيانات السيرفر.', '无法加载服务器数据。'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [guild.id]);

  const locale = LANG_META[lang].locale;

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('overviewTitle')}
        description={t('overviewSubtitle')}
        action={
          <GoldButton variant="secondary" onClick={() => void loadOverview()} loading={loading}>
            <RefreshCw className="w-4 h-4 text-[#9E7006]" />
            <span>{t('refresh')}</span>
          </GoldButton>
        }
      />

      {error ? <StatusAlert type="error" message={error} /> : null}

      {loading && !data ? (
        <SkeletonRows rows={5} />
      ) : data ? (
        <>
          {!data.botInGuild ? (
            <div className="rounded-2xl border border-[#D4AF37] bg-[#FFFFFF] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#110D04]">
                  {t('botNotAdded')}
                </h2>
                <p className="mt-1 text-sm text-[#382B10]">
                  {data.botFetchError ||
                    tx(
                      'أضف SABROBOT إلى هذا السيرفر لتفعيل جلب القنوات والأعضاء وتنفيذ الأوامر الحية.',
                      '将 SABROBOT 添加到此服务器以启用频道和成员同步及实时指令执行。',
                    )}
                </p>
              </div>
              {guild.inviteUrl ? (
                <a
                  href={guild.inviteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-l from-[#B8860B] to-[#D4AF37] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>{t('inviteBot')}</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : null}
            </div>
          ) : null}

          {/* Anti-Hackers Shield Banner */}
          <LuxuryCard className="border-2 border-[#D4AF37] bg-gradient-to-r from-[#FFFDF7] via-[#FFF9E6] to-[#FAF2D4] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="p-2.5 rounded-xl royal-gold-gradient text-white shadow-xs shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base font-extrabold text-[#110D04]">
                    {tx('زر ونظام مكافحة الهكرز والتخريب', '防黑客与反破坏专属护盾')}
                  </h3>
                  <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#10B981]/15 text-[#047857] border border-[#10B981]/30">
                    {tx('شغال ونشط ✓', '运行中 ✓')}
                  </span>
                </div>
                <p className="text-xs text-[#382B10] mt-0.5 truncate font-medium">
                  {tx(
                    'استعادة فورية للقنوات المحذوفة، سحب رتب المخربين تلقائياً وعزلهم بالتايم آوت 28 يوماً حتى لو رتبهم عالية!',
                    '秒级自动原位恢复被删频道，自动剥夺破坏者身份组并禁言28天！',
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('protection')}
              className="royal-gold-gradient min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold text-white border border-[#8F6300] inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-sm hover:brightness-105"
            >
              <ShieldCheck className="w-4 h-4 text-white" />
              <span>{tx('زر مكافحة الهكرز', '防黑客控制按钮')}</span>
            </button>
          </LuxuryCard>

          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <LuxuryCard>
              <div className="text-xs font-bold text-[#5C4924]">{t('members')}</div>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[#141008] tabular-nums">
                {data.guild?.memberCount !== null && data.guild?.memberCount !== undefined
                  ? data.guild.memberCount.toLocaleString(locale)
                  : '—'}
              </div>
              <div className="mt-1 text-xs font-semibold text-[#9E7208] tabular-nums">
                {data.guild?.onlineCount !== null && data.guild?.onlineCount !== undefined
                  ? `${t('onlineNow')}: ${data.guild.onlineCount.toLocaleString(locale)}`
                  : '—'}
              </div>
            </LuxuryCard>

            <LuxuryCard>
              <div className="text-xs font-bold text-[#5C4924]">
                {t('channelsCount')} / {t('rolesCount')}
              </div>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[#141008] tabular-nums">
                {data.guild ? `${data.guild.channelCount} / ${data.guild.roleCount}` : '—'}
              </div>
              <div className="mt-1 text-xs text-[#4A3B1E] tabular-nums">
                {data.guild
                  ? `${data.guild.textChannelCount} ${tx('نصية', '文字')} · ${data.guild.voiceChannelCount} ${tx('صوتية', '语音')}`
                  : '—'}
              </div>
            </LuxuryCard>

            <LuxuryCard>
              <div className="text-xs font-bold text-[#5C4924]">{t('openTickets')}</div>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[#141008] tabular-nums">
                {data.stats.openTickets}
              </div>
              <div className="mt-1 text-xs text-[#4A3B1E] tabular-nums">
                {lang === 'zh'
                  ? `已关闭: ${data.stats.closedTickets}`
                  : lang === 'en'
                    ? `Closed: ${data.stats.closedTickets}`
                    : `مغلقة: ${data.stats.closedTickets}`}
              </div>
            </LuxuryCard>

            <LuxuryCard>
              <div className="text-xs font-bold text-[#5C4924]">{t('activeModules')}</div>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[#9E7208] tabular-nums">
                {data.stats.activeModulesCount} / 4
              </div>
              <div className="mt-1 text-xs text-[#4A3B1E] tabular-nums">
                {t('announcementsSent')}: {data.stats.announcementsSent}
              </div>
            </LuxuryCard>
          </div>

          {/* Active Modules Status & Recent Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <LuxuryCard className="lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#110D04]">{t('quickShortcuts')}</h2>
                <span className="text-xs text-[#382B10] font-mono tabular-nums">
                  {data.botRuntime.online && data.botRuntime.ping !== null
                    ? `${data.botRuntime.ping}ms`
                    : data.botRuntime.configured
                      ? 'REST'
                      : 'Offline'}
                </span>
              </div>

              <div className="divide-y divide-[#EED891]">
                <button
                  type="button"
                  onClick={() => onNavigate('tickets')}
                  className="w-full py-3 flex items-center justify-between text-start hover:bg-[#FFFFFF] px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#110D04]">{t('navTickets')}</div>
                    <div className="text-xs text-[#382B10]">{t('navGroupAutomation')}</div>
                  </div>
                  <span className={`text-xs font-bold ${data.stats.ticket.enabled ? 'text-[#8F6300]' : 'text-[#7A5D1E]'}`}>
                    {data.stats.ticket.enabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('protection')}
                  className="w-full py-3 flex items-center justify-between text-start hover:bg-[#FFFFFF] px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#110D04]">{t('navProtection')}</div>
                    <div className="text-xs text-[#382B10]">{tx('درع مكافحة الهكرز الفوري · استعادة القنوات', '防黑客专属护盾 · 自动原位恢复')}</div>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      data.stats.protection.emergency_locked
                        ? 'text-[#BE123C]'
                        : data.stats.protection.anti_nuke_enabled ||
                            data.stats.protection.anti_raid_enabled ||
                            data.stats.protection.anti_spam_enabled
                          ? 'text-[#8F6300]'
                          : 'text-[#7A5D1E]'
                    }`}
                  >
                    {data.stats.protection.emergency_locked
                      ? 'LOCKED'
                      : data.stats.protection.anti_nuke_enabled ||
                          data.stats.protection.anti_raid_enabled ||
                          data.stats.protection.anti_spam_enabled
                        ? 'ON'
                        : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('backups')}
                  className="w-full py-3 flex items-center justify-between text-start hover:bg-[#FFFFFF] px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#110D04]">{t('navBackups')}</div>
                    <div className="text-xs text-[#382B10]">{tx('نسخ احتياطي واستعادة السيرفر', '服务器备份与恢复')}</div>
                  </div>
                  <span className="text-xs font-bold text-[#9E7006]">→</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('welcome')}
                  className="w-full py-3 flex items-center justify-between text-start hover:bg-[#FFFFFF] px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#110D04]">{t('navWelcome')}</div>
                    <div className="text-xs text-[#382B10]">{tx('البادئة:', '前缀:')} {data.stats.settings.prefix}</div>
                  </div>
                  <span className={`text-xs font-bold ${data.stats.welcome.welcome_enabled ? 'text-[#8F6300]' : 'text-[#7A5D1E]'}`}>
                    {data.stats.welcome.welcome_enabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            </LuxuryCard>

            {/* Recent Real Audit Logs */}
            <LuxuryCard className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#110D04]">{t('recentEvents')}</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('logs')}
                  className="text-xs font-semibold text-[#9E7006] hover:underline cursor-pointer"
                >
                  {t('navLogs')}
                </button>
              </div>

              {data.stats.recentLogs.length === 0 ? (
                <EmptyState
                  title={t('auditRecords')}
                  description={tx(
                    'عند تعديل أي إعدادات أو تنفيذ أحداث عبر البوت داخل السيرفر ستظهر هنا فوراً.',
                    '修改设置或机器人在服务器内执行操作后，记录将立即显示在此处。',
                  )}
                />
              ) : (
                <div className="divide-y divide-[#EED891]">
                  {data.stats.recentLogs.map((log) => (
                    <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#110D04] truncate">{log.action}</div>
                        <div className="text-xs text-[#382B10] flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span>{log.actor_name || 'SABROBOT'}</span>
                          {log.details ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[320px]">{log.details}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <span className="text-xs text-[#382B10] font-mono tabular-nums whitespace-nowrap shrink-0">
                        {formatDate(log.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </LuxuryCard>
          </div>

          {/* Quick Jump to Major Platform Modules */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('backups')}
              className="royal-card p-4 rounded-2xl text-start hover:border-[#D4AF37] cursor-pointer"
            >
              <div className="font-display text-sm font-bold text-[#9E7006]">{t('navBackups')}</div>
              <div className="mt-1 text-xs text-[#382B10]">{tx('نسخ احتياطي واستعادة السيرفر', '服务器备份与恢复')}</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('protection')}
              className="royal-card p-4 rounded-2xl text-start hover:border-[#D4AF37] cursor-pointer"
            >
              <div className="font-display text-sm font-bold text-[#9E7006]">{t('navProtection')}</div>
              <div className="mt-1 text-xs text-[#382B10]">{tx('حماية Anti-Nuke وقفل الطوارئ', '防炸群与紧急锁定')}</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="royal-card p-4 rounded-2xl text-start hover:border-[#D4AF37] cursor-pointer"
            >
              <div className="font-display text-sm font-bold text-[#9E7006]">{t('navTickets')}</div>
              <div className="mt-1 text-xs text-[#382B10]">{t('navGroupAutomation')}</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai-builder')}
              className="royal-card p-4 rounded-2xl text-start hover:border-[#D4AF37] cursor-pointer"
            >
              <div className="font-display text-sm font-bold text-[#9E7006]">{t('navAiBuilder')}</div>
              <div className="mt-1 text-xs text-[#382B10]">{t('navGroupCommand')}</div>
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
