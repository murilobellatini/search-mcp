import { useState, type FormEvent } from 'react';
import { Crown, Lock, LogIn, ShieldCheck } from 'lucide-react';

export type AccessTier = 'anonymous' | 'user' | 'owner';

export interface AuthStatusState {
  protected: boolean;
  envConfigured: boolean;
  claimed: boolean;
  mcpTokenConfigured: boolean;
  mintedClientTokens?: number;
  blockedRequests: number;
  authenticated: boolean;
  tier?: AccessTier;
  email?: string | null;
  authMethod?: string | null;
  firebaseAuthEnabled?: boolean;
  limits?: {
    anonymousPerMin: number;
    userPerMin: number;
    ownerPerMin: number;
  };
}

interface AuthGatePanelProps {
  authStatus: AuthStatusState;
  onAuthSuccess: (token: string, nextStatus: AuthStatusState) => void;
  onGoogleSignIn?: () => Promise<void>;
  googleLoading?: boolean;
  googleError?: string | null;
  signedInEmail?: string | null;
  currentTier?: AccessTier;
  requireOwnerOnly?: boolean;
  title?: string;
  subtitle?: string;
}

export function AuthGatePanel({
  authStatus,
  onAuthSuccess,
  onGoogleSignIn,
  googleLoading = false,
  googleError = null,
  signedInEmail = null,
  currentTier = 'anonymous',
  requireOwnerOnly = false,
  title,
  subtitle,
}: AuthGatePanelProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPasscodeForm, setShowPasscodeForm] = useState(false);

  const isClaimMode = !authStatus.protected;
  const isNonOwnerSignedIn = requireOwnerOnly && currentTier === 'user' && Boolean(signedInEmail);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (isClaimMode) {
      if (password.length < 8) {
        setError('Choose a passcode with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passcodes do not match.');
        return;
      }
    } else if (!password) {
      setError('Enter your access passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isClaimMode ? '/api/auth/claim' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Authentication failed (HTTP ${res.status})`);
      }
      setPassword('');
      setConfirmPassword('');
      onAuthSuccess(data.token as string, {
        protected: Boolean(data.protected),
        envConfigured: Boolean(data.envConfigured),
        claimed: Boolean(data.claimed),
        mcpTokenConfigured: Boolean(data.mcpTokenConfigured),
        mintedClientTokens: Number(data.mintedClientTokens ?? 0),
        blockedRequests: Number(data.blockedRequests ?? 0),
        authenticated: Boolean(data.authenticated),
        tier: (data.tier as AccessTier) ?? 'owner',
        email: (data.email as string | null) ?? null,
        authMethod: (data.authMethod as string | null) ?? 'session',
        firebaseAuthEnabled: Boolean(data.firebaseAuthEnabled),
        limits: data.limits,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="theme-surface mx-auto max-w-lg rounded-xl border border-slate-200 p-6 dark:border-slate-800 sm:p-8">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300">
          {requireOwnerOnly ? (
            <Crown className="h-5 w-5" />
          ) : isClaimMode ? (
            <ShieldCheck className="h-5 w-5" />
          ) : (
            <Lock className="h-5 w-5" />
          )}
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {title ||
              (requireOwnerOnly
                ? 'Owner Access Only'
                : 'Sign In to Search MCP')}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {subtitle ||
              (isNonOwnerSignedIn
                ? `You are signed in as ${signedInEmail} (Standard tier: 25 searches/min). This section is restricted to the project owner account.`
                : requireOwnerOnly
                  ? 'Sign in with the project owner Google account to open Setup & Health, Bearer token minting, and the internal Pitch & Deck.'
                  : 'Sign in with Google to raise your rate limit from 8 to 25 searches/min and track usage history—or sign in as the project owner for 120/min and host controls.')}
          </p>
        </div>
      </div>

      {/* Primary Google Sign-In */}
      {onGoogleSignIn && (
        <div className="mt-6 space-y-3">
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
                  : 'Continue with Google'}
            </span>
          </button>

          {googleError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {googleError}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 p-3 text-center text-[11px] theme-surface-muted dark:border-slate-800">
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-200">Guest</div>
              <div className="font-mono text-slate-500 dark:text-slate-400">
                {authStatus.limits?.anonymousPerMin ?? 8}/min
              </div>
            </div>
            <div className="border-x border-slate-200 dark:border-slate-800">
              <div className="font-semibold text-blue-700 dark:text-sky-400">Google User</div>
              <div className="font-mono text-slate-500 dark:text-slate-400">
                {authStatus.limits?.userPerMin ?? 25}/min
              </div>
            </div>
            <div>
              <div className="font-semibold text-emerald-700 dark:text-emerald-400">Owner</div>
              <div className="font-mono text-slate-500 dark:text-slate-400">
                {authStatus.limits?.ownerPerMin ?? 120}/min
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Secondary Owner Passcode / Bot Lock */}
      <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setShowPasscodeForm((prev) => !prev)}
          className="text-xs font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 dark:text-slate-400 dark:decoration-slate-700 dark:hover:text-slate-200"
        >
          {showPasscodeForm
            ? 'Hide passcode option'
            : isClaimMode
              ? 'Or lock public API access with an owner passcode'
              : 'Or sign in with owner passcode'}
        </button>

        {showPasscodeForm && (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="access-passcode"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isClaimMode ? 'Create Owner Passcode (min 8 chars)' : 'Access Passcode'}
              </label>
              <input
                id="access-passcode"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isClaimMode ? 'new-password' : 'current-password'}
                placeholder="••••••••••••"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            {isClaimMode && (
              <div>
                <label
                  htmlFor="confirm-passcode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm Passcode
                </label>
                <input
                  id="confirm-passcode"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="••••••••••••"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            )}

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
              {submitting
                ? 'Verifying...'
                : isClaimMode
                  ? 'Enable Passcode Lock'
                  : 'Sign In with Passcode'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
