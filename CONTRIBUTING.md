# Contributing to Search MCP

Contributions that add free, open-knowledge adapters, improve routing accuracy, or enhance deployment compatibility are welcome.

## Setup

1. Install [gitleaks](https://github.com/gitleaks/gitleaks#installing).
2. Run `npm install` (also turns on the git hooks in `.githooks/`).
3. Copy `.env.example` to `.env.local` and fill in your own values.

## Checks

| When | What |
| --- | --- |
| Commit | secret scan, blocks `.env` files, type check |
| Push | type check, build |
| Pull request | all of the above in GitHub Actions |

## Secrets

- Never commit keys, tokens or passwords. This repository is public.
- If one leaks, revoke it first. Deleting it from the code is not enough.

## Adding a New Knowledge Adapter

1. Add the source name to `SourceName` in `src/shared/types.ts`.
2. Implement the adapter in `src/server/searchRouter.ts` using:
   - `fetchJsonWithTimeout` (5,000 ms timeout)
   - `normalizeHttpUrl` for result links (`http:` / `https:` only)
   - `cleanSnippet` to strip HTML markup
3. Register its metadata in `getAdapterDescriptors()` with accurate rate-limit and license notes.
4. Run `npm run lint` and `npm run build`, then verify via `GET /search?q=...` and `GET /api/health-report?deep=true`.

## Guidelines

- Keep APIs key-free whenever possible (open public endpoints or self-hosted search engines).
- Respect upstream rate limits and attribution licenses.
- Maintain compatibility with Node 22 native TypeScript execution (`node server.ts`, erasable TypeScript syntax with `.ts` import extensions).
