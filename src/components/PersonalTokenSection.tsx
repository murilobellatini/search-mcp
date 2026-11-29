import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  LogIn,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { AccessTier } from './AuthGatePanel.tsx';

export interface PersonalTokenMeta {
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  starVerified?: boolean;
  githubUsername?: string | null;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Never used yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

interface PersonalTokenSectionProps {
  authToken?: string | null;
  canManageToken?: boolean;
  accessTier?: AccessTier;
  starVerified?: boolean;
  compact?: boolean;
  onTokenCreated?: (token: string) => void;
  onTokenRevoked?: (revokedToken: string | null) => void;
  onRequestSignIn?: () => void;
}

export function PersonalTokenSection({
  authToken = null,
  canManageToken = false,
  accessTier = 'anonymous',
  starVerified = false,
  compact = false,
  onTokenCreated,
  onTokenRevoked,
  onRequestSignIn,
}: PersonalTokenSectionProps) {
  const [tokenMeta, setTokenMeta] = useState<PersonalTokenMeta | null>(null);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [loadingToken, setLoadingToken] = useState(false);
  const [mutatingToken, setMutatingToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const loadPersonalTokenMeta = useCallback(async () => {
    if (!authToken || !canManageToken) {
      setTokenMeta(null);
      setNewRawToken(null);
      return;
    }
    setLoadingToken(true);
    setTokenError(null);
    try {
      const res = await fetch('/api/tokens', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setTokenMeta((json?.token as PersonalTokenMeta | null) ?? null);
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to check personal token');
    } finally {
      setLoadingToken(false);
    }
  }, [authToken, canManageToken]);

  useEffect(() => {
    void loadPersonalTokenMeta();
  }, [loadPersonalTokenMeta]);

  async function handleCreateOrReplaceToken() {
    if (!authToken || !canManageToken) return;
    setMutatingToken(true);
    setTokenError(null);
    try {
      const res = await fetch('/api/tokens', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      const createdToken = String(json.token || '');
      const createdMeta = (json.meta as PersonalTokenMeta) ?? null;
      setNewRawToken(createdToken);
      setTokenMeta(createdMeta);
      if (createdToken) {
        onTokenCreated?.(createdToken);
      }
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to create Bearer token');
    } finally {
      setMutatingToken(false);
    }
  }

  async function handleRevokeToken() {
    if (!authToken || !canManageToken) return;
    setMutatingToken(true);
    setTokenError(null);
    try {
      const res = await fetch('/api/tokens', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      const prevRaw = newRawToken;
      setNewRawToken(null);
      setTokenMeta(null);
      onTokenRevoked?.(prevRaw);
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to revoke Bearer token');
    } finally {
      setMutatingToken(false);
    }
  }

  async function copyRawToken() {
    if (!newRawToken) return;
    try {
      await navigator.clipboard.writeText(newRawToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  const rateSummary =
    accessTier === 'owner'
      ? 'Unlimited owner search & MCP rate (owner admin routes still require direct sign-in).'
      : starVerified
        ? 'Starred rate active: 10/min & 150/day across REST & MCP.'
        : 'Standard rate: 2/min & 30/day (star murilobellatini/search-mcp for 10/min & 150/day). Stored as SHA-256 hash.';

  if (!authToken || !canManageToken) {
    return (
      <div className="theme-surface-muted rounded-lg border border-slate-200 p-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <KeyRound className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
              <span>Personal Bearer Token (smcp_…)</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Connecting your AI requires an <code className="font-mono">smcp_</code> Bearer token (2/min · 30/day std, or 10/min · 150/day with GitHub star; Playground stays open at 2/min · 10/day).
            </p>
          </div>
          {onRequestSignIn && (
            <button
              type="button"
              onClick={onRequestSignIn}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`theme-surface-muted rounded-lg border border-slate-200 dark:border-slate-800 ${
        compact ? 'p-3.5' : 'p-4'
      }`}
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <KeyRound className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
              <span>Personal Bearer Token (smcp_…)</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{rateSummary}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCreateOrReplaceToken()}
              disabled={mutatingToken || loadingToken}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>
                {mutatingToken
                  ? 'Working...'
                  : tokenMeta
                    ? 'Rotate Bearer Token'
                    : 'Generate Bearer Token'}
              </span>
            </button>
            {tokenMeta && (
              <button
                type="button"
                onClick={() => void handleRevokeToken()}
                disabled={mutatingToken}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Revoke</span>
              </button>
            )}
          </div>
        </div>

        {tokenError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {tokenError}
          </div>
        )}

        {tokenMeta && (
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-600 dark:text-slate-300">
            <span>Active prefix: {tokenMeta.prefix}…</span>
            <span>Created: {formatDateTime(tokenMeta.createdAt)}</span>
            <span>Last used: {formatDateTime(tokenMeta.lastUsedAt)}</span>
          </div>
        )}

        {newRawToken && (
          <div className="theme-surface space-y-2 rounded-lg border border-emerald-300/80 p-3 dark:border-emerald-800/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Copy your Bearer token now — shown only once.
              </span>
              <button
                type="button"
                onClick={() => void copyRawToken()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedToken ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedToken ? 'Copied Token' : 'Copy Token'}</span>
              </button>
            </div>
            <div className="overflow-x-auto rounded bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300">
              {newRawToken}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
