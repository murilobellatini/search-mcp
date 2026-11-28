# Next release: specs

Status: planned, not built yet.

## Mission
Search MCP is open source and **free forever**. It is Murilo Bellatini's contribution to the community:
he had this problem and thinks others should benefit. Say this clearly in the app and README.

## Must do
1. **Firebase key:** set a restricted web key through `VITE_FIREBASE_API_KEY`, and delete any earlier key.
2. **Creator:** show Murilo Bellatini as owner and creator (app footer or About, README), with public profile links.
3. **Guest limit:** 2 requests at most without sign-in (today: 8 per minute). Then invite them to sign in.
4. **Personal token:** signed-in users create their own token to get higher limits, in the app and over MCP/REST.
   Today only the owner can create client tokens, and they are lost on restart. Store hashes, allow revoking.
5. **Tabs:**

| Today | New name | Visible to |
| --- | --- | --- |
| Overview | Overview | everyone |
| Swagger | Open Swagger | everyone |
| Router | Playground | everyone |
| Connect AI | Connect your AI | everyone (token setup after sign-in) |
| Setup & Health | unchanged | owner only |
| Pitch & Deck | unchanged | owner only |

Owner-only tabs are hidden from everyone else, and the server also refuses their data. Nothing is removed.

## Later ideas
- Hosted enterprise offer, compliant by design.
- **Goal of human in the loop: make Search MCP enterprise safe and ready.**
- Human in the loop for signed-in users: they review and approve what gets digested.
- MCP ready for human in the loop, so the client keeps full control of their information.

## Open questions
- Guest limit: 2 per day, or 2 in total?
- Limit for signed-in users with a token?
