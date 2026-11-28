import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth as FirebaseAdminAuth } from 'firebase-admin/auth';

export type AccessTier = 'anonymous' | 'user' | 'owner';

export interface CallerIdentity {
  tier: AccessTier;
  authenticated: boolean;
  uid?: string;
  email?: string;
  authMethod?: 'google' | 'session' | 'mcp-token' | 'client-token';
}

interface RequestWithIdentity extends Request {
  __callerIdentity?: CallerIdentity;
}

const OWNER_EMAIL = 'murilobell@gmail.com';

// Ephemeral in-memory HMAC signing secret fallback (never written to disk)
const SIGNING_KEY = process.env.SESSION_SECRET?.trim()
  ? Buffer.from(process.env.SESSION_SECRET.trim(), 'utf8')
  : crypto.randomBytes(32);

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_REVOKED_TOKENS = 2000;
const MAX_RATE_BUCKETS = 5000;

let claimedAdminCredential: { salt: Buffer; hash: Buffer } | null = null;
const revokedTokenIds = new Set<string>();
const clientTokenHashes: Buffer[] = [];
const MAX_CLIENT_TOKENS = 25;
let totalBlockedRequests = 0;

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();

function initFirebaseTokenVerifier(): { auth: FirebaseAdminAuth | null; projectId: string | null } {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      return { auth: null, projectId: null };
    }
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
    if (!projectId || projectId === 'remixed-project-id') {
      return { auth: null, projectId: null };
    }
    const app = getApps().length ? getApp() : initializeApp({ projectId });
    return { auth: getAuth(app), projectId };
  } catch (err) {
    console.warn('Firebase Admin token verifier disabled:', err instanceof Error ? err.message : err);
    return { auth: null, projectId: null };
  }
}

const { auth: firebaseAdminAuth } = initFirebaseTokenVerifier();

