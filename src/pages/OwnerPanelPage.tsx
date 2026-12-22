import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bot,
  Crown,
  Eye,
  EyeOff,
  Key,
  KeyRound,
  Lock,
  LogOut,
  Palette,
  RefreshCw,
  Save,
  Search,
  Server,
  ShieldCheck,
  Sliders,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { LanguageSwitcher, useI18n } from '../lib/i18n.tsx';
import {
  ChannelSelect,
  EmptyState,
  GoldButton,
  LuxuryCard,
  SabrobotBrand,
  SkeletonRows,
  StatusAlert,
} from '../components/UiPrimitives.tsx';
import type { DashboardLang, DiscordChannelItem, GuildSettingsData } from '../types.ts';

interface OwnerBotInfo {
  configured: boolean;
  online: boolean;
  tag: string | null;
  id: string | null;
  avatar: string | null;
  ping: number | null;
  uptimeMs: number | null;
  error: string | null;
}

interface OwnerGuildItem {
  id: string;
  name: string;
  iconUrl: string | null;
  ownerId: string | null;
  memberCount: number | null;
  settings: GuildSettingsData;
}

interface OwnerOverviewResponse {
  bot: OwnerBotInfo;
  guilds: OwnerGuildItem[];
}

function formatUptime(ms: number | null, lang: DashboardLang): string {
  if (!ms || ms < 1000) return '—';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (lang === 'zh') {
    if (hours > 0) return `${hours}小时 ${mins}分`;
    if (mins > 0) return `${mins}分 ${secs}秒`;
    return `${secs}秒`;
  }
  if (lang === 'en') {
    if (hours > 0) return `${hours}h ${mins}m`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
  }
  if (hours > 0) return `${hours}س ${mins}د`;
  if (mins > 0) return `${mins}د ${secs}ث`;
  return `${secs}ث`;
}

