import { instanceName } from './instance.ts';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  assertQuerySafeFromSecrets,
  fetchWikipediaSummary,
  getAdapterDescriptors,
  getCacheStats,
  routeSearch,
  runWikidataSparql,
  searchTagesschau,
} from './searchRouter.ts';

export const PLAYBOOK_MARKDOWN = `---
type: playbook
title: Search Router (free knowledge APIs)
description: How an AI should route search queries to free APIs with human-in-the-loop review by default.
resource: http://localhost:8000/search
tags: [search, api, wikipedia, news, searxng, human-in-the-loop]
timestamp: 2026-11-28
status: active
stale_after: 2027-02-28
---

# Goal
Build a local API GET /search?q=<query>&type=<auto|wiki|data|news|web>.
It routes the query to free sources and returns normalized JSON:
[{source, title, url, snippet, date}].

# Human-in-the-Loop & Data-Leakage Safeguards (Default)
1. Never include confidential prompts, API keys, tokens, customer PII, or internal code in outbound \`q\`, \`title\`, or \`sparql\` values.
2. Confirm the sanitized outbound search query with the human user before sending externally (or call \`search_knowledge\` with \`dryRun: true\` first to preview which external APIs will be contacted).
3. Review returned public records with the user before ingesting them into private workflows.

# Routing rules
1. If type is given, use only that source.
2. auto: if the query contains "latest", "today", "news" or "heute", use news.
3. If the query asks for a number, date or relation, use data.
4. If the query is about a person, place or thing, use wiki.
5. Otherwise, or if the above return nothing, use web.
6. Optional: call several sources in parallel, then merge and dedupe by URL.
`;

