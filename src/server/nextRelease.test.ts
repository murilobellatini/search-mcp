import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { createApp } from '../../server.ts';
import {
  PLAYGROUND_LIMIT_EXCEEDED_MESSAGE,
  STANDARD_LIMIT_EXCEEDED_MESSAGE,
  STARRED_LIMIT_EXCEEDED_MESSAGE,
} from './authAndRateLimit.ts';
import { clearSearchCache } from './searchRouter.ts';

interface TestServerHandle {
  baseUrl: string;
  close: () => Promise<void>;
}

async function startEphemeralServer(
  options: Parameters<typeof createApp>[0]
): Promise<TestServerHandle> {
  const { app } = await createApp({ ...options, serveFrontend: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

const originalFetch = globalThis.fetch;
let outboundFetchCalls = 0;

function installFakeUpstreamFetch(): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith('http://127.0.0.1:') || url.startsWith('http://localhost:')) {
      return originalFetch(input, init);
    }
    outboundFetchCalls += 1;

    if (url.includes('api.github.com/users/stargazer42/starred')) {
      return new Response(
        JSON.stringify([
          {
            name: 'search-mcp',
            full_name: 'murilobellatini/search-mcp',
            owner: { login: 'murilobellatini' },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('api.github.com/users/nostaruser/starred')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('wikipedia.org')) {
      return new Response(
        JSON.stringify({
          query: {
            search: [
              {
                title: 'Alan Turing',
                snippet: 'English mathematician and computer scientist.',
                timestamp: '2026-11-28T00:00:00Z',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('wikidata.org')) {
      return new Response(JSON.stringify({ search: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('hn.algolia.com')) {
      return new Response(JSON.stringify({ hits: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('tagesschau.de')) {
      return new Response(JSON.stringify({ news: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('gdeltproject.org')) {
      return new Response(JSON.stringify({ articles: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}

const MOCK_GOOGLE_TOKENS: Record<string, { uid: string; email: string; emailVerified: boolean }> = {
  'google-user-token': {
    uid: 'uid-user-123',
    email: 'alice@example.com',
    emailVerified: true,
  },
  'google-user-two': {
    uid: 'uid-user-456',
    email: 'bob@example.com',
    emailVerified: true,
  },
  'google-owner-token': {
    uid: 'uid-owner-999',
    email: 'murilobell@gmail.com',
    emailVerified: true,
  },
};

function makeFakeVerifier() {
  return async (token: string) => MOCK_GOOGLE_TOKENS[token] ?? null;
}

let tempDirs: string[] = [];

function createTempDataDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'search-mcp-test-'));
  tempDirs.push(dir);
  return dir;
}

beforeAll(() => {
  installFakeUpstreamFetch();
});

afterEach(() => {
  clearSearchCache();
  outboundFetchCalls = 0;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs = [];
});

describe('R0. Setup, Auth Required, Playground Demo & Owner Isolation', () => {
  it('blocks unlogged AI/API calls on /search, /mcp, /sse, /messages with 401 while allowing Playground /api/search at 2/min · 10/day', async () => {
    const dataDir = createTempDataDir();
    let nowMs = Date.UTC(2026, 10, 29, 23, 0, 0);
    const srv = await startEphemeralServer({
      dataDir,
      now: () => nowMs,
      verifyGoogleIdToken: makeFakeVerifier(),
    });

    try {
      expect((await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`)).status).toBe(401);

      const mcpInit = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      });
      expect(mcpInit.status).toBe(401);

      const mcpCall = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'search_knowledge', arguments: { q: 'Alan Turing' } },
        }),
      });
      expect(mcpCall.status).toBe(401);

      expect((await originalFetch(`${srv.baseUrl}/sse`)).status).toBe(401);
      expect((await originalFetch(`${srv.baseUrl}/messages?sessionId=x`, { method: 'POST' })).status).toBe(401);

      // Auth status advertises bearerRequired, Playground 2/min · 10/day, Standard 2/min · 30/day, Star 10/min · 150/day, Owner Unlimited
      const statusJson = (await (
        await originalFetch(`${srv.baseUrl}/api/auth/status`)
      ).json()) as {
        bearerRequired: boolean;
        limits: {
          anonymousPlaygroundPerMin: number;
          anonymousPlaygroundPerDay: number;
          anonymousPerMin: number;
          userPerMin: number;
          userPerDay: number;
          userStarredPerMin: number;
          userStarredPerDay: number;
          ownerUnlimited: boolean;
        };
      };
      expect(statusJson.bearerRequired).toBe(true);
      expect(statusJson.limits.anonymousPlaygroundPerMin).toBe(2);
      expect(statusJson.limits.anonymousPlaygroundPerDay).toBe(10);
      expect(statusJson.limits.anonymousPerMin).toBe(0);
      expect(statusJson.limits.userPerMin).toBe(2);
      expect(statusJson.limits.userPerDay).toBe(30);
      expect(statusJson.limits.userStarredPerMin).toBe(10);
      expect(statusJson.limits.userStarredPerDay).toBe(150);
      expect(statusJson.limits.ownerUnlimited).toBe(true);

      // Unlogged Playground /api/search allows 2/min rolling & 10/day UTC per IP
      const pg1 = await originalFetch(`${srv.baseUrl}/api/search?q=Alan+Turing`);
      expect(pg1.status).toBe(200);
      expect(pg1.headers.get('X-RateLimit-Limit')).toBe('2');
      expect(pg1.headers.get('X-RateLimit-Daily-Limit')).toBe('10');
      expect(pg1.headers.get('X-RateLimit-Remaining')).toBe('1');
      expect(pg1.headers.get('X-RateLimit-Daily-Remaining')).toBe('9');

      const pg2 = await originalFetch(`${srv.baseUrl}/api/search?q=Alan+Turing`);
      expect(pg2.status).toBe(200);
      expect(pg2.headers.get('X-RateLimit-Remaining')).toBe('0');
      expect(pg2.headers.get('X-RateLimit-Daily-Remaining')).toBe('8');

      // 3rd request inside 60s blocked
      const pgBlockedMin = await originalFetch(`${srv.baseUrl}/api/search?q=Alan+Turing`);
      expect(pgBlockedMin.status).toBe(429);
      const minJson = (await pgBlockedMin.json()) as { error?: string };
      expect(minJson.error).toBe(PLAYGROUND_LIMIT_EXCEEDED_MESSAGE);

      // Consume remaining 8 daily Playground requests (total 10/day)
      for (let i = 3; i <= 10; i += 1) {
        nowMs += 61_000;
        const okRes = await originalFetch(`${srv.baseUrl}/api/search?q=Alan+Turing`);
        expect(okRes.status).toBe(200);
        expect(okRes.headers.get('X-RateLimit-Daily-Remaining')).toBe(String(10 - i));
      }

      // 11th request on same UTC day hits daily limit even after waiting 61s
      nowMs += 61_000;
      const pgBlockedDay = await originalFetch(`${srv.baseUrl}/api/search?q=Alan+Turing`);
      expect(pgBlockedDay.status).toBe(429);

      // Advance past 00:00 UTC -> resets to 10/day
      nowMs = Date.UTC(2026, 10, 30, 0, 0, 5);
      const pgNextDay = await originalFetch(`${srv.baseUrl}/api/search?q=Alan+Turing`);
      expect(pgNextDay.status).toBe(200);
      expect(pgNextDay.headers.get('X-RateLimit-Daily-Remaining')).toBe('9');
    } finally {
      await srv.close();
    }
  });

  it('blocks anonymous, standard user, and personal tokens from reaching owner routes', async () => {
    const dataDir = createTempDataDir();
    const srv = await startEphemeralServer({
      dataDir,
      verifyGoogleIdToken: makeFakeVerifier(),
    });

    try {
      const claimRes = await originalFetch(`${srv.baseUrl}/api/auth/claim`, { method: 'POST' });
      expect(claimRes.status).toBe(404);

      const oldClientTokenRes = await originalFetch(`${srv.baseUrl}/api/auth/client-token`, {
        method: 'POST',
      });
      expect(oldClientTokenRes.status).toBe(404);

      // Owner creates personal token to ensure even owner's personal token stays non-owner
      const ownerCreateRes = await originalFetch(`${srv.baseUrl}/api/tokens`, {
        method: 'POST',
        headers: { Authorization: 'Bearer google-owner-token' },
      });
      expect(ownerCreateRes.status).toBe(200);
      const { token: ownerPersonalToken } = (await ownerCreateRes.json()) as { token: string };

      const ownerPaths: Array<{ method: string; path: string }> = [
        { method: 'POST', path: '/api/cache/clear' },
        { method: 'POST', path: '/api/adapters/probe' },
        { method: 'GET', path: '/api/repo-files' },
        { method: 'GET', path: '/api/health-report?deep=true' },
        { method: 'GET', path: '/api/admin/star-grants' },
      ];

      for (const route of ownerPaths) {
        const anonRes = await originalFetch(`${srv.baseUrl}${route.path}`, {
          method: route.method,
        });
        expect(anonRes.status).toBe(401);

        const userRes = await originalFetch(`${srv.baseUrl}${route.path}`, {
          method: route.method,
          headers: { Authorization: 'Bearer google-user-token' },
        });
        expect(userRes.status).toBe(403);

        const personalTokRes = await originalFetch(`${srv.baseUrl}${route.path}`, {
          method: route.method,
          headers: { Authorization: `Bearer ${ownerPersonalToken}` },
        });
        expect(personalTokRes.status).toBe(403);

        const realOwnerRes = await originalFetch(`${srv.baseUrl}${route.path}`, {
          method: route.method,
          headers: { Authorization: 'Bearer google-owner-token' },
        });
        expect(realOwnerRes.status).toBe(200);
      }
    } finally {
      await srv.close();
    }
  });

  it('gives owner tier & owner smcp_ tokens unlimited searches and allows owner session login to mint smcp_ token', async () => {
    const prevPass = process.env.ACCESS_PASSWORD;
    process.env.ACCESS_PASSWORD = 'test-owner-password-999';
    const dataDir = createTempDataDir();
    const srv = await startEphemeralServer({
      dataDir,
      verifyGoogleIdToken: makeFakeVerifier(),
    });

    try {
      // Login via ACCESS_PASSWORD session
      const loginRes = await originalFetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'test-owner-password-999' }),
      });
      expect(loginRes.status).toBe(200);
      const { token: sessionToken } = (await loginRes.json()) as { token: string };

      // Session token can mint an owner-rate smcp_ Bearer token
      const mintRes = await originalFetch(`${srv.baseUrl}/api/tokens`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      expect(mintRes.status).toBe(200);
      const { token: ownerSmcp } = (await mintRes.json()) as { token: string };
      expect(ownerSmcp.startsWith('smcp_')).toBe(true);

      // Owner smcp_ token enjoys unlimited search/MCP usage (15+ rapid calls, well past starred 10/min cap)
      for (let i = 0; i < 15; i += 1) {
        const res = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
          headers: { Authorization: `Bearer ${ownerSmcp}` },
        });
        expect(res.status).toBe(200);
        expect(res.headers.get('X-RateLimit-Policy')).toBe('unlimited');
      }

      const ownerRouteDenied = await originalFetch(`${srv.baseUrl}/api/admin/star-grants`, {
        headers: { Authorization: `Bearer ${ownerSmcp}` },
      });
      expect(ownerRouteDenied.status).toBe(403);
    } finally {
      await srv.close();
      if (prevPass === undefined) delete process.env.ACCESS_PASSWORD;
      else process.env.ACCESS_PASSWORD = prevPass;
    }
  });
});

describe('R2. Standard Authenticated Cap (2/min rolling & 30/day UTC)', () => {
  it('shares 2/min across /search, /api/search, and MCP tools/call per uid without counting initialize or tools/list', async () => {
    const dataDir = createTempDataDir();
    let nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);
    const srv = await startEphemeralServer({
      dataDir,
      now: () => nowMs,
      verifyGoogleIdToken: makeFakeVerifier(),
    });

    try {
      // Mint user's smcp_ Bearer token
      const tokRes = await originalFetch(`${srv.baseUrl}/api/tokens`, {
        method: 'POST',
        headers: { Authorization: 'Bearer google-user-token' },
      });
      const { token: userSmcp } = (await tokRes.json()) as { token: string };

      // Authenticated MCP initialize & tools/list must never decrement search quota
      const initRes = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userSmcp}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'test', version: '1.0.0' },
          },
        }),
      });
      expect(initRes.status).toBe(200);

      const listRes = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userSmcp}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        }),
      });
      expect(listRes.status).toBe(200);

      const statusBefore = (await (
        await originalFetch(`${srv.baseUrl}/api/auth/status`, {
          headers: { Authorization: 'Bearer google-user-token' },
        })
      ).json()) as { standardQuota: { minuteRemaining: number; dailyRemaining: number } };
      expect(statusBefore.standardQuota.minuteRemaining).toBe(2);
      expect(statusBefore.standardQuota.dailyRemaining).toBe(30);

      // 1st search via Google token on /search
      const s1 = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: 'Bearer google-user-token' },
      });
      expect(s1.status).toBe(200);
      expect(s1.headers.get('X-RateLimit-Remaining')).toBe('1');
      expect(s1.headers.get('X-RateLimit-Daily-Remaining')).toBe('29');

      // 2nd search via same uid's smcp_ Bearer token on /api/search -> shares uid quota!
      nowMs += 10_000;
      const s2 = await originalFetch(`${srv.baseUrl}/api/search?q=Alan+Turing`, {
        headers: { Authorization: `Bearer ${userSmcp}` },
      });
      expect(s2.status).toBe(200);
      expect(s2.headers.get('X-RateLimit-Remaining')).toBe('0');
      expect(s2.headers.get('X-RateLimit-Daily-Remaining')).toBe('28');

      // 3rd request within 60s via MCP tools/call hits 429
      nowMs += 10_000;
      const s3 = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userSmcp}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'search_knowledge', arguments: { q: 'Alan Turing' } },
        }),
      });
      expect(s3.status).toBe(429);
      const retryAfter = Number(s3.headers.get('Retry-After'));
      expect(retryAfter).toBe(40);
      const s3Json = (await s3.json()) as { error?: { message?: string } };
      expect(s3Json.error?.message).toBe(STANDARD_LIMIT_EXCEEDED_MESSAGE);

      // MCP tools/list still works even while 429 on searches
      const listWhileBlocked = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userSmcp}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/list',
          params: {},
        }),
      });
      expect(listWhileBlocked.status).toBe(200);

      // Advance fake clock past first request's 60s window (+41s -> t = 61s)
      nowMs += 41_000;
      const s4 = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userSmcp}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: { name: 'search_knowledge', arguments: { q: 'Alan Turing' } },
        }),
      });
      expect(s4.status).toBe(200);
      expect(s4.headers.get('X-RateLimit-Daily-Remaining')).toBe('27');
    } finally {
      await srv.close();
    }
  });

  it('enforces 30/day cap across a day and resets cleanly at 00:00 UTC', async () => {
    const dataDir = createTempDataDir();
    let nowMs = Date.UTC(2026, 10, 29, 23, 0, 0);
    const srv = await startEphemeralServer({
      dataDir,
      now: () => nowMs,
      verifyGoogleIdToken: makeFakeVerifier(),
    });

    try {
      for (let i = 1; i <= 30; i += 1) {
        const res = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
          headers: { Authorization: 'Bearer google-user-two' },
        });
        expect(res.status).toBe(200);
        expect(res.headers.get('X-RateLimit-Daily-Remaining')).toBe(String(30 - i));
        nowMs += 61_000;
      }

      const blocked = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: 'Bearer google-user-two' },
      });
      expect(blocked.status).toBe(429);
      const blockedJson = (await blocked.json()) as { error?: string };
      expect(blockedJson.error).toBe(STANDARD_LIMIT_EXCEEDED_MESSAGE);
      expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(100);

      // Advance fake clock to 00:00:05 UTC next day
      nowMs = Date.UTC(2026, 10, 30, 0, 0, 5);
      const nextDay = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: 'Bearer google-user-two' },
      });
      expect(nextDay.status).toBe(200);
      expect(nextDay.headers.get('X-RateLimit-Daily-Remaining')).toBe('29');
    } finally {
      await srv.close();
    }
  });
});

describe('R3. Personal Tokens & GitHub Star Bonus Lifecycle (10/min & 150/day)', () => {
  it('persists hashed tokens and star bonus across restart, enforces 10/min & 150/day shared REST/MCP cap, rejects revoked tokens with 403, and supports owner star audit', async () => {
    const dataDir = createTempDataDir();
    let nowMs = Date.UTC(2026, 10, 29, 15, 0, 0);

    let srv = await startEphemeralServer({
      dataDir,
      now: () => nowMs,
      verifyGoogleIdToken: makeFakeVerifier(),
    });

    let token1 = '';
    let token2 = '';

    try {
      // Unauthenticated -> 401
      expect((await originalFetch(`${srv.baseUrl}/api/tokens`)).status).toBe(401);

      // Non-starred user creates personal token
      const createRes = await originalFetch(`${srv.baseUrl}/api/tokens`, {
        method: 'POST',
        headers: { Authorization: 'Bearer google-user-token' },
      });
      expect(createRes.status).toBe(200);
      const created = (await createRes.json()) as {
        token: string;
        meta: { prefix: string; createdAt: string; lastUsedAt: string | null };
      };
      token1 = created.token;
      expect(token1.startsWith('smcp_')).toBe(true);
      expect(token1.length).toBeGreaterThan(40);

      // Raw token must NEVER be stored in DATA_DIR/tokens.json
      const storedText = fs.readFileSync(path.join(dataDir, 'tokens.json'), 'utf8');
      expect(storedText).not.toContain(token1);
      const expectedHash = crypto.createHash('sha256').update(token1, 'utf8').digest('hex');
      expect(storedText).toContain(expectedHash);

      // Personal token cannot create or inspect tokens
      const chainRes = await originalFetch(`${srv.baseUrl}/api/tokens`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token1}` },
      });
      expect(chainRes.status).toBe(403);

      // Without star: 2/min & 30/day limit
      const unstarredRes = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: `Bearer ${token1}` },
      });
      expect(unstarredRes.status).toBe(200);
      expect(unstarredRes.headers.get('X-RateLimit-Limit')).toBe('2');

      // Non-starred GitHub user rejected cleanly
      const failStarRes = await originalFetch(`${srv.baseUrl}/api/auth/verify-star`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer google-user-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ githubUsername: 'nostaruser' }),
      });
      expect(failStarRes.status).toBe(400);

      // Stargazer GitHub user unlocks 10/min & 150/day shared across REST & MCP
      const starRes = await originalFetch(`${srv.baseUrl}/api/auth/verify-star`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer google-user-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ githubUsername: 'stargazer42' }),
      });
      expect(starRes.status).toBe(200);
      const starPayload = (await starRes.json()) as {
        boostedLimitPerMin: number;
        boostedLimitPerDay: number;
      };
      expect(starPayload.boostedLimitPerMin).toBe(10);
      expect(starPayload.boostedLimitPerDay).toBe(150);

      // Replace token -> old token1 immediately rejected with 403
      const replaceRes = await originalFetch(`${srv.baseUrl}/api/tokens`, {
        method: 'POST',
        headers: { Authorization: 'Bearer google-user-token' },
      });
      expect(replaceRes.status).toBe(200);
      token2 = ((await replaceRes.json()) as { token: string }).token;
      expect(token2).not.toBe(token1);

      const oldTokenAttempt = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: `Bearer ${token1}` },
      });
      expect(oldTokenAttempt.status).toBe(403);
    } finally {
      await srv.close();
    }

    // Simulated server restart pointing to the SAME DATA_DIR: token2 + star grant persist!
    srv = await startEphemeralServer({
      dataDir,
      now: () => nowMs,
      verifyGoogleIdToken: makeFakeVerifier(),
    });
    try {
      // 9 REST searches + 1 MCP tools/call = 10 requests in 1 minute (all 200)
      for (let i = 1; i <= 9; i += 1) {
        const res = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
          headers: { Authorization: `Bearer ${token2}` },
        });
        expect(res.status).toBe(200);
        expect(res.headers.get('X-Access-Tier')).toBe('user-starred');
        expect(res.headers.get('X-RateLimit-Limit')).toBe('10');
        expect(res.headers.get('X-RateLimit-Daily-Limit')).toBe('150');
        expect(res.headers.get('X-RateLimit-Remaining')).toBe(String(10 - i));
      }

      const tenthMcp = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token2}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/call',
          params: { name: 'search_knowledge', arguments: { q: 'Alan Turing' } },
        }),
      });
      expect(tenthMcp.status).toBe(200);
      expect(tenthMcp.headers.get('X-RateLimit-Remaining')).toBe('0');
      expect(tenthMcp.headers.get('X-RateLimit-Daily-Remaining')).toBe('140');

      // 11th request in same minute hits 429
      const eleventhBlocked = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: `Bearer ${token2}` },
      });
      expect(eleventhBlocked.status).toBe(429);
      const eleventhJson = (await eleventhBlocked.json()) as { error?: string };
      expect(eleventhJson.error).toBe(STARRED_LIMIT_EXCEEDED_MESSAGE);

      // Drain remaining 140 daily requests cleanly in batches of 10 per 61s -> total 150
      for (let batch = 0; batch < 14; batch += 1) {
        nowMs += 61_000;
        for (let k = 0; k < 10; k += 1) {
          const okRes = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
            headers: { Authorization: `Bearer ${token2}` },
          });
          expect(okRes.status).toBe(200);
        }
      }

      // 151st request on same UTC day blocked even after advancing 61s
      nowMs += 61_000;
      const dailyBlocked = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: `Bearer ${token2}` },
      });
      expect(dailyBlocked.status).toBe(429);
      const dailyJson = (await dailyBlocked.json()) as { error?: string };
      expect(dailyJson.error).toBe(STARRED_LIMIT_EXCEEDED_MESSAGE);

      // Advance past 00:00 UTC -> resets back to 150/day
      nowMs = Date.UTC(2026, 10, 30, 0, 0, 5);
      const nextDayRes = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: `Bearer ${token2}` },
      });
      expect(nextDayRes.status).toBe(200);
      expect(nextDayRes.headers.get('X-RateLimit-Daily-Remaining')).toBe('149');

      // Owner inspects star grants & live checks GitHub user
      const grantsRes = await originalFetch(`${srv.baseUrl}/api/admin/star-grants`, {
        headers: { Authorization: 'Bearer google-owner-token' },
      });
      expect(grantsRes.status).toBe(200);
      const grantsJson = (await grantsRes.json()) as {
        grants: Array<{ uid: string; githubUsername: string }>;
      };
      expect(grantsJson.grants.some((g) => g.githubUsername === 'stargazer42')).toBe(true);

      const checkStarRes = await originalFetch(`${srv.baseUrl}/api/admin/star-grants/check`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer google-owner-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ githubUsername: 'stargazer42' }),
      });
      expect(checkStarRes.status).toBe(200);

      // Owner revokes star grant -> token2 drops back to 2/min · 30/day standard
      const revokeGrantRes = await originalFetch(
        `${srv.baseUrl}/api/admin/star-grants/uid-user-123`,
        {
          method: 'DELETE',
          headers: { Authorization: 'Bearer google-owner-token' },
        }
      );
      expect(revokeGrantRes.status).toBe(200);

      const demotedSearch = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: `Bearer ${token2}` },
      });
      expect(demotedSearch.status).toBe(200);
      expect(demotedSearch.headers.get('X-Access-Tier')).toBe('user');
      expect(demotedSearch.headers.get('X-RateLimit-Limit')).toBe('2');

      // Revoke token2 via DELETE /api/tokens -> 403
      const delRes = await originalFetch(`${srv.baseUrl}/api/tokens`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer google-user-token' },
      });
      expect(delRes.status).toBe(200);

      const afterRevoke = await originalFetch(`${srv.baseUrl}/search?q=Alan+Turing`, {
        headers: { Authorization: `Bearer ${token2}` },
      });
      expect(afterRevoke.status).toBe(403);
    } finally {
      await srv.close();
    }
  });
});

