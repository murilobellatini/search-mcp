import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, ExternalLink, Search, Star } from 'lucide-react';
import type {
  SearchApiResponse,
  SearchRouteType,
} from '../shared/types.ts';
import {
  formatUtcTime,
  type AccessTier,
  type GuestQuotaInfo,
  type LiveQuotaState,
} from './AuthGatePanel.tsx';
import { CreatorCard } from './CreatorCard.tsx';
import { PersonalTokenSection } from './PersonalTokenSection.tsx';
import type { UserUsageProfile } from '../lib/usageTracker.ts';
import {
  McpHubVisual,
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
  canManageToken?: boolean;
  starBonusToken?: string | null;
  accessTier?: AccessTier;
  starVerified?: boolean;
  verifiedGithubHandle?: string | null;
  onVerifyStar?: (githubUsername: string) => Promise<void>;
  userUsage?: UserUsageProfile | null;
  guestQuota?: GuestQuotaInfo | null;
  liveQuota?: LiveQuotaState | null;
  lockedForAnonymous?: boolean;
  onRequestSignIn?: () => void;
  onSearchRecorded?: (event: RecordedSearchEvent) => void;
  onQuotaUpdate?: (quota: LiveQuotaState) => void;
}

const MINI_ROUTE_TYPES: SearchRouteType[] = ['auto', 'wiki', 'data', 'news', 'web'];

