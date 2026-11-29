import type {
  AdapterDescriptor,
  CacheStatsSnapshot,
  RecentSearchMetric,
  ResolvedRouteCategory,
  SearchApiResponse,
  SearchMetricsSnapshot,
  SearchResultItem,
  SearchRouteType,
  SourceExecutionStat,
  SourceMetricEntry,
  SourceName,
} from '../shared/types.ts';
import { DATA_ADAPTERS, searchEurostat, searchOwid, searchWorldBank } from './dataSources.ts';
import { fetchJsonWithTimeout, SOURCE_TIMEOUT_MS } from './fetchUtil.ts';

const MAX_CACHE_ENTRIES = 500;

const SECRET_LEAK_PATTERNS: RegExp[] = [
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bsk-(?:proj-|live-|test-)?[0-9A-Za-z_-]{20,}\b/,
  /\bgh[pousr]_[0-9A-Za-z]{20,}\b/,
  /\bgithub_pat_[0-9A-Za-z_]{20,}\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bsmcp_[0-9A-Za-z_-]{16,}\b/,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /\bAuthorization:\s*Bearer\s+[0-9A-Za-z._-]{12,}/i,
];

export function assertQuerySafeFromSecrets(input: string): void {
  for (const pattern of SECRET_LEAK_PATTERNS) {
    if (pattern.test(input)) {
      throw new Error(
        'Blocked outbound query: detected a credential, API key, or private key pattern. Remove confidential secrets before searching public APIs.'
      );
    }
  }
}

function getCacheTtlMs(): number {
  const minsRaw = Number(process.env.CACHE_TTL_MINUTES ?? '10');
  const mins = Number.isFinite(minsRaw) ? Math.min(15, Math.max(5, minsRaw)) : 10;
  return mins * 60 * 1000;
}

function getWikimediaUserAgent(): string {
  const contact = (process.env.WIKIMEDIA_CONTACT_EMAIL || 'search-router@localhost').trim();
  return `MySearchWrapper/1.0 (contact: ${contact})`;
}

