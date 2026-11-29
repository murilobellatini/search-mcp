import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth as FirebaseAdminAuth } from 'firebase-admin/auth';
import {
  createPersonalTokenStore,
  type PersonalTokenStore,
} from './tokenStore.ts';

export type AccessTier = 'anonymous' | 'user' | 'owner';

export interface CallerIdentity {
  tier: AccessTier;
  authenticated: boolean;
  uid?: string;
  email?: string;
  authMethod?: 'google' | 'session' | 'mcp-token' | 'personal-token';
  isOwnerRateToken?: boolean;
  starVerified?: boolean;
  githubUsername?: string;
}

export interface GuestQuotaSnapshot {
  minuteLimit: number;
  minuteRemaining: number;
  minuteResetAt: string;
  dailyLimit: number;
  dailyRemaining: number;
  dailyResetAt: string;
}

export interface VerifiedGoogleClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthContextOptions {
  now?: () => number;
  dataDir?: string;
  tokenStore?: PersonalTokenStore;
  verifyGoogleIdToken?: (token: string) => Promise<VerifiedGoogleClaims | null>;
}

interface RequestWithIdentity extends Request {
  __callerIdentity?: CallerIdentity;
}

interface RateBucket {
  timestamps: number[];
}

interface GuestRateState {
  minuteTimestamps: number[];
  dayKey: string;
  dayCount: number;
}

export const STANDARD_MINUTE_LIMIT = 2;
export const STANDARD_DAILY_LIMIT = 30;
export const STANDARD_LIMIT_EXCEEDED_MESSAGE =
  'You reached the standard limit (2/min, 30/day). Star murilobellatini/search-mcp on GitHub to unlock 60/min extra usage.';

// Backwards-compatible aliases
export const GUEST_MINUTE_LIMIT = STANDARD_MINUTE_LIMIT;
export const GUEST_DAILY_LIMIT = STANDARD_DAILY_LIMIT;
export const GUEST_LIMIT_EXCEEDED_MESSAGE = STANDARD_LIMIT_EXCEEDED_MESSAGE;

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const STAR_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_REVOKED_TOKENS = 2000;
const MAX_RATE_BUCKETS = 5000;

export function getOwnerEmail(): string {
  return (process.env.OWNER_EMAIL?.trim() || 'murilobell@gmail.com').toLowerCase();
}

export function emitStructuredLog(
  event: string,
  details: Record<string, string | number | boolean | undefined>
): void {
  const payload = {
    ts: new Date().toISOString(),
    service: 'search-mcp',
    event,
    ...details,
  };
  console.log(JSON.stringify(payload));
}

function initFirebaseTokenVerifier(): FirebaseAdminAuth | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      return null;
    }
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      projectId?: string;
    };
    const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
    if (!projectId || projectId === 'remixed-project-id') {
      return null;
    }
    const app = getApps().length ? getApp() : initializeApp({ projectId });
    return getAuth(app);
  } catch (err) {
    console.warn('Firebase Admin token verifier disabled:', err instanceof Error ? err.message : err);
    return null;
  }
}

let cachedFirebaseAdminAuth: FirebaseAdminAuth | null | undefined;

function getFirebaseAdminAuth(): FirebaseAdminAuth | null {
  if (cachedFirebaseAdminAuth === undefined) {
    cachedFirebaseAdminAuth = initFirebaseTokenVerifier();
  }
  return cachedFirebaseAdminAuth;
}

export function isFirebaseAuthEnabled(): boolean {
  return getFirebaseAdminAuth() !== null;
}

// Always rely on Express req.ip (governed by configurable `trust proxy`), never raw x-forwarded-for
function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function getEnvAccessPassword(): string | null {
  const val = process.env.ACCESS_PASSWORD?.trim();
  return val ? val : null;
}

export function isAccessProtectionEnabled(): boolean {
  return Boolean(getEnvAccessPassword());
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const val = authHeader.slice('Bearer '.length).trim();
  return val || null;
}

