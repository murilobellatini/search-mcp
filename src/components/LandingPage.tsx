import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, ExternalLink, Search } from 'lucide-react';
import type { SearchApiResponse, SearchRouteType } from '../shared/types.ts';
import { McpHubVisual } from './McpHubVisual.tsx';

export type NavigationTarget = 'overview' | 'swagger' | 'router' | 'setup' | 'mcp' | 'repo';

interface LandingPageProps {
  onNavigate: (tab: NavigationTarget) => void;
}

const MINI_ROUTE_TYPES: SearchRouteType[] = ['auto', 'wiki', 'data', 'news', 'web'];

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  const [query, setQuery] = useState('');
  const [routeType, setRouteType] = useState<SearchRouteType>('auto');
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchData, setSearchData] = useState<SearchApiResponse | null>(null);
  const [configuredCount, setConfiguredCount] = useState(5);
  const [healthy, setHealthy] = useState(true);

  useEffect(() => {
    async function fetchHealthSummary() {
      try {
        const res = await fetch('/api/health-report');
        if (!res.ok) {
          setHealthy(false);
          return;
        }
        const json = (await res.json()) as {
          status?: string;
          configuredAdapters?: number;
        };
        setHealthy(json.status === 'healthy');
        if (typeof json.configuredAdapters === 'number') {
          setConfiguredCount(json.configuredAdapters);
        }
      } catch {
        setHealthy(false);
      }
    }
    void fetchHealthSummary();
  }, []);

  async function runMiniSearch(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    setSearchError(null);
    try {
      const params = new URLSearchParams({ q: trimmed, type: routeType });
      const res = await fetch(`/api/search?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setSearchData(json as SearchApiResponse);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-10">
      {/* Bare, visual high-level onboarding hero */}
      <section className="grid grid-cols-1 items-stretch gap-8 border-b border-slate-200 pb-10 lg:grid-cols-12">
        <div className="flex flex-col justify-center space-y-5 lg:col-span-6">
          <div className="text-xs font-medium text-slate-500">
            Open-Source Search Wrapper · MCP Server
          </div>
          <h1
            className="font-semibold tracking-tight text-slate-900"
            style={{
              fontSize: 'clamp(2.25rem, 4vw, 3.25rem)',
              lineHeight: 1.08,
              textWrap: 'balance',
            }}
          >
            Free web search for any AI.
          </h1>
          <p className="max-w-lg text-base leading-relaxed text-slate-600">
            An open wrapper routing AI queries across Wikipedia, Wikidata, Tagesschau, GDELT, Hacker News, and SearXNG—zero API keys, ready for Raspberry Pi.
          </p>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('swagger')}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              <span>Open Swagger</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('setup')}
              className="whitespace-nowrap text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 hover:decoration-slate-900"
            >
              Setup & Export Configs
            </button>

            <button
              type="button"
              onClick={() => onNavigate('repo')}
              className="whitespace-nowrap text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 hover:decoration-slate-900"
            >
              Raspberry Pi Repo
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <McpHubVisual healthy={healthy} configuredCount={configuredCount} />
        </div>
      </section>

      {/* Compact inline Small Router */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-900">Small Search Router</div>
          <button
            type="button"
            onClick={() => onNavigate('router')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
          >
            <span>Full Router Playground</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={runMiniSearch} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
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
              placeholder="Try a query: Alan Turing, population of Japan, latest AI news..."
              className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-1 shrink-0">
            {MINI_ROUTE_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setRouteType(t)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  routeType === t
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="h-10 whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? 'Routing...' : 'Route'}
          </button>
        </form>

        {searchError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {searchError}
          </div>
        )}

        {searchData && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-slate-500">
              <span>route: {searchData.meta.resolvedType}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{searchData.meta.totalLatencyMs} ms</span>
              <span aria-hidden="true">·</span>
              <span>{searchData.meta.cacheHit ? 'cache hit' : 'live fetch'}</span>
            </div>

            {searchData.results.length === 0 ? (
              <p className="text-xs text-slate-500">No results returned for this query.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {searchData.results.slice(0, 4).map((item, i) => (
                  <li key={`${item.url}-${i}`} className="py-2.5">
                    <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                      <span className="font-medium text-slate-700">{item.source}</span>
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
                        className="mt-0.5 inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline"
                      >
                        <span>{item.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <div className="mt-0.5 text-sm font-medium text-slate-900">{item.title}</div>
                    )}
                    <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">{item.snippet}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Clean 3-destination index strip */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white md:grid-cols-3 md:divide-x md:divide-y-0">
        <button
          type="button"
          onClick={() => onNavigate('swagger')}
          className="flex flex-col justify-between p-6 text-left transition-colors hover:bg-slate-50"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900">01. Swagger & OpenAPI</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Inspect parameters, schemas, and execute live HTTP calls against every endpoint.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700">
            <span>Explore API docs</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('setup')}
          className="flex flex-col justify-between p-6 text-left transition-colors hover:bg-slate-50"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900">02. Setup, Health & Configs</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Run API health checks, configure environment variables, and export AI client templates.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700">
            <span>Open setup & health</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('mcp')}
          className="flex flex-col justify-between p-6 text-left transition-colors hover:bg-slate-50"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900">03. MCP Host Inspector</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Send JSON-RPC 2.0 tool calls directly to /mcp and inspect upstream cache metrics.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700">
            <span>Inspect MCP server</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </section>
    </div>
  );
}
