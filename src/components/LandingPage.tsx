import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, ExternalLink, Search } from 'lucide-react';
import type {
  SearchApiResponse,
  SearchMetricsSnapshot,
  SearchRouteType,
} from '../shared/types.ts';
import type { AccessTier } from './AuthGatePanel.tsx';
import type { UserUsageProfile } from '../lib/usageTracker.ts';
import {
  McpHubVisual,
  McpServerIcon,
  type KnowledgeGroupType,
} from './McpHubVisual.tsx';

export type NavigationTarget = 'overview' | 'swagger' | 'router' | 'setup' | 'mcp' | 'connect' | 'deck';

export interface RecordedSearchEvent {
  query: string;
  routeType: SearchRouteType;
  resultCount: number;
  latencyMs: number;
  cacheHit: boolean;
}

interface LandingPageProps {
  onNavigate: (tab: NavigationTarget) => void;
  authToken?: string | null;
  accessTier?: AccessTier;
  userUsage?: UserUsageProfile | null;
  lockedForAnonymous?: boolean;
  onRequestSignIn?: () => void;
  onGoogleSignIn?: () => Promise<void>;
  onSearchRecorded?: (event: RecordedSearchEvent) => void;
}

const MINI_ROUTE_TYPES: SearchRouteType[] = ['auto', 'wiki', 'data', 'news', 'web'];

