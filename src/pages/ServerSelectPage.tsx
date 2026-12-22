import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, LogOut, RefreshCw, Search, Shield } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { LanguageSwitcher, useI18n } from '../lib/i18n.tsx';
import {
  GoldButton,
  LuxuryCard,
  SabrobotBrand,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type { AuthUser, DashboardPageId, ManageableGuild, SystemStatus } from '../types.ts';

export function ServerSelectPage({
  user,
  systemStatus,
  onSelectGuild,
  onLogout,
}: {
  user: AuthUser;
  systemStatus: SystemStatus | null;
  onSelectGuild: (guild: ManageableGuild, initialPage?: DashboardPageId) => void;
  onLogout: () => void;
}) {
  const { t, tx, lang } = useI18n();
  const [guilds, setGuilds] = useState<ManageableGuild[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [botConfigured, setBotConfigured] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'connected' | 'missing'>('all');

  const loadGuilds = async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await apiFetch<{ guilds: ManageableGuild[]; botConfigured: boolean }>(
        `/api/guilds${forceRefresh ? '?refresh=1' : ''}`,
      );
      setGuilds(res.guilds);
      setBotConfigured(res.botConfigured);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('تعذر تحميل قائمة السيرفرات من Discord.', '无法从 Discord 加载服务器列表。'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadGuilds(false);
  }, []);

  const filteredGuilds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return guilds.filter((g) => {
      if (statusFilter === 'connected' && !g.botPresent) return false;
      if (statusFilter === 'missing' && g.botPresent) return false;
      if (q && !g.name.toLowerCase().includes(q) && !g.id.includes(q)) return false;
      return true;
    });
  }, [guilds, searchQuery, statusFilter]);

  const connectedCount = useMemo(() => guilds.filter((g) => g.botPresent).length, [guilds]);

  return (
    <div className="min-h-screen bg-white text-[#110D04] flex flex-col">
      {/* Top Bar */}
      <header className="border-b-[1.5px] border-[#D4AF37] bg-white/95 backdrop-blur-xs sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-8 h-16 flex items-center justify-between gap-3">
          <SabrobotBrand size={36} compact />

          <div className="hidden md:flex items-center gap-3 text-sm text-[#382B10] whitespace-nowrap shrink-0">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.globalName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full border-[1.5px] border-[#D4AF37] object-cover"
              />
            ) : null}
            <span className="font-bold text-[#110D04]">{user.globalName}</span>
            <span className="text-[#D4AF37]" aria-hidden="true">·</span>
            <span className="font-mono text-xs text-[#382B10]">@{user.username}</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <LanguageSwitcher compact />
            <GoldButton variant="secondary" onClick={onLogout} className="px-3 sm:px-4 py-2 text-xs sm:text-sm">
              <LogOut className="w-4 h-4 text-[#B8860B]" />
              <span className="hidden sm:inline">{t('logout')}</span>
              <span className="sm:hidden">{t('exitShort')}</span>
            </GoldButton>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-8 py-8 sm:py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D4AF37]/60 pb-5">
          <div>
            <div className="text-xs font-extrabold text-[#9E7006] mb-1">{t('brandTitle')}</div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#110D04]">
              {t('selectServerTitle')}
            </h1>
            <p className="mt-1.5 text-sm font-medium text-[#382B10]">
              {t('selectServerDesc')}
            </p>
            {!loading && guilds.length > 0 ? (
              <div className="mt-2 text-xs font-semibold text-[#382B10] tabular-nums">
                {guilds.length} {t('servers')} · <span className="text-[#9E7006] font-extrabold">{connectedCount} {t('botConnected')}</span>
              </div>
            ) : null}
          </div>

          <GoldButton
            variant="secondary"
            onClick={() => void loadGuilds(true)}
            loading={refreshing}
          >
            <RefreshCw className="w-4 h-4 text-[#B8860B]" />
            <span>{t('refreshServers')}</span>
          </GoldButton>
        </div>

        {/* Search & Segmented Status Filter */}
        {guilds.length > 0 ? (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#B8860B] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('searchServersPlaceholder')}
                className="w-full min-h-[44px] ps-10 pe-3.5 rounded-xl border-[1.5px] border-[#D4AF37] bg-white text-sm text-[#110D04] focus:border-[#9E7006] focus:outline-none"
              />
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-white border-[1.5px] border-[#D4AF37] self-start sm:self-auto">
              {([
                { id: 'all', label: `${t('filterAll')} (${guilds.length})` },
                { id: 'connected', label: `${t('filterConnected')} (${connectedCount})` },
                { id: 'missing', label: `${t('filterNeedsBot')} (${guilds.length - connectedCount})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === tab.id
                      ? 'royal-gold-gradient text-white'
                      : 'text-[#382B10] hover:text-[#9E7006]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {!botConfigured ? (
          <StatusAlert
            type="info"
            message={
              lang === 'zh'
                ? '提示：服务端尚未配置 DISCORD_BOT_TOKEN，您仍可管理控制台配置。'
                : lang === 'en'
                  ? 'Note: DISCORD_BOT_TOKEN is not configured yet on the server.'
                  : 'ملاحظة: لم يتم ضبط توكن البوت (DISCORD_BOT_TOKEN) بعد في إعدادات الأسرار؛ يمكنك فتح أي سيرفر لحفظ الإعدادات في قاعدة البيانات، ولتنفيذ الأوامر الحية في Discord أضف توكن البوت.'
            }
          />
        ) : null}

        {error ? <StatusAlert type="error" message={error} /> : null}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <SkeletonRows rows={3} />
            <SkeletonRows rows={3} />
            <SkeletonRows rows={3} />
          </div>
        ) : filteredGuilds.length === 0 ? (
          <LuxuryCard className="text-center py-12">
            <Shield className="w-10 h-10 text-[#D4AF37] mx-auto mb-3" />
            <h2 className="font-display text-lg font-extrabold text-[#110D04]">{t('noManageableServers')}</h2>
            <p className="mt-1.5 text-sm font-medium text-[#382B10] max-w-md mx-auto">
              {t('noManageableServersDesc')}
            </p>
          </LuxuryCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredGuilds.map((g) => (
              <LuxuryCard key={g.id} className="flex flex-col justify-between gap-5">
                <div className="flex items-center gap-4 min-w-0">
                  {g.iconUrl ? (
                    <img
                      src={g.iconUrl}
                      alt={g.name}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-2xl object-cover border-[1.5px] border-[#D4AF37] shrink-0 shadow-xs"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-2xl royal-gold-gradient flex items-center justify-center font-display text-xl font-extrabold text-white shrink-0">
                      {g.name.slice(0, 2)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-base font-extrabold text-[#110D04] truncate">{g.name}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#382B10]">
                      <span>{g.owner ? t('ownerRole') : t('managerRole')}</span>
                      <span className="text-[#D4AF37]" aria-hidden="true">·</span>
                      <span className={g.botPresent ? 'text-[#9E7006] font-extrabold' : 'text-[#9F1239] font-bold'}>
                        {g.botPresent ? t('botConnected') : t('botNotAdded')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#D4AF37]/40 flex flex-wrap items-center gap-2">
                  <GoldButton
                    variant={g.botPresent || !botConfigured ? 'primary' : 'secondary'}
                    onClick={() => onSelectGuild(g)}
                    className="flex-1"
                  >
                    <span>{t('openDashboard')}</span>
                  </GoldButton>

                  {!g.botPresent && (g.inviteUrl || systemStatus?.inviteBaseUrl) ? (
                    <a
                      href={g.inviteUrl || systemStatus?.inviteBaseUrl || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-4 py-2.5 rounded-xl border-[1.5px] border-[#D4AF37] bg-white text-xs font-extrabold text-[#9E7006] hover:bg-[#FFFBF0] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <span>{t('inviteBot')}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : null}
                </div>
              </LuxuryCard>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
