# Security Policy

## Scope & Safeguards

- **Human-in-the-Loop by Default**: `/mcp` publishes explicit HITL instructions, marks every tool `readOnlyHint: true`, supports `dryRun: true` previews on `search_knowledge`, and exposes the `hitl_compliant_search` prompt so agents confirm outbound queries before sending externally.
- **Outbound Secret Shield**: Server rejects search queries, Wikipedia titles, Tagesschau keywords, and SPARQL strings that match API key, Bearer token, or private key patterns before external requests leave the host.
- **Fail-Closed Owner Auth**: Owner access requires either a verified owner Google ID token, env-configured `ACCESS_PASSWORD`, or `MCP_AUTH_TOKEN`. Minted `smcp_...` client tokens remain strictly at `user` tier.
- **Trusted Proxy Default (`TRUST_PROXY=false`)**: Rate limiting uses Express `req.ip` rather than trusting arbitrary `X-Forwarded-For` headers unless `TRUST_PROXY` is explicitly enabled behind a verified proxy.
- **No SSRF via query parameters**: Outbound targets (such as `SEARXNG_URL`) are configured solely via server environment variables, and GitHub star verification validates usernames strictly before calling GitHub's public REST API.
- **Read-only SPARQL**: `wikidata_sparql` accepts only `SELECT` and `ASK` queries.
- **Safe URL rendering**: Only `http:` and `https:` URLs are emitted by search adapters and rendered in the UI.

## Reporting a Vulnerability

Please open a private security advisory on the project repository or contact the maintainer directly before public disclosure.
