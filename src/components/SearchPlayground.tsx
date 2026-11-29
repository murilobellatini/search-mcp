import { appOrigin } from '../lib/base.ts';
import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MinusCircle,
  Search,
} from 'lucide-react';
import type { SearchApiResponse, SearchRouteType } from '../shared/types.ts';
import type { LiveQuotaState } from './AuthGatePanel.tsx';

const ROUTE_OPTIONS: Array<{ value: SearchRouteType; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'wiki', label: 'Wiki' },
  { value: 'data', label: 'Data' },
  { value: 'news', label: 'News' },
  { value: 'web', label: 'Web' },
];

const SAMPLE_QUERIES: Array<{ label: string; query: string; type: SearchRouteType }> = [
  { label: 'Alan Turing (wiki)', query: 'Alan Turing', type: 'auto' },
  { label: 'Population of Japan (data)', query: 'population of Japan', type: 'auto' },
  { label: 'Latest AI news (news)', query: 'latest AI news', type: 'auto' },
  { label: 'Heute Nachrichten (Tagesschau)', query: 'heute', type: 'auto' },
];

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function SearchPlayground({
  authToken = null,
  starBonusToken = null,
  accessTier = 'anonymous',
  onSearchRecorded,
  onQuotaUpdate,
}: {
  authToken?: string | null;
  starBonusToken?: string | null;
  accessTier?: 'anonymous' | 'user' | 'owner';
  onSearchRecorded?: (event: {
    query: string;
    routeType: SearchRouteType;
    resultCount: number;
    latencyMs: number;
    cacheHit: boolean;
  }) => void;
  onQuotaUpdate?: (quota: LiveQuotaState) => void;
}) {
  const [query, setQuery] = useState('Alan Turing');
  const [routeType, setRouteType] = useState<SearchRouteType>('auto');
  const [parallel, setParallel] = useState(false);
  const [bypassCache, setBypassCache] = useState(false);
  const [viewMode, setViewMode] = useState<'formatted' | 'json'>('formatted');
  const [manualBearer, setManualBearer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SearchApiResponse | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const effectiveBearer = manualBearer.trim() || authToken || '';

  async function executeSearch(
    q: string,
    type: SearchRouteType,
    isParallel: boolean,
    noCache: boolean
  ) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        q: trimmed,
        type,
      });
      if (isParallel) params.set('parallel', 'true');
      if (noCache && accessTier === 'owner') params.set('nocache', 'true');

      const headers: Record<string, string> = {};
      if (effectiveBearer) headers.Authorization = `Bearer ${effectiveBearer}`;
      if (starBonusToken) headers['X-Star-Bonus'] = starBonusToken;

      const res = await fetch(`/api/search?${params.toString()}`, { headers });
      const rlLimit = Number(res.headers.get('X-RateLimit-Limit'));
      const rlRemaining = Number(res.headers.get('X-RateLimit-Remaining'));
      const dailyLimitRaw = res.headers.get('X-RateLimit-Daily-Limit');
      const dailyRemainingRaw = res.headers.get('X-RateLimit-Daily-Remaining');
      const dailyResetAt = res.headers.get('X-RateLimit-Daily-Reset') || undefined;
      const minuteResetAt = res.headers.get('X-RateLimit-Minute-Reset') || undefined;

      if (Number.isFinite(rlLimit) && Number.isFinite(rlRemaining) && rlLimit > 0) {
        onQuotaUpdate?.({
          limit: rlLimit,
          remaining: rlRemaining,
          minuteResetAt,
          dailyLimit: dailyLimitRaw ? Number(dailyLimitRaw) : undefined,
          dailyRemaining: dailyRemainingRaw ? Number(dailyRemainingRaw) : undefined,
          dailyResetAt,
        });
      }
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || `Search failed with HTTP ${res.status}`);
      }
      const typedPayload = payload as SearchApiResponse;
      setData(typedPayload);
      const resolvedForLog: SearchRouteType =
        typedPayload.meta.resolvedType === 'wiki' ||
        typedPayload.meta.resolvedType === 'data' ||
        typedPayload.meta.resolvedType === 'news' ||
        typedPayload.meta.resolvedType === 'web'
          ? typedPayload.meta.resolvedType
          : type;
      onSearchRecorded?.({
        query: trimmed,
        routeType: resolvedForLog,
        resultCount: typedPayload.results.length,
        latencyMs: typedPayload.meta.totalLatencyMs,
        cacheHit: typedPayload.meta.cacheHit,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search request failed');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void executeSearch(query, routeType, parallel, bypassCache);
  }

  function handlePreset(preset: { query: string; type: SearchRouteType }) {
    setQuery(preset.query);
    setRouteType(preset.type);
    void executeSearch(preset.query, preset.type, parallel, bypassCache);
  }

  const curlCommand = `curl -s -H "Authorization: Bearer ${
    manualBearer.trim() || '<YOUR_BEARER_TOKEN>'
  }" "${appOrigin()}/search?q=${encodeURIComponent(
    query.trim() || 'Alan Turing'
  )}&type=${routeType}${parallel ? '&parallel=true' : ''}"`;

  async function copyText(text: string, target: 'curl' | 'json') {
    try {
      await navigator.clipboard.writeText(text);
      if (target === 'curl') {
        setCopiedCurl(true);
        setTimeout(() => setCopiedCurl(false), 1600);
      } else {
        setCopiedJson(true);
        setTimeout(() => setCopiedJson(false), 1600);
      }
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="space-y-6">
      <section className="theme-surface rounded-xl border border-slate-200 p-6 dark:border-slate-800">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Search Router Playground
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Query <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200">GET /search</code>{' '}
              with automatic classification across Wikipedia, Wikidata, World Bank, Eurostat, Our World in Data, Tagesschau, GDELT, Hacker News, and SearXNG.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Presets:</span>
            {SAMPLE_QUERIES.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handlePreset(preset)}
                className="whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a question, entity, or news topic..."
                aria-label="Search query"
                className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div
              role="group"
              aria-label="Route type"
              className="theme-surface-muted inline-flex items-center gap-1 rounded-lg border border-slate-200 p-1 shrink-0 dark:border-slate-800"
            >
              {ROUTE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRouteType(opt.value)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    routeType === opt.value
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="h-11 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? 'Routing...' : 'Run Search'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={parallel}
                  onChange={(e) => setParallel(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-900"
                />
                <span>Parallel multi-source merge & URL dedupe</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={accessTier === 'owner' ? bypassCache : false}
                  disabled={accessTier !== 'owner'}
                  onChange={(e) => setBypassCache(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900"
                />
                <span>
                  Bypass TTL cache{accessTier !== 'owner' ? ' (Owner only)' : ''}
                </span>
              </label>

              {!authToken && (
                <input
                  type="text"
                  value={manualBearer}
                  onChange={(e) => setManualBearer(e.target.value)}
                  placeholder="Paste smcp_... Bearer token"
                  aria-label="Bearer token"
                  className="h-8 w-56 rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              )}
            </div>

            <div className="flex items-center gap-2">
              <code className="hidden max-w-md truncate rounded bg-slate-100 px-2.5 py-1 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300 lg:inline-block">
                {curlCommand}
              </code>
              <button
                type="button"
                onClick={() => void copyText(curlCommand, 'curl')}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedCurl ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCurl ? 'Copied curl' : 'Copy curl'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {!data && !loading && !error && (
        <section className="theme-surface rounded-xl border border-slate-200 p-10 text-center dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Ready to route a live query</h2>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-600 dark:text-slate-400">
            Click Run Search or pick one of the presets above to inspect real-time routing decisions, adapter latencies, and the normalized JSON payload.
          </p>
          <button
            type="button"
            onClick={() => void executeSearch(query, routeType, parallel, bypassCache)}
            className="mt-4 inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Run Initial Query
          </button>
        </section>
      )}

      {loading && (
        <section className="theme-surface space-y-4 rounded-xl border border-slate-200 p-6 dark:border-slate-800">
          <div className="h-5 w-48 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="h-14 rounded bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-14 rounded bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-14 rounded bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-14 rounded bg-slate-100 dark:bg-slate-800/70" />
          </div>
          <div className="h-28 rounded bg-slate-100 dark:bg-slate-800/70" />
        </section>
      )}

      {data && !loading && (
        <>
          <section className="theme-surface rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="grid grid-cols-2 divide-y divide-slate-200 dark:divide-slate-800 md:grid-cols-4 md:divide-x md:divide-y-0">
              <div className="p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Resolved Route</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100">
                  {data.meta.resolvedType}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Latency</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {data.meta.totalLatencyMs} ms
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cache State</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100">
                  {data.meta.cacheHit ? 'HIT (cached)' : `MISS (TTL ${data.meta.cacheTtlSeconds}s)`}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Normalized Results</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {data.results.length} items
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <span className="font-medium text-slate-800 dark:text-slate-200">Routing trace: </span>
              {data.meta.routingReason}
            </div>

            <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="theme-surface-muted text-slate-500 dark:text-slate-400">
                  <tr className="h-9 border-b border-slate-200 dark:border-slate-800">
                    <th className="px-4 font-medium">Adapter</th>
                    <th className="px-4 font-medium">Outcome</th>
                    <th className="px-4 font-medium text-right">Results</th>
                    <th className="px-4 font-medium text-right">Latency</th>
                    <th className="px-4 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.meta.sourceStats.map((stat) => (
                    <tr key={stat.source} className="h-10 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 font-mono font-medium text-slate-900 dark:text-slate-100">{stat.source}</td>
                      <td className="px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            stat.status === 'ok'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : stat.status === 'empty' || stat.status === 'skipped'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {stat.status === 'ok' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : stat.status === 'empty' || stat.status === 'skipped' ? (
                            <MinusCircle className="h-3.5 w-3.5" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5" />
                          )}
                          <span>{stat.status}</span>
                        </span>
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {stat.count}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {stat.latencyMs} ms
                      </td>
                      <td className="px-4 text-slate-500 dark:text-slate-400">{stat.message ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="theme-surface rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div className="theme-surface-muted flex items-center gap-1 rounded-lg border border-slate-200 p-1 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode('formatted')}
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === 'formatted'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Formatted Results
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('json')}
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === 'json'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Normalized JSON (/search)
                </button>
              </div>

              <button
                type="button"
                onClick={() => void copyText(JSON.stringify(data.results, null, 2), 'json')}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedJson ? 'Copied JSON' : 'Copy Normalized JSON'}</span>
              </button>
            </div>

            {data.results.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-400">
                No records matched this query across the selected sources. Try enabling{' '}
                <span className="font-medium text-slate-900 dark:text-slate-100">Parallel multi-source merge</span> or switching route type.
              </div>
            ) : viewMode === 'formatted' ? (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.results.map((item, idx) => {
                  const safeUrl = isSafeHttpUrl(item.url);
                  return (
                    <li key={`${item.url}-${idx}`} className="px-6 py-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-300">{item.source}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {item.date ? item.date.slice(0, 10) : 'undated'}
                        </span>
                      </div>
                      <div className="mt-1">
                        {safeUrl ? (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-400"
                          >
                            <span>{item.title}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</span>
                        )}
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{item.snippet}</p>
                      <div className="mt-1 truncate font-mono text-xs text-slate-400 dark:text-slate-500">{item.url}</div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="p-4">
                <pre className="max-h-[520px] overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                  {JSON.stringify(data.results, null, 2)}
                </pre>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
