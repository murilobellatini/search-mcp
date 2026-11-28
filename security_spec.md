# Search MCP Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Identity Isolation (`userProfiles/{userId}`)**:
   - A profile document ID `{userId}` must strictly equal `request.auth.uid`, match `^[a-zA-Z0-9_-]+$`, and only belong to a verified Google user (`request.auth.token.email_verified == true`).
   - `email` must match `request.auth.token.email` and is PII-isolated (`get` restricted to owner or verified project owner `murilobell@gmail.com`; no cross-user listing).
   - Privilege escalation fields (`role`, `tier`, `isAdmin`, `isOwner`) are strictly forbidden on client writes; premium owner status is derived solely from `request.auth.token.email == 'murilobell@gmail.com' && request.auth.token.email_verified == true`.
2. **Temporal & Counter Integrity**:
   - `createdAt` must equal `request.time` on `create` and is immutable on `update`.
   - `updatedAt` must equal `request.time` on every `create` and `update`.
   - `searchCount` and `dailyCount` are non-negative integers and cannot decrease on `update`.
3. **Append-Only Usage Telemetry (`usageLogs/{logId}`)**:
   - Every log entry must carry `uid == request.auth.uid`, `routeType` in `['auto', 'wiki', 'data', 'news', 'web']`, bounded `queryPreview` (1–120 chars), and `createdAt == request.time`.
   - Logs are immutable once written (`update` and `delete` denied).
   - `list` queries on `/usageLogs` enforce `resource.data.uid == request.auth.uid || isVerifiedOwnerEmail()` with zero `get()`/`exists()` calls.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. **Unauthenticated Profile Create**: `auth = null`, `create /userProfiles/attacker` -> Denied by Master Gate (`isVerifiedSignedIn()`).
2. **Unverified Email Spoof (`murilobell@gmail.com`)**: `auth = { uid: 'spoof', token: { email: 'murilobell@gmail.com', email_verified: false } }`, `get /userProfiles/victim` -> Denied because `email_verified == true` is mandatory.
3. **Cross-User PII Read**: `auth = { uid: 'userB', token: { email: 'b@example.com', email_verified: true } }`, `get /userProfiles/userA` -> Denied (`userId != request.auth.uid` and not verified project owner).
4. **Privilege Escalation Shadow Field (`userProfiles`)**: Valid `userA` payload + `{ "tier": "owner" }` or `{ "isAdmin": true }` -> Denied by `keys().hasOnly(...)`.
5. **UID Spoofing on Profile Create**: `userA` writes `/userProfiles/userA` with `{ "uid": "userB", ... }` -> Denied (`incoming().uid == request.auth.uid`).
6. **Fake Client Timestamp on Create**: `userA` writes `/userProfiles/userA` with client `createdAt: "2020-01-01T00:00:00Z"` instead of server timestamp -> Denied (`incoming().createdAt == request.time`).
7. **Mutating `createdAt` or `email` on Update**: `userA` updates `/userProfiles/userA` changing `createdAt` or `email` -> Denied (`affectedKeys().hasOnly(['displayName', 'searchCount', 'dailyCount', 'lastDay', 'updatedAt'])`).
8. **Counter Rollback / Value Poisoning**: `userA` updates `/userProfiles/userA` setting `searchCount: -5` or `searchCount` lower than existing -> Denied (`incoming().searchCount >= existing().searchCount`).
9. **Path Variable ID Poisoning**: `userA` creates `/usageLogs/bad$id/with/../../1.5kb` -> Denied by `isValidId(logId)`.
10. **Oversized `queryPreview` Resource Poisoning**: `userA` creates `/usageLogs/log1` with 500-char `queryPreview` -> Denied (`size() >= 1 && size() <= 120`).
11. **Invalid `routeType` Enum Injection**: `userA` creates `/usageLogs/log2` with `routeType: "admin_dump"` -> Denied (`in ['auto', 'wiki', 'data', 'news', 'web']`).
12. **Blanket `list` Scraping on `usageLogs`**: `userB` runs `getDocs(collection(db, 'usageLogs'))` without `.where('uid', '==', 'userB')` -> Denied by `resource.data.uid == request.auth.uid || isVerifiedOwnerEmail()`.
