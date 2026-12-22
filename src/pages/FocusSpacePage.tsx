import { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { Play, Pause, RotateCcw, Check } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { awardXpAndStreak, recordActivityLog, tryUnlockBadge } from '../lib/gamification';
import { Card, PageHeader, StatTile } from '../components/ui';
import { XP_RULES, type FocusSessionItem } from '../lib/types';
import focusSanctuaryImg from '../assets/images/focus_sanctuary_1797944147307.jpg';

type FocusMode = FocusSessionItem['mode'];

const MODES: { id: FocusMode; label: string; minutes: number }[] = [
  { id: 'focus-25', label: 'Focus (25m)', minutes: 25 },
  { id: 'short-break-5', label: 'Break (5m)', minutes: 5 },
  { id: 'long-break-15', label: 'Long Break (15m)', minutes: 15 },
  { id: 'custom', label: 'Custom', minutes: 45 },
];

export function FocusSpacePage() {
  const { user, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<FocusMode>('focus-25');
  const [customMinutes, setCustomMinutes] = useState(45);
  const [subjectName, setSubjectName] = useState('General Study');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [logging, setLogging] = useState(false);
  const [sessions, setSessions] = useState<FocusSessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const completingRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    let active = true;
    async function load() {
      setLoadingSessions(true);
      setLoadError('');
      try {
        const snap = await getDocs(
          query(collection(db, 'focusSessions'), where('ownerId', '==', uid), limit(100))
        );
        if (!active) return;
        setSessions(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<FocusSessionItem, 'id'>) }))
            .sort((a, b) => (b.completedAt?.toMillis?.() ?? 0) - (a.completedAt?.toMillis?.() ?? 0))
        );
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load your focus session history.'
        );
      } finally {
        if (active) setLoadingSessions(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user, reloadKey]);

  const activeMinutes =
    mode === 'custom'
      ? Math.min(180, Math.max(1, Number.isFinite(customMinutes) ? Math.round(customMinutes) : 45))
      : MODES.find((m) => m.id === mode)?.minutes || 25;

  const isFocusMode = mode === 'focus-25' || mode === 'custom';

  useEffect(() => {
    setRunning(false);
    setSecondsLeft(activeMinutes * 60);
    setElapsedSeconds(0);
  }, [mode, activeMinutes]);

  useEffect(() => {
    if (!running) return;
    if (secondsLeft <= 0) {
      setRunning(false);
      void logCompletedSession(true);
      return;
    }
    const timer = setTimeout(() => {
      setSecondsLeft((s) => s - 1);
      setElapsedSeconds((e) => e + 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [running, secondsLeft]);

  const logCompletedSession = async (timerFinished = false) => {
    if (!user || completingRef.current) return;

    const realElapsed = timerFinished ? activeMinutes * 60 : elapsedSeconds;
    const qualifiedForFocusXp =
      isFocusMode && (timerFinished || realElapsed >= XP_RULES.focusEarlyMinSeconds);

    if (isFocusMode && !timerFinished && realElapsed < 60) {
      showToast(
        'Start the timer and focus for at least 5 minutes to earn XP and log a genuine focus block.',
        'info'
      );
      return;
    }

    const loggedMinutes = timerFinished
      ? activeMinutes
      : Math.max(1, Math.floor(realElapsed / 60));

    completingRef.current = true;
    setLogging(true);
    setRunning(false);
    try {
      const payload = {
        ownerId: user.uid,
        subjectName: (subjectName.trim() || 'General Study').slice(0, 140),
        mode,
        durationMinutes: loggedMinutes,
        completedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'focusSessions'), payload);
      const nextSessions = [{ id: ref.id, ...payload, completedAt: undefined }, ...sessions];
      setSessions(nextSessions);

      if (qualifiedForFocusXp) {
        const computedXp = timerFinished
          ? Math.min(XP_RULES.focusMaxXp, Math.max(XP_RULES.focusMinXp, loggedMinutes))
          : Math.min(XP_RULES.focusMaxXp, Math.max(5, loggedMinutes));

        const res = await awardXpAndStreak(user.uid, computedXp, {
          activityKey: `focus_${ref.id}`,
          label: `Focus (${loggedMinutes}m): ${payload.subjectName}`.slice(0, 120),
        });
        await tryUnlockBadge(user.uid, 'first-spark').catch(() => {});
        const focusBlocks = nextSessions.filter((s) => s.mode === 'focus-25' || s.mode === 'custom');
        const totalMinsAfter = focusBlocks.reduce((sum, s) => sum + s.durationMinutes, 0);
        if (focusBlocks.length >= 5) {
          await tryUnlockBadge(user.uid, 'focus-master').catch(() => {});
        }
        if (totalMinsAfter >= 300) {
          await tryUnlockBadge(user.uid, 'deep-focus-300m').catch(() => {});
        }
        await recordActivityLog(
          user.uid,
          'student',
          'Focus Session Completed',
          `${loggedMinutes}m on ${payload.subjectName}`
        );
        if (res.awarded) {
          showToast(
            res.leveledUp
              ? `Focus logged! +${res.xpAwarded} XP — Level ${res.newLevel} reached.`
              : `Focus session logged (${loggedMinutes}m)! +${res.xpAwarded} XP awarded.`,
            'success'
          );
          await refreshProfile().catch(() => {});
        } else {
          showToast(`Focus session logged (${loggedMinutes}m).`, 'success');
        }
      } else if (isFocusMode) {
        showToast(
          `Logged ${loggedMinutes}m focus block. Focus XP requires completing the timer or at least 5 elapsed minutes.`,
          'info'
        );
      } else {
        showToast('Break session logged.', 'success');
      }

      setSecondsLeft(activeMinutes * 60);
      setElapsedSeconds(0);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'focusSessions');
    } finally {
      setLogging(false);
      completingRef.current = false;
    }
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const elapsedMins = Math.floor(elapsedSeconds / 60);
  const elapsedRemSecs = elapsedSeconds % 60;
  const totalFocusMins = sessions
    .filter((s) => s.mode === 'focus-25' || s.mode === 'custom')
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  return (
    <div>
      <PageHeader
        title="NEXORA Focus Space"
        subtitle="A calm, distraction-free study sanctuary. Completed focus blocks persist to your academic record and award verified XP."
      />

      {/* Sanctuary Visual Banner + Timer */}
      <div className="relative rounded-2xl overflow-hidden bg-[#142C2B] text-[#F4F1E8] mb-6">
        <img
          src={focusSanctuaryImg}
          alt="Calm botanical study sanctuary desk"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#142C2B]/70 to-[#142C2B]/90" />

        <div className="relative z-10 p-8 sm:p-12 flex flex-col items-center text-center">
          <div className="flex flex-wrap justify-center gap-1.5 p-1 bg-white/10 rounded-lg mb-8">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mode === m.id ? 'bg-[#D9A85B] text-[#142C2B]' : 'text-[#E3EAE3] hover:bg-white/10'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="font-mono text-6xl sm:text-8xl font-semibold tracking-tight tabular-nums text-[#F4F1E8]">
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </div>
          {isFocusMode && (
            <p className="mt-2 text-xs text-[#E3EAE3]/75 tabular-nums">
              Elapsed: {String(elapsedMins).padStart(2, '0')}:{String(elapsedRemSecs).padStart(2, '0')} ·{' '}
              {elapsedSeconds >= XP_RULES.focusEarlyMinSeconds
                ? 'Eligible for verified focus XP'
                : 'Focus 5+ min or finish timer to earn XP'}
            </p>
          )}

          <div className="mt-6 flex flex-wrap justify-center gap-3 w-full max-w-md">
            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="Subject focus"
              className="flex-1 min-w-[180px] px-3.5 py-2.5 rounded-lg bg-white/10 border border-white/20 text-sm text-white placeholder:text-white/55 focus:outline-none focus:border-[#D9A85B]"
            />
            {mode === 'custom' && (
              <input
                type="number"
                min={1}
                max={180}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Number(e.target.value))}
                aria-label="Custom minutes"
                className="w-24 px-3 py-2.5 rounded-lg bg-white/10 border border-white/20 text-sm text-white tabular-nums"
              />
            )}
          </div>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="inline-flex items-center gap-2 px-7 py-3 rounded-lg bg-[#287C68] hover:bg-[#206655] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {running ? 'Pause' : 'Start Focus'}
            </button>
            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setSecondsLeft(activeMinutes * 60);
                setElapsedSeconds(0);
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
            <button
              type="button"
              disabled={logging}
              onClick={() => void logCompletedSession(false)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#D9A85B] hover:bg-[#C5954A] disabled:opacity-60 text-[#142C2B] text-sm font-semibold transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {logging ? 'Saving...' : 'Complete & Log'}
            </button>
          </div>
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        <StatTile label="Total Focus Minutes" value={totalFocusMins} tone="emerald" />
        <StatTile label="Completed Sessions" value={sessions.length} tone="gold" />
        <StatTile label="Focus Hours" value={(totalFocusMins / 60).toFixed(1)} />
      </div>

      <Card>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-base font-bold">Session History</h2>
          {loadError && (
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
        {loadingSessions ? (
          <p className="text-sm text-[#263A35]/65 dark:text-[#E3EAE3]/65">
            Loading your focus sessions...
          </p>
        ) : loadError ? (
          <div className="rounded-xl border border-red-300/60 dark:border-red-500/30 bg-red-50/70 dark:bg-red-950/25 px-4 py-3 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-[#263A35]/65 dark:text-[#E3EAE3]/65">
            No completed sessions logged yet. Start your first Pomodoro above.
          </p>
        ) : (
          <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
            {sessions.slice(0, 12).map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium">{s.subjectName}</span>
                  <span className="text-xs text-[#263A35]/60 dark:text-[#E3EAE3]/60 ml-2">
                    · {s.mode}
                  </span>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#287C68] dark:text-[#D9A85B]">
                  {s.durationMinutes} min
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
