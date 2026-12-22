import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './lib/api.ts';
import { LanguageProvider, useI18n } from './lib/i18n.tsx';
import { DashboardLayout } from './components/DashboardLayout.tsx';
import { SkeletonRows } from './components/UiPrimitives.tsx';
import { PublicLandingPage } from './pages/PublicLandingPage.tsx';
import { ServerSelectPage } from './pages/ServerSelectPage.tsx';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { AiControlCenterPage } from './pages/AiControlCenterPage.tsx';
import { AiServerManagerPage } from './pages/AiServerManagerPage.tsx';
import { AiServerBuilderPage } from './pages/AiServerBuilderPage.tsx';
import { AiAssistantPage } from './pages/AiAssistantPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { StorePage } from './pages/StorePage.tsx';
import { LevelsPage } from './pages/LevelsPage.tsx';
import { EconomyPage } from './pages/EconomyPage.tsx';
import { GiveawaysPage } from './pages/GiveawaysPage.tsx';
import { SuggestionsPage } from './pages/SuggestionsPage.tsx';
import { ApplicationsPage } from './pages/ApplicationsPage.tsx';
import { ReviewsPage } from './pages/ReviewsPage.tsx';
import { EventsPage } from './pages/EventsPage.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';
import { TicketsPage } from './pages/TicketsPage.tsx';
import { AutoRepliesPage } from './pages/AutoRepliesPage.tsx';
import { CustomCommandsPage } from './pages/CustomCommandsPage.tsx';
import { AnnouncementsPage } from './pages/AnnouncementsPage.tsx';
import { ProtectionPage } from './pages/ProtectionPage.tsx';
import { ModerationPage } from './pages/ModerationPage.tsx';
import { ChannelsPage } from './pages/ChannelsPage.tsx';
import { RolesPage } from './pages/RolesPage.tsx';
import { LogsPage } from './pages/LogsPage.tsx';
import { BackupsPage } from './pages/BackupsPage.tsx';
import { AiAutopilotPage } from './pages/AiAutopilotPage.tsx';
import { OwnerSecretZonePage } from './pages/OwnerSecretZonePage.tsx';
import { OwnerPanelPage } from './pages/OwnerPanelPage.tsx';
import type { AuthUser, DashboardPageId, ManageableGuild, SystemStatus } from './types.ts';

const VALID_PAGES: ReadonlySet<DashboardPageId> = new Set([
  'overview',
  'ai-control-center',
  'ai-server-manager',
  'ai-builder',
  'ai-assistant',
  'analytics',
  'store',
  'levels',
  'economy',
  'giveaways',
  'suggestions',
  'applications',
  'reviews',
  'events',
  'welcome',
  'tickets',
  'auto-replies',
  'custom-commands',
  'announcements',
  'protection',
  'moderation',
  'channels',
  'roles',
  'logs',
  'backups',
  'ai-autopilot',
]);

function getRequestedPageFromUrl(): DashboardPageId | null {
  try {
    const param = new URLSearchParams(window.location.search).get('page') as DashboardPageId | null;
    if (param && VALID_PAGES.has(param)) return param;
  } catch {
    // ignore URL parse error
  }
  return null;
}

function isOwnerUrlActive(): boolean {
  try {
    const path = window.location.pathname.replace(/\/+$/, '');
    return path === '/owner' || window.location.hash === '#owner';
  } catch {
    return false;
  }
}

function isDashboardUrlActive(): boolean {
  try {
    const path = window.location.pathname.replace(/\/+$/, '');
    return (
      path === '/dashboard' ||
      path.startsWith('/dashboard/') ||
      window.location.hash === '#dashboard' ||
      getRequestedPageFromUrl() !== null
    );
  } catch {
    return false;
  }
}

