import {
  addDoc,
  collection,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BADGE_CATALOG,
  XP_RECEIPT_PREFIX,
  levelFromXp,
  type BadgeDefinition,
} from './types';

export interface ActivityHeatmapCell {
  dateKey: string;
  label: string;
  weekday: string;
  count: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface ActivityStreakSummary {
  dailyStreak: number;
  longestDailyStreak: number;
  weeklyStreak: number;
  longestWeeklyStreak: number;
  activeDaysLast7: number;
  activeDaysLast28: number;
  activeToday: boolean;
  activeThisWeek: boolean;
  totalActiveDays: number;
  heatmap28: ActivityHeatmapCell[];
}

export interface GamificationStats {
  completedTasks: number;
  completedUnits: number;
  uploadedMaterials: number;
  focusSessions: number;
  focusMinutes: number;
  quizCount: number;
  bestQuizPct: number;
  clearedBacklogs: number;
  dailyStreak: number;
  longestDailyStreak: number;
  weeklyStreak: number;
  longestWeeklyStreak: number;
}

export interface AwardXpOptions {
  /**
   * Deterministic activity identifier (e.g. `task_<id>`, `quiz_<id>`, `focus_<id>`, `unit_<id>`).
   * Stored immutably as `achievements/${uid}_xp_${safeKey}` so Firestore rules guarantee
   * the same activity can never award XP twice—even after uncheck/recheck or page refresh.
   */
  activityKey?: string;
  /** Human-readable description recorded in the XP receipt history (<= 120 chars). */
  label?: string;
  /** Optional extra activity date keys to factor into the recalculated streak. */
  skipBadgeChecks?: boolean;
}

export interface AwardXpResult {
  awarded: boolean;
  duplicate: boolean;
  xpAwarded: number;
  leveledUp: boolean;
  newLevel: number;
  unlockedBadges: BadgeDefinition[];
}

export type XpSourceKind = 'tasks' | 'quizzes' | 'focus' | 'units' | 'badges' | 'other';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Format a local calendar Date as YYYY-MM-DD (avoids UTC off-by-one shifts). */
export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse a YYYY-MM-DD string as a local midnight Date. */
function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Add whole calendar days to a YYYY-MM-DD string without DST drift. */
function shiftDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseLocalDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDateKey(dt);
}

/**
 * Convert a Firestore Timestamp, Date, ISO string, or YYYY-MM-DD string into a
 * normalized local YYYY-MM-DD date key. Returns null when invalid or missing.
 */
export function toLocalDateKey(
  value: Date | string | number | { toDate?: () => Date } | null | undefined
): string | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (DATE_KEY_RE.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : formatLocalDateKey(parsed);
  }
  if (typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : formatLocalDateKey(parsed);
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : formatLocalDateKey(value);
  }
  if (typeof value.toDate === 'function') {
    const dt = value.toDate();
    return Number.isNaN(dt.getTime()) ? null : formatLocalDateKey(dt);
  }
  return null;
}

/**
 * Compute ISO-8601 week key (`YYYY-Www`) from a YYYY-MM-DD date key.
 * Monday starts the week.
 */