function getSearxngBaseUrl(): string | null {
  const raw = process.env.SEARXNG_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

interface CacheEntry {
  value: SearchApiResponse;
  expiresAt: number;
}

const cacheStore = new Map<string, CacheEntry>();
let cacheHits = 0;
let cacheMisses = 0;

const ALL_SOURCES: SourceName[] = [
  'wikipedia',
  'wikidata',
  'tagesschau',
  'gdelt',
  'hackernews',
  'searxng',
  'worldbank',
  'eurostat',
  'owid',
];

let totalSearches = 0;
const latencyHistory: number[] = [];
const recentQueries: RecentSearchMetric[] = [];
const routeBreakdown: Record<ResolvedRouteCategory, number> = {
  wiki: 0,
  data: 0,
  news: 0,
  web: 0,
  parallel: 0,
};

const sourceMetricsMap = new Map<
  SourceName,
  {
    calls: number;
    okCount: number;
    emptyCount: number;
    errorCount: number;
    timeoutCount: number;
    totalLatencyMs: number;
    totalResults: number;
  }
>();

for (const s of ALL_SOURCES) {
  sourceMetricsMap.set(s, {
    calls: 0,
    okCount: 0,
    emptyCount: 0,
    errorCount: 0,
    timeoutCount: 0,
    totalLatencyMs: 0,
    totalResults: 0,
  });
}

function recordSearchMetrics(response: SearchApiResponse, fromCache: boolean): void {
  totalSearches += 1;
  routeBreakdown[response.meta.resolvedType] += 1;

  latencyHistory.push(response.meta.totalLatencyMs);
  if (latencyHistory.length > 200) {
    latencyHistory.shift();
  }

  recentQueries.unshift({
    query: response.meta.query,
    resolvedType: response.meta.resolvedType,
    resultCount: response.results.length,
    latencyMs: response.meta.totalLatencyMs,
    cacheHit: fromCache,
    timestamp: new Date().toISOString(),
  });
  if (recentQueries.length > 12) {
    recentQueries.pop();
  }

  if (!fromCache) {
    for (const stat of response.meta.sourceStats) {
      const m = sourceMetricsMap.get(stat.source);
      if (!m) continue;
      m.calls += 1;
      m.totalLatencyMs += stat.latencyMs;
      m.totalResults += stat.count;
      if (stat.status === 'ok') m.okCount += 1;
      else if (stat.status === 'empty') m.emptyCount += 1;
      else if (stat.status === 'timeout') m.timeoutCount += 1;
      else if (stat.status === 'error') m.errorCount += 1;
    }
  }
}

export function getSearchMetrics(): SearchMetricsSnapshot {
  const totalLookups = cacheHits + cacheMisses;
  const sortedLatencies = [...latencyHistory].sort((a, b) => a - b);
  const avgLatencyMs =
    sortedLatencies.length === 0
      ? 0
      : Math.round(sortedLatencies.reduce((acc, v) => acc + v, 0) / sortedLatencies.length);
  const p95LatencyMs =
    sortedLatencies.length === 0
      ? 0
      : sortedLatencies[Math.min(sortedLatencies.length - 1, Math.floor(sortedLatencies.length * 0.95))];

  const sourceBreakdown: SourceMetricEntry[] = ALL_SOURCES.map((source) => {
    const m = sourceMetricsMap.get(source)!;
    return {
      source,
      calls: m.calls,
      okCount: m.okCount,
      emptyCount: m.emptyCount,
      errorCount: m.errorCount,
      timeoutCount: m.timeoutCount,
      avgLatencyMs: m.calls === 0 ? 0 : Math.round(m.totalLatencyMs / m.calls),
      totalResults: m.totalResults,
    };
  });

  return {
    totalSearches,
    cacheHits,
    cacheMisses,
    hitRate: totalLookups === 0 ? 0 : Math.round((cacheHits / totalLookups) * 1000) / 10,
    avgLatencyMs,
    p95LatencyMs,
    routeBreakdown: { ...routeBreakdown },
    sourceBreakdown,
    recentQueries: [...recentQueries],
  };
}

function pruneExpiredCache(): void {
  const now = Date.now();
  for (const [k, entry] of cacheStore.entries()) {
    if (entry.expiresAt <= now) {
      cacheStore.delete(k);
    }
  }
}

export function clearSearchCache(): void {
  cacheStore.clear();
}

export function getCacheStats(): CacheStatsSnapshot {
  pruneExpiredCache();
  const now = Date.now();
  const ttlSeconds = Math.round(getCacheTtlMs() / 1000);
  const totalLookups = cacheHits + cacheMisses;
  const keys = Array.from(cacheStore.entries()).map(([key, entry]) => ({
    key,
    resultCount: entry.value.results.length,
    expiresInSeconds: Math.max(0, Math.round((entry.expiresAt - now) / 1000)),
  }));

  return {
    entries: cacheStore.size,
    maxEntries: MAX_CACHE_ENTRIES,
    ttlSeconds,
    hits: cacheHits,
    misses: cacheMisses,
    hitRate: totalLookups === 0 ? 0 : Math.round((cacheHits / totalLookups) * 1000) / 10,
    keys,
  };
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function cleanSnippet(raw: unknown, maxLen = 280): string {
  if (typeof raw !== 'string') return '';
  const stripped = decodeHtmlEntities(raw.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length <= maxLen) return stripped;
  return stripped.slice(0, maxLen - 1).trimEnd() + '…';
}

function normalizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function formatGdeltDate(seenDate: unknown): string | null {
  if (typeof seenDate !== 'string') return null;
  const match = seenDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (!match) return seenDate;
  return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}Z`;
}

async function runAdapter(
  source: SourceName,
  fn: () => Promise<SearchResultItem[]>
): Promise<{ items: SearchResultItem[]; stat: SourceExecutionStat }> {
  const started = Date.now();
  try {
    const items = await fn();
    const latencyMs = Date.now() - started;
    return {
      items,
      stat: {
        source,
        status: items.length > 0 ? 'ok' : 'empty',
        count: items.length,
        latencyMs,
      },
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isTimeout =
      err instanceof Error &&
      (err.name === 'TimeoutError' || err.name === 'AbortError' || /timed? out/i.test(err.message));
    return {
      items: [],
      stat: {
        source,
        status: isTimeout ? 'timeout' : 'error',
        count: 0,
        latencyMs,
        message: err instanceof Error ? err.message : 'Unknown adapter failure',
      },
    };
  }
}

export async function searchWikipedia(query: string): Promise<SearchResultItem[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=6&utf8=1&format=json`;
  const data = (await fetchJsonWithTimeout(url, {
    'User-Agent': getWikimediaUserAgent(),
  })) as {
    query?: {
      search?: Array<{
        title?: string;
        snippet?: string;
        timestamp?: string;
      }>;
    };
  };

  const rows = data.query?.search ?? [];
  const results: SearchResultItem[] = [];
  for (const row of rows) {
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    if (!title) continue;
    const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    results.push({
      source: 'wikipedia',
      title,
      url: pageUrl,
      snippet: cleanSnippet(row.snippet) || 'Wikipedia encyclopedia article.',
      date: typeof row.timestamp === 'string' ? row.timestamp : null,
    });
  }
  return results;
}

export async function fetchWikipediaSummary(title: string): Promise<{
  title: string;
  url: string;
  extract: string;
  description: string | null;
  timestamp: string | null;
}> {
  assertQuerySafeFromSecrets(title);
  const normalizedTitle = title.trim().replace(/ /g, '_');
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(normalizedTitle)}`;
  const data = (await fetchJsonWithTimeout(url, {
    'User-Agent': getWikimediaUserAgent(),
  })) as {
    title?: string;
    extract?: string;
    description?: string;
    timestamp?: string;
    content_urls?: { desktop?: { page?: string } };
  };

  return {
    title: data.title ?? title,
    url:
      normalizeHttpUrl(data.content_urls?.desktop?.page) ??
      `https://en.wikipedia.org/wiki/${encodeURIComponent(normalizedTitle)}`,
    extract: cleanSnippet(data.extract, 1200),
    description: typeof data.description === 'string' ? data.description : null,
    timestamp: typeof data.timestamp === 'string' ? data.timestamp : null,
  };
}

