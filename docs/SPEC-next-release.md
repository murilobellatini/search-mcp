# Next release: specs

Status: planned, not built. Written so an agent can build it without asking.
Values marked **(default)** were not confirmed by the owner: keep them easy to change.

## Mission
Search MCP is open source and **free forever** (MIT). It is Murilo Bellatini's contribution to the
community: he had this problem and thinks others should benefit.
Show this exact line on the Overview page and near the top of `README.md`:

> Free forever and open source. My contribution to the community. Murilo Bellatini

## Order of work
R0, then R1 to R5. One pull request each. "Later" is not part of this release.

## R0. Setup and safety
- Set a new restricted Firebase web key as `VITE_FIREBASE_API_KEY` (see `.env.example`). The owner creates it and
  deletes earlier keys. An agent must never put a key in the repo.
- Owner tier comes **only** from the owner's verified Google account (`OWNER_EMAIL`) or a secret set in the server
  environment (`ACCESS_PASSWORD`, `MCP_AUTH_TOKEN`).
  - Remove `POST /api/auth/claim`, `claimInitialAccessPassword` and the matching UI in `AuthGatePanel.tsx`.
  - User tokens (R3) never grant owner tier. Today's minted client tokens do: replace them.
- Take the client IP for rate limits from Express `trust proxy` (configurable, off by default), not from the raw
  `x-forwarded-for` header.

Done when: tests show that an anonymous or normal user can never reach owner tier.

## R1. Creator
| Field | Value |
| --- | --- |
| Name | Murilo Bellatini |
| Role shown | Creator and owner of Search MCP |
| Headline | AI engineer in Munich |
| Photo | `public/creator.jpg` (200x200, served at `/creator.jpg`), alt text "Murilo Bellatini", shown round, max 96 px |
| About me page | https://muriloapps.dpdns.org/me/ |
| LinkedIn | https://www.linkedin.com/in/mbellatini |
| GitHub | https://github.com/murilobellatini |

- New component `src/components/CreatorCard.tsx` on the Overview page (`LandingPage.tsx`): photo, name, role,
  headline, the mission line, and three buttons: About me, LinkedIn, GitHub.
- `README.md`: a "Creator" section with the same photo, text and links.
- `package.json` `author`: name and the About me URL. `CITATION.cff`: keep the name, add `website`.
- External links: icon on each, an "external link" mark, `target="_blank" rel="noopener noreferrer"`.
- Publish nothing else about the owner (no address, phone or extra personal data).

Done when: the card fits a 393x667 screen, works in light and dark, and all links are keyboard reachable.

## R2. Guest limit
- Without sign-in: **2 search requests per minute and 30 per day per IP**, then it resets. Shared by `/search`,
  `/api/search` and MCP tool calls. MCP `initialize` and `tools/list` do not count.
  Today: 8 per minute (12 for MCP).
- The minute limit is a rolling 60 seconds. The day resets at 00:00 UTC **(default)**.
- Over either limit: HTTP 429, `Retry-After` until that limit resets, and:
  "You reached the guest limit. Sign in to keep searching, free."
- UI shows searches left (minute and day), when they reset, and a sign-in button. Update every text that says
  8/min (UI, health report, README, OpenAPI spec, `public/llms.txt`).

Done when: tests with a fake clock cover the 3rd request in a minute, the 31st in a day, and both resets.

## R3. Personal token
- Any signed-in Google user, including the owner, can create one in **Connect your AI**.
- Format `smcp_` + 32 random bytes (base64url). Shown once, with a copy button. Snippets fill it in.
- Server stores only the SHA-256 hash, owner uid, created and last used time, in a file under `DATA_DIR`
  **(default)** so tokens survive restarts. `DATA_DIR` is git ignored.
- One active token per user **(default)**: create, replace, revoke. Endpoints need a Google sign-in:
  `POST /api/tokens`, `GET /api/tokens`, `DELETE /api/tokens`. A token cannot create tokens.
- `Authorization: Bearer <token>` works on REST and MCP with that user's limits: user 25/min search and 35/min MCP,
  owner 120/min. A user token of the owner stays at user tier except for the higher limit.

Done when: tests cover create, use on REST and MCP, replace, revoke, restart, and refusal on owner routes.

## R4. Tabs (`NAV_ITEMS` in `src/App.tsx`)
| Today | New label | id | Visible to |
| --- | --- | --- | --- |
| Overview | Overview | `overview` | everyone |
| Swagger | Open Swagger | `swagger` | everyone |
| Router | Playground | `router` | everyone |
| Connect AI | Connect your AI | `connect` | everyone, token section after sign-in |
| Setup & Health | Setup & Health | `setup` | owner only |
| Pitch & Deck | Pitch & Deck | `deck` | owner only |

- Others do not see owner tabs at all (desktop and mobile), and no button or link leads there, including the
  header "Test MCP" button.
- Nothing is deleted. Remove the "Owner · Remove" badges, `OwnerTabBanner` and the pre-publish cleanup panel text
  that asks to destroy or purge files.
- The server refuses owner data to others (`requireOwnerAccess`), including deep health checks and `/api/repo-files`.
  Keep the self-host file download in Connect your AI working through a route that returns only deploy files.

## R5. Wrap up
- Update README, OpenAPI spec and `llms.txt`. Version 1.1.0.
- Add tests (none exist yet) with `bun test`, and run them in CI and pre-push. Tests use fakes, no paid calls.
- `bun run lint` and `bun run build` pass.

## Later (do not build now)
- Hosted enterprise offer, compliant by design.
- **Human in the loop to make Search MCP enterprise safe and ready:** signed-in users review and approve what gets
  digested; the client keeps full control of their information.
- MCP ready for human in the loop (approval step before results are used).

## Open questions
- Should signed-in users have a daily cap too?
