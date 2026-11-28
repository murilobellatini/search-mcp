# Security Policy

## Scope & Safeguards

- **No SSRF via query parameters**: Outbound targets (such as `SEARXNG_URL`) are configured solely via server environment variables, never via HTTP request parameters.
- **Read-only SPARQL**: `wikidata_sparql` accepts only `SELECT` and `ASK` queries.
- **Optional LAN/Internet Auth**: Set `MCP_AUTH_TOKEN` in `.env` before exposing `/mcp` or `/sse` outside a trusted local network.
- **Safe URL rendering**: Only `http:` and `https:` URLs are emitted by search adapters and rendered in the UI.

## Reporting a Vulnerability

Please open a private security advisory on the project repository or contact the maintainer directly before public disclosure.
