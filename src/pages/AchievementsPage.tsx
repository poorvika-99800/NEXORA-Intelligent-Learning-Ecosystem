import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  AlertCircle,
  Award,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Flame,
  FolderOpen,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import {
  btnSecondaryCls,
  Card,
  EmptyState,
  LoadingBlock,
  PageHeader,
  StatTile,
} from '../components/ui';
import {
  BADGE_CATALOG,
  BADGE_CATEGORIES,
  XP_RULES,
  isBadgeRecord,
  isXpReceiptRecord,
  levelFromXp,
  type AchievementRecord,
  type BacklogItem,
  type BadgeCategory,
  type BadgeDefinition,
  type FocusSessionItem,
  type QuizAttemptItem,
  type StudyMaterialItem,
  type StudyTaskItem,
  type SyllabusUnitItem,
} from '../lib/types';
import {
  classifyXpSource,
  computeActivityStreaks,
  evaluateMilestoneBadges,
  getBadgeProgressValue,
  syncStreakSummaryToProfile,
  toLocalDateKey,
  type ActivityStreakSummary,
  type GamificationStats,
  type XpSourceKind,
} from '../lib/gamification';
import achievementCrestImg from '../assets/images/achievement_crest_1797944148366.jpg';

type CategoryFilter = 'all' | BadgeCategory;
type StatusFilter = 'all' | 'unlocked' | 'locked';
type HistoryFilter = 'all' | 'badges' | 'xp';

const BADGE_ICONS: Record<string, typeof Award> = {
  'first-spark': Sparkles,
  'knowledge-explorer': FolderOpen,
  'syllabus-builder': Layers,
  'task-finisher-10': CheckCircle2,
  'study-planner-25': CalendarCheck2,
  'focus-master': Target,
  'deep-focus-300m': Timer,
  'weekly-rhythm-4': CalendarCheck2,
  'seven-day-consistency': Flame,
  'thirty-day-discipline': Crown,
  'quiz-champion': Trophy,
  'high-achiever-90': Award,
  'quiz-veteran-5': ClipboardCheck,
  'backlog-breakthrough': BookOpen,
};

const SOURCE_LABELS: Record<XpSourceKind, { label: string; color: string }> = {
  tasks: { label: 'Tasks', color: '#287C68' },
  quizzes: { label: 'Quizzes', color: '#D9A85B' },
  focus: { label: 'Focus', color: '#1F6B60' },
  units: { label: 'Syllabus', color: '#5A8F7B' },
  badges: { label: 'Badges', color: '#C5954A' },
  other: { label: 'Other', color: '#6E857F' },
};

