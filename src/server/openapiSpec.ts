export function buildOpenApiSpec(serverOrigin: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Search MCP — Knowledge Search Router API',
      version: '1.0.0',
      description:
        'Open-source search router over free knowledge APIs (Wikipedia, Wikidata, Tagesschau, GDELT, Hacker News, and optional SearXNG) paired with a Model Context Protocol (MCP) server.',
    },
    servers: [
      {
        url: serverOrigin,
        description: 'Current running host',
      },
      {
        url: 'http://localhost:8000',
        description: 'Self-hosted default (Docker / VPS / Local)',
      },
    ],
    tags: [
      {
        name: 'Search Router',
        description: 'Normalized knowledge routing across free APIs with 5s timeouts and TTL caching.',
      },
      {
        name: 'MCP',
        description: 'Model Context Protocol endpoints for AI assistants (Streamable HTTP & legacy SSE).',
      },
      {
        name: 'Operations',
        description: 'Health, upstream adapter probes, cache management, and repository export.',
      },
    ],
    paths: {
      '/search': {
        get: {
          tags: ['Search Router'],
          summary: 'Route a search query and return normalized results',
          description:
            'Playbook endpoint. Automatically classifies the query (news -> data -> wiki -> web fallback) or uses the explicit `type` parameter. Returns a flat normalized JSON array `[{source, title, url, snippet, date}]`.',
          parameters: [
            {
              name: 'q',
              in: 'query',
              required: true,
              description: 'Search query string (1 to 500 characters).',
              schema: { type: 'string', minLength: 1, maxLength: 500 },
              example: 'Alan Turing',
            },
            {
              name: 'type',
              in: 'query',
              required: false,
              description:
                'Source group override. Defaults to `auto` (news keywords -> news, numeric/relational -> data, person/place/thing -> wiki, else web).',
              schema: {
                type: 'string',
                enum: ['auto', 'wiki', 'data', 'news', 'web'],
                default: 'auto',
              },
              example: 'auto',
            },
            {
              name: 'parallel',
              in: 'query',
              required: false,
              description: 'When `true`, queries all available sources in parallel and deduplicates by URL.',
              schema: { type: 'boolean', default: false },
              example: false,
            },
            {
              name: 'nocache',
              in: 'query',
              required: false,
              description: 'When `true`, bypasses the in-memory TTL cache for this request.',
              schema: { type: 'boolean', default: false },
              example: false,
            },
          ],
          responses: {
            '200': {
              description: 'Normalized array of search results',
              headers: {
                'X-Route-Type': {
                  description: 'Resolved route category (`wiki`, `data`, `news`, `web`, or `parallel`)',
                  schema: { type: 'string' },
                },
                'X-Cache-Hit': {
                  description: 'Whether the response was served from TTL cache',
                  schema: { type: 'string' },
                },
                'X-Total-Latency-Ms': {
                  description: 'Total execution time in milliseconds',
                  schema: { type: 'string' },
                },
              },
              content: {
                'application/json': {
                  schema: {
                    type: 'array',
                    items: { $ref: '#/components/schemas/SearchResultItem' },
                  },
                },
              },
            },
            '400': {
              description: 'Missing or invalid query parameter',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/search': {
        get: {
          tags: ['Search Router'],
          summary: 'Search with full routing diagnostics and per-adapter metrics',
          description:
            'Returns the normalized `results` array plus `meta` containing the routing decision trace, cache status, and per-source latency/error breakdown.',
          parameters: [
            {
              name: 'q',
              in: 'query',
              required: true,
              schema: { type: 'string', minLength: 1, maxLength: 500 },
              example: 'population of Japan',
            },
            {
              name: 'type',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: ['auto', 'wiki', 'data', 'news', 'web'], default: 'auto' },
              example: 'auto',
            },
            {
              name: 'parallel',
              in: 'query',
              required: false,
              schema: { type: 'boolean', default: false },
              example: false,
            },
          ],
          responses: {
            '200': {
              description: 'Results and routing execution metadata',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/SearchApiResponse' },
                },
              },
            },
            '400': {
              description: 'Validation error',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/mcp': {
        post: {
          tags: ['MCP'],
          summary: 'MCP Streamable HTTP JSON-RPC endpoint',
          description:
            'Accepts Model Context Protocol JSON-RPC 2.0 requests (`initialize`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`). Include `Authorization: Bearer <MCP_AUTH_TOKEN>` if configured.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/JsonRpcRequest' },
                example: {
                  jsonrpc: '2.0',
                  id: 1,
                  method: 'tools/list',
                  params: {},
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'JSON-RPC 2.0 response payload',
            },
            '401': {
              description: 'Missing Bearer token when MCP_AUTH_TOKEN is configured',
            },
          },
        },
      },
      '/sse': {
        get: {
          tags: ['MCP'],
          summary: 'Legacy MCP SSE stream',
          description:
            'Establishes a Server-Sent Events stream for older MCP clients and directs POST messages to `/messages?sessionId=...`.',
          responses: {
            '200': {
              description: 'text/event-stream MCP transport channel',
            },
          },
        },
      },
      '/api/adapters': {
        get: {
          tags: ['Operations'],
          summary: 'List configured adapters, environment status, and cache stats',
          description:
            'Returns non-secret environment configuration flags, adapter metadata, and current in-memory cache statistics.',
          responses: {
            '200': {
              description: 'Adapter descriptors and cache snapshot',
            },
          },
        },
      },
      '/api/adapters/probe': {
        post: {
          tags: ['Operations'],
          summary: 'Probe all upstream knowledge APIs',
          description:
            'Runs a lightweight live check against Wikipedia, Wikidata, Hacker News, GDELT, Tagesschau, and SearXNG (if configured) with 5s timeouts.',
          responses: {
            '200': {
              description: 'Per-adapter status and latency measurements',
            },
          },
        },
      },
      '/api/cache/clear': {
        post: {
          tags: ['Operations'],
          summary: 'Flush in-memory search cache',
          description: 'Clears all cached query responses and returns the reset cache snapshot.',
          responses: {
            '200': {
              description: 'Cleared cache snapshot',
            },
          },
        },
      },
      '/api/metrics': {
        get: {
          tags: ['Operations'],
          summary: 'Get live search router metrics',
          description:
            'Returns real-time throughput, average and p95 latency, cache hit rate, route breakdown, per-source counters, and recent query trace.',
          responses: {
            '200': {
              description: 'Live search metrics snapshot',
            },
          },
        },
      },
      '/api/health-report': {
        get: {
          tags: ['Operations'],
          summary: 'Run comprehensive API & upstream adapter health check',
          description:
            'Checks local router readiness, MCP host availability, OpenAPI schema status, and optionally probes upstream knowledge APIs when `deep=true`.',
          parameters: [
            {
              name: 'deep',
              in: 'query',
              required: false,
              description: 'Set to `true` to live-probe upstream APIs (Wikipedia, Wikidata, Tagesschau, GDELT, HN, SearXNG).',
              schema: { type: 'boolean', default: false },
              example: true,
            },
          ],
          responses: {
            '200': {
              description: 'Detailed health report across local routes and upstream sources',
            },
          },
        },
      },
      '/health': {
        get: {
          tags: ['Operations'],
          summary: 'Service healthcheck',
          description: 'Used by Docker HEALTHCHECK and uptime monitors.',
          responses: {
            '200': {
              description: 'Service status and uptime in seconds',
            },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Token',
          description:
            'Optional Bearer token (`MCP_AUTH_TOKEN` or owner-generated `smcp_...` client token) required when authentication is enabled.',
        },
      },
      schemas: {
        SearchResultItem: {
          type: 'object',
          required: ['source', 'title', 'url', 'snippet', 'date'],
          properties: {
            source: {
              type: 'string',
              enum: ['wikipedia', 'wikidata', 'tagesschau', 'gdelt', 'hackernews', 'searxng'],
            },
            title: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            snippet: { type: 'string' },
            date: { type: ['string', 'null'] },
          },
        },
        SearchApiResponse: {
          type: 'object',
          properties: {
            results: {
              type: 'array',
              items: { $ref: '#/components/schemas/SearchResultItem' },
            },
            meta: {
              type: 'object',
              properties: {
                query: { type: 'string' },
                requestedType: { type: 'string' },
                resolvedType: { type: 'string' },
                routingReason: { type: 'string' },
                parallel: { type: 'boolean' },
                cacheHit: { type: 'boolean' },
                cacheTtlSeconds: { type: 'integer' },
                totalLatencyMs: { type: 'integer' },
              },
            },
          },
        },
        JsonRpcRequest: {
          type: 'object',
          required: ['jsonrpc', 'method'],
          properties: {
            jsonrpc: { type: 'string', enum: ['2.0'] },
            id: { type: ['integer', 'string'] },
            method: { type: 'string' },
            params: { type: 'object' },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            error: { type: 'string' },
          },
        },
      },
    },
  };
}
