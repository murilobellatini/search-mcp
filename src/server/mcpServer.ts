import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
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
description: How an AI should route search queries to free APIs and build a local search wrapper endpoint.
resource: http://localhost:8000/search
tags: [search, api, wikipedia, news, searxng]
timestamp: 2026-11-28
status: active
stale_after: 2027-02-28
---

# Goal
Build a local API GET /search?q=<query>&type=<auto|wiki|data|news|web>.
It routes the query to free sources and returns normalized JSON:
[{source, title, url, snippet, date}].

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
      name: 'pisearch-mcp-host',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
    }
  );

  server.registerTool(
    'search_knowledge',
    {
      title: 'Search Free Knowledge APIs',
      description:
        'Routes a query across Wikipedia, Wikidata, Tagesschau, GDELT, Hacker News, and self-hosted SearXNG, returning normalized [{source, title, url, snippet, date}] results.',
      inputSchema: {
        q: z.string().min(1).describe('Search query string'),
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
      },
    },
    async ({ q, type, parallel }) => {
      const result = await routeSearch({
        query: q,
        type,
        parallel,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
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
        'Fetches the concise REST v1 summary extract for a specific Wikipedia article title.',
      inputSchema: {
        title: z.string().min(1).describe('Exact or approximate Wikipedia article title'),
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
      title: 'Wikidata SPARQL Query',
      description:
        'Executes a read-only SELECT or ASK SPARQL query against query.wikidata.org with a 5s timeout.',
      inputSchema: {
        sparql: z
          .string()
          .min(10)
          .describe('Read-only SELECT or ASK SPARQL query string'),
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
      inputSchema: {
        query: z
          .string()
          .optional()
          .default('news')
          .describe('Optional search text; defaults to latest Tagesschau headlines'),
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
      description: 'Routing rules, endpoints, and operational constraints for the Search Router.',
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
            text: `Research "${topic}" using the Search Router MCP tools:
1. Call search_knowledge with q="${topic}" and type="auto" first.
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
