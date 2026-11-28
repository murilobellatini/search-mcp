# AGENTS.md — AI Agent Collaboration Guide

This repository hosts **PiSearch MCP Host**, a free-knowledge search router and Model Context Protocol (MCP) server.

## Core Commands

- `npm run dev` — Start Express + Vite development server on `PORT` (default `3000`)
- `npm run build` — Build frontend bundle into `dist/`
- `npm run lint` — Type-check via `tsc --noEmit`
- `npm start` — Run production server (`node server.ts`, Node 22+ native TypeScript)
- `npm run mcp:stdio` — Run standalone stdio MCP server (`src/server/mcpStdio.ts`)

## Architecture Rules

1. **Normalized Search Contract**: `GET /search` must always return `[{ source, title, url, snippet, date }]`.
2. **Routing Order (`auto`)**:
   - Temporal/news keywords (`latest`, `today`, `news`, `heute`) → `news` (`hackernews`, `gdelt`, `tagesschau`)
   - Quantitative/relational queries → `data` (`wikidata`)
   - Person/place/entity lookups → `wiki` (`wikipedia`)
   - Fallback / open web → `web` (`searxng` if configured, else `wikipedia`)
3. **Resilience**: Keep `AbortSignal.timeout(5000)` per upstream source. Skip failing sources cleanly.
4. **Compliance**:
   - Send `User-Agent: MySearchWrapper/1.0 (contact: <WIKIMEDIA_CONTACT_EMAIL>)` to Wikimedia APIs.
   - Never republish Tagesschau content commercially.
5. **Security Boundaries**:
   - Never expose `MCP_AUTH_TOKEN` or secret values in client responses or `VITE_*` variables.
   - Only read `SEARXNG_URL` from server `process.env` (never from user query parameters).
   - Keep `src/server/repoExport.ts` strictly confined to its explicit allowlist.