function AppShell() {
  const { hydrateUserLang } = useI18n();
  const [booting, setBooting] = useState(true);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [selectedGuild, setSelectedGuild] = useState<ManageableGuild | null>(null);
  const [activePage, setActivePage] = useState<DashboardPageId>(() => getRequestedPageFromUrl() ?? 'overview');
  const [backupRestoreTargetId, setBackupRestoreTargetId] = useState<number | null>(null);
  const [ownerMode, setOwnerMode] = useState<boolean>(() => isOwnerUrlActive());
  const [dashboardRoute, setDashboardRoute] = useState<boolean>(() => isDashboardUrlActive());

  const openOwnerPanel = useCallback(() => {
    setOwnerMode(true);
    try {
      if (window.location.pathname !== '/owner') {
        window.history.pushState({}, '', '/owner');
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const exitOwnerPanel = useCallback(() => {
    setOwnerMode(false);
    try {
      if (window.location.pathname === '/owner' || window.location.hash === '#owner') {
        if (user) {
          window.history.pushState({}, '', '/dashboard');
          setDashboardRoute(true);
        } else {
          window.history.pushState({}, '', '/');
          setDashboardRoute(false);
        }
      }
    } catch {
      // ignore history errors
    }
  }, [user]);

  useEffect(() => {
    const handleOpenOwner = () => {
      openOwnerPanel();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toUpperCase() === 'M') {
        e.preventDefault();
        openOwnerPanel();
      }
    };
    const handlePop = () => {
      setOwnerMode(isOwnerUrlActive());
      setDashboardRoute(isDashboardUrlActive());
    };
    window.addEventListener('sabrobot:open-owner', handleOpenOwner);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePop);
    window.addEventListener('hashchange', handlePop);
    return () => {
      window.removeEventListener('sabrobot:open-owner', handleOpenOwner);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePop);
      window.removeEventListener('hashchange', handlePop);
    };
  }, [openOwnerPanel]);

  const enterDashboard = useCallback(() => {
    setDashboardRoute(true);
    try {
      if (window.location.pathname !== '/dashboard') {
        window.history.pushState({}, '', '/dashboard');
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    try {
      const [sys, auth] = await Promise.all([
        apiFetch<SystemStatus>('/api/system/status'),
        apiFetch<{ connected: boolean; user: AuthUser | null }>('/api/auth/status'),
      ]);
      setSystemStatus(sys);
      if (auth.connected && auth.user) {
        setUser(auth.user);
        hydrateUserLang(auth.user.language);
        return true;
      }
      setUser(null);
      return false;
    } catch {
      setUser(null);
      return false;
    } finally {
      setBooting(false);
    }
  }, [hydrateUserLang]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession, dashboardRoute]);

  const handleAuthenticated = useCallback(async () => {
    const ok = await refreshSession();
    if (ok) {
      enterDashboard();
    }
  }, [enterDashboard, refreshSession]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore logout error
    }
    setUser(null);
    setSelectedGuild(null);
    setActivePage('overview');
    setDashboardRoute(false);
    try {
      if (window.location.pathname !== '/') {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // ignore history errors
    }
  };

  if (ownerMode) {
    return <OwnerPanelPage onExit={exitOwnerPanel} />;
  }

  if (dashboardRoute && booting) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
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

  // Single Unified Public + Login Screen (no second duplicate login landing page)
  if (!dashboardRoute || !user) {
    return (
      <PublicLandingPage
        systemStatus={systemStatus}
        isAuthenticated={Boolean(user)}
        onAuthenticated={handleAuthenticated}
        onEnterDashboard={enterDashboard}
      />
    );
  }

  // Manageable Discord Server Selection (Admin / Manage Server verified)
  if (!selectedGuild) {
    return (
      <ServerSelectPage
        user={user}
        systemStatus={systemStatus}
        onSelectGuild={(guild, initialPage) => {
          setSelectedGuild(guild);
          setActivePage(initialPage ?? getRequestedPageFromUrl() ?? 'overview');
        }}
        onLogout={() => void handleLogout()}
      />
    );
  }

  if (activePage === 'ai-autopilot') {
    return (
      <AiAutopilotPage
        guild={selectedGuild}
        onBack={() => setActivePage('overview')}
      />
    );
  }

  return (
    <DashboardLayout
      user={user}
      guild={selectedGuild}
      activePage={activePage}
      onNavigate={(page) => {
        if (page === 'owner-secret-zone' && !user.isBotOwner) return;
        if (page !== 'backups') setBackupRestoreTargetId(null);
        setActivePage(page);
      }}
      onSwitchServer={() => {
        setSelectedGuild(null);
        setActivePage('overview');
      }}
      onLogout={() => void handleLogout()}
    >
      {activePage === 'overview' ? (
        <OverviewPage guild={selectedGuild} onNavigate={setActivePage} />
      ) : activePage === 'ai-control-center' ? (
        <AiControlCenterPage
          guild={selectedGuild}
          systemStatus={systemStatus}
          onNavigateToModule={(modId) => {
            const pageMap: Record<string, DashboardPageId> = {
              anti_hackers: 'protection',
              welcome_cards: 'welcome',
              ticket_system: 'tickets',
              economy_xp: 'economy',
              store_shop: 'store',
              suggestions: 'suggestions',
              reviews: 'reviews',
              auto_replies: 'auto-replies',
              custom_commands: 'custom-commands',
              audit_logs: 'logs',
            };
            const targetPage = pageMap[modId];
            if (targetPage) setActivePage(targetPage);
          }}
        />
      ) : activePage === 'ai-server-manager' ? (
        <AiServerManagerPage guild={selectedGuild} user={user} />
      ) : activePage === 'owner-secret-zone' && user.isBotOwner ? (
        <OwnerSecretZonePage guild={selectedGuild} user={user} />
      ) : activePage === 'ai-builder' ? (
        <AiServerBuilderPage guild={selectedGuild} systemStatus={systemStatus} />
      ) : activePage === 'ai-assistant' ? (
        <AiAssistantPage guild={selectedGuild} systemStatus={systemStatus} />
      ) : activePage === 'analytics' ? (
        <AnalyticsPage guild={selectedGuild} />
      ) : activePage === 'store' ? (
        <StorePage guild={selectedGuild} />
      ) : activePage === 'levels' ? (
        <LevelsPage guild={selectedGuild} />
      ) : activePage === 'economy' ? (
        <EconomyPage guild={selectedGuild} />
      ) : activePage === 'giveaways' ? (
        <GiveawaysPage guild={selectedGuild} />
      ) : activePage === 'suggestions' ? (
        <SuggestionsPage guild={selectedGuild} />
      ) : activePage === 'applications' ? (
        <ApplicationsPage guild={selectedGuild} />
      ) : activePage === 'reviews' ? (
        <ReviewsPage guild={selectedGuild} />
      ) : activePage === 'events' ? (
        <EventsPage guild={selectedGuild} />
      ) : activePage === 'welcome' ? (
        <WelcomePage guild={selectedGuild} />
      ) : activePage === 'tickets' ? (
        <TicketsPage guild={selectedGuild} />
      ) : activePage === 'auto-replies' ? (
        <AutoRepliesPage guild={selectedGuild} />
      ) : activePage === 'custom-commands' ? (
        <CustomCommandsPage guild={selectedGuild} />
      ) : activePage === 'announcements' ? (
        <AnnouncementsPage guild={selectedGuild} />
      ) : activePage === 'protection' ? (
        <ProtectionPage
          guild={selectedGuild}
          onNavigateBackupPreview={(backupId) => {
            setBackupRestoreTargetId(backupId);
            setActivePage('backups');
          }}
        />
      ) : activePage === 'moderation' ? (
        <ModerationPage guild={selectedGuild} />
      ) : activePage === 'channels' ? (
        <ChannelsPage guild={selectedGuild} />
      ) : activePage === 'roles' ? (
        <RolesPage guild={selectedGuild} />
      ) : activePage === 'logs' ? (
        <LogsPage guild={selectedGuild} />
      ) : (
        <BackupsPage
          guild={selectedGuild}
          initialPreviewBackupId={backupRestoreTargetId}
          onClearInitialPreview={() => setBackupRestoreTargetId(null)}
        />
      )}
    </DashboardLayout>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppShell />
    </LanguageProvider>
  );
}
