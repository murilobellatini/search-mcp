import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import 'dotenv/config';
import express, { type Express, type Request } from 'express';
import {
  createAuthContext,
  emitStructuredLog,
  extractBearerToken,
  verifyAccessPassword,
  type AuthContextOptions,
} from './src/server/authAndRateLimit.ts';
import { createSearchRouterMcpServer } from './src/server/mcpServer.ts';
import { buildOpenApiSpec } from './src/server/openapiSpec.ts';
import { getDeployFilesSnapshot, getRepoFilesSnapshot } from './src/server/repoExport.ts';
import { buildRuntimeConfigScript } from './src/server/runtimeConfig.ts';
import {
  clearSearchCache,
  getAdapterDescriptors,
  getCacheStats,
  getSearchMetrics,
  probeAllAdapters,
  routeSearch,
} from './src/server/searchRouter.ts';
import type { SearchRouteType } from './src/shared/types.ts';

const VALID_ROUTE_TYPES = new Set<SearchRouteType>(['auto', 'wiki', 'data', 'news', 'web']);
const PORT = Number(process.env.PORT || 3000);

function resolveTrustProxySetting(): boolean | number | string {
  const raw = process.env.TRUST_PROXY?.trim().toLowerCase();
  if (!raw || raw === 'false' || raw === '0' || raw === 'off') {
    return false;
  }
  if (raw === 'true') {
    return 1;
  }
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed >= 0) {
    return parsed === 0 ? false : parsed;
  }
  return raw;
}

function parseSearchParams(
  req: Request,
  allowCacheBypass: boolean
): {
  query: string;
  type: SearchRouteType;
  parallel: boolean;
  bypassCache: boolean;
} {
  const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!rawQ) {
    throw new Error('Missing required query parameter "q".');
  }
  if (rawQ.length > 500) {
    throw new Error('Query parameter "q" must be 500 characters or fewer.');
  }

  const rawType = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : 'auto';
  if (!VALID_ROUTE_TYPES.has(rawType as SearchRouteType)) {
    throw new Error('Invalid "type" parameter. Expected one of: auto, wiki, data, news, web.');
  }

  const parallel = req.query.parallel === 'true' || req.query.parallel === '1';
  const requestedNoCache = req.query.nocache === 'true' || req.query.nocache === '1';

  return {
    query: rawQ,
    type: rawType as SearchRouteType,
    parallel,
    // Only the owner tier can bypass the TTL cache
    bypassCache: allowCacheBypass && requestedNoCache,
  };
}

export interface CreateAppOptions extends AuthContextOptions {
  serveFrontend?: boolean;
}