export function OwnerPanelPage({ onExit }: { onExit: () => void }) {
  const { lang, tx } = useI18n();
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);

  const [overview, setOverview] = useState<OwnerOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [activeTab, setActiveTab] = useState<'guilds' | 'settings' | 'credentials' | 'security'>('guilds');
  const [searchQuery, setSearchQuery] = useState('');

  // Discord Bot Credentials
  const [botTokenInput, setBotTokenInput] = useState('');
  const [clientIdInput, setClientIdInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');
  const [showBotToken, setShowBotToken] = useState(false);
  const [showClientSecret, setShowClientSecret] = useState(false);
  const [loadingCreds, setLoadingCreds] = useState(false);
  const [savingCreds, setSavingCreds] = useState(false);

  // Selected server bot settings
  const [selectedGuildId, setSelectedGuildId] = useState<string>('');
  const [guildSettings, setGuildSettings] = useState<GuildSettingsData | null>(null);
  const [guildChannels, setGuildChannels] = useState<DiscordChannelItem[]>([]);
  const [loadingGuildSettings, setLoadingGuildSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Global presence
  const [globalStatus, setGlobalStatus] = useState<'online' | 'idle' | 'dnd'>('online');
  const [globalActivityType, setGlobalActivityType] = useState('WATCHING');
  const [globalActivityText, setGlobalActivityText] = useState('سيرفركم | SABROBOT');
  const [savingPresence, setSavingPresence] = useState(false);

  // Owner password change
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const loadCredentials = useCallback(async () => {
    setLoadingCreds(true);
    try {
      const res = await apiFetch<{
        botTokenRaw: string;
        clientId: string;
        clientSecretRaw: string;
      }>('/api/owner/credentials');
      setBotTokenInput(res.botTokenRaw || '');
      setClientIdInput(res.clientId || '');
      setClientSecretInput(res.clientSecretRaw || '');
    } catch {
      // ignore
    } finally {
      setLoadingCreds(false);
    }
  }, []);

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCreds(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        tokenChanged: boolean;
        botRuntime: { online: boolean; tag: string | null };
      }>('/api/owner/credentials', {
        method: 'POST',
        body: JSON.stringify({
          botToken: botTokenInput.trim(),
          clientId: clientIdInput.trim(),
          clientSecret: clientSecretInput.trim(),
        }),
      });
      setFeedback({
        type: 'success',
        message: tx(
          `تم حفظ وتحديث بيانات البوت بنجاح! ${res.botRuntime?.online ? `البوت متصل الآن باسم (${res.botRuntime.tag})` : ''}`,
          `凭证更新成功！${res.botRuntime?.online ? `机器人已在线 (${res.botRuntime.tag})` : ''}`,
        ),
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر حفظ بيانات البوت.', '无法保存凭证。'),
      });
    } finally {
      setSavingCreds(false);
    }
  };

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await apiFetch<OwnerOverviewResponse>('/api/owner/overview');
      setOverview(data);
      setSelectedGuildId((prev) => {
        if (prev && data.guilds.some((g) => g.id === prev)) return prev;
        return data.guilds[0]?.id || '';
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر جلب بيانات مالك البوت.', '无法获取机器人所有者面板数据。'),
      });
    } finally {
      setLoadingOverview(false);
    }
  }, [tx]);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await apiFetch<{ authenticated: boolean }>('/api/owner/status');
        if (!active) return;
        setAuthenticated(res.authenticated);
        if (res.authenticated) {
          void loadOverview();
        }
      } catch {
        if (active) setAuthenticated(false);
      } finally {
        if (active) setChecking(false);
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, [loadOverview]);

  const loadSelectedGuildDetails = useCallback(async (guildId: string) => {
    if (!guildId) {
      setGuildSettings(null);
      setGuildChannels([]);
      return;
    }
    setLoadingGuildSettings(true);
    try {
      const [cfg, res] = await Promise.all([
        apiFetch<GuildSettingsData>(`/api/owner/guilds/${guildId}/settings`),
        apiFetch<{ channels: DiscordChannelItem[] }>(`/api/owner/guilds/${guildId}/resources`).catch(() => ({
          channels: [],
        })),
      ]);
      setGuildSettings(cfg);
      setGuildChannels(res.channels);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحميل إعدادات السيرفر.', '无法加载服务器设置。'),
      });
    } finally {
      setLoadingGuildSettings(false);
    }
  }, [tx]);

  useEffect(() => {
    if (authenticated && selectedGuildId) {
      void loadSelectedGuildDetails(selectedGuildId);
    }
  }, [authenticated, selectedGuildId, loadSelectedGuildDetails]);

  useEffect(() => {
    if (authenticated && activeTab === 'credentials') {
      void loadCredentials();
    }
  }, [authenticated, activeTab, loadCredentials]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setFeedback({ type: 'error', message: tx('يرجى إدخال كلمة سر مالك البوت.', '请输入机器人所有者密码。') });
      return;
    }
    setLoginBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/owner/login', {
        method: 'POST',
        body: JSON.stringify({ password: password.trim() }),
      });
      setPassword('');
      setAuthenticated(true);
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('كلمة سر مالك البوت غير صحيحة.', '机器人所有者密码不正确。'),
      });
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogoutOwner = async () => {
    try {
      await apiFetch('/api/owner/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthenticated(false);
    setOverview(null);
    setGuildSettings(null);
    setFeedback(null);
  };

  const handleSaveGuildSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId || !guildSettings) return;
    setSavingSettings(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ settings: GuildSettingsData; nicknameSyncError: string | null }>(
        `/api/owner/guilds/${selectedGuildId}/settings`,
        {
          method: 'PUT',
          body: JSON.stringify(guildSettings),
        },
      );
      setGuildSettings(res.settings);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              guilds: prev.guilds.map((g) =>
                g.id === selectedGuildId ? { ...g, settings: res.settings } : g,
              ),
            }
          : prev,
      );
      if (res.nicknameSyncError) {
        setFeedback({
          type: 'info',
          message: tx(
            `تم حفظ إعدادات البوت بنجاح، لكن تعذر تحديث اللقب في Discord: ${res.nicknameSyncError}`,
            `机器人设置已保存，但无法同步更新 Discord 昵称：${res.nicknameSyncError}`,
          ),
        });
      } else {
        setFeedback({
          type: 'success',
          message: tx('تم حفظ إعدادات البوت ومزامنتها مع Discord بنجاح.', '机器人设置已成功保存并同步至 Discord。'),
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('فشل حفظ إعدادات البوت.', '保存机器人设置失败。'),
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleApplyGlobalPresence = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPresence(true);
    setFeedback(null);
    try {
      await apiFetch('/api/owner/presence', {
        method: 'POST',
        body: JSON.stringify({
          status: globalStatus,
          activity_type: globalActivityType,
          activity_text: globalActivityText,
        }),
      });
      setFeedback({ type: 'success', message: tx('تم تحديث حالة البوت الحية في Discord بنجاح.', 'Discord 机器人实时状态已成功更新。') });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تحديث حالة البوت.', '无法更新机器人状态。'),
      });
    } finally {
      setSavingPresence(false);
    }
  };

  const handleChangeOwnerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNext = newPass.trim();
    if (cleanNext.length < 4) {
      setFeedback({ type: 'error', message: tx('كلمة السر الجديدة يجب أن تكون 4 أحرف أو أرقام على الأقل.', '新密码长度至少需要 4 个字符或数字。') });
      return;
    }
    if (cleanNext !== confirmPass.trim()) {
      setFeedback({ type: 'error', message: tx('كلمتا السر غير متطابقتين.', '两次输入的密码不一致。') });
      return;
    }
    setChangingPass(true);
    setFeedback(null);
    try {
      await apiFetch('/api/owner/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: curPass.trim(),
          newPassword: cleanNext,
        }),
      });
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      setFeedback({ type: 'success', message: tx('تم تغيير كلمة سر مالك البوت بنجاح.', '机器人所有者密码已成功更改。') });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : tx('تعذر تغيير كلمة السر.', '无法更改密码。'),
      });
    } finally {
      setChangingPass(false);
    }
  };

  const filteredGuilds = useMemo(() => {
    const list = overview?.guilds || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (g) => g.name.toLowerCase().includes(q) || g.id.toLowerCase().includes(q),
    );
  }, [overview?.guilds, searchQuery]);

  const totalMembers = useMemo(() => {
    return (overview?.guilds || []).reduce((sum, g) => sum + (g.memberCount || 0), 0);
  }, [overview?.guilds]);

  if (checking) {
    return (
      <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4">
          <div className="text-center font-display text-xl font-extrabold text-[#9E7006] flex items-center justify-center gap-2">
            <span>SABROBOT</span>
            <span aria-label="China">🇨🇳</span>
          </div>
          <SkeletonRows rows={3} />
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#FFFFFF] text-[#110D04] flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md space-y-5">
          <div className="flex items-center justify-between gap-2">
            <SabrobotBrand size={40} compact />
            <div className="flex items-center gap-2">
              <LanguageSwitcher compact />
              <GoldButton variant="secondary" onClick={onExit} className="px-3.5 text-xs">
                <ArrowRight className={`w-3.5 h-3.5 text-[#9E7006] ${lang !== 'ar' ? 'rotate-180' : ''}`} />
                <span>{tx('العودة', '返回')}</span>
              </GoldButton>
            </div>
          </div>

          {feedback ? (
            <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
          ) : null}

          <LuxuryCard className="border-[#DEC98A] bg-white">
            <form onSubmit={handleLogin} className="space-y-5">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-[#FAF4E1] border border-[#E4CE94] flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5 text-[#9E7006]" />
                </div>
                <div>
                  <h1 className="font-display text-lg font-bold text-[#110D04]">{tx('دخول مالك البوت', '机器人所有者登录')}</h1>
                  <p className="mt-1 text-xs text-[#382B10] leading-relaxed">
                    {tx(
                      'منطقة خاصة بمالك البوت لمتابعة جميع السيرفرات المضاف إليها البوت والتحكم بإعداداته الكاملة.',
                      '机器人所有者专属区域，用于查看机器人所在的所有服务器并管理全局设置。',
                    )}
                  </p>
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('كلمة سر مالك البوت', '机器人所有者密码')}</span>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tx('أدخل كلمة سر المالك...', '请输入所有者密码...')}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 pe-11 text-sm text-[#110D04] focus:border-[#B8860B] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? tx('إخفاء كلمة السر', '隐藏密码') : tx('إظهار كلمة السر', '显示密码')}
                    className="absolute end-2.5 top-2.5 p-1.5 text-[#7A5D1E] hover:text-[#110D04] cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <GoldButton type="submit" loading={loginBusy} className="w-full">
                <Lock className="w-4 h-4" />
                <span>{tx('دخول إلى لوحة المالك', '进入所有者面板')}</span>
              </GoldButton>
            </form>
          </LuxuryCard>
        </div>
      </div>
    );
  }

  const bot = overview?.bot;
  const selectedGuildObj = overview?.guilds.find((g) => g.id === selectedGuildId);

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#110D04] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[#D4AF37] bg-white/95 backdrop-blur-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SabrobotBrand size={38} compact />
            <div className="hidden sm:block min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold text-[#9E7006]">
                <Crown className="w-3.5 h-3.5" />
                <span>{tx('لوحة مالك البوت', '机器人所有者面板')}</span>
              </div>
              {bot?.tag ? (
                <div className="text-[11px] text-[#382B10] truncate" dir="ltr">
                  {bot.tag}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher compact />
            <GoldButton variant="secondary" onClick={onExit} className="px-3 text-xs">
              <ArrowRight className={`w-3.5 h-3.5 text-[#9E7006] ${lang !== 'ar' ? 'rotate-180' : ''}`} />
              <span className="hidden sm:inline">{tx('العودة', '返回')}</span>
            </GoldButton>
            <GoldButton variant="danger" onClick={() => void handleLogoutOwner()} className="px-3 text-xs">
              <LogOut className="w-3.5 h-3.5" />
              <span>{tx('قفل وخروج', '锁定并退出')}</span>
            </GoldButton>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {feedback ? (
          <StatusAlert type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
        ) : null}

        {/* Bot Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <LuxuryCard className="p-4 flex items-center gap-3.5">
            {bot?.avatar ? (
              <img
                src={bot.avatar}
                alt={bot.tag || 'SABROBOT'}
                className="w-11 h-11 rounded-xl border border-[#E4CE94] object-cover shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[#FAF4E1] border border-[#E4CE94] flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-[#9E7006]" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs text-[#382B10]">{tx('حالة البوت', '机器人状态')}</div>
              <div className="mt-0.5 flex items-center gap-1.5 font-display text-sm font-bold text-[#110D04]">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${bot?.online ? 'bg-emerald-500' : 'bg-amber-500'}`}
                />
                <span>
                  {bot?.online
                    ? tx('متصل الآن', '当前在线')
                    : bot?.configured
                      ? tx('غير متصل', '离线')
                      : tx('بدون توكن', '未配置 Token')}
                </span>
              </div>
            </div>
          </LuxuryCard>

          <LuxuryCard className="p-4 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#FAF4E1] border border-[#E4CE94] flex items-center justify-center shrink-0">
              <Server className="w-5 h-5 text-[#9E7006]" />
            </div>
            <div>
              <div className="text-xs text-[#382B10]">{tx('إجمالي السيرفرات المضاف بها', '已加入服务器总数')}</div>
              <div className="mt-0.5 font-display text-xl font-extrabold text-[#110D04]">
                {overview ? overview.guilds.length : '—'}
              </div>
            </div>
          </LuxuryCard>

          <LuxuryCard className="p-4 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#FAF4E1] border border-[#E4CE94] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-[#9E7006]" />
            </div>
            <div>
              <div className="text-xs text-[#382B10]">{tx('مجموع الأعضاء', '成员总数')}</div>
              <div className="mt-0.5 font-display text-xl font-extrabold text-[#110D04]">
                {overview ? totalMembers.toLocaleString('en-US') : '—'}
              </div>
            </div>
          </LuxuryCard>

          <LuxuryCard className="p-4 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#FAF4E1] border border-[#E4CE94] flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5 text-[#9E7006]" />
            </div>
            <div>
              <div className="text-xs text-[#382B10]">{tx('الاستجابة والتشغيل', '延迟与运行时间')}</div>
              <div className="mt-0.5 font-display text-sm font-bold text-[#110D04]" dir="ltr">
                {bot?.ping != null ? `${bot.ping}ms` : '—'} · {formatUptime(bot?.uptimeMs ?? null, lang)}
              </div>
            </div>
          </LuxuryCard>
        </div>

        {/* Navigation Tabs inside Owner Panel */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#D4AF37] pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('guilds')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'guilds'
                ? 'bg-[#F8F1DD] text-[#8F6300] border border-[#E4CE94]'
                : 'bg-white text-[#382B10] border border-[#D4AF37] hover:bg-[#FFFBF0]'
            }`}
          >
            <Server className="w-4 h-4" />
            <span>
              {tx(
                `السيرفرات المضاف إليها البوت (${overview?.guilds.length ?? 0})`,
                `机器人所在服务器 (${overview?.guilds.length ?? 0})`,
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'settings'
                ? 'bg-[#F8F1DD] text-[#8F6300] border border-[#E4CE94]'
                : 'bg-white text-[#382B10] border border-[#D4AF37] hover:bg-[#FFFBF0]'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>{tx('إعدادات البوت', '机器人设置')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('credentials')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'credentials'
                ? 'bg-[#F8F1DD] text-[#8F6300] border border-[#E4CE94]'
                : 'bg-white text-[#382B10] border border-[#D4AF37] hover:bg-[#FFFBF0]'
            }`}
          >
            <Key className="w-4 h-4" />
            <span>{tx('بيانات واعتماديات البوت', '机器人凭证 (Credentials)')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'security'
                ? 'bg-[#F8F1DD] text-[#8F6300] border border-[#E4CE94]'
                : 'bg-white text-[#382B10] border border-[#D4AF37] hover:bg-[#FFFBF0]'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>{tx('كلمة سر المالك', '所有者密码')}</span>
          </button>
        </div>

        {/* Tab 1: All Guilds Bot Is In */}
        {activeTab === 'guilds' ? (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#7A5D1E] absolute start-3.5 top-3.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tx('ابحث باسم السيرفر أو المعرف (ID)...', '按服务器名称或 ID 搜索...')}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-white ps-10 pe-3.5 text-sm text-[#110D04] focus:border-[#B8860B] focus:outline-none"
                />
              </div>
              <GoldButton
                variant="secondary"
                onClick={() => void loadOverview()}
                loading={loadingOverview}
              >
                <RefreshCw className="w-4 h-4 text-[#9E7006]" />
                <span>{tx('تحديث السيرفرات', '刷新服务器列表')}</span>
              </GoldButton>
            </div>

            {loadingOverview && !overview ? (
              <SkeletonRows rows={5} />
            ) : filteredGuilds.length === 0 ? (
              <EmptyState
                title={tx('لا توجد سيرفرات مطابقة', '未找到匹配的服务器')}
                description={
                  overview?.guilds.length === 0
                    ? tx(
                        'البوت غير مضاف في أي سيرفر Discord حالياً أو لم يتم ضبط DISCORD_BOT_TOKEN.',
                        '机器人尚未加入任何 Discord 服务器，或尚未配置 DISCORD_BOT_TOKEN。',
                      )
                    : tx('جرّب البحث باسم أو رقم سيرفر مختلف.', '请尝试使用其他服务器名称或 ID 搜索。')
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredGuilds.map((g) => (
                  <LuxuryCard key={g.id} className="flex flex-col justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      {g.iconUrl ? (
                        <img
                          src={g.iconUrl}
                          alt={g.name}
                          className="w-12 h-12 rounded-xl border border-[#E5D6B2] object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#FAF4E1] border border-[#E5D6B2] flex items-center justify-center font-display font-bold text-[#9E7006] shrink-0">
                          {g.name.slice(0, 2)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-base font-bold text-[#110D04] truncate">{g.name}</h3>
                        <div className="mt-1 text-xs text-[#382B10] font-mono truncate" dir="ltr">
                          ID: {g.id}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2 py-0.5 rounded-lg bg-[#FFFBF0] border border-[#D4AF37] text-[#382B10]">
                            {tx('الأعضاء:', '成员：')}{' '}
                            <strong>{g.memberCount != null ? g.memberCount.toLocaleString('en-US') : '—'}</strong>
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-[#FFFBF0] border border-[#D4AF37] text-[#382B10] font-mono">
                            {tx('البادئة:', '前缀：')} {g.settings.prefix}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-[#FFFBF0] border border-[#D4AF37] text-[#382B10]">
                            {g.settings.language === 'en'
                              ? 'English'
                              : g.settings.language === 'fr'
                                ? 'Français'
                                : g.settings.language === 'zh'
                                  ? '简体中文'
                                  : g.settings.language === 'pt-BR'
                                    ? 'Português'
                                    : g.settings.language === 'vi'
                                      ? 'Tiếng Việt'
                                      : 'العربية'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#EED891] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#382B10] font-mono truncate" dir="ltr">
                        {g.ownerId ? `Owner: ${g.ownerId}` : 'Discord Guild'}
                      </span>
                      <GoldButton
                        variant="primary"
                        onClick={() => {
                          setSelectedGuildId(g.id);
                          setActiveTab('settings');
                        }}
                        className="px-4 text-xs"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>{tx('إعدادات البوت', '机器人设置')}</span>
                      </GoldButton>
                    </div>
                  </LuxuryCard>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === 'settings' ? (
          /* Tab 2: Bot Settings Inside Owner Panel */
          <div className="space-y-6">
            {/* Global Discord Presence */}
            <LuxuryCard>
              <form onSubmit={handleApplyGlobalPresence} className="space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-[#EED891]">
                  <Bot className="w-4 h-4 text-[#9E7006]" />
                  <div>
                    <h2 className="font-display text-base font-bold text-[#110D04]">{tx('حالة البوت العامة في Discord', 'Discord 全局机器人状态')}</h2>
                    <p className="text-xs text-[#382B10]">{tx('تحديث حالة الاتصال والنشاط الظاهرة للبوت عبر جميع السيرفرات.', '更新机器人在所有服务器中显示的在线与活动状态。')}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('حالة الاتصال', '在线状态')}</span>
                    <select
                      value={globalStatus}
                      onChange={(e) => setGlobalStatus(e.target.value as 'online' | 'idle' | 'dnd')}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04]"
                    >
                      <option value="online">{tx('متصل (Online)', '在线 (Online)')}</option>
                      <option value="idle">{tx('خامل (Idle)', '闲置 (Idle)')}</option>
                      <option value="dnd">{tx('عدم الإزعاج (Do Not Disturb)', '请勿打扰 (Do Not Disturb)')}</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('نوع النشاط', '活动类型')}</span>
                    <select
                      value={globalActivityType}
                      onChange={(e) => setGlobalActivityType(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04]"
                    >
                      <option value="WATCHING">{tx('يشاهد (Watching)', '正在观看 (Watching)')}</option>
                      <option value="PLAYING">{tx('يلعب (Playing)', '正在玩 (Playing)')}</option>
                      <option value="LISTENING">{tx('يستمع إلى (Listening)', '正在收听 (Listening)')}</option>
                      <option value="COMPETING">{tx('ينافس في (Competing)', '正在参与竞赛 (Competing)')}</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('نص الحالة', '状态文本')}</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={globalActivityText}
                      onChange={(e) => setGlobalActivityText(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04]"
                    />
                  </label>
                </div>

                <GoldButton type="submit" loading={savingPresence}>
                  <Activity className="w-4 h-4" />
                  <span>{tx('تطبيق الحالة الحية الآن', '立即应用实时状态')}</span>
                </GoldButton>
              </form>
            </LuxuryCard>

            {/* Per-Server Bot Settings */}
            <LuxuryCard className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EED891]">
                <div>
                  <h2 className="font-display text-base font-bold text-[#110D04]">{tx('إعدادات البوت حسب السيرفر', '按服务器配置机器人设置')}</h2>
                  <p className="text-xs text-[#382B10]">
                    {tx(
                      'اختر أي سيرفر مضاف فيه البوت لتعديل البادئة واللغة واللقب ولون البطاقات وقناة السجلات.',
                      '选择机器人所在的任意服务器以修改命令前缀、语言、昵称、嵌入卡片颜色及日志频道。',
                    )}
                  </p>
                </div>

                <select
                  value={selectedGuildId}
                  onChange={(e) => setSelectedGuildId(e.target.value)}
                  className="min-h-[44px] min-w-[240px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm font-semibold text-[#110D04]"
                >
                  {(overview?.guilds || []).length === 0 ? (
                    <option value="">{tx('لا توجد سيرفرات متاحة', '暂无可用服务器')}</option>
                  ) : (
                    (overview?.guilds || []).map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.id})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {loadingGuildSettings ? (
                <SkeletonRows rows={4} />
              ) : !guildSettings || !selectedGuildObj ? (
                <EmptyState
                  title={tx('اختر سيرفراً لتعديل إعدادات البوت', '请选择服务器以编辑机器人设置')}
                  description={tx(
                    'عندما يكون البوت مضافاً إلى سيرفر واحد على الأقل، يمكنك ضبط جميع إعداداته من هنا.',
                    '当机器人至少加入一个服务器后，您可以在此配置其所有设置。',
                  )}
                />
              ) : (
                <form onSubmit={handleSaveGuildSettings} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('بادئة الأوامر (Prefix)', '命令前缀 (Prefix)')}</span>
                      <input
                        type="text"
                        maxLength={5}
                        required
                        dir="ltr"
                        value={guildSettings.prefix}
                        onChange={(e) => setGuildSettings({ ...guildSettings, prefix: e.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm font-mono text-[#110D04]"
                      />
                    </label>

                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('لغة ردود البوت', '机器人回复语言')}</span>
                      <select
                        value={guildSettings.language}
                        onChange={(e) => setGuildSettings({ ...guildSettings, language: e.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04]"
                      >
                        <option value="ar">العربية</option>
                        <option value="fr">Français</option>
                        <option value="zh">简体中文 (Chinese)</option>
                        <option value="pt-BR">Português (Brasil)</option>
                        <option value="vi">Tiếng Việt</option>
                        <option value="en">English</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                        {tx('الاسم المستعار للبوت في السيرفر', '机器人在服务器中的昵称')}
                      </span>
                      <input
                        type="text"
                        maxLength={32}
                        value={guildSettings.bot_nickname}
                        onChange={(e) => setGuildSettings({ ...guildSettings, bot_nickname: e.target.value })}
                        placeholder="SABROBOT"
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04]"
                      />
                    </label>

                    <label className="block">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#382B10] mb-1.5">
                        <Palette className="w-3.5 h-3.5 text-[#9E7006]" />
                        <span>{tx('لون بطاقات البوت (Embed Color)', '机器人嵌入消息颜色 (Embed Color)')}</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={guildSettings.embed_color}
                          onChange={(e) => setGuildSettings({ ...guildSettings, embed_color: e.target.value })}
                          className="h-[44px] w-14 rounded-xl border border-[#D4AF37] bg-white p-1 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={guildSettings.embed_color}
                          onChange={(e) => setGuildSettings({ ...guildSettings, embed_color: e.target.value })}
                          className="flex-1 min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm font-mono text-[#110D04]"
                        />
                      </div>
                    </label>

                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('نوع حالة البوت', '机器人状态类型')}</span>
                      <select
                        value={guildSettings.activity_type}
                        onChange={(e) => setGuildSettings({ ...guildSettings, activity_type: e.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04]"
                      >
                        <option value="WATCHING">{tx('يشاهد (Watching)', '正在观看 (Watching)')}</option>
                        <option value="PLAYING">{tx('يلعب (Playing)', '正在玩 (Playing)')}</option>
                        <option value="LISTENING">{tx('يستمع إلى (Listening)', '正在收听 (Listening)')}</option>
                        <option value="COMPETING">{tx('ينافس في (Competing)', '正在参与竞赛 (Competing)')}</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('نص حالة البوت', '机器人状态文本')}</span>
                      <input
                        type="text"
                        maxLength={120}
                        value={guildSettings.activity_text}
                        onChange={(e) => setGuildSettings({ ...guildSettings, activity_text: e.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#110D04]"
                      />
                    </label>
                  </div>

                  <ChannelSelect
                    label={tx('قناة سجل الإشراف الافتراضية', '默认管理日志频道')}
                    value={guildSettings.mod_log_channel_id}
                    onChange={(val) => setGuildSettings({ ...guildSettings, mod_log_channel_id: val })}
                    channels={guildChannels}
                  />

                  <GoldButton type="submit" loading={savingSettings}>
                    <Save className="w-4 h-4" />
                    <span>{tx('حفظ ومزامنة إعدادات السيرفر', '保存并同步服务器设置')}</span>
                  </GoldButton>
                </form>
              )}
            </LuxuryCard>
          </div>
        ) : activeTab === 'credentials' ? (
          /* Tab 3: Bot Credentials (Bot Token, Client Secret, Client ID) */
          <LuxuryCard className="max-w-2xl space-y-5">
            <form onSubmit={handleSaveCredentials} className="space-y-5">
              <div className="flex items-start gap-3.5 pb-3 border-b border-[#EED891]">
                <div className="w-10 h-10 rounded-xl bg-[#FAF4E1] border border-[#E4CE94] flex items-center justify-center shrink-0">
                  <Key className="w-5 h-5 text-[#9E7006]" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[#110D04]">
                    {tx('بيانات واعتماديات البوت (Discord Credentials)', 'Discord 机器人凭证与密钥')}
                  </h2>
                  <p className="text-xs text-[#382B10] mt-0.5 leading-relaxed">
                    {tx(
                      'التحكم المباشر في توكن البوت ومعرف التطبيق والمفتاح السري للعميل، مع الحفظ التلقائي وإعادة الاتصال المباشر.',
                      '直接配置 Bot Token、Client Secret 及 Client ID，保存后自动连接生效。',
                    )}
                  </p>
                </div>
              </div>

              {loadingCreds ? (
                <SkeletonRows rows={3} />
              ) : (
                <>
                  {/* Field 1: DISCORD_BOT_TOKEN */}
                  <label className="block">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-[#382B10]">
                        {tx('توكن البوت (Token du bot - DISCORD_BOT_TOKEN)', '机器人令牌 (Token du bot)')}
                      </span>
                      <span className="text-[11px] text-[#9E7006] font-medium">
                        {tx('إعادة اتصال فوري عند التغيير', '修改后立即重连')}
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type={showBotToken ? 'text' : 'password'}
                        required
                        value={botTokenInput}
                        onChange={(e) => setBotTokenInput(e.target.value)}
                        placeholder="MTU3MDg2Nzc5MDMwNTMwNDY1Ng..."
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 pe-11 text-xs font-mono text-[#110D04]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowBotToken((v) => !v)}
                        aria-label={showBotToken ? tx('إخفاء التوكن', '隐藏令牌') : tx('إظهار التوكن', '显示令牌')}
                        className="absolute end-2.5 top-2.5 p-1.5 text-[#7A5D1E] hover:text-[#110D04] cursor-pointer"
                      >
                        {showBotToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-[#382B10]">
                      {tx(
                        'توكن البوت السري الخاص بربط البوت بالـ Discord Gateway وإرسال الأوامر والتذاكر والترحيب.',
                        '用于连接 Discord Gateway 的 Bot Token。',
                      )}
                    </p>
                  </label>

                  {/* Field 2: DISCORD_CLIENT_SECRET */}
                  <label className="block">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-[#382B10]">
                        {tx('المفتاح السري للعميل (Clé secrète du client - DISCORD_CLIENT_SECRET)', '客户端密钥 (Clé secrète du client)')}
                      </span>
                      <span className="text-[11px] text-[#9E7006] font-medium">
                        OAuth2 Client Secret
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type={showClientSecret ? 'text' : 'password'}
                        value={clientSecretInput}
                        onChange={(e) => setClientSecretInput(e.target.value)}
                        placeholder="Clé secrète du client (Client Secret)..."
                        className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 pe-11 text-xs font-mono text-[#110D04]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowClientSecret((v) => !v)}
                        aria-label={showClientSecret ? tx('إخفاء المفتاح', '隐藏密钥') : tx('إظهار المفتاح', '显示密钥')}
                        className="absolute end-2.5 top-2.5 p-1.5 text-[#7A5D1E] hover:text-[#110D04] cursor-pointer"
                      >
                        {showClientSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-[#382B10]">
                      {tx(
                        'المفتاح السري للعميل من تبويب OAuth2 في Discord Developer Portal لتسجيل دخول مدراء السيرفرات.',
                        'Discord Developer Portal > OAuth2 中的 Client Secret。',
                      )}
                    </p>
                  </label>

                  {/* Field 3: DISCORD_CLIENT_ID */}
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#382B10] mb-1.5">
                      {tx(
                        'معرف العميل والتطبيق (Identifiant du client / Identifiant d\'application - DISCORD_CLIENT_ID)',
                        '客户端 / 应用 ID (Client ID / Application ID)',
                      )}
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      required
                      value={clientIdInput}
                      onChange={(e) => setClientIdInput(e.target.value)}
                      placeholder="1582869898319757497"
                      className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-xs font-mono text-[#110D04]"
                    />
                    <p className="mt-1 text-[11px] text-[#382B10]">
                      {tx(
                        'معرف التطبيق (Application ID / Client ID) الخاص بالبوت لتوليد روابط دعوة البوت وتسجيل الدخول.',
                        'Discord Application ID，用于生成邀请链接和 OAuth2 登录。',
                      )}
                    </p>
                  </label>

                  <GoldButton type="submit" loading={savingCreds}>
                    <Save className="w-4 h-4" />
                    <span>{tx('حفظ وتطبيق بيانات البوت فوراً', '保存并立即应用凭证')}</span>
                  </GoldButton>
                </>
              )}
            </form>
          </LuxuryCard>
        ) : (
          /* Tab 4: Owner Security */
          <LuxuryCard className="max-w-xl">
            <form onSubmit={handleChangeOwnerPassword} className="space-y-4">
              <div className="flex items-start gap-3 pb-3 border-b border-[#EED891]">
                <div className="w-10 h-10 rounded-xl bg-[#FAF4E1] border border-[#E4CE94] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-[#9E7006]" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[#110D04]">{tx('تغيير كلمة سر مالك البوت', '更改机器人所有者密码')}</h2>
                  <p className="text-xs text-[#382B10]">
                    {tx('تُستخدم هذه الكلمة حصراً للدخول إلى منطقة مالك البوت المخفية.', '此密码仅用于进入隐藏的机器人所有者控制区。')}
                  </p>
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('كلمة السر الحالية', '当前密码')}</span>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={curPass}
                  onChange={(e) => setCurPass(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm text-[#110D04]"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('كلمة السر الجديدة', '新密码')}</span>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={4}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 pe-11 text-sm text-[#110D04]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? tx('إخفاء كلمة السر', '隐藏密码') : tx('إظهار كلمة السر', '显示密码')}
                    className="absolute end-2.5 top-2.5 p-1.5 text-[#7A5D1E] hover:text-[#110D04] cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <label className="block">
                <span className="block text-xs font-semibold text-[#382B10] mb-1.5">{tx('تأكيد كلمة السر الجديدة', '确认新密码')}</span>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#FFFFFF] px-3.5 text-sm text-[#110D04]"
                />
              </label>

              <GoldButton type="submit" loading={changingPass}>
                <KeyRound className="w-4 h-4" />
                <span>{tx('تحديث كلمة سر المالك', '更新所有者密码')}</span>
              </GoldButton>
            </form>
          </LuxuryCard>
        )}
      </main>
    </div>
  );
}