function extractWikidataFallbackTerms(query: string): string {
  const cleaned = query
    .replace(
      /\b(what is|who is|when was|where is|how many|how much|how tall|how old|population of|capital of|gdp of|height of|area of|date of|birth date of|founded|relation between|the)\b/gi,
      ' '
    )
    .replace(/[?.,!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || query;
}

export async function searchWikidata(query: string): Promise<SearchResultItem[]> {
  const runEntityLookup = async (term: string) => {
    const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      term
    )}&language=en&limit=6&format=json`;
    const data = (await fetchJsonWithTimeout(url, {
      'User-Agent': getWikimediaUserAgent(),
    })) as {
      search?: Array<{
        id?: string;
        label?: string;
        description?: string;
        concepturi?: string;
        url?: string;
      }>;
    };
    return data.search ?? [];
  };

  let rows = await runEntityLookup(query);
  if (rows.length === 0) {
    const fallbackTerm = extractWikidataFallbackTerms(query);
    if (fallbackTerm && fallbackTerm.toLowerCase() !== query.toLowerCase()) {
      rows = await runEntityLookup(fallbackTerm);
    }
  }

  const results: SearchResultItem[] = [];
  for (const row of rows) {
    const id = typeof row.id === 'string' ? row.id : '';
    const title = typeof row.label === 'string' && row.label ? row.label : id;
    const itemUrl =
      normalizeHttpUrl(row.concepturi) ||
      normalizeHttpUrl(row.url) ||
      (id ? `https://www.wikidata.org/wiki/${encodeURIComponent(id)}` : null);
    if (!title || !itemUrl) continue;
    results.push({
      source: 'wikidata',
      title: id ? `${title} (${id})` : title,
      url: itemUrl,
      snippet: cleanSnippet(row.description) || 'Wikidata structured knowledge graph entity.',
      date: null,
    });
  }
  return results;
}

