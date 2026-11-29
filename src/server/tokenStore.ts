import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface PersonalTokenMeta {
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  starVerified: boolean;
  githubUsername: string | null;
}

export interface StoredPersonalTokenRecord {
  uid: string;
  isOwnerRate: boolean;
  tokenHash: string; // sha256 hex digest (64 hex chars)
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface StarGrantRecord {
  githubUsername: string;
  verifiedAt: string;
}

interface TokenStoreFilePayload {
  version: 1;
  tokens: StoredPersonalTokenRecord[];
  starGrants?: Record<string, StarGrantRecord>;
}

export interface VerifiedPersonalToken {
  uid: string;
  isOwnerRate: boolean;
  starVerified: boolean;
  githubUsername: string | null;
  meta: PersonalTokenMeta;
}

export interface StarGrantListEntry {
  uid: string;
  githubUsername: string;
  verifiedAt: string;
  hasToken: boolean;
  tokenPrefix: string | null;
  lastUsedAt: string | null;
  isOwnerRate: boolean;
}

export interface PersonalTokenStore {
  readonly filePath: string;
  createOrReplace(uid: string, isOwnerRate: boolean): { token: string; meta: PersonalTokenMeta };
  getByUid(uid: string): PersonalTokenMeta | null;
  revokeByUid(uid: string): boolean;
  verifyAndTouch(rawToken: string): VerifiedPersonalToken | null;
  grantStarBonus(uid: string, githubUsername: string): StarGrantRecord;
  getStarBonus(uid: string): StarGrantRecord | null;
  listStarGrants(): StarGrantListEntry[];
  revokeStarBonus(uid: string): boolean;
  reload(): void;
}

function sha256Hex(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function resolveDataDir(customDir?: string): string {
  const configured = (customDir ?? process.env.DATA_DIR ?? './data').trim() || './data';
  return path.resolve(process.cwd(), configured);
}

export function createPersonalTokenStore(options?: {
  dataDir?: string;
  now?: () => number;
}): PersonalTokenStore {
  const baseDir = resolveDataDir(options?.dataDir);
  const filePath = path.resolve(baseDir, 'tokens.json');
  if (!filePath.startsWith(baseDir + path.sep)) {
    throw new Error('Resolved token store path escapes DATA_DIR boundary.');
  }
  const now = options?.now ?? (() => Date.now());

  let records: StoredPersonalTokenRecord[] = [];
  let starGrants: Record<string, StarGrantRecord> = {};

  function buildMeta(rec: StoredPersonalTokenRecord): PersonalTokenMeta {
    const grant = starGrants[rec.uid];
    return {
      prefix: rec.prefix,
      createdAt: rec.createdAt,
      lastUsedAt: rec.lastUsedAt,
      starVerified: Boolean(grant),
      githubUsername: grant?.githubUsername ?? null,
    };
  }

  function loadFromDisk(): void {
    try {
      if (!fs.existsSync(filePath)) {
        records = [];
        starGrants = {};
        return;
      }
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<TokenStoreFilePayload>;
      if (!parsed || !Array.isArray(parsed.tokens)) {
        records = [];
        starGrants = {};
        return;
      }
      records = parsed.tokens.filter(
        (item): item is StoredPersonalTokenRecord =>
          Boolean(item) &&
          typeof item.uid === 'string' &&
          typeof item.tokenHash === 'string' &&
          /^[a-f0-9]{64}$/i.test(item.tokenHash) &&
          typeof item.prefix === 'string' &&
          typeof item.createdAt === 'string' &&
          typeof item.isOwnerRate === 'boolean' &&
          (item.lastUsedAt === null || typeof item.lastUsedAt === 'string')
      );
      const nextGrants: Record<string, StarGrantRecord> = {};
      if (parsed.starGrants && typeof parsed.starGrants === 'object') {
        for (const [uid, entry] of Object.entries(parsed.starGrants)) {
          if (
            entry &&
            typeof entry.githubUsername === 'string' &&
            typeof entry.verifiedAt === 'string'
          ) {
            nextGrants[uid] = {
              githubUsername: entry.githubUsername,
              verifiedAt: entry.verifiedAt,
            };
          }
        }
      }
      starGrants = nextGrants;
    } catch {
      records = [];
      starGrants = {};
    }
  }

  function persistToDisk(): void {
    fs.mkdirSync(baseDir, { recursive: true, mode: 0o700 });
    const payload: TokenStoreFilePayload = {
      version: 1,
      tokens: records,
      starGrants,
    };
    const tmpPath = path.resolve(baseDir, `tokens.${process.pid}.${crypto.randomUUID()}.tmp`);
    if (!tmpPath.startsWith(baseDir + path.sep)) {
      throw new Error('Invalid temporary token file path.');
    }
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, filePath);
  }

  loadFromDisk();

  return {
    filePath,

    reload() {
      loadFromDisk();
    },

    createOrReplace(uid: string, isOwnerRate: boolean) {
      const cleanUid = uid.trim();
      if (!cleanUid) {
        throw new Error('User UID is required to create a personal token.');
      }
      // format: "smcp_" + 32 random bytes (base64url)
      const rawToken = `smcp_${crypto.randomBytes(32).toString('base64url')}`;
      const createdAt = new Date(now()).toISOString();
      const nextRecord: StoredPersonalTokenRecord = {
        uid: cleanUid,
        isOwnerRate: Boolean(isOwnerRate),
        tokenHash: sha256Hex(rawToken),
        prefix: rawToken.slice(0, 12),
        createdAt,
        lastUsedAt: null,
      };

      // Enforce one active token per user
      records = records.filter((r) => r.uid !== cleanUid);
      records.push(nextRecord);
      persistToDisk();

      return {
        token: rawToken,
        meta: buildMeta(nextRecord),
      };
    },

    getByUid(uid: string): PersonalTokenMeta | null {
      const match = records.find((r) => r.uid === uid);
      if (!match) return null;
      return buildMeta(match);
    },

    revokeByUid(uid: string): boolean {
      const before = records.length;
      records = records.filter((r) => r.uid !== uid);
      if (records.length === before) {
        return false;
      }
      persistToDisk();
      return true;
    },

    grantStarBonus(uid: string, githubUsername: string): StarGrantRecord {
      const cleanUid = uid.trim();
      if (!cleanUid) {
        throw new Error('User UID is required to record a star grant.');
      }
      const record: StarGrantRecord = {
        githubUsername,
        verifiedAt: new Date(now()).toISOString(),
      };
      starGrants[cleanUid] = record;
      persistToDisk();
      return record;
    },

    getStarBonus(uid: string): StarGrantRecord | null {
      return starGrants[uid] ?? null;
    },

    listStarGrants(): StarGrantListEntry[] {
      return Object.entries(starGrants)
        .map(([uid, grant]) => {
          const tok = records.find((r) => r.uid === uid);
          return {
            uid,
            githubUsername: grant.githubUsername,
            verifiedAt: grant.verifiedAt,
            hasToken: Boolean(tok),
            tokenPrefix: tok?.prefix ?? null,
            lastUsedAt: tok?.lastUsedAt ?? null,
            isOwnerRate: Boolean(tok?.isOwnerRate),
          };
        })
        .sort((a, b) => b.verifiedAt.localeCompare(a.verifiedAt));
    },

    revokeStarBonus(uid: string): boolean {
      if (!(uid in starGrants)) {
        return false;
      }
      delete starGrants[uid];
      persistToDisk();
      return true;
    },

    verifyAndTouch(rawToken: string): VerifiedPersonalToken | null {
      if (!rawToken || !rawToken.startsWith('smcp_') || records.length === 0) {
        return null;
      }
      const candidateBuf = crypto.createHash('sha256').update(rawToken, 'utf8').digest();
      let matchedRecord: StoredPersonalTokenRecord | null = null;

      for (const rec of records) {
        const storedBuf = Buffer.from(rec.tokenHash, 'hex');
        if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(candidateBuf, storedBuf)) {
          matchedRecord = rec;
        }
      }

      if (!matchedRecord) {
        return null;
      }

      matchedRecord.lastUsedAt = new Date(now()).toISOString();
      persistToDisk();

      const grant = starGrants[matchedRecord.uid];
      return {
        uid: matchedRecord.uid,
        isOwnerRate: matchedRecord.isOwnerRate,
        starVerified: Boolean(grant),
        githubUsername: grant?.githubUsername ?? null,
        meta: buildMeta(matchedRecord),
      };
    },
  };
}
