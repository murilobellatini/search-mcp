import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  MinusCircle,
  RefreshCw,
} from 'lucide-react';
import type { SourceExecutionStat } from '../shared/types.ts';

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
  wikimediaContactEmail: string;
  cacheTtlMinutes: number;
  authEnabled: boolean;
}

type ExportTargetPreset = 'current' | 'pi-lan' | 'localhost';

interface ConfigTemplate {
  id: string;
  filename: string;
  title: string;
  description: string;
  content: string;
}

export function SetupHealthExport() {
  const [health, setHealth] = useState<HealthReportResponse | null>(null);
  const [envStatus, setEnvStatus] = useState<EnvConfigStatus | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(true);
  const [probingDeep, setProbingDeep] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [targetPreset, setTargetPreset] = useState<ExportTargetPreset>('pi-lan');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('claude');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const resolvedBaseUrl =
    targetPreset === 'current'
      ? currentOrigin
      : targetPreset === 'pi-lan'
        ? 'http://raspberrypi.local:8000'
        : 'http://localhost:8000';

  async function fetchHealth(deep: boolean) {
    if (deep) {
      setProbingDeep(true);
    } else {
      setLoadingHealth(true);
    }
    setError(null);
    try {
      const [healthRes, adaptersRes] = await Promise.all([
        fetch(`/api/health-report${deep ? '?deep=true' : ''}`),
        fetch('/api/adapters'),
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
  }, []);

  const templates: ConfigTemplate[] = [
    {
      id: 'claude',
      filename: 'claude_desktop_config.json',
      title: 'Claude Desktop (MCP)',
      description: 'Connects Claude Desktop via Streamable HTTP or SSH stdio to your Pi.',
      content: JSON.stringify(
        {
          mcpServers: {
            pisearch: {
              type: 'streamable-http',
              url: `${resolvedBaseUrl}/mcp`,
            },
            'pisearch-ssh-stdio': {
              command: 'ssh',
              args: [
                'pi@raspberrypi.local',
                'node',
                '/opt/pisearch-mcp/src/server/mcpStdio.ts',
              ],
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
            'pisearch-mcp': {
              url: `${resolvedBaseUrl}/mcp`,
              transport: 'streamable-http',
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
      description: 'Remote MCP configuration with optional Authorization Bearer header.',
      content: JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          mcp: {
            pisearch: {
              type: 'remote',
              url: `${resolvedBaseUrl}/mcp`,
              enabled: true,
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
      title: 'Raspberry Pi .env Template',
      description: 'Place at /opt/pisearch-mcp/.env (or alongside docker-compose.yml).',
      content: [
        'NODE_ENV=production',
        'PORT=8000',
        'SEARXNG_URL=http://127.0.0.1:8080',
        `WIKIMEDIA_CONTACT_EMAIL=${envStatus?.wikimediaContactEmail || 'you@example.com'}`,
        `CACHE_TTL_MINUTES=${envStatus?.cacheTtlMinutes ?? 10}`,
        'MCP_AUTH_TOKEN=',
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
        '',
        '# 1. Health check',
        'curl -s "${BASE}/health"',
        '',
        '# 2. Auto-routed search (normalized JSON)',
        'curl -s "${BASE}/search?q=Alan+Turing&type=auto"',
        '',
        '# 3. Parallel multi-source search with URL dedupe',
        'curl -s "${BASE}/search?q=Raspberry+Pi+5&parallel=true"',
        '',
        '# 4. List MCP tools via Streamable HTTP',
        'curl -s -X POST "${BASE}/mcp" \\',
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
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Setup, API Health & Config Export
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Verify live endpoint readiness, configure environment variables, and export ready-to-use AI client templates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchHealth(false)}
              disabled={loadingHealth}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
          <div className="m-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            {error}
          </div>
        )}

        {health && (
          <>
            <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 md:grid-cols-4 md:divide-x md:divide-y-0">
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500">Overall Status</div>
                <div
                  className={`mt-1 font-mono text-sm font-semibold ${
                    health.status === 'healthy' ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {health.status}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500">Server Uptime</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                  {health.uptimeSeconds} s
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500">Listening Port</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                  {health.port}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500">Active Adapters</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                  {health.configuredAdapters} / {health.totalAdapters}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr className="h-9">
                    <th className="px-6 font-medium">Local Endpoint / Subsystem</th>
                    <th className="px-4 font-medium">Status</th>
                    <th className="px-6 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {health.checks.map((c) => (
                    <tr key={c.name} className="h-10 hover:bg-slate-50/70">
                      <td className="px-6 font-mono font-medium text-slate-900">{c.name}</td>
                      <td className="px-4">
                        <span className="inline-flex items-center gap-1.5 font-mono font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{c.status}</span>
                        </span>
                      </td>
                      <td className="px-6 text-slate-600">{c.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {health.upstream && (
              <div className="border-t border-slate-200">
                <div className="bg-slate-50 px-6 py-2.5 text-xs font-semibold text-slate-700">
                  Live Upstream Knowledge API Probes
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/50 text-slate-500">
                      <tr className="h-9">
                        <th className="px-6 font-medium">Upstream Source</th>
                        <th className="px-4 font-medium">Status</th>
                        <th className="px-4 font-medium text-right">Hits</th>
                        <th className="px-4 font-medium text-right">Latency</th>
                        <th className="px-6 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {health.upstream.map((u) => (
                        <tr key={u.source} className="h-10 hover:bg-slate-50/70">
                          <td className="px-6 font-mono font-medium text-slate-900">{u.source}</td>
                          <td className="px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 font-mono font-medium ${
                                u.status === 'ok'
                                  ? 'text-emerald-700'
                                  : u.status === 'skipped' || u.status === 'empty'
                                    ? 'text-amber-700'
                                    : 'text-red-700'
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
                          <td className="px-4 text-right font-mono tabular-nums text-slate-700">
                            {u.count}
                          </td>
                          <td className="px-4 text-right font-mono tabular-nums text-slate-700">
                            {u.latencyMs} ms
                          </td>
                          <td className="px-6 text-slate-500">{u.message ?? '—'}</td>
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
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Setup Instructions</h2>
          <p className="mt-1 text-sm text-slate-600">
            Configure environment variables on the server side only (AI Studio Secrets or Raspberry Pi <code className="text-xs">.env</code>), then connect your AI client.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-2 border-t border-slate-200 pt-4">
            <div className="text-sm font-semibold text-slate-900">1. Set Environment Variables</div>
            <p className="text-xs leading-relaxed text-slate-600">
              Set <code className="font-mono text-slate-800">WIKIMEDIA_CONTACT_EMAIL</code> so Wikipedia and Wikidata receive a valid User-Agent (~200 req/min). Set{' '}
              <code className="font-mono text-slate-800">MCP_AUTH_TOKEN</code> if exposing externally. Leave{' '}
              <code className="font-mono text-slate-800">SEARXNG_URL</code> blank in cloud preview unless you host a public SearXNG instance.
            </p>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-4">
            <div className="text-sm font-semibold text-slate-900">2. Run on Raspberry Pi</div>
            <p className="text-xs leading-relaxed text-slate-600">
              Use <code className="font-mono text-slate-800">deploy/pi/docker-compose.yml</code> (launches MCP Host on <code className="font-mono">:8000</code> + SearXNG JSON on <code className="font-mono">:8080</code>) or run{' '}
              <code className="font-mono text-slate-800">./deploy/pi/install.sh</code> for native Node 22 + systemd.
            </p>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-4">
            <div className="text-sm font-semibold text-slate-900">3. Connect Any AI</div>
            <p className="text-xs leading-relaxed text-slate-600">
              Import the Streamable HTTP URL (<code className="font-mono text-slate-800">/mcp</code>) in Claude Desktop, Cursor, or OpenCode, or import{' '}
              <code className="font-mono text-slate-800">/openapi.json</code> for REST tool-calling agents.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Export Config Templates */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Export Config Templates</h2>
            <p className="text-xs text-slate-500">
              Choose your target host URL, then copy or download any client/server configuration template.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTargetPreset('pi-lan')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                targetPreset === 'pi-lan'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Raspberry Pi (:8000)
            </button>
            <button
              type="button"
              onClick={() => setTargetPreset('localhost')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                targetPreset === 'localhost'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Localhost (:8000)
            </button>
            <button
              type="button"
              onClick={() => setTargetPreset('current')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                targetPreset === 'current'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Current Preview URL
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="border-b border-slate-200 bg-slate-50/70 lg:col-span-4 lg:border-b-0 lg:border-r">
            <ul className="divide-y divide-slate-200">
              {templates.map((tpl) => {
                const active = activeTemplate.id === tpl.id;
                return (
                  <li key={tpl.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`w-full px-5 py-3.5 text-left transition-colors ${
                        active ? 'bg-blue-50/80 text-blue-900' : 'text-slate-700 hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="text-xs font-semibold">{tpl.title}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {tpl.filename}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-col lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <div>
                <div className="font-mono text-xs font-semibold text-slate-900">
                  {activeTemplate.filename}
                </div>
                <div className="text-xs text-slate-500">{activeTemplate.description}</div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyContent(activeTemplate.content, activeTemplate.id)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedId === activeTemplate.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === activeTemplate.id ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadTemplate(activeTemplate)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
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