export async function createApp(options?: CreateAppOptions): Promise<{
  app: Express;
  authContext: ReturnType<typeof createAuthContext>;
}> {
  const now = options?.now ?? (() => Date.now());
  const startedAt = now();
  const app = express();
  app.set('trust proxy', resolveTrustProxySetting());
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const authContext = createAuthContext({
    now,
    dataDir: options?.dataDir,
    tokenStore: options?.tokenStore,
    verifyGoogleIdToken: options?.verifyGoogleIdToken,
  });

  const {
    tokenStore,
    getAuthStatusSnapshot,
    getStandardQuotaSnapshot,
    getPlaygroundQuotaSnapshot,
    resolveCallerIdentity,
    requireAuthenticated,
    requireSessionIfProtected,
    requireDirectSignIn,
    requireOwnerAccess,
    verifyMcpAccess,
    createRateLimiter,
    issueSessionToken,
    revokeSessionToken,
    issueStarBonusToken,
  } = authContext;

  // Protected /search requires Bearer token: 2/min & 30/day standard, 10/min & 150/day GitHub star, Unlimited owner.
  const searchRateLimiter = createRateLimiter({
    keyPrefix: 'search',
    windowMs: 60_000,
    maxAnonymous: 0,
    maxUser: 2,
    maxUserStarred: 10,
    unlimitedForOwner: true,
    useSharedStandardQuota: true,
  });

  // In-browser Playground (/api/search) allows unlogged demo at 2/min & 10/day per IP; authenticated users share their tier quota.
  const playgroundRateLimiter = createRateLimiter({
    keyPrefix: 'search',
    windowMs: 60_000,
    maxAnonymous: 2,
    maxUser: 2,
    maxUserStarred: 10,
    unlimitedForOwner: true,
    useSharedStandardQuota: true,
    allowAnonymousPlayground: true,
  });

  // Discovery calls (initialize, tools/list, etc.) still require Bearer auth (verifyMcpAccess) without consuming search quota.
  const mcpToolRateLimiter = createRateLimiter({
    keyPrefix: 'mcp',
    windowMs: 60_000,
    maxAnonymous: 0,
    maxUser: 2,
    maxUserStarred: 10,
    unlimitedForOwner: true,
    useSharedStandardQuota: true,
    onlyForMcpToolCalls: true,
  });

  const mcpTransportLimiter = createRateLimiter({
    keyPrefix: 'mcp_transport',
    windowMs: 60_000,
    maxAnonymous: 60,
    maxUser: 120,
    maxUserStarred: 120,
    unlimitedForOwner: true,
  });

  const probeRateLimiter = createRateLimiter({
    keyPrefix: 'probe',
    windowMs: 60_000,
    maxAnonymous: 2,
    maxUser: 5,
    unlimitedForOwner: true,
  });

  const authRateLimiter = createRateLimiter({
    keyPrefix: 'auth',
    windowMs: 15 * 60_000,
    maxAnonymous: 15,
    maxUser: 25,
    unlimitedForOwner: true,
  });

  // Prevent search bots from indexing API/MCP endpoints
  app.use(['/api', '/search', '/mcp', '/sse', '/messages'], (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  app.get('/runtime-config.js', (_req, res) => {
    res
      .type('text/javascript; charset=utf-8')
      .set('Cache-Control', 'no-store')
      .send(buildRuntimeConfigScript(process.env));
  });

  app.get('/robots.txt', (_req, res) => {
    res
      .type('text/plain; charset=utf-8')
      .send(
        [
          'User-agent: *',
          'Allow: /',
          'Allow: /og-share.jpg',
          'Disallow: /api/',
          'Disallow: /search',
          'Disallow: /mcp',
          'Disallow: /sse',
          'Disallow: /messages',
          '',
        ].join('\n')
      );
  });

  // Healthcheck
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'search-mcp',
      version: '1.1.0',
      port: PORT,
      uptimeSeconds: Math.round((now() - startedAt) / 1000),
    });
  });

  // Auth status & env-backed owner login / logout endpoints (no open claim route)
  app.get('/api/auth/status', async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    const playgroundQuota =
      identity.tier === 'anonymous' ? getPlaygroundQuotaSnapshot(req) : null;
    const standardQuota =
      identity.tier === 'user' && !identity.isOwnerRateToken && identity.uid
        ? getStandardQuotaSnapshot(`uid:${identity.uid}`, Boolean(identity.starVerified))
        : null;
    res.json({
      ...getAuthStatusSnapshot(),
      authenticated: identity.authenticated,
      tier: identity.tier,
      email: identity.email ?? null,
      authMethod: identity.authMethod ?? null,
      starVerified: Boolean(identity.starVerified),
      githubUsername: identity.githubUsername ?? null,
      guestQuota: standardQuota ?? playgroundQuota,
      standardQuota,
      playgroundQuota,
    });
  });

  // R3: Personal smcp_ Bearer tokens (requires direct Google or Owner passcode sign-in; one active token per user)
  app.get('/api/tokens', requireDirectSignIn, async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    const meta = tokenStore.getByUid(identity.uid!);
    res.json({ token: meta });
  });

  app.post('/api/tokens', authRateLimiter, requireDirectSignIn, async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    const isOwnerRate = identity.tier === 'owner';
    const created = tokenStore.createOrReplace(identity.uid!, isOwnerRate);
    emitStructuredLog('auth.personal_token_created', {
      tier: identity.tier,
      isOwnerRate,
    });
    res.json({
      token: created.token,
      meta: created.meta,
    });
  });

  app.delete('/api/tokens', requireDirectSignIn, async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    const revoked = tokenStore.revokeByUid(identity.uid!);
    emitStructuredLog('auth.personal_token_revoked', { revoked });
    res.json({ ok: true, revoked });
  });

  async function verifyGithubUserStarredRepo(rawHandle: string): Promise<
    | { ok: true; starred: true; githubUsername: string }
    | { ok: false; statusCode: number; error: string }
  > {
    const githubUsername = rawHandle.trim().replace(/^@+/, '');
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/.test(githubUsername)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Enter a valid GitHub username (letters, numbers, single hyphens, max 39 chars).',
      };
    }

    try {
      const ghUrl = `https://api.github.com/users/${encodeURIComponent(githubUsername)}/starred?per_page=100&sort=created&direction=desc`;
      const ghRes = await fetch(ghUrl, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'SearchMCP-StarCheck/1.0',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (ghRes.status === 404) {
        return { ok: false, statusCode: 400, error: `GitHub user "@${githubUsername}" was not found.` };
      }
      if (!ghRes.ok) {
        return {
          ok: false,
          statusCode: 502,
          error: `GitHub star check unavailable (HTTP ${ghRes.status}). Please retry in a minute.`,
        };
      }

      const starredRepos = (await ghRes.json()) as Array<{
        name?: string;
        full_name?: string;
        owner?: { login?: string };
      }>;

      const hasStarred =
        Array.isArray(starredRepos) &&
        starredRepos.some((repo) => {
          const owner = repo.owner?.login?.toLowerCase() ?? '';
          const name = repo.name?.toLowerCase() ?? '';
          const fullName = repo.full_name?.toLowerCase() ?? '';
          return (
            owner === 'murilobellatini' &&
            (name.includes('search-mcp') || fullName === 'murilobellatini/search-mcp')
          );
        });

      if (!hasStarred) {
        return {
          ok: false,
          statusCode: 400,
          error: `No star found yet for @${githubUsername}. Star https://github.com/murilobellatini/search-mcp on GitHub and try verifying again.`,
        };
      }

      return { ok: true, starred: true, githubUsername };
    } catch (err) {
      return {
        ok: false,
        statusCode: 502,
        error:
          err instanceof Error && err.name === 'TimeoutError'
            ? 'GitHub API timed out (5s). Please try again.'
            : 'Unable to check GitHub starred repositories right now.',
      };
    }
  }

  app.post('/api/auth/verify-star', authRateLimiter, async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    if (!identity.authenticated || !identity.uid || identity.authMethod !== 'google') {
      res.status(401).json({
        error: 'Sign in with Google first before verifying your GitHub repo star.',
      });
      return;
    }

    const rawHandle = typeof req.body?.githubUsername === 'string' ? req.body.githubUsername : '';
    const check = await verifyGithubUserStarredRepo(rawHandle);
    if (!check.ok) {
      res.status(check.statusCode).json({ error: check.error });
      return;
    }

    tokenStore.grantStarBonus(identity.uid, check.githubUsername);
    const starBonusToken = issueStarBonusToken(identity.uid, check.githubUsername);
    emitStructuredLog('auth.star_verified', { tier: identity.tier });
    res.json({
      ok: true,
      starBonusToken,
      githubUsername: check.githubUsername,
      starVerified: true,
      boostedLimitPerMin: 10,
      boostedLimitPerDay: 150,
    });
  });

  // Owner-only Star Grant & Live GitHub Stargazer Audit
  app.get('/api/admin/star-grants', requireOwnerAccess, async (req, res) => {
    const grants = tokenStore.listStarGrants();
    let repoStats: {
      fullName: string;
      stargazersCount: number | null;
      recentStargazers: string[];
      error?: string;
    } | null = null;

    if (req.query.live === 'true' || req.query.live === '1') {
      try {
        const [repoRes, stargazersRes] = await Promise.all([
          fetch('https://api.github.com/repos/murilobellatini/search-mcp', {
            headers: {
              Accept: 'application/vnd.github+json',
              'User-Agent': 'SearchMCP-StarCheck/1.0',
            },
            signal: AbortSignal.timeout(5000),
          }),
          fetch(
            'https://api.github.com/repos/murilobellatini/search-mcp/stargazers?per_page=30',
            {
              headers: {
                Accept: 'application/vnd.github+json',
                'User-Agent': 'SearchMCP-StarCheck/1.0',
              },
              signal: AbortSignal.timeout(5000),
            }
          ),
        ]);

        const repoJson = repoRes.ok
          ? ((await repoRes.json()) as { stargazers_count?: number })
          : null;
        const stargazersJson = stargazersRes.ok
          ? ((await stargazersRes.json()) as Array<{ login?: string }>)
          : [];

        repoStats = {
          fullName: 'murilobellatini/search-mcp',
          stargazersCount:
            typeof repoJson?.stargazers_count === 'number' ? repoJson.stargazers_count : null,
          recentStargazers: Array.isArray(stargazersJson)
            ? stargazersJson
                .map((u) => (typeof u.login === 'string' ? u.login : ''))
                .filter(Boolean)
            : [],
          ...(!repoRes.ok ? { error: `GitHub repo API HTTP ${repoRes.status}` } : {}),
        };
      } catch (err) {
        repoStats = {
          fullName: 'murilobellatini/search-mcp',
          stargazersCount: null,
          recentStargazers: [],
          error:
            err instanceof Error && err.name === 'TimeoutError'
              ? 'GitHub API timed out (5s).'
              : 'Unable to reach GitHub API.',
        };
      }
    }

    res.json({ grants, repoStats });
  });

  app.post('/api/admin/star-grants/check', requireOwnerAccess, async (req, res) => {
    const rawHandle = typeof req.body?.githubUsername === 'string' ? req.body.githubUsername : '';
    const check = await verifyGithubUserStarredRepo(rawHandle);
    if (!check.ok) {
      res.status(check.statusCode).json({
        ok: false,
        starred: false,
        error: check.error,
      });
      return;
    }
    res.json({
      ok: true,
      starred: true,
      githubUsername: check.githubUsername,
    });
  });

  app.delete('/api/admin/star-grants/:uid', requireOwnerAccess, (req, res) => {
    const uid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
    if (!uid) {
      res.status(400).json({ error: 'User UID is required.' });
      return;
    }
    const revoked = tokenStore.revokeStarBonus(uid);
    emitStructuredLog('auth.star_grant_revoked', { revoked });
    res.json({ ok: true, revoked });
  });

  app.post('/api/auth/login', authRateLimiter, (req, res) => {
    if (!getAuthStatusSnapshot().envConfigured) {
      res.status(403).json({
        error:
          'Passcode login requires ACCESS_PASSWORD in server environment. Use Sign in with Google instead.',
      });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }
    if (!verifyAccessPassword(password)) {
      emitStructuredLog('auth.login_failed', { method: 'password' });
      res.status(401).json({ error: 'Invalid access password.' });
      return;
    }
    const session = issueSessionToken();
    emitStructuredLog('auth.login_succeeded', { method: 'password', tier: 'owner' });
    res.json({
      ...session,
      ...getAuthStatusSnapshot(),
      authenticated: true,
      tier: 'owner',
      authMethod: 'session',
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      revokeSessionToken(token);
    }
    res.json({
      ok: true,
      ...getAuthStatusSnapshot(),
      authenticated: false,
      tier: 'anonymous',
    });
  });

  // Detailed API & upstream health report (deep upstream probes strictly owner-only per R4)
  app.get('/api/health-report', async (req, res) => {
    const wantsDeep = req.query.deep === 'true' || req.query.deep === '1';
    const identity = await resolveCallerIdentity(req);
    if (wantsDeep && identity.tier !== 'owner') {
      emitStructuredLog('auth.owner_denied', {
        path: '/api/health-report?deep=true',
        tier: identity.tier,
        authenticated: identity.authenticated,
      });
      res.status(identity.authenticated ? 403 : 401).json({
        error: identity.authenticated
          ? 'Owner account required for deep upstream health probes.'
          : 'Owner sign-in required for deep upstream health probes.',
      });
      return;
    }

    const cache = getCacheStats();
    const adapters = getAdapterDescriptors();
    const upstream = wantsDeep ? await probeAllAdapters() : null;

    const degradedCount = upstream
      ? upstream.filter((s) => s.status === 'error' || s.status === 'timeout').length
      : 0;

    res.json({
      status: degradedCount === 0 ? 'healthy' : 'degraded',
      timestamp: new Date(now()).toISOString(),
      uptimeSeconds: Math.round((now() - startedAt) / 1000),
      port: PORT,
      checks: [
        {
          name: 'Search Router (/search)',
          status: 'ok',
          detail: 'Ready for auto/wiki/data/news/web routing',
        },
        {
          name: 'MCP Streamable HTTP (/mcp)',
          status: 'ok',
          detail: '4 read-only HITL tools, 2 resources, 2 prompts registered',
        },
        {
          name: 'MCP Legacy SSE (/sse)',
          status: 'ok',
          detail: 'Active SSE session bridge ready',
        },
        {
          name: 'OpenAPI 3.1 Spec (/openapi.json)',
          status: 'ok',
          detail: 'Live schema serving (v1.1.0)',
        },
        {
          name: 'Auth Tiers & Leak Shield',
          status: 'ok',
          detail:
            'Playground 2/min (10/day) · Bearer /search & /mcp: 2/min (30/day) std / 10/min (150/day) GitHub star / Unlimited owner',
        },
        {
          name: 'In-Memory TTL Cache',
          status: 'ok',
          detail: `${cache.entries}/${cache.maxEntries} entries · ${cache.ttlSeconds}s TTL`,
        },
      ],
      upstream,
      configuredAdapters: adapters.filter((a) => a.configured).length,
      totalAdapters: adapters.length,
    });
  });

  // OpenAPI 3.1.0 specification for Swagger UI
  app.get('/openapi.json', (req, res) => {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
    const origin = `${Array.isArray(proto) ? proto[0] : proto}://${Array.isArray(host) ? host[0] : host}`;
    const prefix = (process.env.BASE_PATH || '').replace(/\/$/, '');
    res.json(buildOpenApiSpec(`${origin}${prefix}`));
  });

  // Playbook spec endpoint: GET /search?q=<query>&type=<auto|wiki|data|news|web>
  // Returns normalized JSON: [{source, title, url, snippet, date}]
  app.get('/search', requireAuthenticated, searchRateLimiter, async (req, res) => {
    try {
      const identity = await resolveCallerIdentity(req);
      const params = parseSearchParams(req, identity.tier === 'owner');
      const result = await routeSearch(params);
      emitStructuredLog('search.completed', {
        endpoint: '/search',
        tier: identity.tier,
        route: result.meta.resolvedType,
        count: result.results.length,
        latencyMs: result.meta.totalLatencyMs,
        cacheHit: result.meta.cacheHit,
      });
      res.setHeader('X-Route-Type', result.meta.resolvedType);
      res.setHeader('X-Cache-Hit', String(result.meta.cacheHit));
      res.setHeader('X-Total-Latency-Ms', String(result.meta.totalLatencyMs));
      res.json(result.results);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid search request';
      emitStructuredLog('search.rejected', { endpoint: '/search', reason: message.slice(0, 120) });
      res.status(400).json({ error: message });
    }
  });

  // Rich Playground & dashboard endpoint (unlogged Playground demo capped at 2/min & 10/day)
  app.get('/api/search', playgroundRateLimiter, async (req, res) => {
    try {
      const identity = await resolveCallerIdentity(req);
      const params = parseSearchParams(req, identity.tier === 'owner');
      const result = await routeSearch(params);
      emitStructuredLog('search.completed', {
        endpoint: '/api/search',
        tier: identity.tier,
        route: result.meta.resolvedType,
        count: result.results.length,
        latencyMs: result.meta.totalLatencyMs,
        cacheHit: result.meta.cacheHit,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid search request';
      emitStructuredLog('search.rejected', {
        endpoint: '/api/search',
        reason: message.slice(0, 120),
      });
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/metrics', async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    const snapshot = getSearchMetrics();
    res.json({
      ...snapshot,
      // Keep individual search history private to the verified owner
      recentQueries: identity.tier === 'owner' ? snapshot.recentQueries : [],
    });
  });

  app.get('/llms.txt', (_req, res) => {
    const llmsPath = path.resolve(process.cwd(), 'public', 'llms.txt');
    if (fs.existsSync(llmsPath)) {
      res.type('text/plain; charset=utf-8').send(fs.readFileSync(llmsPath, 'utf8'));
    } else {
      res.status(404).type('text/plain').send('llms.txt not found');
    }
  });

  app.get('/api/adapters', (_req, res) => {
    const minsRaw = Number(process.env.CACHE_TTL_MINUTES ?? '10');
    const cacheTtlMinutes = Number.isFinite(minsRaw) ? Math.min(15, Math.max(5, minsRaw)) : 10;
    const authStatus = getAuthStatusSnapshot();
    res.json({
      adapters: getAdapterDescriptors(),
      cache: getCacheStats(),
      config: {
        port: PORT,
        searxngConfigured: Boolean(process.env.SEARXNG_URL?.trim()),
        wikimediaContactConfigured: Boolean(process.env.WIKIMEDIA_CONTACT_EMAIL?.trim()),
        cacheTtlMinutes,
        authEnabled: authStatus.mcpTokenConfigured || authStatus.protected,
      },
    });
  });

  app.post('/api/adapters/probe', probeRateLimiter, requireOwnerAccess, async (_req, res) => {
    try {
      const stats = await probeAllAdapters();
      res.json({ stats, timestamp: new Date(now()).toISOString() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Probe failed' });
    }
  });

  app.post('/api/cache/clear', requireOwnerAccess, (_req, res) => {
    clearSearchCache();
    emitStructuredLog('cache.cleared', {});
    res.json({ cache: getCacheStats() });
  });

  // R4: Full repo export strictly owner-only; public self-host templates served at /api/deploy-files
  app.get('/api/repo-files', requireOwnerAccess, (_req, res) => {
    res.json({ files: getRepoFilesSnapshot() });
  });

  app.get('/api/deploy-files', requireSessionIfProtected, (_req, res) => {
    res.json({ files: getDeployFilesSnapshot() });
  });

  // MCP Streamable HTTP endpoint (stateless JSON-RPC + SSE support)
  app.post('/mcp', verifyMcpAccess, mcpToolRateLimiter, async (req, res) => {
    const server = createSearchRouterMcpServer();
    try {
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      res.on('close', () => {
        transport.close().catch(() => {});
        server.close().catch(() => {});
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('MCP StreamableHTTP error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : 'Internal MCP server error',
          },
          id: null,
        });
      }
    }
  });

  app.get('/mcp', mcpTransportLimiter, verifyMcpAccess, (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message:
          'Stateless Streamable HTTP host: send JSON-RPC POST requests to /mcp or connect via GET /sse.',
      },
      id: null,
    });
  });

  app.delete('/mcp', mcpTransportLimiter, verifyMcpAccess, (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Legacy MCP SSE transport (/sse + /messages) for older clients
  const sseTransports = new Map<
    string,
    { transport: SSEServerTransport; close: () => Promise<void> }
  >();

  app.get('/sse', mcpTransportLimiter, verifyMcpAccess, async (req, res) => {
    const server = createSearchRouterMcpServer();
    const transport = new SSEServerTransport('/messages', res);
    const sessionId = transport.sessionId;
    sseTransports.set(sessionId, {
      transport,
      close: async () => {
        await transport.close().catch(() => {});
        await server.close().catch(() => {});
      },
    });

    req.on('close', () => {
      const entry = sseTransports.get(sessionId);
      if (entry) {
        sseTransports.delete(sessionId);
        entry.close().catch(() => {});
      }
    });

    await server.connect(transport);
  });

  app.post('/messages', verifyMcpAccess, mcpToolRateLimiter, async (req, res) => {
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
    const entry = sseTransports.get(sessionId);
    if (!entry) {
      res.status(404).json({ error: 'Unknown or expired SSE sessionId' });
      return;
    }
    await entry.transport.handlePostMessage(req, res, req.body);
  });

  // Frontend serving (Vite dev middleware in dev, static dist in production; opt-out in unit tests)
  if (options?.serveFrontend !== false) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      const DEFAULT_CANONICAL_ORIGIN =
        'https://ais-pre-mj4bwqbknnk3frrjrc3lxs-1019362524712.europe-west2.run.app';
      const resolvePublicOrigin = (req: Request): string => {
        const envUrl = process.env.APP_URL?.trim();
        if (envUrl && envUrl !== 'MY_APP_URL') {
          try {
            const parsed = new URL(envUrl);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
              return parsed.origin;
            }
          } catch {
            // Fall back to request host
          }
        }
        const protoRaw = req.headers['x-forwarded-proto'] || req.protocol || 'https';
        const hostRaw = req.headers['x-forwarded-host'] || req.headers.host || '';
        const proto = (Array.isArray(protoRaw) ? protoRaw[0] : protoRaw).split(',')[0].trim();
        const host = (Array.isArray(hostRaw) ? hostRaw[0] : hostRaw).split(',')[0].trim();
        if (
          (proto === 'http' || proto === 'https') &&
          /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(host)
        ) {
          return `${proto}://${host}`;
        }
        return DEFAULT_CANONICAL_ORIGIN;
      };

      app.use(express.static(distDir, { index: false }));
      app.get('*', (req, res, next) => {
        if (
          req.path.startsWith('/api/') ||
          req.path === '/search' ||
          req.path === '/openapi.json' ||
          req.path === '/llms.txt' ||
          req.path === '/robots.txt' ||
          req.path === '/mcp' ||
          req.path === '/sse' ||
          req.path === '/messages' ||
          req.path === '/health'
        ) {
          next();
          return;
        }
        const indexPath = path.join(distDir, 'index.html');
        if (fs.existsSync(indexPath)) {
          const prefix = (process.env.BASE_PATH || '').replace(/\/$/, '');
          const publicUrl = `${resolvePublicOrigin(req)}${prefix}`;
          const html = fs
            .readFileSync(indexPath, 'utf8')
            .split(DEFAULT_CANONICAL_ORIGIN)
            .join(publicUrl);
          res.type('text/html; charset=utf-8').send(html);
        } else {
          res.status(404).send('Production build missing. Run npm run build.');
        }
      });
    }
  }

  return { app, authContext };
}

async function startServer() {
  const { app, authContext } = await createApp({ serveFrontend: true });
  app.listen(PORT, process.env.HOST?.trim() || '0.0.0.0', () => {
    emitStructuredLog('server.started', {
      port: PORT,
      trustProxy: String(resolveTrustProxySetting()),
      firebaseAuthEnabled: authContext.getAuthStatusSnapshot().firebaseAuthEnabled,
    });
  });
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
