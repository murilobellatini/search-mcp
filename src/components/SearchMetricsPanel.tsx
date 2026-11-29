import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { SearchMetricsSnapshot } from '../shared/types.ts';

export function SearchMetricsPanel({ authToken = null }: { authToken?: string | null }) {
  const [metrics, setMetrics] = useState<SearchMetricsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadMetrics() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/metrics', {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as SearchMetricsSnapshot;
      setMetrics(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load search metrics');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMetrics();
  }, [authToken]);

  if (loading && !metrics) {
    return <div className="theme-surface h-48 rounded-xl border border-slate-200 dark:border-slate-800" />;
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
        {error}
      </div>
    );
  }

  if (!metrics) return null;

  const routeEntries = Object.entries(metrics.routeBreakdown);

  return (
    <section className="theme-surface rounded-xl border border-slate-200 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Search Metrics</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live routing throughput, latency percentiles, and per-source yields from this host.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadMetrics()}
          className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh Metrics</span>
        </button>
      </div>

      <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800 md:grid-cols-4 md:divide-x md:divide-y-0">
        <div className="px-6 py-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Searches</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.totalSearches}
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Avg Latency</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.avgLatencyMs} ms
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">p95 Latency</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.p95LatencyMs} ms
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cache Hit Rate</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.hitRate}%
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6 border-b border-slate-200 px-6 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        <span className="font-medium text-slate-800 dark:text-slate-200">Routes:</span>
        {routeEntries.map(([route, count]) => (
          <span key={route} className="font-mono tabular-nums">
            {route}: <strong className="text-slate-900 dark:text-slate-100">{count}</strong>
          </span>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="theme-surface-muted border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <tr className="h-9">
              <th className="px-6 font-medium">Source</th>
              <th className="px-4 font-medium text-right">Calls</th>
              <th className="px-4 font-medium text-right">OK</th>
              <th className="px-4 font-medium text-right">Empty</th>
              <th className="px-4 font-medium text-right">Errors / Timeouts</th>
              <th className="px-4 font-medium text-right">Results</th>
              <th className="px-6 font-medium text-right">Avg Latency</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {metrics.sourceBreakdown.map((row) => (
              <tr key={row.source} className="h-10 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="px-6 font-mono font-medium text-slate-900 dark:text-slate-100">{row.source}</td>
                <td className="px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{row.calls}</td>
                <td className="px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{row.okCount}</td>
                <td className="px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">{row.emptyCount}</td>
                <td className="px-4 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                  {row.errorCount + row.timeoutCount}
                </td>
                <td className="px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {row.totalResults}
                </td>
                <td className="px-6 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {row.avgLatencyMs} ms
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {metrics.recentQueries.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800">
          <div className="theme-surface-muted px-6 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Recent Queries
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {metrics.recentQueries.map((q, idx) => (
              <li
                key={`${q.timestamp}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{q.resolvedType}</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="truncate text-slate-700 dark:text-slate-300">{q.query}</span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>{q.resultCount} items</span>
                  <span>{q.latencyMs} ms</span>
                  <span>{q.cacheHit ? 'cached' : 'live'}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