export async function runWikidataSparql(sparql: string): Promise<unknown> {
  assertQuerySafeFromSecrets(sparql);
  const trimmed = sparql.trim();
  if (!/^(PREFIX\s+[^\n]+\s+)*\s*(SELECT|ASK)\b/i.test(trimmed)) {
    throw new Error('Only read-only SELECT or ASK SPARQL queries are permitted.');
  }
  const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(trimmed)}&format=json`;
  return fetchJsonWithTimeout(url, {
    'User-Agent': getWikimediaUserAgent(),
    Accept: 'application/sparql-results+json',
  });
}

export async function searchTagesschau(query: string): Promise<SearchResultItem[]> {
  assertQuerySafeFromSecrets(query);
  const trimmed = query.trim();
  const broadNewsQuery = /^(news|today|latest|heute|top|headlines)$/i.test(trimmed) || !trimmed;
  const endpoint = broadNewsQuery
    ? 'https://www.tagesschau.de/api2u/news/'
    : `https://www.tagesschau.de/api2u/search/?searchText=${encodeURIComponent(trimmed)}`;

  const data = (await fetchJsonWithTimeout(endpoint)) as {
    searchResults?: Array<{
      title?: string;
      shareURL?: string;
      detailsweb?: string;
      firstSentence?: string;
      date?: string;
      ressort?: string;
    }>;
    news?: Array<{
      title?: string;
      shareURL?: string;
      detailsweb?: string;
      firstSentence?: string;
      date?: string;
      ressort?: string;
    }>;
  };

  const rows = (data.searchResults ?? data.news ?? []).slice(0, 6);
  const results: SearchResultItem[] = [];
  for (const row of rows) {
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const itemUrl = normalizeHttpUrl(row.shareURL) || normalizeHttpUrl(row.detailsweb);
    if (!title || !itemUrl) continue;
    results.push({
      source: 'tagesschau',
      title,
      url: itemUrl,
      snippet:
        cleanSnippet(row.firstSentence) ||
        (row.ressort ? `Tagesschau (${row.ressort})` : 'Tagesschau non-commercial news report.'),
      date: typeof row.date === 'string' ? row.date : null,
    });
  }
  return results;
}

export async function searchGdelt(query: string): Promise<SearchResultItem[]> {
  const sanitized = query.trim().replace(/[^\p{L}\p{N}\s"-]/gu, ' ').trim();
  const effectiveQuery = sanitized.length >= 3 ? sanitized : `${sanitized} world`;
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    effectiveQuery
  )}&mode=artlist&maxrecords=6&format=json`;

  const data = (await fetchJsonWithTimeout(url)) as {
    articles?: Array<{
      title?: string;
      url?: string;
      seendate?: string;
      domain?: string;
      sourcecountry?: string;
    }>;
  };

  const rows = data.articles ?? [];
  const results: SearchResultItem[] = [];
  for (const row of rows) {
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const itemUrl = normalizeHttpUrl(row.url);
    if (!title || !itemUrl) continue;
    const domainPart = row.domain ? `${row.domain}` : 'GDELT global index';
    const countryPart = row.sourcecountry ? ` · ${row.sourcecountry}` : '';
    results.push({
      source: 'gdelt',
      title,
      url: itemUrl,
      snippet: `${domainPart}${countryPart}`,
      date: formatGdeltDate(row.seendate),
    });
  }
  return results;
}

export async function searchHackerNews(query: string): Promise<SearchResultItem[]> {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
    query
  )}&tags=story&hitsPerPage=6`;
  const data = (await fetchJsonWithTimeout(url)) as {
    hits?: Array<{
      title?: string;
      story_title?: string;
      url?: string;
      story_url?: string;
      objectID?: string;
      created_at?: string;
      author?: string;
      points?: number;
      num_comments?: number;
    }>;
  };

  const rows = data.hits ?? [];
  const results: SearchResultItem[] = [];
  for (const row of rows) {
    const title = (row.title || row.story_title || '').trim();
    const fallbackHnUrl = row.objectID
      ? `https://news.ycombinator.com/item?id=${encodeURIComponent(row.objectID)}`
      : null;
    const itemUrl =
      normalizeHttpUrl(row.url) || normalizeHttpUrl(row.story_url) || fallbackHnUrl;
    if (!title || !itemUrl) continue;

    const points = typeof row.points === 'number' ? `${row.points} pts` : null;
    const comments = typeof row.num_comments === 'number' ? `${row.num_comments} comments` : null;
    const author = row.author ? `by ${row.author}` : null;
    const meta = [points, comments, author].filter(Boolean).join(' · ');

    results.push({
      source: 'hackernews',
      title,
      url: itemUrl,
      snippet: meta || 'Hacker News discussion thread.',
      date: typeof row.created_at === 'string' ? row.created_at : null,
    });
  }
  return results;
}