export function createSearchRouterMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: 'search-mcp',
      version: '1.1.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
      instructions:
        `You are connected to the Search MCP instance "${instanceName()}". Say so if asked which server you use. ` +
        'Search MCP routes queries strictly to public knowledge APIs (Wikipedia, Wikidata, World Bank, Eurostat, Our World in Data, Tagesschau, GDELT, Hacker News, optional SearXNG). Human-in-the-loop is supported by default: confirm outbound search queries with the user before calling tools, never transmit confidential context or secrets in queries, and use dryRun=true on search_knowledge when previewing external targets for approval.',
    }
  );

  server.registerTool(
    'search_knowledge',
    {
      title: 'Search Free Knowledge APIs (HITL Safe)',
      description:
        'Routes a sanitized query across Wikipedia, Wikidata, World Bank, Eurostat, Our World in Data, Tagesschau, GDELT, Hacker News, and self-hosted SearXNG. Supports dryRun=true for human-in-the-loop approval before sending queries externally.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      inputSchema: {
        q: z
          .string()
          .min(1)
          .max(500)
          .describe('Sanitized public search query (must not contain confidential data or credentials)'),
        type: z
          .enum(['auto', 'wiki', 'data', 'news', 'web'])
          .optional()
          .default('auto')
          .describe('Source route override or auto-classification'),
        parallel: z
          .boolean()
          .optional()
          .default(false)
          .describe('Query multiple free APIs in parallel and dedupe by URL'),
        dryRun: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            'When true, validates against secret leaks and returns a human-in-the-loop approval preview without making any outbound network call'
          ),
      },
    },
    async ({ q, type, parallel, dryRun }) => {
      assertQuerySafeFromSecrets(q);

      if (dryRun) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  hitlApprovalRequired: true,
                  status: 'preview_only',
                  sanitizedQuery: q.trim(),
                  requestedType: type,
                  parallel,
                  note: 'Human-in-the-loop preview: ask the user to approve this exact outbound query before re-calling with dryRun=false.',
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const result = await routeSearch({
        query: q,
        type,
        parallel,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ instance: instanceName(), ...result }, null, 2),
          },
        ],
      };
    }
  );

  server.registerTool(
    'wikipedia_summary',
    {
      title: 'Wikipedia Page Summary',
      description:
        'Fetches the concise REST v1 summary extract for a specific public Wikipedia article title.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      inputSchema: {
        title: z.string().min(1).max(300).describe('Exact or approximate public Wikipedia article title'),
      },
    },
    async ({ title }) => {
      const summary = await fetchWikipediaSummary(title);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(summary, null, 2),
          },
        ],
      };
    }
  );

  server.registerTool(
    'wikidata_sparql',
    {
      title: 'Wikidata SPARQL Query (Read-Only)',
      description:
        'Executes a read-only SELECT or ASK SPARQL query against query.wikidata.org with a 5s timeout.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      inputSchema: {
        sparql: z
          .string()
          .min(10)
          .max(4000)
          .describe('Read-only SELECT or ASK SPARQL query string (no confidential literals)'),
      },
    },
    async ({ sparql }) => {
      const data = await runWikidataSparql(sparql);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(data, null, 2),
          },
        ],
      };
    }
  );

  server.registerTool(
    'tagesschau_latest',
    {
      title: 'Tagesschau News Feed (Non-Commercial)',
      description:
        'Fetches German public-broadcast news from Tagesschau api2u. Strictly for private, non-commercial use.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      inputSchema: {
        query: z
          .string()
          .max(300)
          .optional()
          .default('news')
          .describe('Optional public search text; defaults to latest Tagesschau headlines'),
      },
    },
    async ({ query }) => {
      const items = await searchTagesschau(query);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(items, null, 2),
          },
        ],
      };
    }
  );

  server.registerResource(
    'playbook',
    'search-router://playbook',
    {
      title: 'Search Router Playbook',
      description: 'Routing rules, endpoints, and human-in-the-loop operational constraints.',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: PLAYBOOK_MARKDOWN,
        },
      ],
    })
  );

  server.registerResource(
    'sources',
    'search-router://sources',
    {
      title: 'Active Knowledge Sources & Cache Stats',
      description: 'Live adapter configuration, rate-limit metadata, and in-memory cache telemetry.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              adapters: getAdapterDescriptors(),
              cache: getCacheStats(),
            },
            null,
            2
          ),
        },
      ],
    })
  );

  server.registerPrompt(
    'hitl_compliant_search',
    {
      title: 'Human-in-the-Loop Compliant Search',
      description:
        'Enforces explicit human approval before sending queries externally to prevent confidential data leakage.',
      argsSchema: {
        intent: z.string().min(1).describe('User question or research goal'),
      },
    },
    ({ intent }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Follow this Human-in-the-Loop search workflow for "${intent}":
1. Formulate a short, minimal, non-confidential search query \`q\` with zero internal names, tokens, or PII.
2. First preview the request (e.g., call \`search_knowledge\` with \`dryRun: true\`) and ask the human user to approve the exact query before sending it to external APIs.
3. Only after human confirmation, execute \`search_knowledge\` with \`dryRun: false\`.
4. Present findings with exact source URLs for human review before taking downstream actions.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'research_topic',
    {
      title: 'Research Topic via Free Knowledge APIs',
      description:
        'Guides an assistant to gather encyclopedic context, structured facts, and recent news via MCP tools.',
      argsSchema: {
        topic: z.string().min(1).describe('Topic or question to investigate'),
      },
    },
    ({ topic }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Research "${topic}" using the Search Router MCP tools (keep queries sanitized and confirm outbound queries with the user first):
1. Call search_knowledge with q="${topic}" and type="auto" first (optionally dryRun=true to confirm first).
2. If you need deeper factual dates, counts, or entity relations, call search_knowledge with type="data" or run a read-only query with wikidata_sparql.
3. For key Wikipedia matches, fetch full context with wikipedia_summary.
4. For recent developments, call search_knowledge with type="news".
Cite exact source URLs and respect Tagesschau's private non-commercial notice.`,
          },
        },
      ],
    })
  );

  return server;
}
