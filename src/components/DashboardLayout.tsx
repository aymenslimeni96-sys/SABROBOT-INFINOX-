import { useState, type ReactNode } from 'react';
import {
  Activity,
  ArchiveRestore,
  ArrowLeftRight,
  Award,
  Bot,
  CalendarClock,
  ClipboardList,
  Coins,
  Cpu,
  Gift,
  Hash,
  LayoutDashboard,
  Lightbulb,
  LockKeyhole,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareReply,
  ScrollText,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Terminal,
  Ticket,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { LanguageSwitcher, useI18n } from '../lib/i18n.tsx';
import { SabrobotBrand } from './UiPrimitives.tsx';
import type { AuthUser, DashboardPageId, ManageableGuild } from '../types.ts';

interface NavGroupDef {
  titleKey: string;
  items: Array<{ id: DashboardPageId; labelKey: string; icon: typeof LayoutDashboard }>;
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    titleKey: 'navGroupCommand',
    items: [
      { id: 'overview', labelKey: 'navOverview', icon: LayoutDashboard },
      { id: 'ai-control-center', labelKey: 'navAiControlCenter', icon: Cpu },
      { id: 'ai-server-manager', labelKey: 'navAiServerManager', icon: Wrench },
      { id: 'ai-builder', labelKey: 'navAiBuilder', icon: Sparkles },
      { id: 'ai-assistant', labelKey: 'navAiAssistant', icon: Bot },
      { id: 'analytics', labelKey: 'navAnalytics', icon: Activity },
    ],
  },
  {
    titleKey: 'navGroupStore',
    items: [
      { id: 'store', labelKey: 'navStore', icon: ShoppingBag },
      { id: 'levels', labelKey: 'navLevels', icon: Award },
      { id: 'economy', labelKey: 'navEconomy', icon: Coins },
    ],
  },
  {
    titleKey: 'navGroupCommunity',
    items: [
      { id: 'giveaways', labelKey: 'navGiveaways', icon: Gift },
      { id: 'suggestions', labelKey: 'navSuggestions', icon: Lightbulb },
      { id: 'applications', labelKey: 'navApplications', icon: ClipboardList },
      { id: 'reviews', labelKey: 'navReviews', icon: Star },
      { id: 'events', labelKey: 'navEvents', icon: CalendarClock },
    ],
  },
  {
    titleKey: 'navGroupAutomation',
    items: [
      { id: 'welcome', labelKey: 'navWelcome', icon: UserPlus },
      { id: 'tickets', labelKey: 'navTickets', icon: Ticket },
      { id: 'auto-replies', labelKey: 'navAutoReplies', icon: MessageSquareReply },
      { id: 'custom-commands', labelKey: 'navCustomCommands', icon: Terminal },
      { id: 'announcements', labelKey: 'navAnnouncements', icon: Megaphone },
    ],
  },
  {
    titleKey: 'navGroupSecurity',
    items: [
      { id: 'protection', labelKey: 'navProtection', icon: ShieldAlert },
      { id: 'moderation', labelKey: 'navModeration', icon: ShieldCheck },
      { id: 'channels', labelKey: 'navChannels', icon: Hash },
      { id: 'roles', labelKey: 'navRoles', icon: Users },
      { id: 'logs', labelKey: 'navLogs', icon: ScrollText },
      { id: 'backups', labelKey: 'navBackups', icon: ArchiveRestore },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function DashboardLayout({
  user,
  guild,
  activePage,
  onNavigate,
  onSwitchServer,
  onLogout,
  children,
}: {
  user: AuthUser;
  guild: ManageableGuild;
  activePage: DashboardPageId;
  onNavigate: (page: DashboardPageId) => void;
  onSwitchServer: () => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav =
    activePage === 'owner-secret-zone' && user.isBotOwner
      ? { id: 'owner-secret-zone' as DashboardPageId, labelKey: 'navOwnerSecret', icon: LockKeyhole }
      : ALL_NAV_ITEMS.find((n) => n.id === activePage) || ALL_NAV_ITEMS[0];

  const handleSelectNav = (id: DashboardPageId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const renderNavGroups = (isMobile: boolean) => (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => handleSelectNav('ai-autopilot')}
        className={`sbr-ap-entry-btn w-full ${isMobile ? 'min-h-[50px]' : 'min-h-[48px]'} px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4A13A] ${
          activePage === 'ai-autopilot' ? 'sbr-ap-entry-btn-active' : ''
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-[#D4A13A]/50 bg-[#1B150A]">
            <Shield className="w-4 h-4 text-[#E7BC5B]" />
          </span>
          <span className="min-w-0 text-start">
            <span className="block font-display text-xs font-extrabold tracking-wide text-[#F3D58D] truncate">
              SABROBOT AI AUTOPILOT
            </span>
          </span>
        </span>
        <span className="w-2 h-2 rounded-full bg-[#E7BC5B] shrink-0" aria-hidden="true" />
      </button>

      {NAV_GROUPS.map((group) => (
        <div key={group.titleKey} className="space-y-1">
          <div className="px-3 text-[11px] font-extrabold text-[#9E7006] tracking-wide">
            {t(group.titleKey)}
          </div>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full ${isMobile ? 'min-h-[44px]' : 'min-h-[40px]'} px-3 py-2 rounded-xl flex items-center gap-2.5 text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'royal-gold-gradient text-white border border-[#8F6300]/70'
                    : 'text-[#382B10] hover:bg-[#FFFBF0] hover:text-[#110D04] border border-transparent hover:border-[#D4AF37]/40'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#B8860B]'}`} />
                <span className="truncate">{t(item.labelKey)}</span>
              </button>
            );
          })}
        </div>
      ))}

      {user.isBotOwner ? (
        <div className="pt-3 border-t border-[#E8C5CC] space-y-1">
          <button
            type="button"
            onClick={() => handleSelectNav('owner-secret-zone')}
            className={`w-full ${isMobile ? 'min-h-[44px]' : 'min-h-[40px]'} px-3 py-2 rounded-xl flex items-center gap-2.5 text-xs font-extrabold tracking-wide transition-all cursor-pointer whitespace-nowrap ${
              activePage === 'owner-secret-zone'
                ? 'bg-[#9F1239] text-white border border-[#881337]'
                : 'text-[#9F1239] bg-[#FFF5F7] hover:bg-[#FFE4E6] border border-[#F43F5E]/35'
            }`}
          >
            <LockKeyhole className={`w-4 h-4 shrink-0 ${activePage === 'owner-secret-zone' ? 'text-white' : 'text-[#9F1239]'}`} />
            <span className="truncate">OWNER SECRET ZONE</span>
          </button>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-[#110D04] flex">
      {/* Desktop Sidebar (Adapts automatically to RTL / LTR via border-e) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:shrink-0 border-e-[1.5px] border-[#D4AF37] bg-white sticky top-0 h-screen">
        {/* Royal Brand Header */}
        <div className="h-16 px-4 border-b border-[#D4AF37]/50 flex items-center justify-between gap-2 shrink-0 bg-white">
          <SabrobotBrand size={36} compact />
          <button
            type="button"
            onClick={onSwitchServer}
            title={t('switchServer')}
            className="text-xs font-extrabold text-[#9E7006] hover:text-[#7A5402] whitespace-nowrap cursor-pointer px-2 py-1 rounded-lg hover:bg-[#FFFBF0]"
          >
            {t('servers')}
          </button>
        </div>

        {/* Selected Guild Header */}
        <div className="px-4 py-3.5 border-b border-[#D4AF37]/45 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {guild.iconUrl ? (
              <img
                src={guild.iconUrl}
                alt={guild.name}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover border-[1.5px] border-[#D4AF37] shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl royal-gold-gradient flex items-center justify-center font-display font-bold text-white shrink-0">
                {guild.name.slice(0, 2)}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[#110D04] truncate">{guild.name}</div>
              <div className="text-[11px] text-[#382B10] font-mono truncate">{guild.id}</div>
            </div>
          </div>
        </div>

        {/* Grouped Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4">{renderNavGroups(false)}</nav>

        {/* Language & User Footer */}
        <div className="p-3 border-t border-[#D4AF37]/50 space-y-2.5 bg-white shrink-0">
          <div className="flex justify-center">
            <LanguageSwitcher />
          </div>
          <div className="pt-2 border-t border-[#D4AF37]/35 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.globalName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full border-[1.5px] border-[#D4AF37] shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full royal-gold-gradient flex items-center justify-center text-xs font-bold text-white shrink-0">
                  {user.username.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#110D04] truncate">{user.globalName}</div>
                <div className="text-[11px] font-mono text-[#382B10] truncate">@{user.username}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title={t('logout')}
              className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#382B10] hover:text-[#9F1239] hover:bg-[#FFF5F7] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Compact 56px on Android mobile <= 15% cap, 64px on desktop) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-xs border-b-[1.5px] border-[#D4AF37] px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#110D04] hover:bg-[#FFFBF0] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden flex items-center gap-1.5 shrink-0">
              <span className="font-display text-sm font-extrabold text-[#110D04]">SABROBOT</span>
              <span className="text-sm leading-none" aria-label="China">🇨🇳</span>
              <span className="text-[#D4AF37]" aria-hidden="true">·</span>
            </div>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="hidden lg:inline text-[#382B10] font-semibold truncate max-w-[180px]">{guild.name}</span>
              <span className="hidden lg:inline text-[#D4AF37]" aria-hidden="true">/</span>
              <span className="font-display font-extrabold text-[#110D04] truncate">{t(currentNav.labelKey)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block lg:hidden">
              <LanguageSwitcher compact />
            </div>
            <div className="hidden lg:block">
              <LanguageSwitcher compact />
            </div>
            <button
              type="button"
              onClick={onSwitchServer}
              className="min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl border-[1.5px] border-[#D4AF37] bg-white text-xs font-extrabold text-[#110D04] hover:bg-[#FFFBF0] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#B8860B]" />
              <span className="hidden sm:inline">{t('switchServer')}</span>
              <span className="sm:hidden">{t('servers')}</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-8 py-5 sm:py-8 overflow-x-hidden bg-white">
          {children}
        </main>
      </div>

      {/* Android / Mobile Slide-Over Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#110D04]/35 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-80 max-w-[86vw] bg-white h-full border-e-[1.5px] border-[#D4AF37] flex flex-col shadow-xl z-10">
            <div className="h-14 px-4 border-b border-[#D4AF37]/50 flex items-center justify-between shrink-0 bg-white">
              <SabrobotBrand size={32} compact />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t('close')}
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#382B10] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-3 border-b border-[#D4AF37]/40 bg-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {guild.iconUrl ? (
                  <img
                    src={guild.iconUrl}
                    alt={guild.name}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-xl object-cover border-[1.5px] border-[#D4AF37] shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-xl royal-gold-gradient flex items-center justify-center font-display font-bold text-white shrink-0">
                    {guild.name.slice(0, 2)}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-[#110D04] truncate">{guild.name}</div>
                  <div className="text-[11px] font-bold text-[#9E7006]">{t('serverDashboard')}</div>
                </div>
              </div>
            </div>

            <div className="px-3 py-2.5 border-b border-[#D4AF37]/40 flex justify-center bg-white shrink-0">
              <LanguageSwitcher />
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3">{renderNavGroups(true)}</nav>

            <div className="p-3.5 border-t border-[#D4AF37]/50 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-bold text-[#110D04] truncate">{user.globalName}</span>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[44px] px-3 rounded-xl border border-[#E8C5CC] text-xs font-bold text-[#9F1239] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{t('exitShort')}</span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
