# Search MCP (v1.1.0)

> Free forever and open source. My contribution to the community. Murilo Bellatini

Zero API keys. Zero HTML scraping. Human-in-the-Loop by default. Skip $4–$15 per 1,000 commercial search fees—**Search MCP** routes 9 official public APIs into one [Model Context Protocol (MCP)](https://modelcontextprotocol.io) and REST search tool (`GET /search` & `POST /mcp`) you can use live or self-host anywhere.

## Human-in-the-Loop & Data-Leakage Safeguards

- **HITL by default on MCP**: Advertises explicit server instructions, `readOnlyHint: true`, `dryRun: true` preview on `search_knowledge`, and the `hitl_compliant_search` workflow prompt so AI agents confirm sanitized queries with the user before sending anything externally.
- **Outbound Secret Shield**: Server rejects queries containing API keys, Bearer tokens, PEM private keys, or credentials (`assertQuerySafeFromSecrets`) before any external request leaves the host.
- **Public JSON Only**: Structured 5-field public citations (`[{ source, title, url, snippet, date }]`), zero HTML scraping.

## Usage Quotas & Personal Tokens

External AI & API endpoints (`GET /search`, `POST /mcp`, `GET /sse`, `POST /messages`) require an `Authorization: Bearer <token>` — unlogged requests receive HTTP `401`. The in-browser **Playground** (`GET /api/search`) stays open for low-volume testing.

| Tier | Limit | Unlock |
|---|---|---|
| Unlogged Playground | `2 / min · 10 / day` (`/api/search` only; `/search` & `/mcp` blocked `401`) | Open Overview / Playground without signing in |
| Standard Bearer Token | `2 / min · 30 / day` (UTC reset) | Signed-in Google user or `smcp_...` Bearer token (shared across REST & MCP `tools/call`; `initialize` & `tools/list` do not consume search quota) |
| Star Repo Bonus | `10 / min · 150 / day` | Sign in + star `murilobellatini/search-mcp` and verify your GitHub username |
| Project Owner | `Unlimited` | Verified owner Google account, `ACCESS_PASSWORD`, or `MCP_AUTH_TOKEN` (owner's `smcp_` token gets unlimited search/MCP usage while staying non-owner on admin routes) |

Personal `smcp_...` tokens are created in **Connect your AI** (`POST /api/tokens`), shown once, and persisted as SHA-256 hashes under gitignored `DATA_DIR` (`./data`) so they survive server restarts. One active token per user, and your verified repo star automatically unlocks `10/min & 150/day` on your token.

## Knowledge Groups

| Group | Sources | Purpose |
|---|---|---|
| `wiki` | Wikipedia Search & REST Summary | People, places, concepts |
| `data` | World Bank, Eurostat, Our World in Data, Wikidata | Numbers, dates, relations |
| `news` | Tagesschau, GDELT, Hacker News | Temporal & current events |
| `web` | SearXNG (optional self-hosted) | Open web fallback |

## Connect Your AI (60-Second Setup)

Generate your personal `smcp_...` Bearer token in **Connect your AI** first, then include it in your client config:

### Claude Code (CLI)

```bash
claude mcp add --transport http search-mcp https://<your-host>/mcp --header "Authorization: Bearer smcp_..."
```

### Claude Desktop / Cursor / OpenCode

```json
{
  "mcpServers": {
    "search-mcp": {
      "type": "streamable-http",
      "url": "https://<your-host>/mcp",
      "headers": {
        "Authorization": "Bearer smcp_..."
      }
    }
  }
}
```

### Replit / Custom Agents (REST & OpenAPI)

Import `https://<your-host>/openapi.json` or call with your Bearer token:

```bash
curl -H "Authorization: Bearer smcp_..." "https://<your-host>/search?q=Alan+Turing&type=auto"
```

## Owner Minimal-Tier Logging ($0 Spark / Starter)

- **Firestore Audit Logs**: Open **Setup & Health -> Load Firestore Audit Logs** when signed in as the project owner, or inspect `usageLogs` directly in the Firebase Console (zero Admin SDK billing upgrades required).
- **Structured `stdout` JSON logs**: Filter Cloud Run Logs Explorer (`jsonPayload.service="search-mcp"`) or tail local logs (`docker compose logs -f search-mcp` / `journalctl -u search-mcp -f`).

## Self-Host Anywhere

### Docker Compose (includes optional SearXNG `:8080`)

```bash
cd deploy/self-host
WIKIMEDIA_CONTACT_EMAIL="you@example.com" docker compose up -d --build
```

### Local / Node.js 22+ & Tests

```bash
bun install
bun test
bun run lint
bun run build
PORT=8000 npm start
```

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /search?q=<query>&type=<auto\|wiki\|data\|news\|web>` | Normalized JSON search array |
| `POST /mcp` | MCP Streamable HTTP (`tools`, `resources`, `prompts`) |
| `GET /sse` & `POST /messages` | Legacy MCP SSE transport |
| `POST / GET / DELETE /api/tokens` | Manage your personal `smcp_` Bearer token (Direct Sign-In required) |
| `POST /api/auth/verify-star` | Verify GitHub star on `murilobellatini/search-mcp` for 10/min · 150/day quota |
| `GET /openapi.json` | OpenAPI 3.1.0 specification (Swagger UI v1.1.0) |
| `GET /api/metrics` | Live aggregate metrics (recent queries restricted to owner) |
| `GET /api/health-report` | Local readiness check (`?deep=true` owner-only) |
| `GET /api/deploy-files` | Self-host deployment templates |
| `GET /llms.txt` | AI-readable service & tool map |

## Creator

<img src="public/creator.jpg" alt="Murilo Bellatini" width="96" />

**Murilo Bellatini** — Creator and owner of Search MCP  
AI engineer in Munich

- [About me](https://muriloapps.dpdns.org/me/)
- [LinkedIn](https://www.linkedin.com/in/mbellatini)
- [GitHub](https://github.com/murilobellatini)

## License

Released under the [MIT License](LICENSE).  
Tagesschau `api2u` results are for private, non-commercial use only.