export async function searchSearxng(query: string): Promise<SearchResultItem[]> {
  const baseUrl = getSearxngBaseUrl();
  if (!baseUrl) {
    throw new Error('SEARXNG_URL is not configured on this host');
  }
  const url = `${baseUrl}/search?q=${encodeURIComponent(query)}&format=json`;
  const data = (await fetchJsonWithTimeout(url)) as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      publishedDate?: string;
      engine?: string;
    }>;
  };

  const rows = (data.results ?? []).slice(0, 8);
  const results: SearchResultItem[] = [];
  for (const row of rows) {
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const itemUrl = normalizeHttpUrl(row.url);
    if (!title || !itemUrl) continue;
    results.push({
      source: 'searxng',
      title,
      url: itemUrl,
      snippet:
        cleanSnippet(row.content) ||
        (row.engine ? `SearXNG result via ${row.engine}` : 'SearXNG web search result.'),
      date: typeof row.publishedDate === 'string' ? row.publishedDate : null,
    });
  }
  return results;
}

function classifyAutoRoute(query: string): {
  category: Exclude<SearchRouteType, 'auto'>;
  reason: string;
} {
  const lower = query.toLowerCase();

  if (/\b(latest|today|news|heute|breaking|headlines)\b/i.test(lower)) {
    return {
      category: 'news',
      reason: 'Matched temporal/news keyword ("latest", "today", "news", or "heute").',
    };
  }

  if (
    /\b(how many|how much|how tall|how old|population|gdp|inflation|unemployment|emissions|life expectancy|statistics|height|distance|area|year|date|when was|born|died|capital of|founded|currency of|relation)\b/i.test(
      lower
    )
  ) {
    return {
      category: 'data',
      reason: 'Detected quantitative, temporal, or relational fact pattern for the data sources.',
    };
  }

  if (
    /\b(who is|what is|where is|history of|biography|explain|meaning of)\b/i.test(lower) ||
    query.trim().split(/\s+/).length <= 4
  ) {
    return {
      category: 'wiki',
      reason: 'Encyclopedic person, place, or entity lookup routed to Wikipedia.',
    };
  }

  if (getSearxngBaseUrl()) {
    return {
      category: 'web',
      reason: 'General open-ended query routed to self-hosted SearXNG.',
    };
  }

  return {
    category: 'wiki',
    reason: 'General query routed to Wikipedia (SearXNG not configured on this host).',
  };
}

