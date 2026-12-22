import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  ArrowRight,
  BookOpen,
  BookMarked,
  Calendar,
  Sparkles,
  RefreshCw,
  Award,
  Clock,
  ClipboardCheck,
  AlertTriangle,
  TrendingUp,
  Target,
  Activity,
  Upload,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { apiPost } from '../lib/api';
import overviewBannerImg from '../assets/images/overview_sanctuary_banner_1797945264959.jpg';
import onboardingDeskImg from '../assets/images/onboarding_botanical_desk_1797945265743.jpg';
import {
  btnGoldCls,
  btnPrimaryCls,
  btnSecondaryCls,
  Card,
  EmptyState,
  LoadingBlock,
  ProgressRing,
  StatTile,
} from '../components/ui';
import {
  levelFromXp,
  todayIso,
  type ActivityLogEntry,
  type BacklogItem,
  type ExamCalendarEntry,
  type FocusSessionItem,
  type QuizAttemptItem,
  type StudyTaskItem,
  type SubjectItem,
  type SyllabusUnitItem,
} from '../lib/types';

export function OverviewPage() {
  const { user, profile, theme, displayCollege } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [units, setUnits] = useState<SyllabusUnitItem[]>([]);
  const [backlogs, setBacklogs] = useState<BacklogItem[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptItem[]>([]);
  const [tasks, setTasks] = useState<StudyTaskItem[]>([]);
  const [exams, setExams] = useState<ExamCalendarEntry[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSessionItem[]>([]);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);

  const [recs, setRecs] = useState<{ title: string; action: string; reason: string }[]>([]);
  const [recLoading, setRecLoading] = useState(false);
  const [recError, setRecError] = useState('');

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    let active = true;

    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const [
          subjOwn,
          subjOff,
          unitOwn,
          backlogSnap,
          attemptSnap,
          taskSnap,
          examOwn,
          examOff,
          focusSnap,
          logSnap,
        ] = await Promise.all([
          getDocs(query(collection(db, 'subjects'), where('ownerId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'subjects'), where('isOfficial', '==', true), limit(50))),
          getDocs(query(collection(db, 'syllabusUnits'), where('ownerId', '==', uid), limit(100))),
          getDocs(query(collection(db, 'backlogs'), where('ownerId', '==', uid), limit(30))),
          getDocs(query(collection(db, 'quizAttempts'), where('ownerId', '==', uid), limit(30))),
          getDocs(query(collection(db, 'studyTasks'), where('ownerId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'examCalendar'), where('ownerId', '==', uid), limit(20))),
          getDocs(query(collection(db, 'examCalendar'), where('isOfficial', '==', true), limit(20))),
          getDocs(query(collection(db, 'focusSessions'), where('ownerId', '==', uid), limit(60))),
          getDocs(
            query(
              collection(db, 'activityLogs'),
              where('actorId', '==', uid),
              orderBy('createdAt', 'desc'),
              limit(8)
            )
          ).catch(() => ({ docs: [] })),
        ]);

        if (!active) return;

        const subjMap = new Map<string, SubjectItem>();
        subjOwn.docs.forEach((d) => subjMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
        subjOff.docs.forEach((d) => subjMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
        setSubjects(Array.from(subjMap.values()));

        setUnits(unitOwn.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SyllabusUnitItem, 'id'>) })));
        setBacklogs(backlogSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BacklogItem, 'id'>) })));
        setAttempts(
          attemptSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<QuizAttemptItem, 'id'>) }))
            .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0))
        );
        setTasks(taskSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyTaskItem, 'id'>) })));

        const examMap = new Map<string, ExamCalendarEntry>();
        examOwn.docs.forEach((d) => examMap.set(d.id, { id: d.id, ...(d.data() as Omit<ExamCalendarEntry, 'id'>) }));
        examOff.docs.forEach((d) => examMap.set(d.id, { id: d.id, ...(d.data() as Omit<ExamCalendarEntry, 'id'>) }));
        setExams(
          Array.from(examMap.values())
            .filter((e) => e.examDate >= todayIso())
            .sort((a, b) => a.examDate.localeCompare(b.examDate))
            .slice(0, 6)
        );

        setFocusSessions(focusSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FocusSessionItem, 'id'>) })));
        setLogs(logSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLogEntry, 'id'>) })));
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load your dashboard records right now.'
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [user, reloadKey]);

  const metrics = useMemo(() => {
    const activeBacklogs = backlogs.filter((b) => b.status === 'pending').length;
    const completedUnits = units.filter((u) => u.isCompleted).length;
    const syllabusPct = units.length > 0 ? Math.round((completedUnits / units.length) * 100) : 0;
    const avgQuiz =
      attempts.length > 0
        ? Math.round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length)
        : 0;
    const weekAgo = Date.now() - 7 * 86_400_000;
    const weeklyFocusMin = focusSessions
      .filter((f) => {
        const ms = f.completedAt?.toMillis?.() ?? 0;
        return ms >= weekAgo && f.mode !== 'short-break-5' && f.mode !== 'long-break-15';
      })
      .reduce((s, f) => s + f.durationMinutes, 0);
    const pendingTasks = tasks.filter((t) => t.status === 'pending').length;
    const overallProgress =
      units.length > 0 || attempts.length > 0
        ? Math.round(
            (units.length > 0 ? syllabusPct : avgQuiz) * 0.5 +
              (attempts.length > 0 ? avgQuiz : syllabusPct) * 0.5
          )
        : 0;

    const weakTopicCounts = new Map<string, number>();
    attempts.forEach((a) => {
      (a.weakTopics || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((t) => weakTopicCounts.set(t, (weakTopicCounts.get(t) || 0) + 1));
    });
    const weakTopics = Array.from(weakTopicCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => t);

    return {
      activeBacklogs,
      completedUnits,
      syllabusPct,
      avgQuiz,
      weeklyFocusMin,
      weeklyHours: (weeklyFocusMin / 60).toFixed(1),
      pendingTasks,
      overallProgress,
      weakTopics,
    };
  }, [backlogs, units, attempts, focusSessions, tasks]);

  const weeklyActivityData = useMemo(() => {
    const days: { key: string; label: string; minutes: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      days.push({ key, label, minutes: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    focusSessions.forEach((s) => {
      if (s.mode === 'short-break-5' || s.mode === 'long-break-15') return;
      const ms = s.completedAt?.toMillis?.();
      if (!ms) return;
      const key = new Date(ms).toISOString().slice(0, 10);
      const entry = dayMap.get(key);
      if (entry) entry.minutes += s.durationMinutes;
    });
    return days;
  }, [focusSessions]);

  const performanceTrendData = useMemo(() => {
    return attempts.slice(-8).map((a, idx) => ({
      label: `Quiz ${idx + 1}`,
      score: a.percentage,
      subject: a.subjectName,
    }));
  }, [attempts]);

  const subjectProgressData = useMemo(() => {
    return subjects.slice(0, 6).map((subj) => {
      const subjUnits = units.filter((u) => u.subjectId === subj.id);
      const pct =
        subjUnits.length > 0
          ? Math.round((subjUnits.filter((u) => u.isCompleted).length / subjUnits.length) * 100)
          : 0;
      const subjAttempts = attempts.filter(
        (a) => a.subjectName.toLowerCase() === subj.name.toLowerCase()
      );
      const quizAvg =
        subjAttempts.length > 0
          ? Math.round(subjAttempts.reduce((s, a) => s + a.percentage, 0) / subjAttempts.length)
          : 0;
      return {
        name: subj.code || subj.name.slice(0, 10),
        syllabus: pct,
        quiz: quizAvg,
      };
    });
  }, [subjects, units, attempts]);

  const isBrandNew =
    subjects.length === 0 &&
    attempts.length === 0 &&
    tasks.length === 0 &&
    backlogs.length === 0 &&
    focusSessions.length === 0;

  const { level, progressPct, nextLevelXp } = levelFromXp(profile?.xp || 0);
  const todaysTasks = tasks
    .filter((t) => t.scheduledDate === todayIso() || t.status === 'pending')
    .slice(0, 5);

  const axisTickColor = theme === 'dark' ? '#B9CEC7' : '#3C544D';
  const gridColor = theme === 'dark' ? 'rgba(227,234,227,0.1)' : 'rgba(20,44,43,0.08)';
  const tooltipStyle = {
    backgroundColor: '#142C2B',
    border: '1px solid rgba(217,168,91,0.3)',
    borderRadius: '10px',
    color: '#F4F1E8',
    fontSize: '12px',
  };

  const loadRecommendations = async () => {
    setRecLoading(true);
    setRecError('');
    try {
      const res = await apiPost<{ recommendations: { title: string; action: string; reason: string }[] }>(
        '/api/ai/recommendations',
        {
          studentName: profile?.fullName || 'Student',
          subjectsCount: subjects.length,
          activeBacklogs: metrics.activeBacklogs,
          avgQuizScore: attempts.length > 0 ? metrics.avgQuiz : null,
          weakTopics: metrics.weakTopics,
          pendingTasks: metrics.pendingTasks,
          upcomingExams: exams.map((e) => `${e.subjectName} (${e.examDate})`),
        }
      );
      setRecs(res.recommendations || []);
    } catch (err) {
      setRecs([]);
      setRecError(
        err instanceof Error ? err.message : 'Unable to generate recommendations right now.'
      );
    } finally {
      setRecLoading(false);
    }
  };

  if (loading) {
    return <LoadingBlock label="Loading your academic dashboard..." />;
  }

  if (loadError) {
    return (
      <Card className="max-w-xl mx-auto mt-10 text-center space-y-3">
        <h2 className="font-display text-lg font-bold text-[#142C2B] dark:text-[#F4F1E8]">
          Unable to load your dashboard
        </h2>
        <p className="text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/75">{loadError}</p>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className={btnPrimaryCls}
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Editorial Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#142C2B]/10 dark:border-[#E3EAE3]/12 bg-[#FAF8F3] dark:bg-[#142C2B] shadow-[0_1px_2px_rgba(20,44,43,0.04),0_12px_32px_-18px_rgba(20,44,43,0.18)]">
        <img
          src={overviewBannerImg}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-55 dark:opacity-20 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#FAF8F3]/95 via-[#FAF8F3]/80 to-transparent dark:from-[#142C2B]/95 dark:via-[#142C2B]/85 dark:to-[#142C2B]/55 pointer-events-none" />

        <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="min-w-0 max-w-xl">
            <p className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B]">
              {displayCollege(profile?.college)}
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-[32px] font-bold tracking-tight text-[#142C2B] dark:text-[#F4F1E8] leading-tight">
              Welcome back, {(profile?.fullName || 'Scholar').split(' ')[0]}
            </h1>
            <p className="mt-2 text-sm text-[#263A35]/80 dark:text-[#E3EAE3]/78">
              {profile?.branch || 'B.Tech'} · Semester {profile?.semester || 1} · Daily target{' '}
              {profile?.dailyStudyHours || 3} hrs
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <Link to="/mentor" className={btnPrimaryCls}>
                Ask NEXORA Mentor
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/focus" className={btnSecondaryCls}>
                <Clock className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
                Start Focus Session
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-6 sm:gap-8 shrink-0 bg-white/75 dark:bg-[#0D1C1B]/55 backdrop-blur-sm border border-[#142C2B]/8 dark:border-white/10 rounded-2xl px-6 py-4">
            <ProgressRing
              value={metrics.overallProgress}
              size={72}
              strokeWidth={6}
              color="#287C68"
              trackColor={theme === 'dark' ? 'rgba(227,234,227,0.14)' : 'rgba(20,44,43,0.1)'}
              sublabel="Overall Mastery"
            />
            <ProgressRing
              value={metrics.syllabusPct}
              size={72}
              strokeWidth={6}
              color="#D9A85B"
              trackColor={theme === 'dark' ? 'rgba(227,234,227,0.14)' : 'rgba(20,44,43,0.1)'}
              sublabel="Syllabus Done"
            />
          </div>
        </div>
      </section>

      {/* Zero-State Onboarding Panel for New Students */}
      {isBrandNew && (
        <section className="grid lg:grid-cols-12 rounded-2xl overflow-hidden bg-[#142C2B] text-[#F4F1E8] border border-white/10 shadow-[0_14px_36px_-18px_rgba(20,44,43,0.5)]">
          <div className="lg:col-span-5 relative min-h-[220px]">
            <img
              src={onboardingDeskImg}
              alt="Open linen notebook, champagne gold pen, and compass on warm stone"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#142C2B]/55 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#142C2B]/85" />
          </div>

          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F4F1E8]">
              Begin your academic journey in three steps
            </h2>
            <p className="mt-2 text-sm text-[#E3EAE3]/82 leading-relaxed max-w-xl">
              Your dashboard displays only your real study records—never placeholder numbers. Add a
              subject, upload notes, or complete your first focus session to unlock personalized
              analytics.
            </p>
            <div className="mt-5 grid sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="font-display font-semibold text-[#D9A85B]">01. Add Subjects</div>
                <p className="mt-1 text-[#E3EAE3]/75">Track courses, credits, and units.</p>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="font-display font-semibold text-[#D9A85B]">02. Upload Notes</div>
                <p className="mt-1 text-[#E3EAE3]/75">Summarize PDFs & create flashcards.</p>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="font-display font-semibold text-[#D9A85B]">03. Practice Daily</div>
                <p className="mt-1 text-[#E3EAE3]/75">Take quizzes and log focus blocks.</p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link to="/subjects" className={btnGoldCls}>
                <BookMarked className="w-4 h-4" />
                Add First Subject
              </Link>
              <Link
                to="/library"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 text-white text-sm font-medium transition-colors"
              >
                <Upload className="w-4 h-4" />
                Upload Study Material
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Refined 5-Metric KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <StatTile
          label="Overall Progress"
          value={`${metrics.overallProgress}%`}
          meta={`Syllabus ${metrics.syllabusPct}% (${metrics.completedUnits}/${units.length} units)`}
          icon={<Target className="w-4 h-4" />}
          progress={metrics.overallProgress}
          tone="emerald"
        />
        <StatTile
          label="Total Subjects"
          value={subjects.length}
          meta={`${units.length} syllabus units tracked`}
          icon={<BookOpen className="w-4 h-4" />}
        />
        <StatTile
          label="Active Backlogs"
          value={metrics.activeBacklogs}
          meta={`${backlogs.filter((b) => b.status === 'cleared').length} cleared overall`}
          icon={<AlertTriangle className="w-4 h-4" />}
          tone={metrics.activeBacklogs > 0 ? 'warning' : 'emerald'}
        />
        <StatTile
          label="Quiz Average"
          value={attempts.length > 0 ? `${metrics.avgQuiz}%` : '—'}
          meta={`${attempts.length} completed assessment${attempts.length === 1 ? '' : 's'}`}
          icon={<ClipboardCheck className="w-4 h-4" />}
          progress={attempts.length > 0 ? metrics.avgQuiz : undefined}
          tone="emerald"
        />
        <StatTile
          label="Weekly Study Time"
          value={`${metrics.weeklyHours}h`}
          meta={`${profile?.currentStreak || 0}d streak · ${metrics.pendingTasks} pending`}
          icon={<Clock className="w-4 h-4" />}
          tone="gold"
        />
      </div>

      {/* Main Analytics & Agenda Grid */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-5">
          {/* Dual Visualizations: Weekly Study Activity & Academic Performance */}
          <div className="grid md:grid-cols-2 gap-5">
            <Card>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#287C68] dark:text-[#7FD1B9]" />
                  <h2 className="font-display text-[15px] font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                    Weekly Study Activity
                  </h2>
                </div>
                <span className="text-xs text-[#263A35]/60 dark:text-[#E3EAE3]/60 tabular-nums">
                  {metrics.weeklyFocusMin} min
                </span>
              </div>
              {metrics.weeklyFocusMin === 0 ? (
                <EmptyState
                  icon={<Clock className="w-5 h-5" />}
                  title="No focus sessions this week"
                  description="Complete a Pomodoro session in Focus Space to visualize your daily study rhythm."
                  action={<Link to="/focus" className={btnSecondaryCls}>Open Focus Space</Link>}
                />
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={weeklyActivityData} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                      <defs>
                        <linearGradient id="nexoraStudyFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#287C68" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#287C68" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(val) => [`${val} min`, 'Focus Time']}
                      />
                      <Area
                        type="monotone"
                        dataKey="minutes"
                        stroke="#287C68"
                        strokeWidth={2.5}
                        fill="url(#nexoraStudyFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#A97524] dark:text-[#D9A85B]" />
                  <h2 className="font-display text-[15px] font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                    Academic Performance Trend
                  </h2>
                </div>
                <Link
                  to="/intelligence"
                  className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline"
                >
                  Details
                </Link>
              </div>
              {performanceTrendData.length === 0 ? (
                <EmptyState
                  icon={<TrendingUp className="w-5 h-5" />}
                  title="No quiz trend recorded"
                  description="Take quizzes in Quiz Studio to track accuracy growth across your subjects."
                  action={<Link to="/quizzes" className={btnSecondaryCls}>Open Quiz Studio</Link>}
                />
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={performanceTrendData} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                      <defs>
                        <linearGradient id="nexoraGoldFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#D9A85B" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#D9A85B" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(val) => [`${val}%`, 'Score']}
                      />
                      <Area
                        type="monotone"
                        dataKey="score"
                        stroke="#D9A85B"
                        strokeWidth={2.5}
                        fill="url(#nexoraGoldFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          {/* Subject-wise Performance Bar Chart */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                  Subject-wise Syllabus & Quiz Performance
                </h2>
                <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/62 mt-0.5">
                  Emerald shows syllabus completion · Gold shows average quiz accuracy
                </p>
              </div>
              <Link
                to="/subjects"
                className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline"
              >
                Manage Subjects
              </Link>
            </div>
            {subjectProgressData.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="w-5 h-5" />}
                title="No subject analytics yet"
                description="Add your semester subjects and track syllabus units to populate side-by-side comparisons."
                action={<Link to="/subjects" className={btnSecondaryCls}>Add Subjects</Link>}
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subjectProgressData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="syllabus" name="Syllabus %" fill="#287C68" radius={[6, 6, 0, 0]} maxBarSize={32} />
                    <Bar dataKey="quiz" name="Quiz Avg %" fill="#D9A85B" radius={[6, 6, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          {/* Today's Agenda */}
          <Card>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#287C68] dark:text-[#7FD1B9]" />
                <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                  Today's Learning Agenda
                </h2>
              </div>
              <Link to="/planner" className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline">
                Open Planner
              </Link>
            </div>
            {todaysTasks.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-5 h-5" />}
                title="No tasks scheduled yet"
                description="Create tasks manually or let the Study Planner build a prioritized schedule from your subjects and exams."
                action={<Link to="/planner" className={btnSecondaryCls}>Plan Study Week</Link>}
              />
            ) : (
              <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                {todaysTasks.map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#142C2B] dark:text-[#F4F1E8] truncate">
                        {t.topic}
                      </div>
                      <div className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/60 mt-0.5 tabular-nums">
                        {t.subjectName} · {t.durationMinutes} min · {t.priority}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] capitalize shrink-0">
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Personalized AI Recommendations */}
          <Card surface="sage">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
                <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                  Personalized Recommendations
                </h2>
              </div>
              <button
                type="button"
                onClick={loadRecommendations}
                disabled={recLoading}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recLoading ? 'animate-spin' : ''}`} />
                {recs.length ? 'Refresh' : 'Generate'}
              </button>
            </div>
            {recError && (
              <div className="mb-3 rounded-xl border border-red-300/60 dark:border-red-500/30 bg-red-50/70 dark:bg-red-950/25 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200">
                {recError}
              </div>
            )}
            {recs.length === 0 ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-[#263A35]/80 dark:text-[#E3EAE3]/80 max-w-lg">
                  Generate 3 actionable study steps calculated directly from your real subjects,
                  quizzes, backlogs, and exams.
                </p>
                <button
                  type="button"
                  onClick={loadRecommendations}
                  disabled={recLoading}
                  className={btnPrimaryCls}
                >
                  <Sparkles className="w-4 h-4" />
                  {recLoading ? 'Analyzing...' : 'Generate Plan'}
                </button>
              </div>
            ) : (
              <div className="grid sm:grid-cols-3 gap-3.5">
                {recs.map((r, i) => (
                  <div
                    key={i}
                    className="p-4 rounded-xl bg-white dark:bg-[#142C2B] border border-[#142C2B]/8 dark:border-[#E3EAE3]/10"
                  >
                    <div className="text-xs font-semibold text-[#287C68] dark:text-[#D9A85B] mb-1">
                      0{i + 1}. {r.title}
                    </div>
                    <p className="text-sm font-medium text-[#142C2B] dark:text-[#F4F1E8]">
                      {r.action}
                    </p>
                    <p className="mt-1.5 text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/62">
                      {r.reason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right Sidebar Insights */}
        <div className="lg:col-span-4 space-y-5">
          {/* Achievement Progress */}
          <Card surface="forest">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#D9A85B]" />
                <h2 className="font-display text-base font-bold text-[#F4F1E8]">
                  Achievement Progress
                </h2>
              </div>
              <Link to="/achievements" className="text-xs font-medium text-[#D9A85B] hover:underline">
                View All
              </Link>
            </div>
            <div className="flex items-center gap-4">
              <ProgressRing
                value={progressPct}
                size={68}
                strokeWidth={6}
                color="#D9A85B"
                trackColor="rgba(255,255,255,0.12)"
                label={`Lv ${level}`}
              />
              <div className="min-w-0 flex-1">
                <div className="font-display text-lg font-bold tabular-nums text-[#F4F1E8]">
                  {profile?.xp || 0} XP
                </div>
                <div className="text-xs text-[#E3EAE3]/70 tabular-nums mt-0.5">
                  {nextLevelXp - (profile?.xp || 0)} XP to Level {level + 1}
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full bg-[#D9A85B] rounded-full transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="mt-4 pt-3.5 border-t border-white/10 flex items-center justify-between text-xs text-[#E3EAE3]/75 tabular-nums">
              <span>Current streak: {profile?.currentStreak || 0} days</span>
              <span>Longest: {profile?.longestStreak || 0}d</span>
            </div>
          </Card>

          {/* Upcoming Examinations */}
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                Upcoming Examinations
              </h2>
              <Link to="/planner" className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline">
                Manage
              </Link>
            </div>
            {exams.length === 0 ? (
              <p className="text-sm text-[#263A35]/65 dark:text-[#E3EAE3]/62">
                No upcoming exams recorded. Add exam dates in the Study Planner.
              </p>
            ) : (
              <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                {exams.map((ex) => (
                  <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#142C2B] dark:text-[#F4F1E8] truncate">
                        {ex.subjectName}
                      </div>
                      <div className="text-xs text-[#263A35]/60 dark:text-[#E3EAE3]/55">
                        {ex.examType}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#287C68] dark:text-[#D9A85B] shrink-0">
                      {ex.examDate}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Weak Topics */}
          <Card>
            <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-3">
              Weak Topics Detected
            </h2>
            {metrics.weakTopics.length === 0 ? (
              <p className="text-sm text-[#263A35]/65 dark:text-[#E3EAE3]/62">
                Complete quizzes in Quiz Studio to identify concepts that need extra revision.
              </p>
            ) : (
              <ul className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10 text-sm">
                {metrics.weakTopics.map((topic) => (
                  <li key={topic} className="flex items-center justify-between py-2.5 gap-2">
                    <span className="truncate">{topic}</span>
                    <Link
                      to={`/mentor?topic=${encodeURIComponent(topic)}`}
                      className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline shrink-0"
                    >
                      Revise
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Recent Activity */}
          <Card>
            <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-3">
              Recent Activities
            </h2>
            {logs.length === 0 ? (
              <p className="text-sm text-[#263A35]/65 dark:text-[#E3EAE3]/62">
                Your learning milestones will appear here as you study.
              </p>
            ) : (
              <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10 text-xs">
                {logs.map((entry) => (
                  <div key={entry.id} className="py-2.5">
                    <div className="font-semibold text-[#142C2B] dark:text-[#F4F1E8]">
                      {entry.action}
                    </div>
                    <div className="text-[#263A35]/65 dark:text-[#E3EAE3]/60 mt-0.5">
                      {entry.detail}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
