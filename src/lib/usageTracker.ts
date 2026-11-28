import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type { SearchRouteType } from '../shared/types.ts';

export interface UserUsageProfile {
  uid: string;
  email: string;
  displayName: string;
  searchCount: number;
  dailyCount: number;
  lastDay: string;
}

const VALID_ROUTE_TYPES = new Set<SearchRouteType>(['auto', 'wiki', 'data', 'news', 'web']);

export function getTodayUtcString(): string {
  return new Date().toISOString().slice(0, 10);
}

function safeDisplayName(user: User): string {
  const trimmed = (user.displayName || '').trim();
  if (trimmed.length >= 1) return trimmed.slice(0, 120);
  const emailPrefix = (user.email || 'Google User').split('@')[0] || 'Google User';
  return emailPrefix.slice(0, 120);
}

function makeSafeLogId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `log_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.email || !user.emailVerified) return;
  const profilePath = `userProfiles/${user.uid}`;
  const ref = doc(db, 'userProfiles', user.uid);
  const today = getTodayUtcString();

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email.slice(0, 254),
        displayName: safeDisplayName(user),
        searchCount: 0,
        dailyCount: 0,
        lastDay: today,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, profilePath);
    }
    return;
  }

  const data = snap.data() as Partial<UserUsageProfile>;
  if (data.lastDay !== today) {
    try {
      await updateDoc(ref, {
        displayName: safeDisplayName(user),
        dailyCount: 0,
        lastDay: today,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, profilePath);
    }
  }
}

export function subscribeUserProfile(
  uid: string,
  onProfile: (profile: UserUsageProfile | null) => void
): Unsubscribe {
  const profilePath = `userProfiles/${uid}`;
  const ref = doc(db, 'userProfiles', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onProfile(null);
        return;
      }
      const d = snap.data();
      onProfile({
        uid: String(d.uid ?? uid),
        email: String(d.email ?? ''),
        displayName: String(d.displayName ?? 'Google User'),
        searchCount: Number(d.searchCount ?? 0),
        dailyCount: Number(d.dailyCount ?? 0),
        lastDay: String(d.lastDay ?? getTodayUtcString()),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, profilePath);
    }
  );
}

export async function recordSearchUsage(
  user: User,
  details: {
    query: string;
    routeType: SearchRouteType;
    resultCount: number;
    latencyMs: number;
    cacheHit: boolean;
  },
  currentProfile: UserUsageProfile | null
): Promise<void> {
  if (!user.email || !user.emailVerified) return;

  const today = getTodayUtcString();
  const prevTotal = Math.max(0, Math.trunc(currentProfile?.searchCount ?? 0));
  const prevDaily =
    currentProfile?.lastDay === today
      ? Math.max(0, Math.trunc(currentProfile.dailyCount ?? 0))
      : 0;

  const profilePath = `userProfiles/${user.uid}`;
  try {
    await updateDoc(doc(db, 'userProfiles', user.uid), {
      displayName: safeDisplayName(user),
      searchCount: Math.min(100_000_000, prevTotal + 1),
      dailyCount: Math.min(1_000_000, prevDaily + 1),
      lastDay: today,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, profilePath);
  }

  const logId = makeSafeLogId();
  const logPath = `usageLogs/${logId}`;
  const safeQuery = details.query.trim().slice(0, 120) || 'search';
  const safeRoute: SearchRouteType = VALID_ROUTE_TYPES.has(details.routeType)
    ? details.routeType
    : 'auto';
  const safeResultCount = Math.min(100, Math.max(0, Math.trunc(details.resultCount)));
  const safeLatencyMs = Math.min(60_000, Math.max(0, Math.trunc(details.latencyMs)));

  try {
    await setDoc(doc(db, 'usageLogs', logId), {
      uid: user.uid,
      queryPreview: safeQuery,
      routeType: safeRoute,
      resultCount: safeResultCount,
      latencyMs: safeLatencyMs,
      cacheHit: Boolean(details.cacheHit),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, logPath);
  }
}