const CURIOSITY_PROMPTS: Array<{
  label: string;
  query: string;
  type: SearchRouteType;
}> = [
  { label: 'Alan Turing', query: 'Alan Turing', type: 'auto' },
  { label: 'Population of Japan', query: 'population of Japan', type: 'auto' },
  { label: 'Latest AI news', query: 'latest AI news', type: 'auto' },
];

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function LandingPage({
  onNavigate,
  authToken,
  accessTier = 'anonymous',
  userUsage = null,
  lockedForAnonymous = false,
  onRequestSignIn,
  onGoogleSignIn,
  onSearchRecorded,
}: LandingPageProps) {
  const [query, setQuery] = useState('');
  const [routeType, setRouteType] = useState<SearchRouteType>('auto');
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchData, setSearchData] = useState<SearchApiResponse | null>(null);

  const [configuredCount, setConfiguredCount] = useState(5);
  const [healthy, setHealthy] = useState(true);
  const [metrics, setMetrics] = useState<SearchMetricsSnapshot | null>(null);

  async function refreshOverviewTelemetry() {
    try {
      const [healthRes, metricsRes] = await Promise.all([
        fetch('/api/health-report'),
        fetch('/api/metrics'),
      ]);

      if (healthRes.ok) {
        const h = (await healthRes.json()) as {
          status?: string;
          configuredAdapters?: number;
        };
        setHealthy(h.status === 'healthy');
        if (typeof h.configuredAdapters === 'number') {
          setConfiguredCount(h.configuredAdapters);
        }
      } else {
        setHealthy(false);
      }

      if (metricsRes.ok) {
        const m = (await metricsRes.json()) as SearchMetricsSnapshot;
        setMetrics(m);
      }
    } catch {
      setHealthy(false);
    }
  }

  useEffect(() => {
    void refreshOverviewTelemetry();
  }, []);

  async function executeQuickSearch(q: string, t: SearchRouteType) {
    if (lockedForAnonymous) {
      if (onRequestSignIn) onRequestSignIn();
      return;
    }
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setSearchError(null);
    try {
      const params = new URLSearchParams({ q: trimmed, type: t });
      const res = await fetch(`/api/search?${params.toString()}`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      const payload = json as SearchApiResponse;
      setSearchData(payload);
      const resolvedForLog: SearchRouteType =
        payload.meta.resolvedType === 'wiki' ||
        payload.meta.resolvedType === 'data' ||
        payload.meta.resolvedType === 'news' ||
        payload.meta.resolvedType === 'web'
          ? payload.meta.resolvedType
          : t;
      onSearchRecorded?.({
        query: trimmed,
        routeType: resolvedForLog,
        resultCount: payload.results.length,
        latencyMs: payload.meta.totalLatencyMs,
        cacheHit: payload.meta.cacheHit,
      });
      void refreshOverviewTelemetry();
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void executeQuickSearch(query, routeType);
  }

  function handleDiagramGroupClick(sampleQuery: string, groupType: KnowledgeGroupType) {
    setQuery(sampleQuery);
    setRouteType(groupType);
    void executeQuickSearch(sampleQuery, groupType);
  }

  const activeDiagramHighlight: KnowledgeGroupType | null =
    searchData &&
    (searchData.meta.resolvedType === 'wiki' ||
      searchData.meta.resolvedType === 'data' ||
      searchData.meta.resolvedType === 'news' ||
      searchData.meta.resolvedType === 'web')
      ? searchData.meta.resolvedType
      : routeType !== 'auto'
        ? routeType
        : null;

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* 1. Simple Hero + Visual Hub */}
      <section className="grid grid-cols-1 items-stretch gap-6 border-b border-slate-200 pb-8 dark:border-slate-800 sm:gap-8 sm:pb-10 lg:grid-cols-12">
        <div className="flex flex-col justify-center space-y-5 lg:col-span-5">
          <div className="flex items-center gap-3">
            <McpServerIcon className="h-9 w-9 shrink-0" />
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Search MCP · Open-source &amp; key-free
            </span>
          </div>

          <h1
            className="font-semibold tracking-tight text-slate-900 dark:text-white"
            style={{
              fontSize: 'clamp(2.1rem, 4vw, 3.2rem)',
              lineHeight: 1.08,
              textWrap: 'balance',
            }}
          >
            Free web search for every AI.
          </h1>

          <p className="max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
            Skip $4–$15 commercial search APIs. Give any AI one endpoint for 6 official public knowledge sources—at $0, with zero API keys or scraping.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-1 sm:gap-5">
            <button
              type="button"
              onClick={() => onNavigate('connect')}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              <span>Connect to Your AI</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('swagger')}
              className="min-h-[44px] whitespace-nowrap text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 hover:decoration-slate-900 dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-white dark:hover:decoration-white"
            >
              Open Swagger
            </button>

            <button
              type="button"
              onClick={() => onNavigate('router')}
              className="min-h-[44px] whitespace-nowrap text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 hover:decoration-slate-900 dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-white dark:hover:decoration-white"
            >
              Playground
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Wikipedia · Wikidata · Tagesschau · GDELT · Hacker News · SearXNG
          </p>
        </div>

        <div className="lg:col-span-7">
          <McpHubVisual
            healthy={healthy}
            configuredCount={configuredCount}
            highlightedGroup={activeDiagramHighlight}
            onTryGroupSample={handleDiagramGroupClick}
          />
        </div>
      </section>

      {/* 2. Immediate Curiosity Try-It Box */}
      <section className="rounded-xl border p-4 space-y-4 theme-surface sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              Try a query right now
            </span>
            <span className="text-xs text-slate-400">·</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {CURIOSITY_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setQuery(sample.query);
                    setRouteType(sample.type);
                    void executeQuickSearch(sample.query, sample.type);
                  }}
                  className="whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            {accessTier === 'anonymous' ? (
              <>
                <span>Guest limit: 8/min</span>
                {onGoogleSignIn && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => void onGoogleSignIn()}
                      className="font-medium text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-800 dark:text-sky-400 dark:decoration-sky-700"
                    >
                      Sign in with Google for 25/min
                    </button>
                  </>
                )}
              </>
            ) : accessTier === 'owner' ? (
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                Owner tier · 120/min{userUsage ? ` · ${userUsage.dailyCount} today` : ''}
              </span>
            ) : (
              <span className="font-medium text-blue-700 dark:text-sky-400">
                Signed in · 25/min{userUsage ? ` · ${userUsage.dailyCount} today` : ''}
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Small router query"
              placeholder="Type any topic, number, or news keyword..."
              className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-sky-400 sm:h-10"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex flex-1 items-center gap-0.5 overflow-x-auto rounded-lg border p-1 theme-surface-muted md:flex-none">
              {MINI_ROUTE_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRouteType(t)}
                  className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-2 text-xs font-medium transition-colors md:flex-none md:py-1 ${
                    routeType === t
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="h-11 whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 sm:h-10"
            >
              {loading ? 'Routing...' : 'Search'}
            </button>
          </div>
        </form>

        {searchError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300">
            {searchError}
          </div>
        )}

        {searchData && (
          <div className="space-y-3 border-t border-slate-200/70 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-slate-500 dark:text-slate-400">
              <span>route: {searchData.meta.resolvedType}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{searchData.meta.totalLatencyMs} ms</span>
              <span aria-hidden="true">·</span>
              <span>{searchData.meta.cacheHit ? 'cache hit' : 'live fetch'}</span>
            </div>

            {searchData.results.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No results returned for this query.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200/60 dark:divide-slate-800">
                {searchData.results.slice(0, 4).map((item, i) => (
                  <li key={`${item.url}-${i}`} className="py-2.5">
                    <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {item.source}
                      </span>
                      {item.date && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.date.slice(0, 10)}</span>
                        </>
                      )}
                    </div>
                    {isSafeHttpUrl(item.url) ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline dark:text-sky-400"
                      >
                        <span>{item.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white">
                        {item.title}
                      </div>
                    )}
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300 sm:line-clamp-1">
                      {item.snippet}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* 3. Calm 3-Number Trust Strip */}
      <section className="grid grid-cols-1 divide-y rounded-xl border theme-surface divide-slate-200 dark:divide-slate-800 md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Cost per 1,000 searches
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
            $0 · Zero API keys
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Typical commercial search APIs cost $4–$15 / 1k
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Official Public Sources
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
            {configuredCount} active · 4 routes
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Structured JSON only—no brittle HTML scraping
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Live Router Activity
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
            {metrics ? metrics.totalSearches : 0} routed · {metrics ? `${metrics.hitRate}%` : '0%'} cache
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {metrics && metrics.totalSearches > 0
              ? `${metrics.avgLatencyMs} ms avg response`
              : 'Ready on /search and /mcp'}
          </div>
        </div>
      </section>

      {/* 4. 3 Clear Next Steps */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border theme-surface dark:divide-slate-800 md:grid-cols-3 md:divide-x md:divide-y-0">
        <button
          type="button"
          onClick={() => onNavigate('swagger')}
          className="flex flex-col justify-between p-5 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:p-6"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              01. Swagger &amp; OpenAPI
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              See the 5-field JSON contract and test endpoints right in your browser.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-sky-400">
            <span>Explore Swagger</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('router')}
          className="flex flex-col justify-between p-5 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:p-6"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              02. Router Playground
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Compare auto-classification vs. parallel multi-source search side by side.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-sky-400">
            <span>Open Playground</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('connect')}
          className="flex flex-col justify-between p-5 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:p-6"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              03. Paste Into Your AI
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              One snippet for Claude Code, Replit, Cursor, Claude Desktop, or OpenCode.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400">
            <span>Get Copy-Paste Snippet</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </section>
    </div>
  );
}
