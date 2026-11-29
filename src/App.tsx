import { useCallback, useEffect, useState } from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import { Crown, Lock, LogIn, LogOut, Moon, ShieldCheck, Star, Sun, UserCheck } from 'lucide-react';
import { ArchitectureDeck } from './components/ArchitectureDeck.tsx';
import {
  AuthGatePanel,
  type AccessTier,
  type AuthStatusState,
  type LiveQuotaState,
} from './components/AuthGatePanel.tsx';
import { ConnectAiGuide } from './components/ConnectAiGuide.tsx';
import {
  LandingPage,
  type NavigationTarget,
  type RecordedSearchEvent,
} from './components/LandingPage.tsx';
import { McpInspector } from './components/McpInspector.tsx';
import { PrePublishRemovalPanel } from './components/PrePublishRemovalPanel.tsx';
import { SearchPlayground } from './components/SearchPlayground.tsx';
import { SearchMetricsPanel } from './components/SearchMetricsPanel.tsx';
import { SetupHealthExport } from './components/SetupHealthExport.tsx';
import { SourcesAndCache } from './components/SourcesAndCache.tsx';
import { SwaggerExplorer } from './components/SwaggerExplorer.tsx';
import {
  auth,
  isFirebaseConfigured,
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

type NavTab = 'overview' | 'swagger' | 'router' | 'connect' | 'setup' | 'deck';
export type ThemeMode = 'light' | 'dark';

export const NAV_ITEMS: Array<{ id: NavTab; label: string; ownerOnly: boolean }> = [
  { id: 'overview', label: 'Overview', ownerOnly: false },
  { id: 'swagger', label: 'Open Swagger', ownerOnly: false },
  { id: 'router', label: 'Playground', ownerOnly: false },
  { id: 'connect', label: 'Connect your AI', ownerOnly: false },
  { id: 'setup', label: 'Setup & Health', ownerOnly: true },
  { id: 'deck', label: 'Pitch & Deck', ownerOnly: true },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavigationTarget>('overview');
  const [setupSubTab, setSetupSubTab] = useState<'health' | 'mcp' | 'sources' | 'audit'>('health');
  const [mcpTriggerToken, setMcpTriggerToken] = useState(0);

  // Auth state: optional owner passcode token + Firebase Google Auth ID token + Star Bonus (in memory only)
  const [passcodeToken, setPasscodeToken] = useState<string | null>(null);
  const [firebaseToken, setFirebaseToken] = useState<string | null>(null);
  const [starBonusToken, setStarBonusToken] = useState<string | null>(null);
  const [verifiedGithubHandle, setVerifiedGithubHandle] = useState<string | null>(null);
  const [liveQuota, setLiveQuota] = useState<LiveQuotaState | null>(null);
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
    starVerified: false,
    guestQuota: null,
    standardQuota: null,
    playgroundQuota: null,
    bearerRequired: true,
    limits: {
      anonymousPlaygroundPerMin: 2,
      anonymousPlaygroundPerDay: 10,
      anonymousPerMin: 0,
      anonymousPerDay: 0,
      userPerMin: 2,
      userPerDay: 30,
      userMcpPerMin: 2,
      userStarredPerMin: 10,
      userStarredPerDay: 150,
      userStarredMcpPerMin: 10,
      ownerPerMin: null,
      ownerUnlimited: true,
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
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }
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
        setStarBonusToken(null);
        setVerifiedGithubHandle(null);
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

  const refreshAuthStatus = useCallback(
    async (tokenOverride?: string | null, starOverride?: string | null) => {
      const token = tokenOverride !== undefined ? tokenOverride : effectiveAuthToken;
      const starTok = starOverride !== undefined ? starOverride : starBonusToken;
      try {
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        if (starTok) headers['X-Star-Bonus'] = starTok;
        const res = await fetch('/api/auth/status', { headers });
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
    },
    [effectiveAuthToken, passcodeToken, starBonusToken]
  );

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
  const canManageToken = Boolean(firebaseToken || passcodeToken);
  const signedInEmail = firebaseUser?.email ?? authStatus.email ?? null;
  const starVerified = Boolean(starBonusToken) || Boolean(authStatus.starVerified);

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.ownerOnly || effectiveTier === 'owner'
  );

  async function handleGoogleSignIn() {
    if (!import.meta.env.VITE_FIREBASE_API_KEY) {
      setGoogleError(
        'Google Sign-In requires VITE_FIREBASE_API_KEY in environment Secrets or .env.local.'
      );
      return;
    }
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
      } else if (code === 'auth/api-key-not-valid') {
        setGoogleError(
          'Firebase API key is invalid or missing. Set VITE_FIREBASE_API_KEY in environment Secrets.'
        );
      } else {
        setGoogleError(err instanceof Error ? err.message : 'Google sign-in failed');
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleVerifyGithubStar(githubUsername: string) {
    if (!firebaseToken) {
      throw new Error('Sign in with Google first to verify your GitHub repo star.');
    }
    const res = await fetch('/api/auth/verify-star', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firebaseToken}`,
      },
      body: JSON.stringify({ githubUsername }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Verification failed (HTTP ${res.status})`);
    }
    const nextStarToken = data.starBonusToken as string;
    const nextHandle = data.githubUsername as string;
    setStarBonusToken(nextStarToken);
    setVerifiedGithubHandle(nextHandle);
    await refreshAuthStatus(firebaseToken, nextStarToken);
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
    setStarBonusToken(null);
    setVerifiedGithubHandle(null);
    setUserUsage(null);
    setLiveQuota(null);
    if (activeTab === 'setup' || activeTab === 'mcp' || activeTab === 'deck') {
      setActiveTab('overview');
    }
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
      void refreshAuthStatus(null, null);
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

  const currentNavId: NavTab =
    activeTab === 'mcp' ? 'setup' : (activeTab as NavTab);
  const isOwnerTab = activeTab === 'setup' || activeTab === 'mcp' || activeTab === 'deck';
  const requiresOwnerAuth = isOwnerTab && effectiveTier !== 'owner';
  const requiresHostLockAuth =
    authStatus.protected && !isSignedIn && activeTab !== 'overview';

  return (
    <div className="min-h-screen flex flex-col text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b theme-surface">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-6 px-4 py-3 sm:px-6 sm:py-3.5">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-slate-900 dark:text-white"
          >
            Search MCP
          </button>

          {/* Zone 2: Exact role-filtered R4 navigation tabs */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {visibleNavItems.map((item) => {
              const active = !showAuthModal && currentNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                    active
                      ? 'border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Upper-right Login / Logged-in Icon + Connect your AI CTA */}
          <div className="flex shrink-0 items-center gap-2">
            {isSignedIn ? (
              <button
                type="button"
                onClick={() => setShowAuthModal((prev) => !prev)}
                title={signedInEmail ? `Signed in as ${signedInEmail}` : 'Account & Bearer Token'}
                aria-label="Account & Bearer Token"
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  effectiveTier === 'owner'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
                    : starVerified
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950'
                      : 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-sky-300 dark:hover:bg-blue-950'
                }`}
              >
                {effectiveTier === 'owner' ? (
                  <Crown className="h-3.5 w-3.5" />
                ) : starVerified ? (
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                ) : (
                  <UserCheck className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {effectiveTier === 'owner' ? 'Owner' : signedInEmail ? signedInEmail.split('@')[0] : 'Account'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal((prev) => !prev)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleNavigate('connect')}
              className={`whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                !showAuthModal && activeTab === 'connect'
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500'
              }`}
            >
              Connect your AI
            </button>
          </div>
        </div>

        {/* Mobile sub-navigation (strictly role-filtered per R4) */}
        <nav
          aria-label="Mobile sections"
          className="flex items-center gap-5 overflow-x-auto border-t border-slate-200/70 px-4 py-2 text-xs font-medium dark:border-slate-800 md:hidden"
        >
          {visibleNavItems.map((item) => {
            const active = !showAuthModal && currentNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                  active
                    ? 'border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white'
                    : 'border-transparent text-slate-600 dark:text-slate-400'
                }`}
              >
                {item.label}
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
                {signedInEmail ? `${signedInEmail} · ` : ''}Owner Unlimited
              </span>
            </span>
          ) : effectiveTier === 'user' ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-blue-700 dark:text-sky-400">
              {starVerified ? (
                <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
              ) : (
                <UserCheck className="h-3.5 w-3.5" />
              )}
              <span>
                {signedInEmail ? `${signedInEmail} · ` : ''}
                {starVerified
                  ? `Star Bonus (${authStatus.limits?.userStarredPerMin ?? 10}/min · ${authStatus.limits?.userStarredPerDay ?? 150}/day)`
                  : `Standard (${authStatus.limits?.userPerMin ?? 2}/min · ${authStatus.limits?.userPerDay ?? 30}/day)`}
                {userUsage ? ` · ${userUsage.dailyCount} today` : ''}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
              <span>
                Playground demo ({authStatus.limits?.anonymousPlaygroundPerMin ?? 2}/min · {authStatus.limits?.anonymousPlaygroundPerDay ?? 10}/day) · Sign in for Bearer token ({authStatus.limits?.userPerMin ?? 2}/min std · {authStatus.limits?.userStarredPerMin ?? 10}/min · {authStatus.limits?.userStarredPerDay ?? 150}/day star)
              </span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSignedIn ? (
            <>
              <button
                type="button"
                onClick={() => setShowAuthModal((prev) => !prev)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                <span>Tier &amp; Quota</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </>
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
                title="Compare Anonymous vs Verified tiers"
              >
                <Lock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                <span>Tier &amp; Quota</span>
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
            authToken={effectiveAuthToken}
            canManageToken={canManageToken}
            onAuthSuccess={handlePasscodeAuthSuccess}
            onGoogleSignIn={handleGoogleSignIn}
            googleLoading={googleLoading}
            googleError={googleError}
            signedInEmail={signedInEmail}
            currentTier={effectiveTier}
            starVerified={starVerified}
            verifiedGithubHandle={verifiedGithubHandle ?? authStatus.githubUsername ?? null}
            onVerifyStar={handleVerifyGithubStar}
            liveQuota={liveQuota}
            requireOwnerOnly={requiresOwnerAuth}
          />
        ) : (
          <>
            {activeTab === 'overview' && (
              <LandingPage
                onNavigate={handleNavigate}
                authToken={effectiveAuthToken}
                canManageToken={canManageToken}
                starBonusToken={starBonusToken}
                accessTier={effectiveTier}
                starVerified={starVerified}
                verifiedGithubHandle={verifiedGithubHandle ?? authStatus.githubUsername ?? null}
                onVerifyStar={handleVerifyGithubStar}
                userUsage={userUsage}
                guestQuota={
                  effectiveTier === 'anonymous'
                    ? authStatus.playgroundQuota ?? authStatus.guestQuota
                    : authStatus.standardQuota ?? authStatus.guestQuota
                }
                liveQuota={liveQuota}
                lockedForAnonymous={false}
                onRequestSignIn={() => setShowAuthModal(true)}
                onSearchRecorded={handleSearchRecorded}
                onQuotaUpdate={setLiveQuota}
              />
            )}
            {activeTab === 'swagger' && (
              <SwaggerExplorer
                authToken={effectiveAuthToken}
                onNavigateConnect={() => handleNavigate('connect')}
                onSearchRecorded={handleSearchRecorded}
              />
            )}
            {activeTab === 'router' && (
              <SearchPlayground
                authToken={effectiveAuthToken}
                starBonusToken={starBonusToken}
                accessTier={effectiveTier}
                onSearchRecorded={handleSearchRecorded}
                onQuotaUpdate={setLiveQuota}
              />
            )}
            {activeTab === 'connect' && (
              <ConnectAiGuide
                authToken={effectiveAuthToken}
                canManageToken={canManageToken}
                accessTier={effectiveTier}
                starVerified={starVerified}
                onRequestGoogleSignIn={() => setShowAuthModal(true)}
              />
            )}
            {(activeTab === 'setup' || activeTab === 'mcp') && effectiveTier === 'owner' && (
              <div className="space-y-6">
                <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border p-1 theme-surface-muted">
                  <button
                    type="button"
                    onClick={() => setSetupSubTab('health')}
                    className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      setupSubTab === 'health'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Health &amp; Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSetupSubTab('mcp');
                      setMcpTriggerToken((prev) => prev + 1);
                    }}
                    className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      setupSubTab === 'mcp'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    MCP Test
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupSubTab('sources')}
                    className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      setupSubTab === 'sources'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Metrics &amp; Cache
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupSubTab('audit')}
                    className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      setupSubTab === 'audit'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Visibility Audit
                  </button>
                </div>

                {setupSubTab === 'health' && (
                  <SetupHealthExport
                    authToken={effectiveAuthToken}
                    authStatus={authStatus}
                    onOpenLockSetup={() => setShowAuthModal(true)}
                  />
                )}
                {setupSubTab === 'mcp' && (
                  <McpInspector
                    autoTriggerToken={mcpTriggerToken}
                    authToken={effectiveAuthToken}
                  />
                )}
                {setupSubTab === 'sources' && (
                  <div className="space-y-6">
                    <SearchMetricsPanel authToken={effectiveAuthToken} />
                    <SourcesAndCache authToken={effectiveAuthToken} />
                  </div>
                )}
                {setupSubTab === 'audit' && <PrePublishRemovalPanel />}
              </div>
            )}
            {activeTab === 'deck' && effectiveTier === 'owner' && <ArchitectureDeck />}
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
