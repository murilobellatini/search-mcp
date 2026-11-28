import { useCallback, useEffect, useState } from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import { Crown, Lock, LogIn, LogOut, Moon, ShieldCheck, Sun, UserCheck } from 'lucide-react';
import { ArchitectureDeck } from './components/ArchitectureDeck.tsx';
import {
  AuthGatePanel,
  type AccessTier,
  type AuthStatusState,
} from './components/AuthGatePanel.tsx';
import { ConnectAiGuide } from './components/ConnectAiGuide.tsx';
import {
  LandingPage,
  type NavigationTarget,
  type RecordedSearchEvent,
} from './components/LandingPage.tsx';
import { McpInspector } from './components/McpInspector.tsx';
import { OwnerTabBanner } from './components/OwnerTabBanner.tsx';
import { PrePublishRemovalPanel } from './components/PrePublishRemovalPanel.tsx';
import { SearchPlayground } from './components/SearchPlayground.tsx';
import { SearchMetricsPanel } from './components/SearchMetricsPanel.tsx';
import { SetupHealthExport } from './components/SetupHealthExport.tsx';
import { SourcesAndCache } from './components/SourcesAndCache.tsx';
import { SwaggerExplorer } from './components/SwaggerExplorer.tsx';
import {
  auth,
  OWNER_EMAIL,
  signInWithGooglePopup,
  signOutFirebase,
} from './firebase.ts';
import {
  ensureUserProfile,
  recordSearchUsage,
  subscribeUserProfile,
  type UserUsageProfile,
} from './lib/usageTracker.ts';

type NavTab = 'overview' | 'swagger' | 'router' | 'setup' | 'connect' | 'deck';
export type ThemeMode = 'light' | 'dark';

