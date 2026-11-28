import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { SearchMetricsSnapshot } from '../shared/types.ts';

export function SearchMetricsPanel() {
  const [metrics, setMetrics] = useState<SearchMetricsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadMetrics() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/metrics');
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
  }, []);

  if (loading && !metrics) {
    return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
        {error}
      </div>
    );
  }

  if (!metrics) return null;

  const routeEntries = Object.entries(metrics.routeBreakdown);

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Search Metrics</h2>
          <p className="text-xs text-slate-500">
            Live routing throughput, latency percentiles, and per-source yields from this host.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadMetrics()}
          className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh Metrics</span>
        </button>
      </div>

      <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 md:grid-cols-4 md:divide-x md:divide-y-0">
        <div className="px-6 py-4">
          <div className="text-xs font-medium text-slate-500">Total Searches</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
            {metrics.totalSearches}
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs font-medium text-slate-500">Avg Latency</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
            {metrics.avgLatencyMs} ms
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs font-medium text-slate-500">p95 Latency</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
            {metrics.p95LatencyMs} ms
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs font-medium text-slate-500">Cache Hit Rate</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
            {metrics.hitRate}%
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6 border-b border-slate-200 px-6 py-3 text-xs text-slate-600">
        <span className="font-medium text-slate-800">Routes:</span>
        {routeEntries.map(([route, count]) => (
          <span key={route} className="font-mono tabular-nums">
            {route}: <strong className="text-slate-900">{count}</strong>
          </span>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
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
          <tbody className="divide-y divide-slate-200">
            {metrics.sourceBreakdown.map((row) => (
              <tr key={row.source} className="h-10 hover:bg-slate-50/70">
                <td className="px-6 font-mono font-medium text-slate-900">{row.source}</td>
                <td className="px-4 text-right font-mono tabular-nums text-slate-700">{row.calls}</td>
                <td className="px-4 text-right font-mono tabular-nums text-emerald-700">{row.okCount}</td>
                <td className="px-4 text-right font-mono tabular-nums text-slate-500">{row.emptyCount}</td>
                <td className="px-4 text-right font-mono tabular-nums text-red-700">
                  {row.errorCount + row.timeoutCount}
                </td>
                <td className="px-4 text-right font-mono tabular-nums text-slate-700">
                  {row.totalResults}
                </td>
                <td className="px-6 text-right font-mono tabular-nums text-slate-700">
                  {row.avgLatencyMs} ms
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {metrics.recentQueries.length > 0 && (
        <div className="border-t border-slate-200">
          <div className="bg-slate-50 px-6 py-2 text-xs font-semibold text-slate-700">
            Recent Queries
          </div>
          <ul className="divide-y divide-slate-100">
            {metrics.recentQueries.map((q, idx) => (
              <li
                key={`${q.timestamp}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="font-mono font-medium text-slate-900">{q.resolvedType}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="truncate text-slate-700">{q.query}</span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-slate-500">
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
