import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  MinusCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { SourceExecutionStat } from '../shared/types.ts';
import type { AuthStatusState } from './AuthGatePanel.tsx';

interface HealthCheckItem {
  name: string;
  status: 'ok' | 'error';
  detail: string;
}

interface HealthReportResponse {
  status: 'healthy' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  port: number;
  checks: HealthCheckItem[];
  upstream: SourceExecutionStat[] | null;
  configuredAdapters: number;
  totalAdapters: number;
}

interface EnvConfigStatus {
  port: number;
  searxngConfigured: boolean;
  wikimediaContactConfigured: boolean;
  cacheTtlMinutes: number;
  authEnabled: boolean;
}

type ExportTargetPreset = 'current' | 'localhost';

interface ConfigTemplate {
  id: string;
  filename: string;
  title: string;
  description: string;
  content: string;
}

interface SetupHealthExportProps {
  authToken?: string | null;
  authStatus?: AuthStatusState;
  onOpenLockSetup?: () => void;
  onAuthUpdated?: (nextStatus: AuthStatusState) => void;
}

export function SetupHealthExport({
  authToken = null,
  authStatus,
  onOpenLockSetup,
  onAuthUpdated,
}: SetupHealthExportProps) {
  const [health, setHealth] = useState<HealthReportResponse | null>(null);
  const [envStatus, setEnvStatus] = useState<EnvConfigStatus | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(true);
  const [probingDeep, setProbingDeep] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mintedToken, setMintedToken] = useState<string | null>(null);
  const [mintingToken, setMintingToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [targetPreset, setTargetPreset] = useState<ExportTargetPreset>('current');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('claude');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const resolvedBaseUrl =
    targetPreset === 'current' ? currentOrigin : 'http://localhost:8000';

  async function fetchHealth(deep: boolean) {
    if (deep) {
      setProbingDeep(true);
    } else {
      setLoadingHealth(true);
    }
    setError(null);
    try {
      const authHeaders: Record<string, string> = authToken
        ? { Authorization: `Bearer ${authToken}` }
        : {};
      const [healthRes, adaptersRes] = await Promise.all([
        fetch(`/api/health-report${deep ? '?deep=true' : ''}`, { headers: authHeaders }),
        fetch('/api/adapters', { headers: authHeaders }),
      ]);
      if (!healthRes.ok) throw new Error(`Health check failed (HTTP ${healthRes.status})`);
      const healthJson = (await healthRes.json()) as HealthReportResponse;
      setHealth(healthJson);

      if (adaptersRes.ok) {
        const adaptersJson = (await adaptersRes.json()) as { config?: EnvConfigStatus };
        if (adaptersJson.config) setEnvStatus(adaptersJson.config);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch health report');
    } finally {
      setLoadingHealth(false);
      setProbingDeep(false);
    }
  }

  useEffect(() => {
    void fetchHealth(false);
  }, [authToken]);

  async function handleGenerateClientToken() {
    setMintingToken(true);
    setTokenError(null);
    try {
      const res = await fetch('/api/auth/client-token', {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setMintedToken(data.clientToken as string);
      if (data.status && onAuthUpdated) {
        onAuthUpdated(data.status as AuthStatusState);
      }
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to create client Bearer token');
    } finally {
      setMintingToken(false);
    }
  }

  async function handleRevokeClientTokens() {
    setMintingToken(true);
    setTokenError(null);
    try {
      const res = await fetch('/api/auth/client-token/revoke', {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setMintedToken(null);
      if (data.status && onAuthUpdated) {
        onAuthUpdated(data.status as AuthStatusState);
      }
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to revoke client tokens');
    } finally {
      setMintingToken(false);
    }
  }

  const activeBearerExample = mintedToken || (authStatus?.protected ? '<YOUR_BEARER_TOKEN>' : null);

  const templates: ConfigTemplate[] = [
    {
      id: 'claude',
      filename: 'claude_desktop_config.json',
      title: 'Claude Desktop (MCP)',
      description: 'Connects Claude Desktop via Streamable HTTP (or optional SSH stdio).',
      content: JSON.stringify(
        {
          mcpServers: {
            'search-mcp': {
              type: 'streamable-http',
              url: `${resolvedBaseUrl}/mcp`,
              ...(activeBearerExample
                ? { headers: { Authorization: `Bearer ${activeBearerExample}` } }
                : {}),
            },
          },
        },
        null,
        2
      ),
    },
    {
      id: 'cursor',
      filename: 'mcp.json',
      title: 'Cursor (.cursor/mcp.json)',
      description: 'Drop into ~/.cursor/mcp.json or project .cursor/mcp.json.',
      content: JSON.stringify(
        {
          mcpServers: {
            'search-mcp': {
              url: `${resolvedBaseUrl}/mcp`,
              transport: 'streamable-http',
              ...(activeBearerExample
                ? { headers: { Authorization: `Bearer ${activeBearerExample}` } }
                : {}),
            },
          },
        },
        null,
        2
      ),
    },
    {
      id: 'opencode',
      filename: 'opencode.json',
      title: 'OpenCode / Generic HTTP MCP',
      description: 'Remote MCP configuration with Streamable HTTP endpoint.',
      content: JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          mcp: {
            'search-mcp': {
              type: 'remote',
              url: `${resolvedBaseUrl}/mcp`,
              enabled: true,
              ...(activeBearerExample
                ? { headers: { Authorization: `Bearer ${activeBearerExample}` } }
                : {}),
            },
          },
        },
        null,
        2
      ),
    },
    {
      id: 'env',
      filename: '.env',
      title: 'Self-Host .env Template',
      description: 'Server environment variables for Cloud Run, VPS, Docker, or local hosts.',
      content: [
        'NODE_ENV=production',
        'PORT=8000',
        'SEARXNG_URL=',
        'WIKIMEDIA_CONTACT_EMAIL=you@example.com',
        `CACHE_TTL_MINUTES=${envStatus?.cacheTtlMinutes ?? 10}`,
        'ACCESS_PASSWORD=',
        `MCP_AUTH_TOKEN=${mintedToken ?? ''}`,
        '',
      ].join('\n'),
    },
    {
      id: 'curl-rest',
      filename: 'search-router-examples.sh',
      title: 'REST & JSON-RPC Shell Cheatsheet',
      description: 'Verify /health, /search, /openapi.json, and /mcp from any terminal.',
      content: [
        '#!/usr/bin/env bash',
        `BASE="${resolvedBaseUrl}"`,
        ...(activeBearerExample ? [`TOKEN="${activeBearerExample}"`] : []),
        '',
        '# 1. Health check',
        'curl -s "${BASE}/health"',
        '',
        '# 2. Auto-routed search (normalized JSON)',
        activeBearerExample
          ? 'curl -s -H "Authorization: Bearer ${TOKEN}" "${BASE}/search?q=Alan+Turing&type=auto"'
          : 'curl -s "${BASE}/search?q=Alan+Turing&type=auto"',
        '',
        '# 3. Parallel multi-source search with URL dedupe',
        activeBearerExample
          ? 'curl -s -H "Authorization: Bearer ${TOKEN}" "${BASE}/search?q=Model+Context+Protocol&parallel=true"'
          : 'curl -s "${BASE}/search?q=Model+Context+Protocol&parallel=true"',
        '',
        '# 4. List MCP tools via Streamable HTTP',
        'curl -s -X POST "${BASE}/mcp" \\',
        ...(activeBearerExample ? ['  -H "Authorization: Bearer ${TOKEN}" \\'] : []),
        '  -H "Content-Type: application/json" \\',
        '  -H "Accept: application/json, text/event-stream" \\',
        '  -d \'{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}\'',
        '',
      ].join('\n'),
    },
  ];

  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ?? templates[0];

  async function copyContent(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  function downloadTemplate(tpl: ConfigTemplate) {
    const blob = new Blob([tpl.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tpl.filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      {/* 1. API Health Checks */}
      <section className="theme-surface rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Setup, API Health & Config Export
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Verify live endpoint readiness, configure environment variables, and export ready-to-use AI client templates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchHealth(false)}
              disabled={loadingHealth}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh Local</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchHealth(true)}
              disabled={probingDeep}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              <Activity className="h-3.5 w-3.5" />
              <span>{probingDeep ? 'Probing Upstream...' : 'Run Deep API Health Check'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="m-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {authStatus && (
          <div className="theme-surface-muted space-y-3 border-b border-slate-200 px-6 py-4 text-xs dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Bot Protection, Tiers &amp; Bearer Auth</span>
                </span>
                <span className="font-mono text-[11px]">
                  Limits: {authStatus.limits?.anonymousPerMin ?? 8} / {authStatus.limits?.userPerMin ?? 25} / {authStatus.limits?.ownerPerMin ?? 120} rpm
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px] tabular-nums">
                  Blocked bots: {authStatus.blockedRequests}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px]">
                  MCP_AUTH_TOKEN: {authStatus.mcpTokenConfigured ? 'Configured' : 'Unset'}
                </span>
                {typeof authStatus.mintedClientTokens === 'number' && authStatus.mintedClientTokens > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">
                      Active client tokens: {authStatus.mintedClientTokens}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {authStatus.tier !== 'owner' && onOpenLockSetup && (
                  <button
                    type="button"
                    onClick={onOpenLockSetup}
                    className="whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Sign In as Owner to Mint Bearer Token
                  </button>
                )}
                {authStatus.tier === 'owner' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleGenerateClientToken()}
                      disabled={mintingToken}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>{mintingToken ? 'Generating...' : 'Generate Client Bearer Token'}</span>
                    </button>
                    {(authStatus.mintedClientTokens ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeClientTokens()}
                        disabled={mintingToken}
                        className="whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Revoke Tokens
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {tokenError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {tokenError}
              </div>
            )}

            {mintedToken && (
              <div className="theme-surface space-y-2 rounded-lg border border-emerald-300/80 p-3 dark:border-emerald-800/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                    Client Bearer Token Ready (copy now — shown once, also injected into Config Export below)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyContent(mintedToken, 'bearer-raw')}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {copiedId === 'bearer-raw' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedId === 'bearer-raw' ? 'Copied Token' : 'Copy Token'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyContent(`Authorization: Bearer ${mintedToken}`, 'bearer-hdr')}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {copiedId === 'bearer-hdr' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedId === 'bearer-hdr' ? 'Copied Header' : 'Copy Header'}</span>
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto rounded bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300">
                  {mintedToken}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Works immediately against this running host. To make this token survive server restarts or use the exact same token on your Raspberry Pi, save <code className="font-mono">MCP_AUTH_TOKEN={mintedToken}</code> in your environment Secrets or <code className="font-mono">.env</code>.
                </p>
              </div>
            )}
          </div>
        )}

        {health && (
          <>
            <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800 md:grid-cols-4 md:divide-x md:divide-y-0">
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Status</div>
                <div
                  className={`mt-1 font-mono text-sm font-semibold ${
                    health.status === 'healthy'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {health.status}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Server Uptime</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {health.uptimeSeconds} s
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Listening Port</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {health.port}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Adapters</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {health.configuredAdapters} / {health.totalAdapters}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="theme-surface-muted border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr className="h-9">
                    <th className="px-6 font-medium">Local Endpoint / Subsystem</th>
                    <th className="px-4 font-medium">Status</th>
                    <th className="px-6 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {health.checks.map((c) => (
                    <tr key={c.name} className="h-10 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-6 font-mono font-medium text-slate-900 dark:text-slate-100">{c.name}</td>
                      <td className="px-4">
                        <span className="inline-flex items-center gap-1.5 font-mono font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{c.status}</span>
                        </span>
                      </td>
                      <td className="px-6 text-slate-600 dark:text-slate-400">{c.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {health.upstream && (
              <div className="border-t border-slate-200 dark:border-slate-800">
                <div className="theme-surface-muted px-6 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Live Upstream Knowledge API Probes
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="theme-surface-muted border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <tr className="h-9">
                        <th className="px-6 font-medium">Upstream Source</th>
                        <th className="px-4 font-medium">Status</th>
                        <th className="px-4 font-medium text-right">Hits</th>
                        <th className="px-4 font-medium text-right">Latency</th>
                        <th className="px-6 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {health.upstream.map((u) => (
                        <tr key={u.source} className="h-10 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-6 font-mono font-medium text-slate-900 dark:text-slate-100">{u.source}</td>
                          <td className="px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 font-mono font-medium ${
                                u.status === 'ok'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : u.status === 'skipped' || u.status === 'empty'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {u.status === 'ok' ? (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              ) : u.status === 'skipped' || u.status === 'empty' ? (
                                <MinusCircle className="h-3.5 w-3.5" />
                              ) : (
                                <AlertCircle className="h-3.5 w-3.5" />
                              )}
                              <span>{u.status}</span>
                            </span>
                          </td>
                          <td className="px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {u.count}
                          </td>
                          <td className="px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {u.latencyMs} ms
                          </td>
                          <td className="px-6 text-slate-500 dark:text-slate-400">{u.message ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* 2. Setup Instructions & Env Var Guide */}
      <section className="theme-surface space-y-5 rounded-xl border border-slate-200 p-6 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Quick Setup Guide</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Use this hosted endpoint right away or deploy Search MCP anywhere with Node 22 or Docker.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">1. Connect Your AI</div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Copy the <code className="font-mono text-slate-800 dark:text-slate-200">/mcp</code> config below into Claude Desktop, Cursor, or OpenCode—or import{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">/openapi.json</code> for REST tool-calling agents.
            </p>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">2. Configure Env Vars</div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Set <code className="font-mono text-slate-800 dark:text-slate-200">WIKIMEDIA_CONTACT_EMAIL</code> on your server for higher Wikipedia/Wikidata limits (~200 req/min). Set{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">MCP_AUTH_TOKEN</code> if exposing externally, and <code className="font-mono text-slate-800 dark:text-slate-200">SEARXNG_URL</code> only if you host SearXNG.
            </p>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">3. Host Anywhere</div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Deploy to Cloud Run, Railway, a VPS, or Docker using <code className="font-mono text-slate-800 dark:text-slate-200">deploy/self-host/docker-compose.yml</code> or{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">npm start</code>.
            </p>
          </div>
        </div>
      </section>

      {/* 3. New Client Troubleshooting */}
      <section className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">New Client Troubleshooting</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Common issues when wiring a new AI client to <code className="font-mono">/mcp</code>, <code className="font-mono">/sse</code>, or <code className="font-mono">/search</code>.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="theme-surface-muted border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr className="h-9">
                <th className="px-6 font-medium">Symptom</th>
                <th className="px-4 font-medium">Likely Cause</th>
                <th className="px-6 font-medium">How to Fix</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="px-6 py-3 font-mono font-medium text-slate-900 dark:text-slate-100">HTTP 401 / 403 on /mcp</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                  <code className="font-mono text-slate-800 dark:text-slate-200">MCP_AUTH_TOKEN</code> is enabled on the server.
                </td>
                <td className="px-6 py-3 text-slate-600 dark:text-slate-400">
                  Add header <code className="font-mono text-slate-800 dark:text-slate-200">Authorization: Bearer &lt;token&gt;</code> in your client, or leave the env var empty for local testing.
                </td>
              </tr>
              <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="px-6 py-3 font-mono font-medium text-slate-900 dark:text-slate-100">HTTP 406 on POST /mcp</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                  Client omitted the required Streamable HTTP <code className="font-mono text-slate-800 dark:text-slate-200">Accept</code> header.
                </td>
                <td className="px-6 py-3 text-slate-600 dark:text-slate-400">
                  Send <code className="font-mono text-slate-800 dark:text-slate-200">Accept: application/json, text/event-stream</code>, or connect older clients to <code className="font-mono text-slate-800 dark:text-slate-200">GET /sse</code>.
                </td>
              </tr>
              <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="px-6 py-3 font-mono font-medium text-slate-900 dark:text-slate-100">SSE connects, calls fail</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                  Reverse proxy buffers SSE streams or drops <code className="font-mono text-slate-800 dark:text-slate-200">?sessionId=...</code>.
                </td>
                <td className="px-6 py-3 text-slate-600 dark:text-slate-400">
                  Disable proxy buffering (<code className="font-mono text-slate-800 dark:text-slate-200">proxy_buffering off</code>) or switch the client to <code className="font-mono text-slate-800 dark:text-slate-200">POST /mcp</code>.
                </td>
              </tr>
              <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="px-6 py-3 font-mono font-medium text-slate-900 dark:text-slate-100">type=web returns 0 hits</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                  <code className="font-mono text-slate-800 dark:text-slate-200">SEARXNG_URL</code> is unset or SearXNG JSON is disabled.
                </td>
                <td className="px-6 py-3 text-slate-600 dark:text-slate-400">
                  Use <code className="font-mono text-slate-800 dark:text-slate-200">type=auto</code> (falls back cleanly), or enable <code className="font-mono text-slate-800 dark:text-slate-200">json</code> under <code className="font-mono text-slate-800 dark:text-slate-200">search.formats</code>.
                </td>
              </tr>
              <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="px-6 py-3 font-mono font-medium text-slate-900 dark:text-slate-100">Cloud AI cannot reach host</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                  Cloud clients cannot reach <code className="font-mono text-slate-800 dark:text-slate-200">localhost</code> or private LAN IPs.
                </td>
                <td className="px-6 py-3 text-slate-600 dark:text-slate-400">
                  Switch the preset below to <code className="font-mono text-slate-800 dark:text-slate-200">Current Host URL</code> or your public HTTPS domain.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Export Config Templates */}
      <section className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Export Config Templates</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Choose your target host URL, then copy or download any client/server configuration template.
            </p>
          </div>

          <div className="theme-surface-muted inline-flex items-center gap-1 rounded-lg border border-slate-200 p-1 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTargetPreset('current')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                targetPreset === 'current'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Current Host URL
            </button>
            <button
              type="button"
              onClick={() => setTargetPreset('localhost')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                targetPreset === 'localhost'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Localhost (:8000)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="theme-surface-muted border-b border-slate-200 dark:border-slate-800 lg:col-span-4 lg:border-b-0 lg:border-r">
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {templates.map((tpl) => {
                const active = activeTemplate.id === tpl.id;
                return (
                  <li key={tpl.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`w-full px-5 py-3.5 text-left transition-colors ${
                        active
                          ? 'bg-blue-50/90 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200'
                          : 'text-slate-700 hover:bg-slate-100/70 dark:text-slate-300 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="text-xs font-semibold">{tpl.title}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {tpl.filename}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-col lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div>
                <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {activeTemplate.filename}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{activeTemplate.description}</div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyContent(activeTemplate.content, activeTemplate.id)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedId === activeTemplate.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === activeTemplate.id ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadTemplate(activeTemplate)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>

            <pre className="max-h-96 flex-1 overflow-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100">
              {activeTemplate.content}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