function dedupeByUrl(items: SearchResultItem[]): SearchResultItem[] {
  const seen = new Set<string>();
  const out: SearchResultItem[] = [];
  for (const item of items) {
    const key = item.url.replace(/\/+$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

async function executeSources(
  query: string,
  sources: SourceName[]
): Promise<{ items: SearchResultItem[]; stats: SourceExecutionStat[] }> {
  const tasks = sources.map(async (src) => {
    if (src === 'searxng' && !getSearxngBaseUrl()) {
      return {
        items: [] as SearchResultItem[],
        stat: {
          source: 'searxng' as const,
          status: 'skipped' as const,
          count: 0,
          latencyMs: 0,
          message: 'SEARXNG_URL env var not set; skipped safely.',
        },
      };
    }

    switch (src) {
      case 'wikipedia':
        return runAdapter('wikipedia', () => searchWikipedia(query));
      case 'wikidata':
        return runAdapter('wikidata', () => searchWikidata(query));
      case 'tagesschau':
        return runAdapter('tagesschau', () => searchTagesschau(query));
      case 'gdelt':
        return runAdapter('gdelt', () => searchGdelt(query));
      case 'hackernews':
        return runAdapter('hackernews', () => searchHackerNews(query));
      case 'worldbank':
        return runAdapter('worldbank', () => searchWorldBank(query));
      case 'eurostat':
        return runAdapter('eurostat', () => searchEurostat(query));
      case 'owid':
        return runAdapter('owid', () => searchOwid(query));
      case 'searxng':
        return runAdapter('searxng', () => searchSearxng(query));
    }
  });

  const settled = await Promise.all(tasks);
  const combined: SearchResultItem[] = [];
  const stats: SourceExecutionStat[] = [];
  for (const entry of settled) {
    combined.push(...entry.items);
    stats.push(entry.stat);
  }

  return { items: dedupeByUrl(combined), stats };
}

function sourcesForCategory(category: Exclude<SearchRouteType, 'auto'>): SourceName[] {
  switch (category) {
    case 'wiki':
      return ['wikipedia'];
    case 'data':
      return ['worldbank', 'eurostat', 'owid', 'wikidata'];
    case 'news':
      return ['hackernews', 'gdelt', 'tagesschau'];
    case 'web':
      return ['searxng'];
  }
}

export async function routeSearch(options: {
  query: string;
  type?: SearchRouteType;
  parallel?: boolean;
  bypassCache?: boolean;
}): Promise<SearchApiResponse> {
  const query = options.query.trim();
  const requestedType: SearchRouteType = options.type ?? 'auto';
  const parallel = Boolean(options.parallel);
  const started = Date.now();

  if (!query) {
    throw new Error('Query parameter "q" must be non-empty.');
  }
  assertQuerySafeFromSecrets(query);

  const cacheKey = `${requestedType}|${parallel ? 'p1' : 'p0'}|${query.toLowerCase()}`;
  const ttlMs = getCacheTtlMs();
  const ttlSeconds = Math.round(ttlMs / 1000);

  if (!options.bypassCache) {
    const cached = cacheStore.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      cacheHits += 1;
      const hitResponse: SearchApiResponse = {
        results: cached.value.results,
        meta: {
          ...cached.value.meta,
          cacheHit: true,
          totalLatencyMs: Date.now() - started,
        },
      };
      recordSearchMetrics(hitResponse, true);
      return hitResponse;
    }
  }
  cacheMisses += 1;

  let resolvedType: ResolvedRouteCategory;
  let routingReason: string;
  let targetSources: SourceName[];

  if (parallel) {
    resolvedType = 'parallel';
    routingReason = 'Parallel multi-source fan-out enabled with URL deduplication.';
    targetSources = [
      'wikipedia',
      'wikidata',
      'worldbank',
      'eurostat',
      'owid',
      'hackernews',
      'gdelt',
      'tagesschau',
    ];
    if (getSearxngBaseUrl()) {
      targetSources.push('searxng');
    }
  } else if (requestedType !== 'auto') {
    resolvedType = requestedType;
    routingReason = `Explicitly pinned to "${requestedType}" adapter group.`;
    targetSources = sourcesForCategory(requestedType);
  } else {
    const decision = classifyAutoRoute(query);
    resolvedType = decision.category;
    routingReason = decision.reason;
    targetSources = sourcesForCategory(decision.category);
  }

  let { items, stats } = await executeSources(query, targetSources);
  const sourcesQueried = [...targetSources];

  // Playbook rule 5: "Otherwise, or if the above return nothing, use web."
  if (requestedType === 'auto' && !parallel && items.length === 0) {
    const fallbackSources: SourceName[] = getSearxngBaseUrl()
      ? ['searxng']
      : resolvedType === 'data'
        ? ['wikipedia', 'hackernews']
        : ['wikipedia'];
    const filteredFallback = fallbackSources.filter((s) => !sourcesQueried.includes(s));
    if (filteredFallback.length > 0) {
      const fb = await executeSources(query, filteredFallback);
      items = dedupeByUrl([...items, ...fb.items]);
      stats = [...stats, ...fb.stats];
      sourcesQueried.push(...filteredFallback);
      routingReason += ` Fallback triggered after 0 primary hits (${filteredFallback.join(', ')}).`;
    }
  }

  const response: SearchApiResponse = {
    results: items,
    meta: {
      query,
      requestedType,
      resolvedType,
      routingReason,
      parallel,
      cacheHit: false,
      cacheTtlSeconds: ttlSeconds,
      totalLatencyMs: Date.now() - started,
      sourcesQueried,
      sourceStats: stats,
      timestamp: new Date().toISOString(),
    },
  };

  if (cacheStore.size >= MAX_CACHE_ENTRIES) {
    pruneExpiredCache();
    if (cacheStore.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cacheStore.keys().next().value;
      if (oldestKey) cacheStore.delete(oldestKey);
    }
  }

  cacheStore.set(cacheKey, {
    value: response,
    expiresAt: Date.now() + ttlMs,
  });

  recordSearchMetrics(response, false);
  return response;
}

export function getAdapterDescriptors(): AdapterDescriptor[] {
  const searxngUrl = getSearxngBaseUrl();
  return [
    ...DATA_ADAPTERS,
    {
      id: 'wikipedia',
      name: 'Wikipedia Search & REST Summary',
      category: 'wiki',
      endpointTemplate: 'https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch={q}&format=json',
      requiresUserAgent: true,
      licenseNote: 'CC BY-SA 4.0 · ~200 req/min with descriptive User-Agent header',
      configured: true,
      timeoutMs: SOURCE_TIMEOUT_MS,
    },
    {
      id: 'wikidata',
      name: 'Wikidata Entity & SPARQL',
      category: 'data',
      endpointTemplate: 'https://www.wikidata.org/w/api.php?action=wbsearchentities&search={q}&language=en&format=json',
      requiresUserAgent: true,
      licenseNote: 'CC0 Public Domain · Descriptive User-Agent required',
      configured: true,
      timeoutMs: SOURCE_TIMEOUT_MS,
    },
    {
      id: 'tagesschau',
      name: 'Tagesschau api2u',
      category: 'news',
      endpointTemplate: 'https://www.tagesschau.de/api2u/search/?searchText={q}',
      requiresUserAgent: false,
      licenseNote: 'Private, non-commercial use only. Do not republish content.',
      configured: true,
      timeoutMs: SOURCE_TIMEOUT_MS,
    },
    {
      id: 'gdelt',
      name: 'GDELT Project Doc v2',
      category: 'news',
      endpointTemplate: 'https://api.gdeltproject.org/api/v2/doc/doc?query={q}&mode=artlist&format=json',
      requiresUserAgent: false,
      licenseNote: 'Open global news event index · No API key required',
      configured: true,
      timeoutMs: SOURCE_TIMEOUT_MS,
    },
    {
      id: 'hackernews',
      name: 'Hacker News (Algolia)',
      category: 'news',
      endpointTemplate: 'https://hn.algolia.com/api/v1/search?query={q}',
      requiresUserAgent: false,
      licenseNote: 'Public Algolia search API · Tech news & discussions',
      configured: true,
      timeoutMs: SOURCE_TIMEOUT_MS,
    },
    {
      id: 'searxng',
      name: 'SearXNG (Self-Hosted)',
      category: 'web',
      endpointTemplate: searxngUrl
        ? `${searxngUrl}/search?q={q}&format=json`
        : 'http://localhost:8080/search?q={q}&format=json (set SEARXNG_URL)',
      requiresUserAgent: false,
      licenseNote: 'Requires json enabled under search.formats in settings.yml',
      configured: Boolean(searxngUrl),
      timeoutMs: SOURCE_TIMEOUT_MS,
    },
  ];
}

export async function probeAllAdapters(): Promise<SourceExecutionStat[]> {
  const { stats } = await executeSources('Model Context Protocol', [
    'wikipedia',
    'wikidata',
    'worldbank',
    'eurostat',
    'owid',
    'hackernews',
    'gdelt',
    'tagesschau',
    'searxng',
  ]);
  return stats;
}
