import fs from 'node:fs';
import path from 'node:path';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import 'dotenv/config';
import express, { type Request } from 'express';
import {
  claimInitialAccessPassword,
  createRateLimiter,
  extractBearerToken,
  getAuthStatusSnapshot,
  issueSessionToken,
  mintClientBearerToken,
  requireOwnerAccess,
  requireSessionIfProtected,
  resolveCallerIdentity,
  revokeAllMintedClientTokens,
  revokeSessionToken,
  verifyAccessPassword,
  verifyMcpAccess,
} from './src/server/authAndRateLimit.ts';
import { createSearchRouterMcpServer } from './src/server/mcpServer.ts';
import { buildOpenApiSpec } from './src/server/openapiSpec.ts';
import { getRepoFilesSnapshot } from './src/server/repoExport.ts';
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
const STARTED_AT = Date.now();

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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const searchRateLimiter = createRateLimiter({
    keyPrefix: 'search',
    windowMs: 60_000,
    maxAnonymous: 8,
    maxUser: 25,
    maxOwner: 120,
  });

  const mcpRateLimiter = createRateLimiter({
    keyPrefix: 'mcp',
    windowMs: 60_000,
    maxAnonymous: 12,
    maxUser: 35,
    maxOwner: 120,
  });

  const probeRateLimiter = createRateLimiter({
    keyPrefix: 'probe',
    windowMs: 60_000,
    maxAnonymous: 2,
    maxUser: 5,
    maxOwner: 30,
  });

  const authRateLimiter = createRateLimiter({
    keyPrefix: 'auth',
    windowMs: 15 * 60_000,
    maxAnonymous: 15,
    maxUser: 25,
    maxOwner: 60,
  });

  // Prevent search bots from indexing API/MCP endpoints
  app.use(['/api', '/search', '/mcp', '/sse', '/messages'], (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  app.get('/robots.txt', (_req, res) => {
    res
      .type('text/plain; charset=utf-8')
      .send(
        [
          'User-agent: *',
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
      port: PORT,
      uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
    });
  });

  // Auth status & login / initial claim endpoints
  app.get('/api/auth/status', async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    res.json({
      ...getAuthStatusSnapshot(),
      authenticated: identity.authenticated,
      tier: identity.tier,
      email: identity.email ?? null,
      authMethod: identity.authMethod ?? null,
    });
  });

  app.post('/api/auth/claim', authRateLimiter, (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const claimed = claimInitialAccessPassword(password);
    if (!claimed.ok) {
      res.status(400).json({ error: claimed.error || 'Unable to set passcode' });
      return;
    }
    const session = issueSessionToken();
    res.json({
      ...session,
      ...getAuthStatusSnapshot(),
      authenticated: true,
      tier: 'owner',
      authMethod: 'session',
    });
  });

  app.post('/api/auth/login', authRateLimiter, (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }
    if (!verifyAccessPassword(password)) {
      res.status(401).json({ error: 'Invalid access password.' });
      return;
    }
    const session = issueSessionToken();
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

  app.post('/api/auth/client-token', authRateLimiter, requireOwnerAccess, (_req, res) => {
    const clientToken = mintClientBearerToken();
    res.json({
      clientToken,
      status: {
        ...getAuthStatusSnapshot(),
        authenticated: true,
        tier: 'owner',
      },
    });
  });

  app.post('/api/auth/client-token/revoke', authRateLimiter, requireOwnerAccess, (_req, res) => {
    revokeAllMintedClientTokens();
    res.json({
      ok: true,
      status: {
        ...getAuthStatusSnapshot(),
        authenticated: true,
        tier: 'owner',
      },
    });
  });

  // Detailed API & upstream health report (deep upstream probes restricted to owner)
  app.get('/api/health-report', async (req, res) => {
    const wantsDeep = req.query.deep === 'true' || req.query.deep === '1';
    const identity = await resolveCallerIdentity(req);
    const deep = wantsDeep && identity.tier === 'owner';
    const cache = getCacheStats();
    const adapters = getAdapterDescriptors();
    const upstream = deep ? await probeAllAdapters() : null;

    const degradedCount = upstream
      ? upstream.filter((s) => s.status === 'error' || s.status === 'timeout').length
      : 0;

    res.json({
      status: degradedCount === 0 ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
      port: PORT,
      checks: [
        { name: 'Search Router (/search)', status: 'ok', detail: 'Ready for auto/wiki/data/news/web routing' },
        { name: 'MCP Streamable HTTP (/mcp)', status: 'ok', detail: '4 tools, 2 resources, 1 prompt registered' },
        { name: 'MCP Legacy SSE (/sse)', status: 'ok', detail: 'Active SSE session bridge ready' },
        { name: 'OpenAPI 3.1 Spec (/openapi.json)', status: 'ok', detail: 'Live schema serving' },
        {
          name: 'Auth Tiers & Bot Shield',
          status: 'ok',
          detail: getAuthStatusSnapshot().protected
            ? 'Login Lock + Google Auth tiers active (8 / 25 / 120 req/min)'
            : 'Google Auth tiers + per-IP rate limiting active (8 / 25 / 120 req/min)',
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
    res.json(buildOpenApiSpec(origin));
  });

  // Playbook spec endpoint: GET /search?q=<query>&type=<auto|wiki|data|news|web>
  // Returns normalized JSON: [{source, title, url, snippet, date}]
  app.get('/search', searchRateLimiter, requireSessionIfProtected, async (req, res) => {
    try {
      const identity = await resolveCallerIdentity(req);
      const params = parseSearchParams(req, identity.tier === 'owner');
      const result = await routeSearch(params);
      res.setHeader('X-Route-Type', result.meta.resolvedType);
      res.setHeader('X-Cache-Hit', String(result.meta.cacheHit));
      res.setHeader('X-Total-Latency-Ms', String(result.meta.totalLatencyMs));
      res.json(result.results);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid search request';
      res.status(400).json({ error: message });
    }
  });

  // Rich dashboard endpoint with routing trace and per-adapter stats
  app.get('/api/search', searchRateLimiter, requireSessionIfProtected, async (req, res) => {
    try {
      const identity = await resolveCallerIdentity(req);
      const params = parseSearchParams(req, identity.tier === 'owner');
      const result = await routeSearch(params);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid search request';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/metrics', (_req, res) => {
    res.json(getSearchMetrics());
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
      res.json({ stats, timestamp: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Probe failed' });
    }
  });

  app.post('/api/cache/clear', requireOwnerAccess, (_req, res) => {
    clearSearchCache();
    res.json({ cache: getCacheStats() });
  });

  app.get('/api/repo-files', requireSessionIfProtected, (_req, res) => {
    res.json({ files: getRepoFilesSnapshot() });
  });

  // MCP Streamable HTTP endpoint (stateless JSON-RPC + SSE support)
  app.post('/mcp', mcpRateLimiter, verifyMcpAccess, async (req, res) => {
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

  app.get('/mcp', mcpRateLimiter, verifyMcpAccess, (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Stateless Streamable HTTP host: send JSON-RPC POST requests to /mcp or connect via GET /sse.',
      },
      id: null,
    });
  });

  app.delete('/mcp', mcpRateLimiter, verifyMcpAccess, (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Legacy MCP SSE transport (/sse + /messages) for older clients
  const sseTransports = new Map<string, { transport: SSEServerTransport; close: () => Promise<void> }>();

  app.get('/sse', mcpRateLimiter, verifyMcpAccess, async (req, res) => {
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

  app.post('/messages', mcpRateLimiter, verifyMcpAccess, async (req, res) => {
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
    const entry = sseTransports.get(sessionId);
    if (!entry) {
      res.status(404).json({ error: 'Unknown or expired SSE sessionId' });
      return;
    }
    await entry.transport.handlePostMessage(req, res, req.body);
  });

  // Frontend serving (Vite dev middleware in dev, static dist in production)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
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
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Production build missing. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Search MCP listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