describe('R4 & HITL Safeguards', () => {
  it('serves only deploy files on /api/deploy-files, blocks secret leaks, and supports MCP dryRun HITL preview', async () => {
    const dataDir = createTempDataDir();
    const srv = await startEphemeralServer({
      dataDir,
      verifyGoogleIdToken: makeFakeVerifier(),
    });

    try {
      const deployRes = await originalFetch(`${srv.baseUrl}/api/deploy-files`);
      expect(deployRes.status).toBe(200);
      const { files } = (await deployRes.json()) as { files: Array<{ path: string }> };
      expect(files.length).toBeGreaterThan(0);
      for (const f of files) {
        expect(f.path.startsWith('deploy/self-host/') || f.path === '.env.example').toBe(true);
      }

      // Secret leak block before any upstream fetch
      outboundFetchCalls = 0;
      const secretRes = await originalFetch(
        `${srv.baseUrl}/search?q=${encodeURIComponent('ghp_1234567890abcdef1234567890abcdef')}`,
        { headers: { Authorization: 'Bearer google-user-token' } }
      );
      expect(secretRes.status).toBe(400);
      expect(outboundFetchCalls).toBe(0);

      // MCP tools/list exposes readOnlyHint + openWorldHint (requires Bearer auth)
      const toolsRes = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer google-user-token',
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/list',
          params: {},
        }),
      });
      expect(toolsRes.status).toBe(200);
      const toolsJson = (await toolsRes.json()) as {
        result: {
          tools: Array<{
            name: string;
            annotations?: { readOnlyHint?: boolean; openWorldHint?: boolean };
          }>;
        };
      };
      expect(toolsJson.result.tools.length).toBe(4);
      for (const t of toolsJson.result.tools) {
        expect(t.annotations?.readOnlyHint).toBe(true);
        expect(t.annotations?.openWorldHint).toBe(true);
      }

      // MCP search_knowledge with dryRun: true does zero outbound fetch calls
      outboundFetchCalls = 0;
      const dryRunRes = await originalFetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer google-user-token',
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'search_knowledge',
            arguments: { q: 'Alan Turing', dryRun: true },
          },
        }),
      });
      expect(dryRunRes.status).toBe(200);
      expect(outboundFetchCalls).toBe(0);
      const dryJson = (await dryRunRes.json()) as {
        result: { content: Array<{ text: string }> };
      };
      expect(dryJson.result.content[0]?.text).toContain('preview_only');
    } finally {
      await srv.close();
    }
  });
});
