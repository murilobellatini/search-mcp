import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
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

function verifyOptionalMcpBearer(req: Request, res: Response, next: NextFunction): void {
  const configuredToken = process.env.MCP_AUTH_TOKEN?.trim();
  if (!configuredToken) {
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Unauthorized: Bearer token required' },
      id: null,
    });
    return;
  }

  const presented = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(presented, 'utf8');
  const b = Buffer.from(configuredToken, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(403).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Forbidden: Invalid MCP bearer token' },
      id: null,
    });
    return;
  }

  next();
}

function parseSearchParams(req: Request): {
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
  const bypassCache = req.query.nocache === 'true' || req.query.nocache === '1';

  return {
    query: rawQ,
    type: rawType as SearchRouteType,
    parallel,
    bypassCache,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Healthcheck
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'pisearch-mcp-host',
      port: PORT,
      uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
    });
  });

  // Detailed API & upstream health report
  app.get('/api/health-report', async (req, res) => {
    const deep = req.query.deep === 'true' || req.query.deep === '1';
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
  app.get('/search', async (req, res) => {
    try {
      const params = parseSearchParams(req);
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
  app.get('/api/search', async (req, res) => {
    try {
      const params = parseSearchParams(req);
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
    res.json({
      adapters: getAdapterDescriptors(),
      cache: getCacheStats(),
      config: {
        port: PORT,
        searxngConfigured: Boolean(process.env.SEARXNG_URL?.trim()),
        wikimediaContactEmail: process.env.WIKIMEDIA_CONTACT_EMAIL?.trim() || 'search-router@localhost',
        cacheTtlMinutes,
        authEnabled: Boolean(process.env.MCP_AUTH_TOKEN?.trim()),
      },
    });
  });

  app.post('/api/adapters/probe', async (_req, res) => {
    try {
      const stats = await probeAllAdapters();
      res.json({ stats, timestamp: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Probe failed' });
    }
  });

  app.post('/api/cache/clear', (_req, res) => {
    clearSearchCache();
    res.json({ cache: getCacheStats() });
  });

  app.get('/api/repo-files', (_req, res) => {
    res.json({ files: getRepoFilesSnapshot() });
  });

  // MCP Streamable HTTP endpoint (stateless JSON-RPC + SSE support)
  app.post('/mcp', verifyOptionalMcpBearer, async (req, res) => {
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

  app.get('/mcp', verifyOptionalMcpBearer, (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Stateless Streamable HTTP host: send JSON-RPC POST requests to /mcp or connect via GET /sse.',
      },
      id: null,
    });
  });

  app.delete('/mcp', verifyOptionalMcpBearer, (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Legacy MCP SSE transport (/sse + /messages) for older clients
  const sseTransports = new Map<string, { transport: SSEServerTransport; close: () => Promise<void> }>();

  app.get('/sse', verifyOptionalMcpBearer, async (req, res) => {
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

  app.post('/messages', verifyOptionalMcpBearer, async (req, res) => {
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
    console.log(`PiSearch MCP Host listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
