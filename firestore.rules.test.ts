/**
 * Security Rule Verification Harness for Search MCP (Phase 0 TDD)
 * Documents and verifies the "Dirty Dozen" adversarial payloads against firestore.rules
 * when run against @firebase/rules-unit-testing + Firestore Emulator.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: 'userProfiles' | 'usageLogs';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  path: string;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated profile create',
    collection: 'userProfiles',
    operation: 'create',
    auth: null,
    path: 'userProfiles/userA',
    payload: {
      uid: 'userA',
      email: 'a@example.com',
      displayName: 'User A',
      searchCount: 0,
      dailyCount: 0,
      lastDay: '2026-11-28',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified admin email spoof attack',
    collection: 'userProfiles',
    operation: 'get',
    auth: { uid: 'spoof1', email: 'murilobell@gmail.com', email_verified: false },
    path: 'userProfiles/userA',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user PII read attempt',
    collection: 'userProfiles',
    operation: 'get',
    auth: { uid: 'userB', email: 'b@example.com', email_verified: true },
    path: 'userProfiles/userA',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Privilege escalation shadow field injection (tier: owner)',
    collection: 'userProfiles',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'userProfiles/userA',
    payload: {
      uid: 'userA',
      email: 'a@example.com',
      displayName: 'User A',
      tier: 'owner',
      searchCount: 0,
      dailyCount: 0,
      lastDay: '2026-11-28',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'UID spoofing inside profile payload',
    collection: 'userProfiles',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'userProfiles/userA',
    payload: {
      uid: 'victimUid',
      email: 'a@example.com',
      displayName: 'User A',
      searchCount: 0,
      dailyCount: 0,
      lastDay: '2026-11-28',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Client-forged createdAt timestamp instead of request.time',
    collection: 'userProfiles',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'userProfiles/userA',
    payload: {
      uid: 'userA',
      email: 'a@example.com',
      displayName: 'User A',
      searchCount: 0,
      dailyCount: 0,
      lastDay: '2026-11-28',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Immutable email mutation on profile update',
    collection: 'userProfiles',
    operation: 'update',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'userProfiles/userA',
    payload: {
      email: 'murilobell@gmail.com',
      searchCount: 2,
      dailyCount: 2,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Counter rollback / negative usage tampering',
    collection: 'userProfiles',
    operation: 'update',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'userProfiles/userA',
    payload: {
      searchCount: -1,
      dailyCount: -1,
      lastDay: '2026-11-28',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Document ID path poisoning on usageLogs',
    collection: 'usageLogs',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'usageLogs/invalid$id!with*junk',
    payload: {
      uid: 'userA',
      queryPreview: 'Alan Turing',
      routeType: 'wiki',
      resultCount: 3,
      latencyMs: 120,
      cacheHit: false,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Oversized queryPreview string resource exhaustion',
    collection: 'usageLogs',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'usageLogs/log_oversized_1',
    payload: {
      uid: 'userA',
      queryPreview: 'x'.repeat(250),
      routeType: 'auto',
      resultCount: 1,
      latencyMs: 90,
      cacheHit: false,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid routeType enum injection',
    collection: 'usageLogs',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'usageLogs/log_bad_route_1',
    payload: {
      uid: 'userA',
      queryPreview: 'Alan Turing',
      routeType: 'internal_admin',
      resultCount: 1,
      latencyMs: 90,
      cacheHit: false,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unfiltered list scraping of other users usageLogs',
    collection: 'usageLogs',
    operation: 'list',
    auth: { uid: 'userB', email: 'b@example.com', email_verified: true },
    path: 'usageLogs',
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
