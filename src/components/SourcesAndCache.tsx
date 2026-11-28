import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  MinusCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  AdapterDescriptor,
  CacheStatsSnapshot,
  SourceExecutionStat,
} from '../shared/types.ts';

interface AdaptersResponse {
  adapters: AdapterDescriptor[];
  cache: CacheStatsSnapshot;
  config: {
    port: number;
    searxngConfigured: boolean;
    wikimediaContactConfigured: boolean;
    cacheTtlMinutes: number;
    authEnabled: boolean;
  };
}

export function SourcesAndCache({ authToken = null }: { authToken?: string | null }) {
  const [data, setData] = useState<AdaptersResponse | null>(null);
  const [probeStats, setProbeStats] = useState<Record<string, SourceExecutionStat>>({});
  const [probing, setProbing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadSnapshot() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/adapters', {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as AdaptersResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load adapters');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSnapshot();
  }, [authToken]);

  async function handleProbeAll() {
    setProbing(true);
    setError(null);
    try {
      const res = await fetch('/api/adapters/probe', {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!res.ok) throw new Error(`Probe failed (HTTP ${res.status})`);
      const json = (await res.json()) as { stats: SourceExecutionStat[] };
      const map: Record<string, SourceExecutionStat> = {};
      for (const s of json.stats) {
        map[s.source] = s;
      }
      setProbeStats(map);
      await loadSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adapter probe failed');
    } finally {
      setProbing(false);
    }
  }

  async function handleClearCache() {
    setClearing(true);
    try {
      const res = await fetch('/api/cache/clear', {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await loadSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear cache');
    } finally {
      setClearing(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="theme-surface h-36 rounded-xl border border-slate-200 dark:border-slate-800" />
        <div className="theme-surface h-64 rounded-xl border border-slate-200 dark:border-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <>
          <section className="theme-surface rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  Knowledge Source Adapters
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Free upstream adapters with 5,000 ms per-source timeout and compliant Wikimedia User-Agent identification.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleProbeAll()}
                disabled={probing}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                <Activity className="h-3.5 w-3.5" />
                <span>{probing ? 'Probing Upstream...' : 'Probe All Adapters'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800 md:grid-cols-4 md:divide-x md:divide-y-0">
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Wikimedia Contact</div>
                <div className="mt-1 truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                  {data.config.wikimediaContactConfigured ? 'Configured (server env)' : 'Default User-Agent'}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">SearXNG Upstream</div>
                <div className="mt-1 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                  {data.config.searxngConfigured ? 'Configured' : 'Unset (Skipped safely)'}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cache TTL</div>
                <div className="mt-1 font-mono text-xs font-medium tabular-nums text-slate-900 dark:text-slate-100">
                  {data.config.cacheTtlMinutes} minutes
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">MCP Bearer Auth</div>
                <div className="mt-1 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                  {data.config.authEnabled ? 'Enabled' : 'Open LAN mode'}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="theme-surface-muted text-slate-500 dark:text-slate-400">
                  <tr className="h-10 border-b border-slate-200 dark:border-slate-800">
                    <th className="px-6 font-medium">Adapter</th>
                    <th className="px-4 font-medium">Route</th>
                    <th className="px-4 font-medium">Endpoint Template</th>
                    <th className="px-4 font-medium">Policy & Rate Limit</th>
                    <th className="px-4 font-medium text-right">Timeout</th>
                    <th className="px-6 font-medium text-right">Live Probe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.adapters.map((adapter) => {
                    const probe = probeStats[adapter.id];
                    return (
                      <tr key={adapter.id} className="h-12 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-6">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{adapter.name}</div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{adapter.id}</div>
                        </td>
                        <td className="px-4 font-mono text-slate-700 dark:text-slate-300">{adapter.category}</td>
                        <td className="max-w-xs truncate px-4 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          {adapter.endpointTemplate}
                        </td>
                        <td className="px-4 text-slate-600 dark:text-slate-400">{adapter.licenseNote}</td>
                        <td className="px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {adapter.timeoutMs} ms
                        </td>
                        <td className="px-6 text-right">
                          {!probe ? (
                            <span className="text-slate-400 dark:text-slate-500">
                              {adapter.configured ? 'Ready' : 'Not set'}
                            </span>
                          ) : probe.status === 'ok' ? (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{probe.latencyMs} ms ({probe.count})</span>
                            </span>
                          ) : probe.status === 'skipped' || probe.status === 'empty' ? (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium text-amber-700 dark:text-amber-400">
                              <MinusCircle className="h-3.5 w-3.5" />
                              <span>{probe.status}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium text-red-700 dark:text-red-400">
                              <AlertCircle className="h-3.5 w-3.5" />
                              <span>{probe.status}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="theme-surface rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">In-Memory Result Cache</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Bounded to {data.cache.maxEntries} entries · {data.cache.ttlSeconds}s expiration window.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadSnapshot()}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearCache()}
                  disabled={clearing || data.cache.entries === 0}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{clearing ? 'Clearing...' : 'Clear Cache'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800 md:grid-cols-4 md:divide-x md:divide-y-0">
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cached Queries</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {data.cache.entries} / {data.cache.maxEntries}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cache Hits</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {data.cache.hits}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cache Misses</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {data.cache.misses}
                </div>
              </div>
              <div className="px-6 py-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Hit Rate</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {data.cache.hitRate}%
                </div>
              </div>
            </div>

            {data.cache.keys.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Cache is currently empty. Queries run in the Search Router or via MCP populate this table automatically.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="theme-surface-muted text-slate-500 dark:text-slate-400">
                    <tr className="h-9 border-b border-slate-200 dark:border-slate-800">
                      <th className="px-6 font-medium">Cache Key</th>
                      <th className="px-4 font-medium text-right">Items</th>
                      <th className="px-6 font-medium text-right">Expires In</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data.cache.keys.map((entry) => (
                      <tr key={entry.key} className="h-10 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-6 font-mono text-slate-800 dark:text-slate-200">{entry.key}</td>
                        <td className="px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {entry.resultCount}
                        </td>
                        <td className="px-6 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {entry.expiresInSeconds} s
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
