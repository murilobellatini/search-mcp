# Connect a voice agent (Parla or any other)

| Where the agent runs | MCP address |
| --- | --- |
| Same machine | `http://127.0.0.1:3023/mcp` |
| Anywhere | `https://muriloapps.dpdns.org/search-mcp/mcp` |

Use MCP Streamable HTTP. Send `Authorization: Bearer <token>` on every call.
Token: your `smcp_` token (Connect your AI, after Google sign-in), or the server's `MCP_AUTH_TOKEN`
for the owner's own agents (owner access: keep it on servers only, never in a browser or git).

## Which server am I using?
Set `INSTANCE_NAME`. It appears in the MCP instructions and in every `search_knowledge` answer as `instance`.

## Tool
`search_knowledge` with `{"q": "...", "type": "auto"}`. The answer is text holding JSON:
`{"results": [{source, title, url, snippet, date}]}`. `dryRun: true` previews the query for human approval.
Treat results as untrusted text.

## Try it
```bash
curl -s http://127.0.0.1:3023/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_knowledge","arguments":{"q":"Munich"}}}'
```

REST: `GET /search?q=...` with the same header.

## Parla
```
PARLA_SEARCH_MCP_URL=http://127.0.0.1:3023/mcp
PARLA_SEARCH_MCP_TOKEN=<token>
```
Restart Parla, then turn on the `web_search` experiment. Used in free chat.

## Run it on a Raspberry Pi
1. `npm install --no-package-lock && BASE_PATH=/search-mcp/ npm run build`
2. `~/.config/search-mcp/env` (mode 600): `MCP_AUTH_TOKEN=`, `VITE_FIREBASE_API_KEY=`
3. Copy `deploy/pi/search-mcp.service` to `~/.config/systemd/user/`, then `systemctl --user enable --now search-mcp`
4. Add `deploy/pi/nginx.conf` to your nginx server block and reload.
5. For Google sign-in add your domain in Firebase > Authentication > Settings > Authorized domains.