export function isFirebaseAuthEnabled(): boolean {
  return firebaseAdminAuth !== null;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getEnvAccessPassword(): string | null {
  const val = process.env.ACCESS_PASSWORD?.trim();
  return val ? val : null;
}

export function isAccessProtectionEnabled(): boolean {
  return Boolean(getEnvAccessPassword()) || claimedAdminCredential !== null;
}

export function getAuthStatusSnapshot() {
  const envConfigured = Boolean(getEnvAccessPassword());
  return {
    protected: envConfigured || claimedAdminCredential !== null,
    envConfigured,
    claimed: claimedAdminCredential !== null,
    mcpTokenConfigured: Boolean(process.env.MCP_AUTH_TOKEN?.trim()),
    mintedClientTokens: clientTokenHashes.length,
    blockedRequests: totalBlockedRequests,
    firebaseAuthEnabled: isFirebaseAuthEnabled(),
    limits: {
      anonymousPerMin: 8,
      userPerMin: 25,
      ownerPerMin: 120,
    },
  };
}

function signSessionPayload(payload: { sub: string; jti: string; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SIGNING_KEY)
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
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) {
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

export function revokeSessionToken(token: string): void {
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

export function issueSessionToken(): { token: string; expiresAt: string } {
  const exp = Date.now() + SESSION_TTL_MS;
  const token = signSessionPayload({
    sub: 'owner',
    jti: crypto.randomUUID(),
    exp,
  });
  return { token, expiresAt: new Date(exp).toISOString() };
}

function timingSafeCompareStrings(input: string, secret: string): boolean {
  const hashA = crypto.createHash('sha256').update(input, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(secret, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyAccessPassword(password: string): boolean {
  const envPass = getEnvAccessPassword();
  if (envPass) {
    return timingSafeCompareStrings(password, envPass);
  }
  if (!claimedAdminCredential) return false;
  const derived = crypto.scryptSync(password, claimedAdminCredential.salt, 64);
  return crypto.timingSafeEqual(derived, claimedAdminCredential.hash);
}

export function claimInitialAccessPassword(password: string): { ok: boolean; error?: string } {
  if (getEnvAccessPassword()) {
    return { ok: false, error: 'Access password is already configured via server environment.' };
  }
  if (claimedAdminCredential !== null) {
    return { ok: false, error: 'Owner passcode has already been claimed. Please sign in.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { ok: false, error: 'Passcode must be between 8 and 128 characters.' };
  }
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  claimedAdminCredential = { salt, hash };
  return { ok: true };
}

export function mintClientBearerToken(): string {
  const raw = `smcp_${crypto.randomBytes(24).toString('base64url')}`;
  const digest = crypto.createHash('sha256').update(raw, 'utf8').digest();
  if (clientTokenHashes.length >= MAX_CLIENT_TOKENS) {
    clientTokenHashes.shift();
  }
  clientTokenHashes.push(digest);
  return raw;
}

export function revokeAllMintedClientTokens(): void {
  clientTokenHashes.length = 0;
}

function verifyMintedClientToken(token: string): boolean {
  if (!token || clientTokenHashes.length === 0) return false;
  const candidate = crypto.createHash('sha256').update(token, 'utf8').digest();
  let matched = false;
  for (const stored of clientTokenHashes) {
    if (stored.length === candidate.length && crypto.timingSafeEqual(candidate, stored)) {
      matched = true;
    }
  }
  return matched;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const val = authHeader.slice('Bearer '.length).trim();
  return val || null;
}

export async function resolveCallerIdentity(req: Request): Promise<CallerIdentity> {
  const cached = (req as RequestWithIdentity).__callerIdentity;
  if (cached) return cached;

  const token = extractBearerToken(req);
  if (!token) {
    const anon: CallerIdentity = { tier: 'anonymous', authenticated: false };
    (req as RequestWithIdentity).__callerIdentity = anon;
    return anon;
  }

  if (verifySessionToken(token)) {
    const ownerSession: CallerIdentity = {
      tier: 'owner',
      authenticated: true,
      email: OWNER_EMAIL,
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

  if (verifyMintedClientToken(token)) {
    const clientOwner: CallerIdentity = {
      tier: 'owner',
      authenticated: true,
      authMethod: 'client-token',
    };
    (req as RequestWithIdentity).__callerIdentity = clientOwner;
    return clientOwner;
  }

  // Verify Firebase Google ID token (uses verifyIdToken without checkRevoked, requiring no IAM)
  if (firebaseAdminAuth && token.split('.').length === 3) {
    try {
      const decoded = await firebaseAdminAuth.verifyIdToken(token);
      if (decoded.email_verified === true && typeof decoded.email === 'string') {
        const normalizedEmail = decoded.email.toLowerCase();
        const identity: CallerIdentity = {
          tier: normalizedEmail === OWNER_EMAIL ? 'owner' : 'user',
          authenticated: true,
          uid: decoded.uid,
          email: decoded.email,
          authMethod: 'google',
        };
        (req as RequestWithIdentity).__callerIdentity = identity;
        return identity;
      }
    } catch {
      // Invalid or expired Firebase ID token falls through to anonymous
    }
  }

  const anon: CallerIdentity = { tier: 'anonymous', authenticated: false };
  (req as RequestWithIdentity).__callerIdentity = anon;
  return anon;
}

export async function isRequestAuthenticated(req: Request): Promise<boolean> {
  const identity = await resolveCallerIdentity(req);
  return identity.authenticated;
}

export async function requireSessionIfProtected(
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

export async function requireOwnerAccess(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const identity = await resolveCallerIdentity(req);
  if (identity.tier === 'owner') {
    next();
    return;
  }
  if (!identity.authenticated) {
    res.status(401).json({
      error: 'Owner sign-in required. Sign in with the project owner Google account or owner passcode.',
    });
    return;
  }
  res.status(403).json({
    error: 'Owner account required. Standard signed-in accounts do not have permission for this action.',
  });
}

export async function verifyMcpAccess(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const configuredMcpToken = process.env.MCP_AUTH_TOKEN?.trim();
  const protectionActive = Boolean(configuredMcpToken) || isAccessProtectionEnabled();
  if (!protectionActive) {
    next();
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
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

  res.status(403).json({
    jsonrpc: '2.0',
    error: { code: -32001, message: 'Forbidden: Invalid bearer token' },
    id: null,
  });
}

export function createRateLimiter(options: {
  keyPrefix: string;
  windowMs: number;
  maxAnonymous: number;
  maxUser?: number;
  maxOwner?: number;
}) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const now = Date.now();
    const ip = getClientIp(req);
    const identity = await resolveCallerIdentity(req);

    const limit =
      identity.tier === 'owner'
        ? (options.maxOwner ?? 120)
        : identity.tier === 'user'
          ? (options.maxUser ?? 25)
          : options.maxAnonymous;

    const subjectKey = identity.uid ? `uid:${identity.uid}` : `ip:${ip}`;
    const bucketKey = `${options.keyPrefix}:${identity.tier}:${subjectKey}`;
    let bucket = rateBuckets.get(bucketKey);
    if (!bucket) {
      if (rateBuckets.size >= MAX_RATE_BUCKETS) {
        rateBuckets.clear();
      }
      bucket = { timestamps: [] };
      rateBuckets.set(bucketKey, bucket);
    }

    const cutoff = now - options.windowMs;
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    res.setHeader('X-Access-Tier', identity.tier);
    if (bucket.timestamps.length >= limit) {
      totalBlockedRequests += 1;
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(limit));
      res.setHeader('X-RateLimit-Remaining', '0');
      const upgradeHint =
        identity.tier === 'anonymous'
          ? ' Sign in with Google for higher limits.'
          : '';
      res.status(429).json({
        error: `Rate limit exceeded (${limit} requests per ${Math.round(options.windowMs / 1000)}s for ${identity.tier} tier). Retry in ${retryAfterSec}s.${upgradeHint}`,
      });
      return;
    }

    bucket.timestamps.push(now);
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit - bucket.timestamps.length)));
    next();
  };
}