const QUICK_PROMPTS: Array<{
  label: string;
  query: string;
  type: SearchRouteType;
}> = [
  { label: 'Alan Turing', query: 'Alan Turing', type: 'auto' },
  { label: 'Japan population', query: 'population of Japan', type: 'auto' },
  { label: 'AI news', query: 'latest AI news', type: 'auto' },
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
  canManageToken = false,
  starBonusToken,
  accessTier = 'anonymous',
  starVerified = false,
  verifiedGithubHandle = null,
  onVerifyStar,
  userUsage = null,
  guestQuota = null,
  liveQuota = null,
  lockedForAnonymous = false,
  onRequestSignIn,
  onSearchRecorded,
  onQuotaUpdate,
}: LandingPageProps) {
  const [query, setQuery] = useState('');
  const [routeType, setRouteType] = useState<SearchRouteType>('auto');
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchData, setSearchData] = useState<SearchApiResponse | null>(null);

  const [showStarBoost, setShowStarBoost] = useState(false);
  const [githubHandle, setGithubHandle] = useState(verifiedGithubHandle || '');
  const [verifyingStar, setVerifyingStar] = useState(false);
  const [starError, setStarError] = useState<string | null>(null);

  const [configuredCount, setConfiguredCount] = useState(5);
  const [healthy, setHealthy] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/health-report');
        if (!res.ok) {
          setHealthy(false);
          return;
        }
        const h = (await res.json()) as { status?: string; configuredAdapters?: number };
        setHealthy(h.status === 'healthy');
        if (typeof h.configuredAdapters === 'number') {
          setConfiguredCount(h.configuredAdapters);
        }
      } catch {
        setHealthy(false);
      }
    })();
  }, []);

  async function executeQuickSearch(q: string, t: SearchRouteType) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setSearchError(null);
    try {
      const params = new URLSearchParams({ q: trimmed, type: t });
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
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

  const defaultMinLim = accessTier === 'anonymous' ? 2 : starVerified ? 10 : 2;
  const defaultDayLim = accessTier === 'anonymous' ? 10 : starVerified ? 150 : 30;
  const stdMinLim = liveQuota?.limit ?? guestQuota?.minuteLimit ?? defaultMinLim;
  const stdMinRem = liveQuota?.remaining ?? guestQuota?.minuteRemaining ?? stdMinLim;
  const stdMinReset = liveQuota?.minuteResetAt ?? guestQuota?.minuteResetAt ?? null;
  const stdDayLim = liveQuota?.dailyLimit ?? guestQuota?.dailyLimit ?? defaultDayLim;
  const stdDayRem = liveQuota?.dailyRemaining ?? guestQuota?.dailyRemaining ?? stdDayLim;
  const stdDayReset = liveQuota?.dailyResetAt ?? guestQuota?.dailyResetAt ?? null;

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* 1. Hero + Live Diagram */}
      <section className="grid grid-cols-1 items-stretch gap-6 border-b border-slate-200 pb-6 dark:border-slate-800 sm:gap-8 sm:pb-8 lg:grid-cols-12">
        <div className="flex flex-col justify-center space-y-4 lg:col-span-5">
          <h1
            className="font-semibold tracking-tight text-slate-900 dark:text-white"
            style={{
              fontSize: 'clamp(2.25rem, 4vw, 3.25rem)',
              lineHeight: 1.08,
              textWrap: 'balance',
            }}
          >
            Free web search for every AI.
          </h1>

          <p className="max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
            One key-free endpoint for 9 public knowledge APIs—$0 per search, Human-in-the-Loop by default.
          </p>

          <p className="border-l-2 border-blue-600 pl-3 text-xs font-medium text-slate-700 dark:border-sky-400 dark:text-slate-200">
            Free forever and open source. My contribution to the community. Murilo Bellatini
          </p>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('connect')}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              <span>Connect your AI</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('swagger')}
              className="min-h-[44px] whitespace-nowrap text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 hover:decoration-slate-900 dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-white dark:hover:decoration-white"
            >
              Open Swagger
            </button>
          </div>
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

      {/* 2. Instant Search Box */}
      <section className="rounded-xl border p-4 space-y-3.5 theme-surface sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              Try it live
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_PROMPTS.map((sample) => (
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
                <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                  Playground: {stdMinRem}/{stdMinLim} min · {stdDayRem}/{stdDayLim} today (resets {formatUtcTime(stdDayReset)})
                </span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('connect')}
                  className="font-medium text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-800 dark:text-sky-400 dark:decoration-sky-700"
                >
                  Get Bearer token for AI
                </button>
              </>
            ) : accessTier === 'owner' ? (
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                Owner · Unlimited{userUsage ? ` · ${userUsage.dailyCount} today` : ''}
              </span>
            ) : starVerified ? (
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-medium text-amber-700 dark:text-amber-400">
                <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                <span>
                  Star Bonus · {stdMinRem}/{stdMinLim} min · {stdDayRem}/{stdDayLim} today
                </span>
              </span>
            ) : (
              <>
                <span className="font-mono tabular-nums text-[11px] font-medium text-blue-700 dark:text-sky-400">
                  {stdMinRem}/{stdMinLim} min left (resets {formatUtcTime(stdMinReset)}) ·{' '}
                  {stdDayRem}/{stdDayLim} today (resets {formatUtcTime(stdDayReset)})
                </span>
                {onVerifyStar && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setShowStarBoost((prev) => !prev)}
                      className="inline-flex items-center gap-1 font-medium text-amber-700 underline decoration-amber-300 underline-offset-2 hover:text-amber-800 dark:text-amber-400 dark:decoration-amber-700"
                    >
                      <Star className="h-3 w-3" />
                      <span>Star repo for 10/min · 150/day</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {accessTier === 'user' && !starVerified && showStarBoost && onVerifyStar && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!githubHandle.trim()) return;
              setStarError(null);
              setVerifyingStar(true);
              try {
                await onVerifyStar(githubHandle.trim());
                setShowStarBoost(false);
              } catch (err) {
                setStarError(err instanceof Error ? err.message : 'Unable to verify star');
              } finally {
                setVerifyingStar(false);
              }
            }}
            className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30 sm:flex-row sm:items-center"
          >
            <a
              href="https://github.com/murilobellatini/search-mcp"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-blue-700 hover:underline dark:text-sky-400"
            >
              <span>1. Star murilobellatini/search-mcp</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <input
              type="text"
              value={githubHandle}
              onChange={(e) => setGithubHandle(e.target.value)}
              placeholder="2. GitHub username"
              aria-label="GitHub username"
              className="h-8 flex-1 rounded border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={verifyingStar || !githubHandle.trim()}
              className="h-8 whitespace-nowrap rounded bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {verifyingStar ? 'Checking...' : 'Verify Star'}
            </button>
            {starError && (
              <span className="text-red-700 dark:text-red-300 sm:ml-2">{starError}</span>
            )}
          </form>
        )}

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
              aria-label="Search query"
              placeholder="Ask about a person, number, or news topic..."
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
              {loading ? 'Searching...' : 'Search'}
            </button>
          </div>
        </form>

        {searchError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300">
            <span>{searchError}</span>
            {accessTier === 'anonymous' && onRequestSignIn && (
              <button
                type="button"
                onClick={onRequestSignIn}
                className="font-semibold underline underline-offset-2"
              >
                Sign in free
              </button>
            )}
          </div>
        )}

        {searchData && (
          <div className="space-y-3 border-t border-slate-200/70 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-slate-500 dark:text-slate-400">
              <span>route: {searchData.meta.resolvedType}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{searchData.meta.totalLatencyMs} ms</span>
              <span aria-hidden="true">·</span>
              <span>{searchData.meta.cacheHit ? 'cached' : 'live'}</span>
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
                    <p className="mt-0.5 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                      {item.snippet}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {accessTier !== 'anonymous' && canManageToken && (
          <PersonalTokenSection
            authToken={authToken}
            canManageToken={canManageToken}
            accessTier={accessTier}
            starVerified={starVerified}
            compact
            onRequestSignIn={onRequestSignIn}
          />
        )}
      </section>

      {/* 3. Concise 3-Fact Proof & Safeguard Strip */}
      <section className="grid grid-cols-1 divide-y rounded-xl border theme-surface divide-slate-200 dark:divide-slate-800 md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-4 sm:p-5">
          <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
            $0 · Zero API keys
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Replaces $4–$15/1k commercial search APIs
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
            {configuredCount} active · 4 routes
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Wikipedia, Wikidata, News &amp; SearXNG JSON
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="font-mono text-base font-semibold text-slate-900 dark:text-white">
            Human-in-the-Loop
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Read-only tools · dryRun preview · secret shield
          </div>
        </div>
      </section>

      {/* 4. 3 Simple Next Actions */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border theme-surface dark:divide-slate-800 md:grid-cols-3 md:divide-x md:divide-y-0">
        <button
          type="button"
          onClick={() => onNavigate('router')}
          className="flex items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:p-5"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Try Playground
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Free demo (2/min · 10/day) &amp; route inspector
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('connect')}
          className="flex items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:p-5"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Connect your AI
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Sign in to generate Bearer token · Claude, Cursor, Replit
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('swagger')}
          className="flex items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:p-5"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Open Swagger
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Authorize Bearer &amp; test OpenAPI 3.1 endpoints
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" />
        </button>
      </section>

      {/* 5. R1 Creator Card */}
      <CreatorCard />
    </div>
  );
}