const NAV_ITEMS: Array<{ id: NavTab; label: string; ownerRemove?: boolean }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'swagger', label: 'Swagger' },
  { id: 'router', label: 'Router' },
  { id: 'connect', label: 'Connect AI' },
  { id: 'setup', label: 'Setup & Health', ownerRemove: true },
  { id: 'deck', label: 'Pitch & Deck', ownerRemove: true },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavigationTarget>('overview');
  const [setupSubTab, setSetupSubTab] = useState<'health' | 'mcp' | 'sources' | 'cleanup'>('health');
  const [mcpTriggerToken, setMcpTriggerToken] = useState(0);

  // Auth state: optional owner passcode token + Firebase Google Auth ID token (held in memory only)
  const [passcodeToken, setPasscodeToken] = useState<string | null>(null);
  const [firebaseToken, setFirebaseToken] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [userUsage, setUserUsage] = useState<UserUsageProfile | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [authStatus, setAuthStatus] = useState<AuthStatusState>({
    protected: false,
    envConfigured: false,
    claimed: false,
    mcpTokenConfigured: false,
    blockedRequests: 0,
    authenticated: false,
    tier: 'anonymous',
    firebaseAuthEnabled: true,
    limits: {
      anonymousPerMin: 8,
      userPerMin: 25,
      ownerPerMin: 120,
    },
  });
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('search-mcp-mode');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', themeMode === 'dark');
    root.removeAttribute('data-skin');
    try {
      window.localStorage.setItem('search-mcp-mode', themeMode);
      window.localStorage.removeItem('search-mcp-skin');
    } catch {
      // Storage unavailable
    }
  }, [themeMode]);

  // Listen to Firebase Google Auth and keep the latest ID token refreshed
  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const idToken = await user.getIdToken();
          setFirebaseToken(idToken);
        } catch {
          setFirebaseToken(null);
        }
      } else {
        setFirebaseToken(null);
        setUserUsage(null);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Ensure Firestore user profile + subscribe to live usage counters once authenticated & verified
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) {
      setUserUsage(null);
      return;
    }

    let cancelled = false;
    let unsubProfile: (() => void) | null = null;

    void (async () => {
      try {
        await ensureUserProfile(firebaseUser);
        if (!cancelled) {
          unsubProfile = subscribeUserProfile(firebaseUser.uid, (profile) => {
            if (!cancelled) setUserUsage(profile);
          });
        }
      } catch (err) {
        if (!cancelled) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();

    return () => {
      cancelled = true;
      if (unsubProfile) unsubProfile();
    };
  }, [authReady, firebaseUser]);

  const effectiveAuthToken = passcodeToken || firebaseToken;

  const refreshAuthStatus = useCallback(async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : effectiveAuthToken;
    try {
      const res = await fetch('/api/auth/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = (await res.json()) as AuthStatusState;
        setAuthStatus(json);
        if (!json.authenticated && token && passcodeToken && token === passcodeToken) {
          setPasscodeToken(null);
        }
      }
    } catch {
      // Ignore network error during status probe
    }
  }, [effectiveAuthToken, passcodeToken]);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  if (fatalError) {
    throw fatalError;
  }

  const effectiveTier: AccessTier =
    passcodeToken
      ? 'owner'
      : authStatus.tier && authStatus.tier !== 'anonymous'
        ? authStatus.tier
        : firebaseUser?.emailVerified && firebaseUser.email?.toLowerCase() === OWNER_EMAIL
          ? 'owner'
          : firebaseUser?.emailVerified
            ? 'user'
            : 'anonymous';

  const isSignedIn = Boolean(firebaseUser) || Boolean(passcodeToken);
  const signedInEmail = firebaseUser?.email ?? authStatus.email ?? null;

  async function handleGoogleSignIn() {
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      const cred = await signInWithGooglePopup();
      const token = await cred.user.getIdToken();
      setFirebaseToken(token);
      setShowAuthModal(false);
      await refreshAuthStatus(token);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setGoogleError(null);
      } else {
        setGoogleError(err instanceof Error ? err.message : 'Google sign-in failed');
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  function handlePasscodeAuthSuccess(token: string, nextStatus: AuthStatusState) {
    setPasscodeToken(token);
    setAuthStatus(nextStatus);
    setShowAuthModal(false);
  }

  async function handleLogout() {
    const currentPasscode = passcodeToken;
    setPasscodeToken(null);
    setFirebaseToken(null);
    setUserUsage(null);
    try {
      if (auth.currentUser) {
        await signOutFirebase();
      }
      if (currentPasscode) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${currentPasscode}` },
        });
      }
    } finally {
      void refreshAuthStatus(null);
    }
  }

  function handleSearchRecorded(event: RecordedSearchEvent) {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    void recordSearchUsage(firebaseUser, event, userUsage).catch((err) => {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    });
  }

  function handleNavigate(target: NavigationTarget) {
    setShowAuthModal(false);
    if (target === 'mcp') {
      setActiveTab('setup');
      setSetupSubTab('mcp');
      return;
    }
    if (target === 'setup') {
      setActiveTab('setup');
      setSetupSubTab('health');
      return;
    }
    setActiveTab(target);
  }

  function handleTestMcpHost() {
    setShowAuthModal(false);
    setActiveTab('setup');
    setSetupSubTab('mcp');
    setMcpTriggerToken((prev) => prev + 1);
  }

  const currentNavId: NavTab = activeTab === 'mcp' ? 'setup' : activeTab;
  const isOwnerTab = activeTab === 'setup' || activeTab === 'mcp' || activeTab === 'deck';
  const requiresOwnerAuth = isOwnerTab && effectiveTier !== 'owner';
  const requiresHostLockAuth =
    authStatus.protected && !isSignedIn && activeTab !== 'overview';

  return (
    <div className="min-h-screen flex flex-col text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b theme-surface">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-4 py-3 sm:px-6 sm:py-3.5">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-slate-900 dark:text-white"
          >
            Search MCP
          </button>

          {/* Zone 2: 6 concise single-line navigation links */}
          <nav
            aria-label="Primary sections"
            className="hidden lg:flex items-center gap-4 xl:gap-5 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = !showAuthModal && currentNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  title={
                    item.ownerRemove
                      ? 'Owner-only — destroy and remove from git history before publishing'
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                    active
                      ? 'border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.ownerRemove && (
                    <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300">
                      Owner · Remove
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleTestMcpHost}
              className="whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              Test MCP
            </button>
          </div>
        </div>

        {/* Mobile / tablet sub-navigation */}
        <nav
          aria-label="Mobile sections"
          className="flex items-center gap-4 overflow-x-auto border-t border-slate-200/70 px-4 py-2 text-xs font-medium dark:border-slate-800 lg:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const active = !showAuthModal && currentNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                  active
                    ? 'border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white'
                    : 'border-transparent text-slate-600 dark:text-slate-400'
                }`}
              >
                <span>{item.label}</span>
                {item.ownerRemove && (
                  <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300">
                    Owner · Remove
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Workspace Appearance, Google Sign-In & Usage Tier Toolbar */}
      <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          {effectiveTier === 'owner' ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              <Crown className="h-3.5 w-3.5" />
              <span>
                {signedInEmail ? `${signedInEmail} · ` : ''}Owner Premium ({authStatus.limits?.ownerPerMin ?? 120}/min)
              </span>
            </span>
          ) : effectiveTier === 'user' ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-blue-700 dark:text-sky-400">
              <UserCheck className="h-3.5 w-3.5" />
              <span>
                {signedInEmail ? `${signedInEmail} · ` : ''}Standard ({authStatus.limits?.userPerMin ?? 25}/min)
                {userUsage ? ` · ${userUsage.dailyCount} today` : ''}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                Guest preview ({authStatus.limits?.anonymousPerMin ?? 8}/min) · Sign in with Google for higher limits
              </span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSignedIn ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={googleLoading}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{googleLoading ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAuthModal((prev) => !prev)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                title="Passcode & Tier Details"
              >
                <Lock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">Access</span>
              </button>
            </>
          )}

          <div
            role="group"
            aria-label="Color mode"
            className="inline-flex items-center gap-0.5 rounded-lg border p-0.5 theme-surface-muted"
          >
            <button
              type="button"
              onClick={() => setThemeMode('light')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                themeMode === 'light'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => setThemeMode('dark')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                themeMode === 'dark'
                  ? 'bg-slate-900 text-white shadow-sm dark:bg-slate-700'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Dark</span>
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {googleError && !showAuthModal && !requiresOwnerAuth && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {googleError}
          </div>
        )}

        {showAuthModal || requiresOwnerAuth || requiresHostLockAuth ? (
          <AuthGatePanel
            authStatus={authStatus}
            onAuthSuccess={handlePasscodeAuthSuccess}
            onGoogleSignIn={handleGoogleSignIn}
            googleLoading={googleLoading}
            googleError={googleError}
            signedInEmail={signedInEmail}
            currentTier={effectiveTier}
            requireOwnerOnly={requiresOwnerAuth}
          />
        ) : (
          <>
            {activeTab === 'overview' && (
              <LandingPage
                onNavigate={handleNavigate}
                authToken={effectiveAuthToken}
                accessTier={effectiveTier}
                userUsage={userUsage}
                lockedForAnonymous={authStatus.protected && !isSignedIn}
                onRequestSignIn={() => setShowAuthModal(true)}
                onGoogleSignIn={handleGoogleSignIn}
                onSearchRecorded={handleSearchRecorded}
              />
            )}
            {activeTab === 'swagger' && (
              <SwaggerExplorer
                authToken={effectiveAuthToken}
                onSearchRecorded={handleSearchRecorded}
              />
            )}
            {activeTab === 'router' && (
              <SearchPlayground
                authToken={effectiveAuthToken}
                accessTier={effectiveTier}
                onSearchRecorded={handleSearchRecorded}
              />
            )}
            {(activeTab === 'setup' || activeTab === 'mcp') && (
              <div className="space-y-6">
                <OwnerTabBanner
                  tabName="Setup & Health"
                  reason="Exposes server uptime, blocked bot telemetry, recent search query logs, cache keys, and host admin controls. Delete these components and scrub git history before publishing."
                  filesToRemove={[
                    'src/components/SetupHealthExport.tsx',
                    'src/components/McpInspector.tsx',
                    'src/components/SearchMetricsPanel.tsx',
                    'src/components/SourcesAndCache.tsx',
                    'src/components/PrePublishRemovalPanel.tsx',
                    'src/components/OwnerTabBanner.tsx',
                  ]}
                  isHostLocked={authStatus.protected}
                  onEnableLock={() => setShowAuthModal(true)}
                />

                <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border p-1 theme-surface-muted">
                  <button
                    type="button"
                    onClick={() => setSetupSubTab('health')}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      setupSubTab === 'health'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>Health, Setup &amp; Config Export</span>
                    <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300">
                      Owner · Remove
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupSubTab('mcp')}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      setupSubTab === 'mcp'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>MCP Protocol Inspector</span>
                    <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300">
                      Owner · Remove
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupSubTab('sources')}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      setupSubTab === 'sources'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>Search Metrics &amp; Cache</span>
                    <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300">
                      Owner · Remove
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupSubTab('cleanup')}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      setupSubTab === 'cleanup'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>Pre-Publish Git Cleanup</span>
                    <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300">
                      Owner · Remove
                    </span>
                  </button>
                </div>
                {setupSubTab === 'health' && (
                  <SetupHealthExport
                    authToken={effectiveAuthToken}
                    authStatus={authStatus}
                    onOpenLockSetup={() => setShowAuthModal(true)}
                    onAuthUpdated={(nextStatus) => setAuthStatus(nextStatus)}
                  />
                )}
                {setupSubTab === 'mcp' && (
                  <McpInspector autoTriggerToken={mcpTriggerToken} authToken={effectiveAuthToken} />
                )}
                {setupSubTab === 'sources' && (
                  <div className="space-y-6">
                    <SearchMetricsPanel />
                    <SourcesAndCache authToken={effectiveAuthToken} />
                  </div>
                )}
                {setupSubTab === 'cleanup' && <PrePublishRemovalPanel />}
              </div>
            )}
            {activeTab === 'connect' && <ConnectAiGuide authToken={effectiveAuthToken} />}
            {activeTab === 'deck' && (
              <ArchitectureDeck
                isHostLocked={authStatus.protected}
                onEnableLock={() => setShowAuthModal(true)}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t theme-surface">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-slate-500 dark:text-slate-400 sm:px-6">
          <span>Search MCP · MIT Open Source · Murilo Bellatini</span>
          <span>
            Tagesschau content is restricted to private, non-commercial use.
          </span>
        </div>
      </footer>
    </div>
  );
}
