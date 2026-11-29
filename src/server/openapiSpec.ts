export function buildOpenApiSpec(serverOrigin: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Search MCP — Knowledge Search Router API',
      version: '1.1.0',
      description:
        'Open-source search router over free knowledge APIs (Wikipedia, Wikidata, World Bank, Eurostat, Our World in Data, Tagesschau, GDELT, Hacker News, and optional SearXNG) paired with a Human-in-the-Loop Model Context Protocol (MCP) server and outbound secret guard. External REST (`/search`) and MCP (`/mcp`, `/sse`, `/messages`) require an `Authorization: Bearer` token (2/min · 30/day standard; 10/min · 150/day after starring `murilobellatini/search-mcp`; Unlimited for owner). Browser Playground (`/api/search`) allows unlogged testing at 2/min · 10/day.',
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
        name: 'Tokens & Auth',
        description: 'Google Sign-In verification, personal smcp_ Bearer token management, and GitHub Star bonus.',
      },
      {
        name: 'Operations',
        description: 'Health checks, deployment kits, metrics, and owner-gated administration routes.',
      },
    ],
    paths: {
      '/search': {
        get: {
          tags: ['Search Router'],
          summary: 'Route a search query and return normalized results',
          description:
            'Playbook endpoint (Bearer token required; 401 when unlogged). Automatically classifies the query (news -> data -> wiki -> web fallback) or uses the explicit `type` parameter. Returns a flat normalized JSON array `[{source, title, url, snippet, date}]`. Standard authenticated cap: 2/min rolling and 30/day (00:00 UTC reset) shared across /search, /api/search, and MCP tools/call; starring `murilobellatini/search-mcp` unlocks 10/min & 150/day; owner tier is unlimited.',
          security: [{ bearerAuth: [] }],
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
              description: 'Owner tier only. When `true`, bypasses the in-memory TTL cache for this request.',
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
            '429': {
              description: 'Rate limit exceeded (includes Retry-After header)',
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
          summary: 'Search with full routing diagnostics (Playground & Dashboard)',
          description:
            'Powers the interactive Playground (2/min & 10/day unlogged per IP; 2/min & 30/day signed in; 10/min & 150/day starred; Unlimited owner). Returns normalized `results` plus `meta` routing trace and per-source latency breakdown.',
          security: [{ bearerAuth: [] }, {}],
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
            '429': {
              description: 'Rate limit exceeded',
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
            'Requires `Authorization: Bearer <token>` (401 when unlogged). Accepts Model Context Protocol JSON-RPC 2.0 requests (`initialize`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`). Discovery methods (`initialize`, `tools/list`) do not consume search quota; `tools/call` shares the 2/min · 30/day standard cap, 10/min · 150/day after starring `murilobellatini/search-mcp`, and is unlimited for owner.',
          security: [{ bearerAuth: [] }],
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
              description: 'Missing Bearer token when auth protection is configured',
            },
            '429': {
              description: 'Rate limit exceeded on tools/call',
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
      '/api/tokens': {
        get: {
          tags: ['Tokens & Auth'],
          summary: 'Inspect metadata for your active personal Bearer token',
          description:
            'Requires direct Google Sign-In (`Authorization: Bearer <firebase_id_token>`). Personal `smcp_` tokens cannot call this endpoint. Never returns the raw secret or hash.',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Active token prefix, createdAt, and lastUsedAt (or null)' },
            '401': { description: 'Google Sign-In required' },
            '403': { description: 'Personal/machine tokens cannot inspect or mint tokens' },
          },
        },
        post: {
          tags: ['Tokens & Auth'],
          summary: 'Create or replace your personal smcp_ Bearer token',
          description:
            'Requires direct Google Sign-In. Generates a new `smcp_` token (one active token per user, revoking any previous token) and persists its SHA-256 hash under DATA_DIR. The raw token is shown once.',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Newly created token (shown once) and metadata' },
            '401': { description: 'Google Sign-In required' },
            '403': { description: 'Personal/machine tokens cannot create tokens' },
          },
        },
        delete: {
          tags: ['Tokens & Auth'],
          summary: 'Revoke your active personal Bearer token',
          description: 'Requires direct Google Sign-In. Immediately invalidates your active `smcp_` token.',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Token revoked' },
            '401': { description: 'Google Sign-In required' },
            '403': { description: 'Personal/machine tokens cannot revoke tokens' },
          },
        },
      },
      '/api/deploy-files': {
        get: {
          tags: ['Operations'],
          summary: 'Download public self-hosting deployment templates',
          description: 'Returns only public Docker, systemd, SearXNG, and `.env.example` deployment files.',
          responses: {
            '200': { description: 'List of allowlisted deployment template files' },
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
          summary: 'Probe all upstream knowledge APIs (Owner only)',
          description:
            'Requires owner authentication. Runs a live check against Wikipedia, Wikidata, World Bank, Eurostat, Our World in Data, Hacker News, GDELT, Tagesschau, and SearXNG.',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Per-adapter status and latency measurements' },
            '401': { description: 'Owner authentication required' },
            '403': { description: 'Owner account required' },
          },
        },
      },
      '/api/cache/clear': {
        post: {
          tags: ['Operations'],
          summary: 'Flush in-memory search cache (Owner only)',
          description: 'Requires owner authentication. Clears all cached query responses.',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Cleared cache snapshot' },
            '401': { description: 'Owner authentication required' },
            '403': { description: 'Owner account required' },
          },
        },
      },
      '/api/metrics': {
        get: {
          tags: ['Operations'],
          summary: 'Get live search router metrics',
          description:
            'Returns aggregate throughput, latency, cache hit rate, route breakdown, and per-source counters. Recent query details are visible only to the verified owner.',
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
          summary: 'Run API health check (deep upstream probe is owner-only)',
          description:
            'Checks local router readiness, MCP host availability, and OpenAPI schema status. Passing `deep=true` requires verified owner authentication.',
          parameters: [
            {
              name: 'deep',
              in: 'query',
              required: false,
              description: 'Owner-only: set to `true` to live-probe upstream APIs.',
              schema: { type: 'boolean', default: false },
              example: false,
            },
          ],
          responses: {
            '200': { description: 'Health report across local routes' },
            '401': { description: 'Owner authentication required for deep=true' },
            '403': { description: 'Owner account required for deep=true' },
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
            'Personal `smcp_...` Bearer token created in Connect your AI (after Google Sign-In), Google ID token, or owner `MCP_AUTH_TOKEN`.',
        },
      },
      schemas: {
        SearchResultItem: {
          type: 'object',
          required: ['source', 'title', 'url', 'snippet', 'date'],
          properties: {
            source: {
              type: 'string',
              enum: ['wikipedia', 'wikidata', 'tagesschau', 'gdelt', 'hackernews', 'searxng', 'worldbank', 'eurostat', 'owid'],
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
