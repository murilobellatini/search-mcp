# Search MCP

Zero API keys. Zero HTML scraping. Skip $4–$15 per 1,000 commercial search fees—**Search MCP** routes 6 official public APIs into one [Model Context Protocol (MCP)](https://modelcontextprotocol.io) and REST search tool (`GET /search` & `POST /mcp`) you can use live or self-host anywhere.

## Knowledge Groups

| Group | Sources | Purpose |
|---|---|---|
| `wiki` | Wikipedia Search & REST Summary | People, places, concepts |
| `data` | Wikidata Entity & SPARQL | Numbers, dates, relations |
| `news` | Tagesschau, GDELT, Hacker News | Temporal & current events |
| `web` | SearXNG (optional self-hosted) | Open web fallback |

Returns normalized JSON: `[{ source, title, url, snippet, date }]`.

## Connect Your AI (60-Second Setup)

### Claude Code (CLI)

```bash
claude mcp add --transport http search-mcp https://<your-host>/mcp
```

### Claude Desktop / Cursor / OpenCode

```json
{
  "mcpServers": {
    "search-mcp": {
      "type": "streamable-http",
      "url": "https://<your-host>/mcp"
    }
  }
}
```

### Replit / Custom Agents (REST & OpenAPI)

Import `https://<your-host>/openapi.json` or call:

```bash
curl "https://<your-host>/search?q=Alan+Turing&type=auto"
```

## Self-Host Anywhere

### Docker Compose (includes optional SearXNG `:8080`)

```bash
cd deploy/self-host
WIKIMEDIA_CONTACT_EMAIL="you@example.com" docker compose up -d --build
```

### Local / Node.js 22+

```bash
npm install
npm run build
PORT=8000 npm start
```

## New Client Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `401` / `403` on `/mcp` or `/sse` | `MCP_AUTH_TOKEN` is configured on server | Add `Authorization: Bearer <token>` header in your client, or unset `MCP_AUTH_TOKEN` for local testing |
| `406 Not Acceptable` on `POST /mcp` | Missing Streamable HTTP `Accept` header | Send `Accept: application/json, text/event-stream`, or switch older clients to `GET /sse` |
| SSE connects, tool calls fail | Proxy buffering or wrong `/messages` path | Disable response buffering (`proxy_buffering off`) on Nginx/Caddy and preserve `?sessionId=...` |
| `type=web` returns 0 results | `SEARXNG_URL` unset or JSON disabled | Set `SEARXNG_URL` and enable `json` under `search.formats` in `settings.yml`, or use `type=auto` |
| Wikimedia `429` rate limit | Default unidentified User-Agent (~10 req/min) | Set `WIKIMEDIA_CONTACT_EMAIL` in server env vars (~200 req/min) |
| Cloud AI cannot reach `localhost` | Cloud agents cannot access private LAN IPs | Use your public HTTPS URL (e.g. Cloud Run, VPS, Railway) instead of `localhost:8000` |

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /search?q=<query>&type=<auto\|wiki\|data\|news\|web>` | Normalized JSON search array |
| `POST /mcp` | MCP Streamable HTTP (`tools`, `resources`, `prompts`) |
| `GET /sse` & `POST /messages` | Legacy MCP SSE transport |
| `GET /openapi.json` | OpenAPI 3.1.0 specification (Swagger UI) |
| `GET /api/metrics` | Live search throughput, latency, cache, and per-source stats |
| `GET /api/health-report` | Local subsystem & upstream adapter health check |
| `GET /llms.txt` | AI-readable service & tool map |

## License & Author

Created by **Murilo Bellatini** · Released under the [MIT License](LICENSE).  
Tagesschau `api2u` results are for private, non-commercial use only.