export function isoWeekKey(dateKey: string): string {
  const dt = parseLocalDateKey(dateKey);
  const utc = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** Convert an ISO week key (`YYYY-Www`) into its Monday's UTC day ordinal for consecutive diffs. */
function isoWeekOrdinal(weekKey: string): number {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (!match) return -1;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Monday = Date.UTC(year, 0, 4 - (jan4Day - 1));
  const targetMonday = week1Monday + (week - 1) * 7 * 86_400_000;
  return Math.round(targetMonday / (7 * 86_400_000));
}

/**
 * Pure, deterministic streak & 28-day heatmap calculator from genuine activity date keys.
 * Duplicate dates are counted in the heatmap intensity and deduplicated for streak lengths.
 */
export function computeActivityStreaks(
  rawDateKeys: Array<string | null | undefined>,
  referenceDate: Date = new Date()
): ActivityStreakSummary {
  const todayKey = formatLocalDateKey(referenceDate);
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const thisWeekKey = isoWeekKey(todayKey);
  const prevWeekKey = isoWeekKey(shiftDateKey(todayKey, -7));

  const counts = new Map<string, number>();
  for (const key of rawDateKeys) {
    if (!key || !DATE_KEY_RE.test(key)) continue;
    // Ignore future dates when computing streaks
    if (key > todayKey) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const uniqueDates = Array.from(counts.keys()).sort();
  const dateSet = new Set(uniqueDates);

  const activeToday = dateSet.has(todayKey);

  // Current daily streak: anchor at today if active today, otherwise yesterday
  // so students keep their active streak until they actually miss a full day.
  let dailyStreak = 0;
  let cursor = activeToday ? todayKey : dateSet.has(yesterdayKey) ? yesterdayKey : '';
  while (cursor && dateSet.has(cursor)) {
    dailyStreak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  // Longest daily streak across all recorded dates
  let longestDailyStreak = 0;
  let currentRun = 0;
  let prevKey = '';
  for (const key of uniqueDates) {
    if (prevKey && shiftDateKey(prevKey, 1) === key) {
      currentRun += 1;
    } else {
      currentRun = 1;
    }
    if (currentRun > longestDailyStreak) longestDailyStreak = currentRun;
    prevKey = key;
  }

  // Weekly study streaks (ISO weeks with >= 1 completed activity)
  const weekKeySet = new Set<string>();
  const weekOrdinalsSet = new Set<number>();
  for (const key of uniqueDates) {
    const wk = isoWeekKey(key);
    weekKeySet.add(wk);
    const ord = isoWeekOrdinal(wk);
    if (ord >= 0) weekOrdinalsSet.add(ord);
  }
  const activeThisWeek = weekKeySet.has(thisWeekKey);
  const sortedWeekOrds = Array.from(weekOrdinalsSet).sort((a, b) => a - b);

  let weeklyStreak = 0;
  const anchorWeekOrd = activeThisWeek
    ? isoWeekOrdinal(thisWeekKey)
    : weekKeySet.has(prevWeekKey)
      ? isoWeekOrdinal(prevWeekKey)
      : -1;
  if (anchorWeekOrd >= 0) {
    let wCursor = anchorWeekOrd;
    while (weekOrdinalsSet.has(wCursor)) {
      weeklyStreak += 1;
      wCursor -= 1;
    }
  }

  let longestWeeklyStreak = 0;
  let wRun = 0;
  let prevWOrd = -999;
  for (const ord of sortedWeekOrds) {
    if (ord === prevWOrd + 1) {
      wRun += 1;
    } else {
      wRun = 1;
    }
    if (wRun > longestWeeklyStreak) longestWeeklyStreak = wRun;
    prevWOrd = ord;
  }

  // Build 28-day heatmap (oldest -> newest, ending today)
  const heatmap28: ActivityHeatmapCell[] = [];
  let activeDaysLast7 = 0;
  let activeDaysLast28 = 0;
  const shortMonth = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const shortDay = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  for (let offset = 27; offset >= 0; offset -= 1) {
    const key = shiftDateKey(todayKey, -offset);
    const dt = parseLocalDateKey(key);
    const count = counts.get(key) || 0;
    if (count > 0) {
      activeDaysLast28 += 1;
      if (offset < 7) activeDaysLast7 += 1;
    }
    const intensity: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4;
    heatmap28.push({
      dateKey: key,
      label: `${shortMonth[dt.getMonth()]} ${dt.getDate()}`,
      weekday: shortDay[dt.getDay()],
      count,
      intensity,
    });
  }

  return {
    dailyStreak,
    longestDailyStreak,
    weeklyStreak,
    longestWeeklyStreak,
    activeDaysLast7,
    activeDaysLast28,
    activeToday,
    activeThisWeek,
    totalActiveDays: uniqueDates.length,
    heatmap28,
  };
}

/** Build a Firestore-safe immutable XP receipt badgeId (`xp_<sanitized>`, max 80 chars). */
export function buildXpReceiptId(activityKey: string): string {
  const sanitized = activityKey
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  const maxBody = 80 - XP_RECEIPT_PREFIX.length;
  const body = (sanitized || 'activity').slice(0, maxBody);
  return `${XP_RECEIPT_PREFIX}${body}`;
}

/** Classify an achievement record (`xp_*` receipt or badge) for XP breakdown analytics. */
export function classifyXpSource(badgeId: string): XpSourceKind {
  if (!badgeId.startsWith(XP_RECEIPT_PREFIX)) return 'badges';
  const rest = badgeId.slice(XP_RECEIPT_PREFIX.length);
  if (rest.startsWith('task_')) return 'tasks';
  if (rest.startsWith('quiz_')) return 'quizzes';
  if (rest.startsWith('focus_')) return 'focus';
  if (rest.startsWith('unit_')) return 'units';
  return 'other';
}

/** Compute live progress value for any badge from verified GamificationStats. */
export function getBadgeProgressValue(badgeId: string, stats: GamificationStats): number {
  switch (badgeId) {
    case 'first-spark':
      return stats.completedTasks + stats.completedUnits + stats.focusSessions + stats.quizCount;
    case 'knowledge-explorer':
      return stats.uploadedMaterials;
    case 'syllabus-builder':
      return stats.completedUnits;
    case 'task-finisher-10':
    case 'study-planner-25':
      return stats.completedTasks;
    case 'focus-master':
      return stats.focusSessions;
    case 'deep-focus-300m':
      return stats.focusMinutes;
    case 'weekly-rhythm-4':
      return Math.max(stats.weeklyStreak, stats.longestWeeklyStreak);
    case 'seven-day-consistency':
    case 'thirty-day-discipline':
      return Math.max(stats.dailyStreak, stats.longestDailyStreak);
    case 'quiz-champion':
    case 'high-achiever-90':
      return Math.round(stats.bestQuizPct);
    case 'quiz-veteran-5':
      return stats.quizCount;
    case 'backlog-breakthrough':
      return stats.clearedBacklogs;
    default:
      return 0;
  }
}

export async function recordActivityLog(
  actorId: string,
  actorRole: 'student' | 'admin',
  action: string,
  detail: string
): Promise<void> {
  try {
    await addDoc(collection(db, 'activityLogs'), {
      actorId,
      actorRole,
      action: action.slice(0, 120),
      detail: detail.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-critical telemetry write
  }
}

export async function pushNotification(
  ownerId: string,
  category: 'exam' | 'task' | 'material' | 'quiz' | 'achievement' | 'study' | 'announcement',
  title: string,
  message: string
): Promise<void> {
  try {
    await addDoc(collection(db, 'notifications'), {
      ownerId,
      category,
      title: title.slice(0, 160),
      message: message.slice(0, 800),
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Ignore secondary notification failure
  }
}

/**
 * Award XP once per verified activity and update streak/level on `users/{uid}`.
 * When `options.activityKey` is provided, an immutable receipt doc is created at
 * `achievements/${uid}_xp_${safeKey}` so Firestore rules prevent duplicate XP claims.
 */
export async function awardXpAndStreak(
  uid: string,
  xpDelta: number,
  options: AwardXpOptions = {}
): Promise<AwardXpResult> {
  const safeDelta = Math.max(0, Math.min(1000, Math.round(xpDelta)));
  if (safeDelta <= 0) {
    return { awarded: false, duplicate: false, xpAwarded: 0, leveledUp: false, newLevel: 1, unlockedBadges: [] };
  }

  // Idempotency guard via immutable Firestore achievement receipt
  if (options.activityKey) {
    const receiptBadgeId = buildXpReceiptId(options.activityKey);
    const receiptRef = doc(db, 'achievements', `${uid}_${receiptBadgeId}`);
    try {
      const existing = await getDoc(receiptRef);
      if (existing.exists()) {
        return {
          awarded: false,
          duplicate: true,
          xpAwarded: 0,
          leveledUp: false,
          newLevel: 1,
          unlockedBadges: [],
        };
      }
      await setDoc(receiptRef, {
        ownerId: uid,
        badgeId: receiptBadgeId,
        title: (options.label || 'Verified Study Activity').slice(0, 120),
        xpAwarded: safeDelta,
        unlockedAt: serverTimestamp(),
      });
    } catch {
      // Either already created concurrently (immutable rule rejects update) or unverified email
      return {
        awarded: false,
        duplicate: true,
        xpAwarded: 0,
        leveledUp: false,
        newLevel: 1,
        unlockedBadges: [],
      };
    }
  }

  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      return { awarded: false, duplicate: false, xpAwarded: 0, leveledUp: false, newLevel: 1, unlockedBadges: [] };
    }
    const data = snap.data();
    const today = formatLocalDateKey(new Date());
    const yesterday = shiftDateKey(today, -1);
    const lastActive = typeof data.lastActiveDate === 'string' ? data.lastActiveDate : '';
    let currentStreak = typeof data.currentStreak === 'number' ? data.currentStreak : 0;
    let longestStreak = typeof data.longestStreak === 'number' ? data.longestStreak : 0;

    if (lastActive !== today) {
      currentStreak = lastActive === yesterday ? Math.max(1, currentStreak + 1) : 1;
      longestStreak = Math.max(longestStreak, currentStreak);
    } else if (currentStreak < 1) {
      currentStreak = 1;
      longestStreak = Math.max(longestStreak, currentStreak);
    }

    const prevXp = typeof data.xp === 'number' ? data.xp : 0;
    const prevLevel = levelFromXp(prevXp).level;
    const { level: newLevel } = levelFromXp(prevXp + safeDelta);

    await updateDoc(userRef, {
      xp: increment(safeDelta),
      level: newLevel,
      currentStreak,
      longestStreak,
      lastActiveDate: today,
      updatedAt: serverTimestamp(),
    });

    const unlockedBadges: BadgeDefinition[] = [];
    if (!options.skipBadgeChecks) {
      if (currentStreak >= 7) {
        const ok = await tryUnlockBadge(uid, 'seven-day-consistency');
        if (ok) {
          const b = BADGE_CATALOG.find((x) => x.id === 'seven-day-consistency');
          if (b) unlockedBadges.push(b);
        }
      }
      if (currentStreak >= 30) {
        const ok = await tryUnlockBadge(uid, 'thirty-day-discipline');
        if (ok) {
          const b = BADGE_CATALOG.find((x) => x.id === 'thirty-day-discipline');
          if (b) unlockedBadges.push(b);
        }
      }
    }

    return {
      awarded: true,
      duplicate: false,
      xpAwarded: safeDelta,
      leveledUp: newLevel > prevLevel,
      newLevel,
      unlockedBadges,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    return { awarded: false, duplicate: false, xpAwarded: 0, leveledUp: false, newLevel: 1, unlockedBadges: [] };
  }
}

/**
 * Sync the student's `currentStreak` and `longestStreak` fields in `users/{uid}`
 * from streaks computed directly over genuine Firestore activity dates.
 */
export async function syncStreakSummaryToProfile(
  uid: string,
  summary: ActivityStreakSummary,
  currentProfile?: { currentStreak?: number; longestStreak?: number; lastActiveDate?: string } | null
): Promise<boolean> {
  const nextCurrent = summary.dailyStreak;
  const nextLongest = Math.max(summary.longestDailyStreak, currentProfile?.longestStreak || 0);
  const latestKey = summary.heatmap28
    .filter((c) => c.count > 0)
    .map((c) => c.dateKey)
    .sort()
    .pop();

  const needsUpdate =
    (currentProfile?.currentStreak ?? -1) !== nextCurrent ||
    (currentProfile?.longestStreak ?? -1) !== nextLongest ||
    (latestKey && latestKey > (currentProfile?.lastActiveDate || ''));

  if (!needsUpdate) return false;

  try {
    const patch: Record<string, unknown> = {
      currentStreak: nextCurrent,
      longestStreak: nextLongest,
      updatedAt: serverTimestamp(),
    };
    if (latestKey && latestKey > (currentProfile?.lastActiveDate || '')) {
      patch.lastActiveDate = latestKey;
    }
    await updateDoc(doc(db, 'users', uid), patch);
    return true;
  } catch {
    return false;
  }
}

export async function tryUnlockBadge(uid: string, badgeId: string): Promise<boolean> {
  const badge = BADGE_CATALOG.find((b) => b.id === badgeId);
  if (!badge) return false;
  const achId = `${uid}_${badgeId}`;
  const achRef = doc(db, 'achievements', achId);
  try {
    const existing = await getDoc(achRef);
    if (existing.exists()) return false;

    await setDoc(achRef, {
      ownerId: uid,
      badgeId: badge.id,
      title: badge.title,
      xpAwarded: badge.xp,
      unlockedAt: serverTimestamp(),
    });

    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    const currentXp = snap.exists() && typeof snap.data().xp === 'number' ? snap.data().xp : 0;
    const { level } = levelFromXp(currentXp + badge.xp);

    await updateDoc(userRef, {
      xp: increment(badge.xp),
      level,
      updatedAt: serverTimestamp(),
    });

    await pushNotification(
      uid,
      'achievement',
      `Achievement Unlocked: ${badge.title}`,
      `${badge.emoji} You earned +${badge.xp} XP for ${badge.description}`
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Evaluate all catalog badges against real Firestore metrics and unlock any newly met milestones.
 * Returns the list of newly unlocked BadgeDefinitions (never duplicates already-earned badges).
 */
export async function evaluateMilestoneBadges(
  uid: string,
  stats: GamificationStats,
  alreadyEarnedIds: Set<string>
): Promise<BadgeDefinition[]> {
  const newlyUnlocked: BadgeDefinition[] = [];
  for (const badge of BADGE_CATALOG) {
    if (alreadyEarnedIds.has(badge.id)) continue;
    const progress = getBadgeProgressValue(badge.id, stats);
    if (progress >= badge.target) {
      const ok = await tryUnlockBadge(uid, badge.id);
      if (ok) {
        alreadyEarnedIds.add(badge.id);
        newlyUnlocked.push(badge);
      }
    }
  }
  return newlyUnlocked;
}
