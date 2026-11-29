import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  LogIn,
  ShieldCheck,
  Star,
  User,
} from 'lucide-react';
import { PersonalTokenSection } from './PersonalTokenSection.tsx';

export type AccessTier = 'anonymous' | 'user' | 'owner';

export interface GuestQuotaInfo {
  minuteLimit: number;
  minuteRemaining: number;
  minuteResetAt: string;
  dailyLimit: number;
  dailyRemaining: number;
  dailyResetAt: string;
}

export interface AuthStatusState {
  protected: boolean;
  envConfigured: boolean;
  claimed: boolean;
  mcpTokenConfigured: boolean;
  blockedRequests: number;
  authenticated: boolean;
  tier?: AccessTier;
  email?: string | null;
  authMethod?: string | null;
  firebaseAuthEnabled?: boolean;
  starVerified?: boolean;
  githubUsername?: string | null;
  guestQuota?: GuestQuotaInfo | null;
  standardQuota?: GuestQuotaInfo | null;
  playgroundQuota?: GuestQuotaInfo | null;
  bearerRequired?: boolean;
  limits?: {
    anonymousPlaygroundPerMin?: number;
    anonymousPlaygroundPerDay?: number;
    anonymousPerMin: number;
    anonymousPerDay?: number;
    userPerMin: number;
    userPerDay?: number;
    userMcpPerMin?: number;
    userStarredPerMin?: number;
    userStarredPerDay?: number;
    userStarredMcpPerMin?: number;
    ownerPerMin?: number | null;
    ownerUnlimited?: boolean;
  };
}

export interface LiveQuotaState {
  limit: number;
  remaining: number;
  minuteResetAt?: string;
  dailyLimit?: number;
  dailyRemaining?: number;
  dailyResetAt?: string;
}

interface AuthGatePanelProps {
  authStatus: AuthStatusState;
  authToken?: string | null;
  canManageToken?: boolean;
  onAuthSuccess: (token: string, nextStatus: AuthStatusState) => void;
  onGoogleSignIn?: () => Promise<void>;
  googleLoading?: boolean;
  googleError?: string | null;
  signedInEmail?: string | null;
  currentTier?: AccessTier;
  starVerified?: boolean;
  verifiedGithubHandle?: string | null;
  onVerifyStar?: (githubUsername: string) => Promise<void>;
  liveQuota?: LiveQuotaState | null;
  requireOwnerOnly?: boolean;
  title?: string;
  subtitle?: string;
}

export function formatUtcTime(iso?: string | null): string {
  if (!iso) return '00:00 UTC';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '00:00 UTC';
  return `${d.toISOString().slice(11, 16)} UTC`;
}

