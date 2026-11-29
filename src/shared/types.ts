export type SearchRouteType = 'auto' | 'wiki' | 'data' | 'news' | 'web';

export type ResolvedRouteCategory = 'wiki' | 'data' | 'news' | 'web' | 'parallel';

export type SourceName =
  | 'wikipedia'
  | 'wikidata'
  | 'tagesschau'
  | 'gdelt'
  | 'hackernews'
  | 'searxng'
  | 'worldbank'
  | 'eurostat'
  | 'owid';

export interface SearchResultItem {
  source: SourceName;
  title: string;
  url: string;
  snippet: string;
  date: string | null;
}

export interface SourceExecutionStat {
  source: SourceName;
  status: 'ok' | 'empty' | 'error' | 'timeout' | 'skipped';
  count: number;
  latencyMs: number;
  message?: string;
}

export interface SearchExecutionMeta {
  query: string;
  requestedType: SearchRouteType;
  resolvedType: ResolvedRouteCategory;
  routingReason: string;
  parallel: boolean;
  cacheHit: boolean;
  cacheTtlSeconds: number;
  totalLatencyMs: number;
  sourcesQueried: SourceName[];
  sourceStats: SourceExecutionStat[];
  timestamp: string;
}

export interface SearchApiResponse {
  results: SearchResultItem[];
  meta: SearchExecutionMeta;
}

export interface CacheStatsSnapshot {
  entries: number;
  maxEntries: number;
  ttlSeconds: number;
  hits: number;
  misses: number;
  hitRate: number;
  keys: Array<{
    key: string;
    resultCount: number;
    expiresInSeconds: number;
  }>;
}

export interface AdapterDescriptor {
  id: SourceName;
  name: string;
  category: Exclude<SearchRouteType, 'auto'>;
  endpointTemplate: string;
  requiresUserAgent: boolean;
  licenseNote: string;
  configured: boolean;
  timeoutMs: number;
}

export interface RepoFileEntry {
  path: string;
  title: string;
  language: 'typescript' | 'yaml' | 'dockerfile' | 'bash' | 'json' | 'markdown' | 'ini' | 'env';
  description: string;
  content: string;
}

export interface SourceMetricEntry {
  source: SourceName;
  calls: number;
  okCount: number;
  emptyCount: number;
  errorCount: number;
  timeoutCount: number;
  avgLatencyMs: number;
  totalResults: number;
}

export interface RecentSearchMetric {
  query: string;
  resolvedType: ResolvedRouteCategory;
  resultCount: number;
  latencyMs: number;
  cacheHit: boolean;
  timestamp: string;
}

export interface SearchMetricsSnapshot {
  totalSearches: number;
  cacheHits: number;
  cacheMisses: number;
  hitRate: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  routeBreakdown: Record<ResolvedRouteCategory, number>;
  sourceBreakdown: SourceMetricEntry[];
  recentQueries: RecentSearchMetric[];
}