function timingSafeCompareStrings(input: string, secret: string): boolean {
  const hashA = crypto.createHash('sha256').update(input, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(secret, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyAccessPassword(password: string): boolean {
  const envPass = getEnvAccessPassword();
  if (!envPass) return false;
  return timingSafeCompareStrings(password, envPass);
}

function getUtcDayKey(tsMs: number): string {
  return new Date(tsMs).toISOString().slice(0, 10);
}

function getNextUtcMidnightMs(tsMs: number): number {
  const d = new Date(tsMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

export function isMcpQuotaConsumingRequest(req: Request): boolean {
  const body = req.body as unknown;
  if (!body || typeof body !== 'object') return false;
  if (Array.isArray(body)) {
    return body.some(
      (entry) =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        (entry as { method?: unknown }).method === 'tools/call'
    );
  }
  return (body as { method?: unknown }).method === 'tools/call';
}

export function createAuthContext(options?: AuthContextOptions) {
  const now = options?.now ?? (() => Date.now());

  // Ephemeral in-memory HMAC signing secret fallback (never written to disk)
  const signingKey = process.env.SESSION_SECRET?.trim()
    ? Buffer.from(process.env.SESSION_SECRET.trim(), 'utf8')
    : crypto.randomBytes(32);

  const tokenStore =
    options?.tokenStore ??
    createPersonalTokenStore({
      dataDir: options?.dataDir,
      now,
    });

  const verifyGoogleIdToken =
    options?.verifyGoogleIdToken ??
    (async (idToken: string): Promise<VerifiedGoogleClaims | null> => {
      const adminAuth = getFirebaseAdminAuth();
      if (!adminAuth || idToken.split('.').length !== 3) return null;
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        if (decoded.email_verified === true && typeof decoded.email === 'string') {
          return {
            uid: decoded.uid,
            email: decoded.email,
            emailVerified: true,
          };
        }
        return null;
      } catch {
        return null;
      }
    });

  const revokedTokenIds = new Set<string>();
  const rateBuckets = new Map<string, RateBucket>();
  const guestBuckets = new Map<string, GuestRateState>();
  let totalBlockedRequests = 0;

  function signSessionPayload(payload: { sub: string; jti: string; exp: number }): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', signingKey).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  function verifySessionToken(token: string): boolean {
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return false;

    const expectedSig = crypto
      .createHmac('sha256', signingKey)
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return false;
    }

    try {
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
        exp?: number;
        jti?: string;
      };
      if (typeof payload.exp !== 'number' || now() > payload.exp) {
        return false;
      }
      if (typeof payload.jti !== 'string' || revokedTokenIds.has(payload.jti)) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function revokeSessionToken(token: string): void {
    const parts = token.split('.');
    if (parts.length !== 2) return;
    try {
      const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        jti?: string;
      };
      if (typeof payload.jti === 'string') {
        if (revokedTokenIds.size >= MAX_REVOKED_TOKENS) {
          revokedTokenIds.clear();
        }
        revokedTokenIds.add(payload.jti);
      }
    } catch {
      // Ignore malformed token
    }
  }

  function issueSessionToken(): { token: string; expiresAt: string } {
    const exp = now() + SESSION_TTL_MS;
    const token = signSessionPayload({
      sub: 'owner',
      jti: crypto.randomUUID(),
      exp,
    });
    return { token, expiresAt: new Date(exp).toISOString() };
  }

  function issueStarBonusToken(uid: string, githubUsername: string): string {
    const payload = {
      typ: 'star',
      uid,
      gh: githubUsername,
      exp: now() + STAR_TOKEN_TTL_MS,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', signingKey).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  function verifyStarBonusToken(
    token: string,
    expectedUid: string
  ): { githubUsername: string } | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return null;

    const expectedSig = crypto
      .createHmac('sha256', signingKey)
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
        typ?: string;
        uid?: string;
        gh?: string;
        exp?: number;
      };
      if (
        payload.typ !== 'star' ||
        payload.uid !== expectedUid ||
        typeof payload.gh !== 'string' ||
        typeof payload.exp !== 'number' ||
        now() > payload.exp
      ) {
        return null;
      }
      return { githubUsername: payload.gh };
    } catch {
      return null;
    }
  }

  function getOrPruneQuotaBucket(key: string, tsMs: number): GuestRateState {
    let state = guestBuckets.get(key);
    const today = getUtcDayKey(tsMs);
    if (!state) {
      if (guestBuckets.size >= MAX_RATE_BUCKETS) {
        guestBuckets.clear();
      }
      state = { minuteTimestamps: [], dayKey: today, dayCount: 0 };
      guestBuckets.set(key, state);
    }
    if (state.dayKey !== today) {
      state.dayKey = today;
      state.dayCount = 0;
    }
    const cutoff = tsMs - 60_000;
    state.minuteTimestamps = state.minuteTimestamps.filter((ts) => ts > cutoff);
    return state;
  }

  function getStandardQuotaSnapshot(subjectKey: string): GuestQuotaSnapshot {
    const tsMs = now();
    const state = getOrPruneQuotaBucket(subjectKey, tsMs);
    const minuteRemaining = Math.max(0, STANDARD_MINUTE_LIMIT - state.minuteTimestamps.length);
    const dailyRemaining = Math.max(0, STANDARD_DAILY_LIMIT - state.dayCount);
    const minuteResetMs =
      state.minuteTimestamps.length > 0 ? state.minuteTimestamps[0] + 60_000 : tsMs + 60_000;
    const dailyResetMs = getNextUtcMidnightMs(tsMs);

    return {
      minuteLimit: STANDARD_MINUTE_LIMIT,
      minuteRemaining,
      minuteResetAt: new Date(minuteResetMs).toISOString(),
      dailyLimit: STANDARD_DAILY_LIMIT,
      dailyRemaining,
      dailyResetAt: new Date(dailyResetMs).toISOString(),
    };
  }

  function getAuthStatusSnapshot() {
    const envConfigured = Boolean(getEnvAccessPassword());
    return {
      protected: envConfigured,
      envConfigured,
      claimed: false,
      mcpTokenConfigured: Boolean(process.env.MCP_AUTH_TOKEN?.trim()),
      blockedRequests: totalBlockedRequests,
      firebaseAuthEnabled: isFirebaseAuthEnabled() || Boolean(options?.verifyGoogleIdToken),
      bearerRequired: true,
      limits: {
        anonymousPerMin: 0,
        anonymousPerDay: 0,
        userPerMin: STANDARD_MINUTE_LIMIT,
        userPerDay: STANDARD_DAILY_LIMIT,
        userMcpPerMin: STANDARD_MINUTE_LIMIT,
        userStarredPerMin: 60,
        userStarredMcpPerMin: 75,
        ownerPerMin: null,
        ownerUnlimited: true,
      },
    };
  }

  async function resolveCallerIdentity(req: Request): Promise<CallerIdentity> {
    const cached = (req as RequestWithIdentity).__callerIdentity;
    if (cached) return cached;

    const token = extractBearerToken(req);
    if (!token) {
      const anon: CallerIdentity = { tier: 'anonymous', authenticated: false };
      (req as RequestWithIdentity).__callerIdentity = anon;
      return anon;
    }

    const ownerEmail = getOwnerEmail();

    if (verifySessionToken(token)) {
      const ownerSession: CallerIdentity = {
        tier: 'owner',
        authenticated: true,
        uid: 'owner-session',
        email: ownerEmail,
        authMethod: 'session',
      };
      (req as RequestWithIdentity).__callerIdentity = ownerSession;
      return ownerSession;
    }

    const mcpToken = process.env.MCP_AUTH_TOKEN?.trim();
    if (mcpToken && timingSafeCompareStrings(token, mcpToken)) {
      const mcpOwner: CallerIdentity = {
        tier: 'owner',
        authenticated: true,
        authMethod: 'mcp-token',
      };
      (req as RequestWithIdentity).__callerIdentity = mcpOwner;
      return mcpOwner;
    }

    // R0 & R3: Personal smcp_ tokens stay strictly at 'user' tier (never grant owner access on owner routes),
    // while inheriting owner unlimited rate or verified GitHub Star bonus (60/min REST, 75/min MCP).
    if (token.startsWith('smcp_')) {
      const verified = tokenStore.verifyAndTouch(token);
      if (verified) {
        const personalUser: CallerIdentity = {
          tier: 'user',
          authenticated: true,
          uid: verified.uid,
          authMethod: 'personal-token',
          isOwnerRateToken: verified.isOwnerRate,
          ...(verified.starVerified
            ? {
                starVerified: true,
                githubUsername: verified.githubUsername ?? undefined,
              }
            : {}),
        };
        (req as RequestWithIdentity).__callerIdentity = personalUser;
        return personalUser;
      }
      const invalidAnon: CallerIdentity = { tier: 'anonymous', authenticated: false };
      (req as RequestWithIdentity).__callerIdentity = invalidAnon;
      return invalidAnon;
    }

    const claims = await verifyGoogleIdToken(token);
    if (claims && claims.emailVerified && claims.email) {
      const normalizedEmail = claims.email.toLowerCase();
      const persistedStar = normalizedEmail !== ownerEmail ? tokenStore.getStarBonus(claims.uid) : null;
      const starHeaderRaw = req.headers['x-star-bonus'];
      const starHeader = Array.isArray(starHeaderRaw) ? starHeaderRaw[0] : starHeaderRaw;
      const headerStar =
        normalizedEmail !== ownerEmail && typeof starHeader === 'string' && starHeader.trim()
          ? verifyStarBonusToken(starHeader.trim(), claims.uid)
          : null;
      const starInfo = persistedStar ?? headerStar;

      const identity: CallerIdentity = {
        tier: normalizedEmail === ownerEmail ? 'owner' : 'user',
        authenticated: true,
        uid: claims.uid,
        email: claims.email,
        authMethod: 'google',
        ...(starInfo
          ? { starVerified: true, githubUsername: starInfo.githubUsername }
          : {}),
      };
      (req as RequestWithIdentity).__callerIdentity = identity;
      return identity;
    }

    const anon: CallerIdentity = { tier: 'anonymous', authenticated: false };
    (req as RequestWithIdentity).__callerIdentity = anon;
    return anon;
  }

  async function requireAuthenticated(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const token = extractBearerToken(req);
    const identity = await resolveCallerIdentity(req);
    if (identity.authenticated) {
      next();
      return;
    }
    if (!token) {
      res.status(401).json({
        error:
          'Bearer token or Google Sign-In required. Sign in on Connect your AI to generate a free smcp_ Bearer token.',
      });
      return;
    }
    res.status(403).json({
      error: 'Invalid or expired Bearer token. Re-authenticate or generate a new smcp_ token.',
    });
  }

  async function requireSessionIfProtected(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!isAccessProtectionEnabled()) {
      next();
      return;
    }
    const identity = await resolveCallerIdentity(req);
    if (identity.authenticated) {
      next();
      return;
    }
    res.status(401).json({
      error: 'Sign in with Google or include a valid Authorization: Bearer token.',
    });
  }

  async function requireDirectSignIn(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const identity = await resolveCallerIdentity(req);
    if (!identity.authenticated) {
      res.status(401).json({
        error: 'Sign in with Google or owner passcode first to manage your personal Bearer token.',
      });
      return;
    }
    if ((identity.authMethod !== 'google' && identity.authMethod !== 'session') || !identity.uid) {
      res.status(403).json({
        error: 'A personal or machine Bearer token cannot create or manage tokens. Sign in directly first.',
      });
      return;
    }
    next();
  }

  const requireGoogleSignIn = requireDirectSignIn;

  async function requireOwnerAccess(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const identity = await resolveCallerIdentity(req);
    if (identity.tier === 'owner') {
      next();
      return;
    }
    emitStructuredLog('auth.owner_denied', {
      path: req.path,
      tier: identity.tier,
      authenticated: identity.authenticated,
    });
    if (!identity.authenticated) {
      res.status(401).json({
        error: 'Owner sign-in required. Sign in with the project owner Google account or env ACCESS_PASSWORD.',
      });
      return;
    }
    res.status(403).json({
      error: 'Owner account required. Standard accounts and personal tokens cannot access owner routes.',
    });
  }

  async function verifyMcpAccess(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const token = extractBearerToken(req);
    if (!token) {
      emitStructuredLog('mcp.auth_missing', { path: req.path });
      res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Unauthorized: Bearer token required' },
        id: null,
      });
      return;
    }

    const identity = await resolveCallerIdentity(req);
    if (identity.authenticated) {
      next();
      return;
    }

    emitStructuredLog('mcp.auth_forbidden', { path: req.path });
    res.status(403).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Forbidden: Invalid bearer token' },
      id: null,
    });
  }

  function applyStandardQuotaHeaders(
    res: Response,
    tsMs: number,
    state: GuestRateState,
    blockedReason?: 'minute' | 'daily'
  ): void {
    const minRem = Math.max(0, STANDARD_MINUTE_LIMIT - state.minuteTimestamps.length);
    const dayRem = Math.max(0, STANDARD_DAILY_LIMIT - state.dayCount);
    const oldest = state.minuteTimestamps[0] ?? tsMs;
    const minResetMs = state.minuteTimestamps.length > 0 ? oldest + 60_000 : tsMs + 60_000;
    const dayResetMs = getNextUtcMidnightMs(tsMs);

    res.setHeader('X-Access-Tier', 'user');
    res.setHeader('X-RateLimit-Limit', String(STANDARD_MINUTE_LIMIT));
    res.setHeader('X-RateLimit-Remaining', String(minRem));
    res.setHeader(
      'X-RateLimit-Reset',
      String(Math.ceil((blockedReason === 'daily' ? dayResetMs : minResetMs) / 1000))
    );
    res.setHeader('X-RateLimit-Minute-Limit', String(STANDARD_MINUTE_LIMIT));
    res.setHeader('X-RateLimit-Minute-Remaining', String(minRem));
    res.setHeader('X-RateLimit-Minute-Reset', new Date(minResetMs).toISOString());
    res.setHeader('X-RateLimit-Daily-Limit', String(STANDARD_DAILY_LIMIT));
    res.setHeader('X-RateLimit-Daily-Remaining', String(dayRem));
    res.setHeader('X-RateLimit-Daily-Reset', new Date(dayResetMs).toISOString());
  }

  function enforceStandardSearchLimit(
    subjectKey: string,
    req: Request,
    res: Response,
    isMcp: boolean
  ): boolean {
    const tsMs = now();
    const state = getOrPruneQuotaBucket(subjectKey, tsMs);

    const overDaily = state.dayCount >= STANDARD_DAILY_LIMIT;
    const overMinute = state.minuteTimestamps.length >= STANDARD_MINUTE_LIMIT;

    if (overDaily || overMinute) {
      totalBlockedRequests += 1;
      const reason = overDaily ? 'daily' : 'minute';
      const resetTargetMs = overDaily
        ? getNextUtcMidnightMs(tsMs)
        : (state.minuteTimestamps[0] ?? tsMs) + 60_000;
      const retryAfterSec = Math.max(1, Math.ceil((resetTargetMs - tsMs) / 1000));

      res.setHeader('Retry-After', String(retryAfterSec));
      applyStandardQuotaHeaders(res, tsMs, state, reason);

      emitStructuredLog('rate_limit.exceeded', {
        limiter: 'standard_shared',
        tier: 'user',
        reason,
        retryAfterSec,
      });

      if (isMcp) {
        const rpcId =
          req.body && !Array.isArray(req.body) && typeof req.body === 'object'
            ? ((req.body as { id?: unknown }).id ?? null)
            : null;
        res.status(429).json({
          jsonrpc: '2.0',
          error: {
            code: -32029,
            message: STANDARD_LIMIT_EXCEEDED_MESSAGE,
          },
          id: rpcId,
        });
      } else {
        res.status(429).json({
          error: STANDARD_LIMIT_EXCEEDED_MESSAGE,
          retryAfterSeconds: retryAfterSec,
        });
      }
      return false;
    }

    state.minuteTimestamps.push(tsMs);
    state.dayCount += 1;
    applyStandardQuotaHeaders(res, tsMs, state);
    return true;
  }

  function createRateLimiter(limiterOptions: {
    keyPrefix: string;
    windowMs: number;
    maxAnonymous: number;
    maxUser?: number;
    maxUserStarred?: number;
    maxOwner?: number;
    unlimitedForOwner?: boolean;
    useSharedStandardQuota?: boolean;
    onlyForMcpToolCalls?: boolean;
  }) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      if (limiterOptions.onlyForMcpToolCalls && !isMcpQuotaConsumingRequest(req)) {
        next();
        return;
      }

      const identity = await resolveCallerIdentity(req);
      const ip = getClientIp(req);
      const subjectKey = identity.uid ? `uid:${identity.uid}` : `ip:${ip}`;
      const useOwnerRate = identity.tier === 'owner' || Boolean(identity.isOwnerRateToken);

      if (useOwnerRate && limiterOptions.unlimitedForOwner) {
        res.setHeader(
          'X-Access-Tier',
          identity.isOwnerRateToken ? 'user-owner-rate' : 'owner'
        );
        res.setHeader('X-RateLimit-Policy', 'unlimited');
        next();
        return;
      }

      if (
        limiterOptions.useSharedStandardQuota &&
        identity.tier === 'user' &&
        !identity.starVerified &&
        !identity.isOwnerRateToken
      ) {
        const allowed = enforceStandardSearchLimit(
          subjectKey,
          req,
          res,
          Boolean(limiterOptions.onlyForMcpToolCalls)
        );
        if (allowed) {
          next();
        }
        return;
      }

      const tsMs = now();
      const limit = useOwnerRate
        ? (limiterOptions.maxOwner ?? 240)
        : identity.tier === 'user'
          ? identity.starVerified
            ? (limiterOptions.maxUserStarred ?? 60)
            : (limiterOptions.maxUser ?? STANDARD_MINUTE_LIMIT)
          : limiterOptions.maxAnonymous;

      const effectiveBucketTier = useOwnerRate ? 'owner-rate' : identity.tier;
      const bucketKey = `${limiterOptions.keyPrefix}:${effectiveBucketTier}:${identity.starVerified ? 'star' : 'std'}:${subjectKey}`;
      let bucket = rateBuckets.get(bucketKey);
      if (!bucket) {
        if (rateBuckets.size >= MAX_RATE_BUCKETS) {
          rateBuckets.clear();
        }
        bucket = { timestamps: [] };
        rateBuckets.set(bucketKey, bucket);
      }

      const cutoff = tsMs - limiterOptions.windowMs;
      bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

      res.setHeader(
        'X-Access-Tier',
        identity.starVerified ? 'user-starred' : identity.isOwnerRateToken ? 'user-owner-rate' : identity.tier
      );

      if (bucket.timestamps.length >= limit) {
        totalBlockedRequests += 1;
        const oldest = bucket.timestamps[0] ?? tsMs;
        const retryAfterSec = Math.max(
          1,
          Math.ceil((oldest + limiterOptions.windowMs - tsMs) / 1000)
        );
        res.setHeader('Retry-After', String(retryAfterSec));
        res.setHeader('X-RateLimit-Limit', String(limit));
        res.setHeader('X-RateLimit-Remaining', '0');
        res.setHeader(
          'X-RateLimit-Reset',
          String(Math.ceil((oldest + limiterOptions.windowMs) / 1000))
        );
        emitStructuredLog('rate_limit.exceeded', {
          limiter: limiterOptions.keyPrefix,
          tier: identity.tier,
          starVerified: Boolean(identity.starVerified),
          limit,
          retryAfterSec,
        });

        const upgradeHint =
          identity.tier === 'user' && !identity.starVerified && !identity.isOwnerRateToken
            ? ' Star murilobellatini/search-mcp on GitHub to unlock 60/min extra usage.'
            : '';
        res.status(429).json({
          error: `Rate limit exceeded (${limit} requests per ${Math.round(limiterOptions.windowMs / 1000)}s for ${identity.tier} tier). Retry in ${retryAfterSec}s.${upgradeHint}`,
        });
        return;
      }

      bucket.timestamps.push(tsMs);
      const resetMs = (bucket.timestamps[0] ?? tsMs) + limiterOptions.windowMs;
      res.setHeader('X-RateLimit-Limit', String(limit));
      res.setHeader(
        'X-RateLimit-Remaining',
        String(Math.max(0, limit - bucket.timestamps.length))
      );
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(resetMs / 1000)));
      next();
    };
  }

  return {
    tokenStore,
    getAuthStatusSnapshot,
    getStandardQuotaSnapshot,
    resolveCallerIdentity,
    requireAuthenticated,
    requireSessionIfProtected,
    requireDirectSignIn,
    requireGoogleSignIn,
    requireOwnerAccess,
    verifyMcpAccess,
    createRateLimiter,
    issueSessionToken,
    revokeSessionToken,
    issueStarBonusToken,
    verifyStarBonusToken,
  };
}
