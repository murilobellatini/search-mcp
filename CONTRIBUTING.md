# Contributing to PiSearch MCP Host

Contributions that add free, open-knowledge adapters, improve routing accuracy, or harden Raspberry Pi deployment are welcome.

## Adding a New Knowledge Adapter

1. Add the source name to `SourceName` in `src/shared/types.ts`.
2. Implement the adapter in `src/server/searchRouter.ts` using:
   - `fetchJsonWithTimeout` (5,000 ms timeout)
   - `normalizeHttpUrl` for result links (`http:` / `https:` only)
   - `cleanSnippet` to strip HTML markup
3. Register its metadata in `getAdapterDescriptors()` with accurate rate-limit and license notes.
4. Run `npm run lint` and `npm run build`, then verify via `GET /search?q=...` and `GET /api/health-report?deep=true`.

## Guidelines

- Keep APIs key-free whenever possible (open public endpoints or self-hosted Pi services).
- Respect upstream rate limits and attribution licenses.
- Maintain compatibility with Node 22 native TypeScript execution (`node server.ts`, erasable TypeScript syntax with `.ts` import extensions).