export function AuthGatePanel({
  authStatus,
  authToken = null,
  canManageToken = false,
  onAuthSuccess,
  onGoogleSignIn,
  googleLoading = false,
  googleError = null,
  signedInEmail = null,
  currentTier = 'anonymous',
  starVerified = false,
  verifiedGithubHandle = null,
  onVerifyStar,
  liveQuota = null,
  requireOwnerOnly = false,
  title,
  subtitle,
}: AuthGatePanelProps) {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPasscodeForm, setShowPasscodeForm] = useState(false);

  const [githubHandle, setGithubHandle] = useState(verifiedGithubHandle || '');
  const [verifyingStar, setVerifyingStar] = useState(false);
  const [starError, setStarError] = useState<string | null>(null);

  const playgroundMinLimit = authStatus.limits?.anonymousPlaygroundPerMin ?? 2;
  const playgroundDailyLimit = authStatus.limits?.anonymousPlaygroundPerDay ?? 10;
  const userMinLimit = authStatus.limits?.userPerMin ?? 2;
  const userDailyLimit = authStatus.limits?.userPerDay ?? 30;
  const starLimit = authStatus.limits?.userStarredPerMin ?? 10;
  const starDailyLimit = authStatus.limits?.userStarredPerDay ?? 150;
  const ownerUnlimited = authStatus.limits?.ownerUnlimited ?? true;

  const isVerified = currentTier === 'user' || currentTier === 'owner';
  const isNonOwnerSignedIn = requireOwnerOnly && currentTier === 'user' && Boolean(signedInEmail);

  const activeTierLimit =
    currentTier === 'owner'
      ? starLimit
      : currentTier === 'user'
        ? starVerified
          ? starLimit
          : userMinLimit
        : playgroundMinLimit;

  const activeDailyCap =
    currentTier === 'user'
      ? starVerified
        ? starDailyLimit
        : userDailyLimit
      : playgroundDailyLimit;

  const nextTierTarget =
    currentTier === 'anonymous'
      ? starLimit
      : currentTier === 'user' && !starVerified
        ? starLimit
        : starLimit;

  const nextTierLabel =
    currentTier === 'anonymous'
      ? `Bearer Standard (${userMinLimit}/min · ${userDailyLimit}/day) & Star (${starLimit}/min · ${starDailyLimit}/day)`
      : currentTier === 'user' && !starVerified
        ? `Repo Star Extra Usage (${starLimit}/min · ${starDailyLimit}/day)`
        : currentTier === 'owner'
          ? 'Owner Unlimited'
          : `Star Bonus (${starLimit}/min · ${starDailyLimit}/day)`;

  const progressPct =
    currentTier === 'owner' || starVerified
      ? 100
      : currentTier === 'user'
        ? Math.min(100, Math.round((userDailyLimit / starDailyLimit) * 100))
        : Math.min(100, Math.round((playgroundDailyLimit / starDailyLimit) * 100));
  const deltaToNext = currentTier === 'owner' ? 0 : Math.max(0, nextTierTarget - activeTierLimit);

  const activeQuotaSnapshot =
    currentTier === 'anonymous'
      ? authStatus.playgroundQuota ?? authStatus.guestQuota ?? null
      : authStatus.standardQuota ?? authStatus.guestQuota ?? null;

  const effectiveMinuteLimit = liveQuota?.limit ?? activeTierLimit;
  const effectiveMinuteRemaining =
    liveQuota?.remaining ?? activeQuotaSnapshot?.minuteRemaining ?? activeTierLimit;
  const windowUsed = Math.max(0, effectiveMinuteLimit - effectiveMinuteRemaining);
  const windowPct =
    effectiveMinuteLimit > 0 ? Math.min(100, Math.round((windowUsed / effectiveMinuteLimit) * 100)) : 0;

  const effectiveDailyLimit =
    liveQuota?.dailyLimit ?? activeQuotaSnapshot?.dailyLimit ?? activeDailyCap;
  const effectiveDailyRemaining =
    liveQuota?.dailyRemaining ?? activeQuotaSnapshot?.dailyRemaining ?? activeDailyCap;
  const dailyResetIso =
    liveQuota?.dailyResetAt ?? activeQuotaSnapshot?.dailyResetAt ?? null;
  const dailyUsed = Math.max(0, effectiveDailyLimit - effectiveDailyRemaining);
  const dailyPct =
    effectiveDailyLimit > 0 ? Math.min(100, Math.round((dailyUsed / effectiveDailyLimit) * 100)) : 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!password) {
      setError('Enter your access passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Authentication failed (HTTP ${res.status})`);
      }
      setPassword('');
      onAuthSuccess(data.token as string, {
        protected: Boolean(data.protected),
        envConfigured: Boolean(data.envConfigured),
        claimed: false,
        mcpTokenConfigured: Boolean(data.mcpTokenConfigured),
        blockedRequests: Number(data.blockedRequests ?? 0),
        authenticated: Boolean(data.authenticated),
        tier: (data.tier as AccessTier) ?? 'owner',
        email: (data.email as string | null) ?? null,
        authMethod: (data.authMethod as string | null) ?? 'session',
        firebaseAuthEnabled: Boolean(data.firebaseAuthEnabled),
        starVerified: Boolean(data.starVerified),
        githubUsername: (data.githubUsername as string | null) ?? null,
        limits: data.limits,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStarCheck(e: FormEvent) {
    e.preventDefault();
    if (!onVerifyStar || !githubHandle.trim()) return;
    setStarError(null);
    setVerifyingStar(true);
    try {
      await onVerifyStar(githubHandle.trim());
    } catch (err) {
      setStarError(err instanceof Error ? err.message : 'Unable to verify GitHub star');
    } finally {
      setVerifyingStar(false);
    }
  }

  return (
    <section className="theme-surface mx-auto max-w-xl rounded-xl border border-slate-200 p-6 dark:border-slate-800 sm:p-8">
      {/* Header */}
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
            currentTier === 'owner'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : isVerified
                ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-sky-300'
                : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {requireOwnerOnly || currentTier === 'owner' ? (
            <Crown className="h-5 w-5" />
          ) : isVerified ? (
            <ShieldCheck className="h-5 w-5" />
          ) : (
            <User className="h-5 w-5" />
          )}
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {title ||
              (requireOwnerOnly
                ? 'Owner Access Only'
                : isVerified
                  ? 'Verified Account & Tier Quota'
                  : 'Anonymous vs. Verified Access')}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {subtitle ||
              (isNonOwnerSignedIn
                ? `Signed in as ${signedInEmail} (Verified). This section requires the owner account.`
                : requireOwnerOnly
                  ? 'Sign in with the owner Google account or env ACCESS_PASSWORD to view admin controls.'
                  : isVerified
                    ? `Signed in as ${signedInEmail || 'Verified user'}. Standard limit is ${userMinLimit}/min & ${userDailyLimit}/day; star murilobellatini/search-mcp for ${starLimit}/min & ${starDailyLimit}/day.`
                    : `Playground demo works unlogged (${playgroundMinLimit}/min · ${playgroundDailyLimit}/day). Sign in to mint an smcp_ Bearer token for AI/MCP (${userMinLimit}/min · ${userDailyLimit}/day, or ${starLimit}/min · ${starDailyLimit}/day after starring our repo).`)}
          </p>
        </div>
      </div>

      {/* Visual Differentiation: Unlogged Playground vs Bearer / Starred Side-by-Side */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          className={`rounded-lg border p-3.5 transition-colors ${
            !isVerified
              ? 'border-slate-400 bg-slate-50 dark:border-slate-600 dark:bg-slate-800/70'
              : 'border-slate-200 bg-white/50 opacity-75 dark:border-slate-800 dark:bg-slate-900/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <User className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>Unlogged</span>
            </span>
            <span className="font-mono text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {!isVerified ? 'Playground only' : 'Demo only'}
            </span>
          </div>
          <div className="mt-2 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
            {playgroundMinLimit}/min · {playgroundDailyLimit}/day
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            /search &amp; /mcp blocked (401) without Bearer
          </div>
        </div>

        <div
          className={`rounded-lg border p-3.5 transition-colors ${
            isVerified
              ? currentTier === 'owner' || starVerified
                ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/35'
                : 'border-blue-400 bg-blue-50/70 dark:border-blue-700 dark:bg-blue-950/35'
              : 'border-blue-200 bg-blue-50/30 dark:border-blue-900/60 dark:bg-blue-950/20'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 dark:text-sky-300">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
              <span>Bearer / Verified</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
                isVerified
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-blue-700 dark:text-sky-400'
              }`}
            >
              {isVerified && <CheckCircle2 className="h-3 w-3" />}
              <span>
                {currentTier === 'owner'
                  ? 'Owner'
                  : starVerified
                    ? 'Starred'
                    : isVerified
                      ? 'Standard'
                      : 'Free sign-in'}
              </span>
            </span>
          </div>
          <div className="mt-2 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
            {currentTier === 'owner'
              ? ownerUnlimited
                ? 'Unlimited'
                : 'Unlimited'
              : starVerified
                ? `${starLimit}/min · ${starDailyLimit}/day`
                : `${userMinLimit}/min · ${userDailyLimit}/day`}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            Bearer ({userMinLimit}/min · {userDailyLimit}/day) · +Star ({starLimit}/min · {starDailyLimit}/day)
          </div>
        </div>
      </div>

      {/* Next Tier Progress Bar */}
      <div className="theme-surface-muted mt-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            Progress to {nextTierLabel}
          </span>
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {currentTier === 'owner'
              ? 'Unlimited (100%)'
              : `${activeDailyCap} / ${starDailyLimit} day cap (${progressPct}%)`}
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Progress toward next tier limit"
          aria-valuemin={0}
          aria-valuemax={starDailyLimit}
          aria-valuenow={currentTier === 'owner' ? starDailyLimit : activeDailyCap}
          className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              currentTier === 'owner' || starVerified
                ? 'bg-emerald-600 dark:bg-emerald-500'
                : currentTier === 'user'
                  ? 'bg-blue-600 dark:bg-sky-500'
                  : 'bg-slate-600 dark:bg-slate-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {currentTier === 'anonymous'
              ? 'Sign in for Bearer token (30/day) & star repo for 150/day'
              : deltaToNext > 0
                ? `+${starDailyLimit - userDailyLimit}/day available by starring murilobellatini/search-mcp`
                : `${nextTierLabel} active`}
          </span>
          <span className="font-mono tabular-nums">
            {playgroundDailyLimit}/day → {userDailyLimit}/day → {starLimit}/min ({starDailyLimit}/day) → Unlimited
          </span>
        </div>

        {currentTier !== 'owner' && (liveQuota || activeQuotaSnapshot) && (
          <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-700/80">
            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                <span>Rolling 60s window</span>
                <span className="font-mono tabular-nums">
                  {effectiveMinuteRemaining} / {effectiveMinuteLimit} left
                  {liveQuota?.minuteResetAt || activeQuotaSnapshot?.minuteResetAt
                    ? ` · resets ${formatUtcTime(liveQuota?.minuteResetAt || activeQuotaSnapshot?.minuteResetAt)}`
                    : ''}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    windowPct >= 80
                      ? 'bg-amber-500'
                      : starVerified
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-blue-600 dark:bg-sky-400'
                  }`}
                  style={{ width: `${windowPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                <span>Daily cap (resets {formatUtcTime(dailyResetIso)})</span>
                <span className="font-mono tabular-nums">
                  {effectiveDailyRemaining} / {effectiveDailyLimit} left today
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    dailyPct >= 80
                      ? 'bg-amber-500'
                      : starVerified
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-blue-600 dark:bg-sky-400'
                  }`}
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {isVerified && canManageToken && (
        <div className="mt-4">
          <PersonalTokenSection
            authToken={authToken}
            canManageToken={canManageToken}
            accessTier={currentTier}
            starVerified={starVerified}
            compact
          />
        </div>
      )}

      {/* Primary Google Sign-In */}
      {onGoogleSignIn && (
        <div className="mt-5 space-y-3">
          <button
            type="button"
            onClick={() => void onGoogleSignIn()}
            disabled={googleLoading}
            className="flex h-11 w-full items-center justify-center gap-2.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <LogIn className="h-4 w-4" />
            <span>
              {googleLoading
                ? 'Opening Google Sign-In...'
                : isNonOwnerSignedIn
                  ? 'Switch to Owner Google Account'
                  : isVerified
                    ? 'Switch Google Account'
                    : `Sign in with Google — free (${userMinLimit}/min · ${userDailyLimit}/day)`}
            </span>
          </button>

          {googleError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {googleError}
            </div>
          )}
        </div>
      )}

      {/* GitHub Repo Star Bonus Verification for signed-in non-owner users */}
      {currentTier === 'user' && onVerifyStar && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
          {starVerified ? (
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
              <Star className="h-4 w-4 shrink-0 fill-amber-500 text-amber-500" />
              <span>
                Star verified for @{verifiedGithubHandle}: {starLimit}/min &amp; {starDailyLimit}/day active.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Star className="h-3.5 w-3.5 text-amber-500" />
                  <span>Step up to {starLimit}/min · {starDailyLimit}/day</span>
                </div>
                <a
                  href="https://github.com/murilobellatini/search-mcp"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-sky-400"
                >
                  <span>Star murilobellatini/search-mcp</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <form onSubmit={handleStarCheck} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={githubHandle}
                  onChange={(e) => setGithubHandle(e.target.value)}
                  placeholder="GitHub username"
                  aria-label="GitHub username"
                  className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={verifyingStar || !githubHandle.trim()}
                  className="h-9 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  {verifyingStar ? 'Checking...' : 'Verify Star'}
                </button>
              </form>

              {starError && (
                <p className="text-xs text-red-700 dark:text-red-300">{starError}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Secondary Env-Configured Owner Passcode */}
      <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
        {authStatus.envConfigured ? (
          <>
            <button
              type="button"
              onClick={() => setShowPasscodeForm((prev) => !prev)}
              className="text-xs font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 dark:text-slate-400 dark:decoration-slate-700 dark:hover:text-slate-200"
            >
              {showPasscodeForm ? 'Hide passcode option' : 'Or sign in with server ACCESS_PASSWORD'}
            </button>

            {showPasscodeForm && (
              <form onSubmit={handleSubmit} className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="access-passcode"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Access Passcode
                  </label>
                  <input
                    id="access-passcode"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="••••••••••••"
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  {submitting ? 'Verifying...' : 'Sign In with Passcode'}
                </button>
              </form>
            )}
          </>
        ) : (
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Self-hosted passcode login activates only when <code className="font-mono">ACCESS_PASSWORD</code> is set in server Secrets.
          </p>
        )}
      </div>
    </section>
  );
}