function formatTimestamp(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  const dt = ts.toDate();
  if (Number.isNaN(dt.getTime())) return 'Recorded';
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function heatCellClass(intensity: 0 | 1 | 2 | 3 | 4): string {
  switch (intensity) {
    case 0:
      return 'bg-[#E3EAE3]/80 dark:bg-[#0E1F1E] border-[#142C2B]/8 dark:border-[#E3EAE3]/10';
    case 1:
      return 'bg-[#287C68]/25 dark:bg-[#287C68]/35 border-[#287C68]/30';
    case 2:
      return 'bg-[#287C68]/50 dark:bg-[#287C68]/55 border-[#287C68]/50';
    case 3:
      return 'bg-[#287C68]/80 dark:bg-[#287C68]/85 border-[#287C68]';
    case 4:
      return 'bg-[#D9A85B] border-[#C5954A]';
  }
}

export function AchievementsPage() {
  const { user, profile, emailVerified, refreshProfile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<AchievementRecord[]>([]);
  const [stats, setStats] = useState<GamificationStats>({
    completedTasks: 0,
    completedUnits: 0,
    uploadedMaterials: 0,
    focusSessions: 0,
    focusMinutes: 0,
    quizCount: 0,
    bestQuizPct: 0,
    clearedBacklogs: 0,
    dailyStreak: 0,
    longestDailyStreak: 0,
    weeklyStreak: 0,
    longestWeeklyStreak: 0,
  });
  const [streakSummary, setStreakSummary] = useState<ActivityStreakSummary>(() =>
    computeActivityStreaks([])
  );
  const [celebratedBadges, setCelebratedBadges] = useState<BadgeDefinition[]>([]);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    const uid = user.uid;

    try {
      const [achSnap, taskSnap, quizSnap, focusSnap, unitSnap, matSnap, backlogSnap] =
        await Promise.all([
          getDocs(query(collection(db, 'achievements'), where('ownerId', '==', uid), limit(250))),
          getDocs(query(collection(db, 'studyTasks'), where('ownerId', '==', uid), limit(150))),
          getDocs(query(collection(db, 'quizAttempts'), where('ownerId', '==', uid), limit(150))),
          getDocs(query(collection(db, 'focusSessions'), where('ownerId', '==', uid), limit(150))),
          getDocs(query(collection(db, 'syllabusUnits'), where('ownerId', '==', uid), limit(150))),
          getDocs(query(collection(db, 'studyMaterials'), where('ownerId', '==', uid), limit(100))),
          getDocs(query(collection(db, 'backlogs'), where('ownerId', '==', uid), limit(50))),
        ]);

      let achRows = achSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AchievementRecord, 'id'>),
      }));

      const tasks = taskSnap.docs.map((d) => d.data() as Omit<StudyTaskItem, 'id'>);
      const completedTasksList = tasks.filter((t) => t.status === 'completed');

      const quizzes = quizSnap.docs.map((d) => d.data() as Omit<QuizAttemptItem, 'id'>);
      const bestQuizPct = quizzes.reduce((max, q) => Math.max(max, Number(q.percentage) || 0), 0);

      const sessions = focusSnap.docs.map((d) => d.data() as Omit<FocusSessionItem, 'id'>);
      const focusBlocks = sessions.filter((s) => s.mode === 'focus-25' || s.mode === 'custom');
      const focusMinutes = focusBlocks.reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0);

      const units = unitSnap.docs.map((d) => d.data() as Omit<SyllabusUnitItem, 'id'>);
      const completedUnitsList = units.filter((u) => u.isCompleted);

      const materials = matSnap.docs.map((d) => d.data() as Omit<StudyMaterialItem, 'id'>);
      const backlogs = backlogSnap.docs.map((d) => d.data() as Omit<BacklogItem, 'id'>);
      const clearedBacklogsList = backlogs.filter((b) => b.status === 'cleared');

      // Gather genuine activity dates strictly from verified completed records
      const activityDateKeys: Array<string | null> = [];
      for (const t of completedTasksList) {
        activityDateKeys.push(toLocalDateKey(t.updatedAt) || toLocalDateKey(t.createdAt));
      }
      for (const q of quizzes) {
        activityDateKeys.push(toLocalDateKey(q.createdAt));
      }
      for (const f of focusBlocks) {
        activityDateKeys.push(toLocalDateKey(f.completedAt));
      }
      for (const u of completedUnitsList) {
        activityDateKeys.push(toLocalDateKey(u.updatedAt) || toLocalDateKey(u.createdAt));
      }
      for (const m of materials) {
        activityDateKeys.push(toLocalDateKey(m.createdAt));
      }
      for (const b of clearedBacklogsList) {
        activityDateKeys.push(toLocalDateKey(b.clearedAt) || toLocalDateKey(b.updatedAt));
      }
      for (const r of achRows) {
        if (isXpReceiptRecord(r)) {
          activityDateKeys.push(toLocalDateKey(r.unlockedAt));
        }
      }

      const computedStreaks = computeActivityStreaks(activityDateKeys);
      setStreakSummary(computedStreaks);

      const computedStats: GamificationStats = {
        completedTasks: completedTasksList.length,
        completedUnits: completedUnitsList.length,
        uploadedMaterials: materials.length,
        focusSessions: focusBlocks.length,
        focusMinutes,
        quizCount: quizzes.length,
        bestQuizPct,
        clearedBacklogs: clearedBacklogsList.length,
        dailyStreak: computedStreaks.dailyStreak,
        longestDailyStreak: Math.max(
          computedStreaks.longestDailyStreak,
          profile?.longestStreak || 0
        ),
        weeklyStreak: computedStreaks.weeklyStreak,
        longestWeeklyStreak: computedStreaks.longestWeeklyStreak,
      };
      setStats(computedStats);

      if (emailVerified) {
        const synced = await syncStreakSummaryToProfile(uid, computedStreaks, profile);

        const earnedBadgeIds = new Set(achRows.filter(isBadgeRecord).map((r) => r.badgeId));
        const newlyUnlocked = await evaluateMilestoneBadges(uid, computedStats, earnedBadgeIds);

        if (newlyUnlocked.length > 0) {
          setCelebratedBadges(newlyUnlocked);
          const refreshedSnap = await getDocs(
            query(collection(db, 'achievements'), where('ownerId', '==', uid), limit(250))
          );
          achRows = refreshedSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AchievementRecord, 'id'>),
          }));
        }
        if (synced || newlyUnlocked.length > 0) {
          await refreshProfile().catch(() => {});
        }
      }

      achRows.sort((a, b) => (b.unlockedAt?.toMillis?.() ?? 0) - (a.unlockedAt?.toMillis?.() ?? 0));
      setRecords(achRows);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load your achievements and progress right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [user, emailVerified]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const badgeRecords = useMemo(() => records.filter(isBadgeRecord), [records]);
  const xpReceiptRecords = useMemo(() => records.filter(isXpReceiptRecord), [records]);

  const earnedByBadgeId = useMemo(() => {
    const map = new Map<string, AchievementRecord>();
    for (const rec of badgeRecords) {
      map.set(rec.badgeId, rec);
    }
    return map;
  }, [badgeRecords]);

  const xpBreakdownData = useMemo(() => {
    const sums: Record<XpSourceKind, number> = {
      tasks: 0,
      quizzes: 0,
      focus: 0,
      units: 0,
      badges: 0,
      other: 0,
    };
    for (const rec of records) {
      const kind = classifyXpSource(rec.badgeId);
      sums[kind] += Number(rec.xpAwarded) || 0;
    }
    const order: XpSourceKind[] = ['tasks', 'quizzes', 'focus', 'units', 'badges', 'other'];
    return order
      .map((kind) => ({
        key: kind,
        name: SOURCE_LABELS[kind].label,
        xp: sums[kind],
        fill: SOURCE_LABELS[kind].color,
      }))
      .filter((row) => row.key !== 'other' || row.xp > 0);
  }, [records]);

  const totalBreakdownXp = useMemo(
    () => xpBreakdownData.reduce((sum, row) => sum + row.xp, 0),
    [xpBreakdownData]
  );

  const filteredBadges = useMemo(() => {
    return BADGE_CATALOG.filter((badge) => {
      if (categoryFilter !== 'all' && badge.category !== categoryFilter) return false;
      const isUnlocked = earnedByBadgeId.has(badge.id);
      if (statusFilter === 'unlocked' && !isUnlocked) return false;
      if (statusFilter === 'locked' && isUnlocked) return false;
      return true;
    });
  }, [categoryFilter, statusFilter, earnedByBadgeId]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'badges') return badgeRecords;
    if (historyFilter === 'xp') return xpReceiptRecords;
    return records;
  }, [historyFilter, records, badgeRecords, xpReceiptRecords]);

  const currentXp = profile?.xp || 0;
  const { level, progressPct, nextLevelXp } = levelFromXp(currentXp);
  const xpIntoLevel = currentXp - (level - 1) * 250;
  const xpNeeded = nextLevelXp - currentXp;

  const unlockedCount = earnedByBadgeId.size;
  const badgeCompletionPct = Math.round((unlockedCount / BADGE_CATALOG.length) * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gamification & Achievement Center"
        subtitle="Verified XP, real-date study streaks, and milestone badges awarded strictly for completed academic work at AITS Tirupati."
        action={
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className={btnSecondaryCls}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh Progress
          </button>
        }
      />

      {!emailVerified && (
        <div className="rounded-xl border border-[#D9A85B]/45 bg-[#D9A85B]/10 p-4 flex items-start gap-3 text-sm">
          <AlertCircle className="w-5 h-5 text-[#C5954A] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Verify your email to claim new XP and badges</p>
            <p className="text-xs opacity-80 mt-0.5">
              Firestore security rules allow reward and badge writes only for verified accounts.
              Your existing records remain visible below.
            </p>
          </div>
        </div>
      )}

      {/* Subtle Milestone Celebration Banner */}
      {celebratedBadges.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="nexora-badge-pop nexora-gold-shimmer rounded-2xl border border-[#D9A85B] bg-[#142C2B] text-[#F4F1E8] p-5 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#D9A85B]/20 border border-[#D9A85B]/50 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#D9A85B]" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#D9A85B] font-semibold">
                {celebratedBadges.length === 1
                  ? 'New Milestone Unlocked'
                  : `${celebratedBadges.length} New Milestones Unlocked`}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                {celebratedBadges.map((b) => (
                  <span key={b.id} className="text-sm font-semibold">
                    {b.title}{' '}
                    <span className="font-mono text-xs text-[#D9A85B]">+{b.xp} XP</span>
                  </span>
                ))}
              </div>
              <p className="text-xs text-[#E3EAE3]/80 mt-1">
                Earned from your verified study activity and saved permanently to your student record.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCelebratedBadges([])}
            aria-label="Dismiss milestone banner"
            className="p-1.5 rounded-lg text-[#E3EAE3]/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <Card className="border-red-500/30 bg-red-500/5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => void loadData()} className={btnSecondaryCls}>
              Retry
            </button>
          </div>
        </Card>
      )}

      {loading ? (
        <LoadingBlock label="Calculating verified streaks, XP receipts, and milestone progress..." />
      ) : (
        <>
          {/* Hero Progress Card */}
          <Card className="grid md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-3 flex flex-col items-center text-center">
              <div className="relative">
                <img
                  src={achievementCrestImg}
                  alt="NEXORA champagne gold botanical achievement medallion"
                  className="w-36 h-36 rounded-2xl object-cover border border-[#D9A85B]/45 shadow-sm"
                />
                <span className="absolute -bottom-2 -right-2 px-2.5 py-1 rounded-lg bg-[#142C2B] text-[#D9A85B] border border-[#D9A85B]/50 font-mono text-xs font-bold tabular-nums">
                  LVL {level}
                </span>
              </div>
              <p className="mt-4 text-xs font-medium text-[#263A35]/70 dark:text-[#E3EAE3]/70">
                {streakSummary.activeToday
                  ? 'Active today — streak protected'
                  : streakSummary.dailyStreak > 0
                    ? 'Complete 1 activity today to extend streak'
                    : 'Complete an activity to start a streak'}
              </p>
            </div>

            <div className="md:col-span-9 space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatTile label="Total XP" value={currentXp.toLocaleString()} tone="emerald" />
                <StatTile
                  label="Daily Streak"
                  value={`${streakSummary.dailyStreak}d`}
                  meta={`Best ${Math.max(streakSummary.longestDailyStreak, profile?.longestStreak || 0)}d`}
                  tone={streakSummary.dailyStreak > 0 ? 'gold' : 'default'}
                />
                <StatTile
                  label="Weekly Streak"
                  value={`${streakSummary.weeklyStreak}w`}
                  meta={`Best ${streakSummary.longestWeeklyStreak}w`}
                  tone={streakSummary.weeklyStreak > 0 ? 'gold' : 'default'}
                />
                <StatTile
                  label="Badges Unlocked"
                  value={`${unlockedCount}/${BADGE_CATALOG.length}`}
                  meta={`${badgeCompletionPct}% complete`}
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                  <span className="font-medium">
                    Level {level} → Level {level + 1}
                  </span>
                  <span className="tabular-nums font-semibold">
                    {xpIntoLevel} / 250 XP ({xpNeeded} XP to next level)
                  </span>
                </div>
                <div
                  className="h-3 rounded-full bg-[#E3EAE3] dark:bg-[#0E1F1E] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Progress to next level"
                >
                  <div
                    className="h-full bg-gradient-to-r from-[#287C68] to-[#D9A85B] rounded-full transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#142C2B]/8 dark:border-[#E3EAE3]/10 text-xs text-[#263A35]/75 dark:text-[#E3EAE3]/70">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B] shrink-0" />
                  <span>
                    Duplicate-protected ledger: every task, quiz, focus block, and syllabus unit awards XP once.
                  </span>
                </div>
                <span className="font-mono tabular-nums">
                  {streakSummary.totalActiveDays} active{' '}
                  {streakSummary.totalActiveDays === 1 ? 'day' : 'days'} recorded
                </span>
              </div>
            </div>
          </Card>

          {/* Verified Activity Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <StatTile label="Tasks Completed" value={stats.completedTasks} />
            <StatTile label="Quizzes Submitted" value={stats.quizCount} meta={stats.quizCount > 0 ? `Best ${Math.round(stats.bestQuizPct)}%` : 'No attempts yet'} />
            <StatTile label="Focus Minutes" value={stats.focusMinutes} meta={`${stats.focusSessions} sessions`} />
            <StatTile label="Syllabus Units" value={stats.completedUnits} />
            <StatTile label="Materials Uploaded" value={stats.uploadedMaterials} />
          </div>

          {/* 28-Day Heatmap + XP Breakdown */}
          <div className="grid lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-7 flex flex-col">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-base font-bold">28-Day Study Activity</h2>
                  <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/65 mt-0.5">
                    Calculated directly from actual completed tasks, quizzes, focus sessions, and study logs.
                  </p>
                </div>
                <div className="text-right text-xs font-mono tabular-nums">
                  <div className="font-semibold text-[#287C68] dark:text-[#D9A85B]">
                    {streakSummary.activeDaysLast7}/7 days this week
                  </div>
                  <div className="opacity-65">{streakSummary.activeDaysLast28}/28 days</div>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 my-auto" aria-label="28-day study activity heatmap">
                {streakSummary.heatmap28.map((cell) => (
                  <div
                    key={cell.dateKey}
                    title={`${cell.weekday}, ${cell.label}: ${cell.count} ${cell.count === 1 ? 'activity' : 'activities'}`}
                    aria-label={`${cell.label}, ${cell.count} ${cell.count === 1 ? 'activity' : 'activities'}`}
                    className={`rounded-lg border p-2 flex flex-col justify-between min-h-[54px] transition-colors ${heatCellClass(
                      cell.intensity
                    )} ${
                      cell.intensity >= 3 ? 'text-white' : 'text-[#142C2B] dark:text-[#E3EAE3]'
                    }`}
                  >
                    <span className="text-[10px] opacity-75 leading-none">{cell.weekday[0]}</span>
                    <div className="flex items-end justify-between mt-1">
                      <span className="text-[11px] font-mono tabular-nums leading-none">
                        {cell.dateKey.slice(8)}
                      </span>
                      {cell.count > 0 && (
                        <span className="text-[10px] font-bold font-mono tabular-nums leading-none">
                          {cell.count}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 pt-3 border-t border-[#142C2B]/8 dark:border-[#E3EAE3]/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                <span>Oldest 28 days → Today</span>
                <div className="flex items-center gap-1.5">
                  <span>Less</span>
                  {[0, 1, 2, 3, 4].map((lvl) => (
                    <span
                      key={lvl}
                      className={`w-3.5 h-3.5 rounded border ${heatCellClass(
                        lvl as 0 | 1 | 2 | 3 | 4
                      )}`}
                    />
                  ))}
                  <span>More</span>
                </div>
              </div>
            </Card>

            <Card className="lg:col-span-5 flex flex-col">
              <div className="mb-4">
                <h2 className="font-display text-base font-bold">Verified XP Breakdown</h2>
                <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/65 mt-0.5">
                  Total tracked in your immutable reward ledger: {totalBreakdownXp.toLocaleString()} XP
                </p>
              </div>

              {totalBreakdownXp === 0 ? (
                <div className="flex-1 flex items-center">
                  <EmptyState
                    icon={<Award className="w-6 h-6" />}
                    title="No XP earned yet"
                    description="Complete a study task, focus session, syllabus unit, or quiz to populate your verified XP breakdown."
                  />
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={xpBreakdownData}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,44,43,0.08)" />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: 'currentColor' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: 'currentColor' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(40,124,104,0.06)' }}
                        contentStyle={{
                          backgroundColor: '#142C2B',
                          border: '1px solid rgba(217,168,91,0.4)',
                          borderRadius: 10,
                          color: '#F4F1E8',
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="xp" radius={[6, 6, 0, 0]}>
                        {xpBreakdownData.map((entry) => (
                          <Cell key={entry.key} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="mt-4 pt-3 border-t border-[#142C2B]/8 dark:border-[#E3EAE3]/10 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-[#263A35]/75 dark:text-[#E3EAE3]/70">
                <span>Task completed: +{XP_RULES.studyTask} XP</span>
                <span>Syllabus unit: +{XP_RULES.syllabusUnit} XP</span>
                <span>Quiz: +{XP_RULES.quizBase} + score bonus</span>
                <span>Focus block: {XP_RULES.focusMinXp}–{XP_RULES.focusMaxXp} XP</span>
              </div>
            </Card>
          </div>

          {/* Badge Gallery with Category & Status Filters */}
          <section className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold">
                  Milestone Badge Gallery ({unlockedCount} / {BADGE_CATALOG.length})
                </h2>
                <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/65 mt-0.5">
                  Organised across Learning, Consistency, and Academic Performance milestones.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['all', 'unlocked', 'locked'] as StatusFilter[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer capitalize ${
                      statusFilter === st
                        ? 'bg-[#142C2B] text-[#F4F1E8] border-[#142C2B] dark:bg-[#D9A85B] dark:text-[#142C2B] dark:border-[#D9A85B]'
                        : 'bg-white/70 dark:bg-[#142C2B]/60 border-[#142C2B]/12 dark:border-[#E3EAE3]/15 hover:bg-[#E3EAE3]/60 dark:hover:bg-[#1D3E3C]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10 pb-3">
              {(
                [
                  { id: 'all', label: `All Categories (${BADGE_CATALOG.length})` },
                  ...(['learning', 'consistency', 'academic'] as BadgeCategory[]).map((cat) => ({
                    id: cat,
                    label: `${BADGE_CATEGORIES[cat].label} (${
                      BADGE_CATALOG.filter((b) => b.category === cat).length
                    })`,
                  })),
                ] as Array<{ id: CategoryFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === tab.id
                      ? 'bg-[#287C68] text-white'
                      : 'text-[#263A35]/75 dark:text-[#E3EAE3]/75 hover:bg-[#E3EAE3] dark:hover:bg-[#142C2B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredBadges.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Award className="w-6 h-6" />}
                  title="No badges match this filter"
                  description="Switch category or status filters to view your full set of milestones."
                />
              </Card>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredBadges.map((badge) => {
                  const earnedRecord = earnedByBadgeId.get(badge.id);
                  const isUnlocked = Boolean(earnedRecord);
                  const Icon = BADGE_ICONS[badge.id] || Award;
                  const currentVal = getBadgeProgressValue(badge.id, stats);
                  const pct = isUnlocked
                    ? 100
                    : Math.min(100, Math.round((currentVal / badge.target) * 100));

                  return (
                    <article
                      key={badge.id}
                      className={`rounded-xl p-5 border flex flex-col justify-between transition-all ${
                        isUnlocked
                          ? 'bg-[#142C2B] text-[#F4F1E8] border-[#D9A85B] shadow-sm'
                          : 'bg-white/80 dark:bg-[#142C2B]/65 border-[#142C2B]/10 dark:border-[#E3EAE3]/10'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                              isUnlocked
                                ? 'bg-[#D9A85B]/20 text-[#D9A85B]'
                                : 'bg-[#E3EAE3] dark:bg-[#0E1F1E] text-[#287C68] dark:text-[#E3EAE3]/65'
                            }`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          {isUnlocked ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#D9A85B]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Unlocked
                            </span>
                          ) : (
                            <Lock className="w-4 h-4 opacity-40" aria-label="Locked" />
                          )}
                        </div>

                        <p
                          className={`text-[10px] uppercase tracking-[0.12em] font-semibold mb-1 ${
                            isUnlocked
                              ? 'text-[#D9A85B]/90'
                              : 'text-[#287C68] dark:text-[#E3EAE3]/60'
                          }`}
                        >
                          {BADGE_CATEGORIES[badge.category].label}
                        </p>
                        <h3 className="font-display text-base font-bold">{badge.title}</h3>
                        <p
                          className={`mt-1.5 text-xs leading-relaxed ${
                            isUnlocked
                              ? 'text-[#E3EAE3]/80'
                              : 'text-[#263A35]/70 dark:text-[#E3EAE3]/65'
                          }`}
                        >
                          {badge.description}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-current/10 space-y-2">
                        {!isUnlocked && (
                          <div>
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1 opacity-75">
                              <span>Progress</span>
                              <span>
                                {Math.min(currentVal, badge.target)} / {badge.target}{' '}
                                {badge.unitLabel}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[#E3EAE3] dark:bg-[#0E1F1E] overflow-hidden">
                              <div
                                className="h-full bg-[#287C68] rounded-full transition-all duration-300"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <span className="text-[#D9A85B] font-semibold">+{badge.xp} XP</span>
                          <span className="opacity-70">
                            {isUnlocked ? formatTimestamp(earnedRecord?.unlockedAt) : `${pct}%`}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Achievement & Verified XP History */}
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-base font-bold">Achievement & XP History</h2>
                <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/65 mt-0.5">
                  Chronological record of unlocked badges and immutable XP activity claims.
                </p>
              </div>
              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${records.length})` },
                    { id: 'badges', label: `Badges (${badgeRecords.length})` },
                    { id: 'xp', label: `XP Log (${xpReceiptRecords.length})` },
                  ] as Array<{ id: HistoryFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHistoryFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      historyFilter === f.id
                        ? 'bg-[#287C68] text-white'
                        : 'bg-[#E3EAE3]/70 dark:bg-[#0E1F1E] text-[#263A35] dark:text-[#E3EAE3]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <EmptyState
                icon={<Sparkles className="w-6 h-6" />}
                title="No history entries yet"
                description="Once you complete tasks, quizzes, focus sessions, or syllabus units, every verified XP reward and unlocked badge will appear here."
              />
            ) : (
              <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                {filteredHistory.slice(0, 40).map((rec) => {
                  const isBadge = isBadgeRecord(rec);
                  const sourceKind = classifyXpSource(rec.badgeId);
                  return (
                    <div
                      key={rec.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isBadge
                              ? 'bg-[#142C2B] text-[#D9A85B] border border-[#D9A85B]/40'
                              : 'bg-[#E3EAE3] dark:bg-[#0E1F1E] text-[#287C68] dark:text-[#D9A85B]'
                          }`}
                        >
                          {isBadge ? <Trophy className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{rec.title}</div>
                          <div className="text-[11px] text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                            {isBadge ? 'Milestone Badge' : SOURCE_LABELS[sourceKind].label} ·{' '}
                            {formatTimestamp(rec.unlockedAt)}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#287C68] dark:text-[#D9A85B] shrink-0">
                        +{rec.xpAwarded} XP
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
