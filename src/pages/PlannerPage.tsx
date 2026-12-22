import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Plus, Sparkles, CheckCircle2, Circle, Trash2, Calendar } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { apiPost } from '../lib/api';
import { awardXpAndStreak, recordActivityLog, tryUnlockBadge } from '../lib/gamification';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  Card,
  EmptyState,
  inputCls,
  LoadingBlock,
  PageHeader,
} from '../components/ui';
import {
  todayIso,
  XP_RULES,
  type BacklogItem,
  type ExamCalendarEntry,
  type StudyTaskItem,
  type SubjectItem,
} from '../lib/types';

export function PlannerPage() {
  const { user, profile, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [tasks, setTasks] = useState<StudyTaskItem[]>([]);
  const [exams, setExams] = useState<ExamCalendarEntry[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [backlogs, setBacklogs] = useState<BacklogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [dailyHours, setDailyHours] = useState(profile?.dailyStudyHours || 3);
  const [blockMinutes, setBlockMinutes] = useState(45);
  const [generating, setGenerating] = useState(false);

  // Manual task form
  const [taskSubject, setTaskSubject] = useState('');
  const [taskTopic, setTaskTopic] = useState('');
  const [taskDate, setTaskDate] = useState(todayIso());
  const [taskDuration, setTaskDuration] = useState(45);
  const [taskPriority, setTaskPriority] = useState<StudyTaskItem['priority']>('syllabus');

  // Exam form
  const [examSubject, setExamSubject] = useState('');
  const [examDate, setExamDate] = useState('');
  const [examType, setExamType] = useState<ExamCalendarEntry['examType']>('Internal');

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const [tSnap, exOwn, exOff, sOwn, sOff, bSnap] = await Promise.all([
          getDocs(query(collection(db, 'studyTasks'), where('ownerId', '==', uid), limit(80))),
          getDocs(query(collection(db, 'examCalendar'), where('ownerId', '==', uid), limit(30))),
          getDocs(query(collection(db, 'examCalendar'), where('isOfficial', '==', true), limit(30))),
          getDocs(query(collection(db, 'subjects'), where('ownerId', '==', uid), limit(30))),
          getDocs(query(collection(db, 'subjects'), where('isOfficial', '==', true), limit(30))),
          getDocs(query(collection(db, 'backlogs'), where('ownerId', '==', uid), limit(20))),
        ]);
        if (!active) return;
        setTasks(
          tSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<StudyTaskItem, 'id'>) }))
            .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
        );
        const exMap = new Map<string, ExamCalendarEntry>();
        exOwn.docs.forEach((d) => exMap.set(d.id, { id: d.id, ...(d.data() as Omit<ExamCalendarEntry, 'id'>) }));
        exOff.docs.forEach((d) => exMap.set(d.id, { id: d.id, ...(d.data() as Omit<ExamCalendarEntry, 'id'>) }));
        setExams(Array.from(exMap.values()).sort((a, b) => a.examDate.localeCompare(b.examDate)));

        const sMap = new Map<string, SubjectItem>();
        sOwn.docs.forEach((d) => sMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
        sOff.docs.forEach((d) => sMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
        setSubjects(Array.from(sMap.values()));

        setBacklogs(bSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BacklogItem, 'id'>) })));
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load your study planner records.'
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

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !taskSubject.trim() || !taskTopic.trim()) return;
    try {
      const payload = {
        ownerId: user.uid,
        subjectName: taskSubject.trim().slice(0, 140),
        topic: taskTopic.trim().slice(0, 200),
        scheduledDate: taskDate,
        durationMinutes: Number(taskDuration),
        priority: taskPriority,
        status: 'pending' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'studyTasks'), payload);
      setTasks((prev) =>
        [...prev, { id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined }].sort(
          (a, b) => a.scheduledDate.localeCompare(b.scheduledDate)
        )
      );
      setTaskTopic('');
      showToast('Task added to planner.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'studyTasks');
    }
  };

  const handleAddExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !examSubject.trim() || !examDate) return;
    try {
      const payload = {
        ownerId: user.uid,
        subjectName: examSubject.trim().slice(0, 140),
        examDate,
        examType,
        isOfficial: false,
        createdAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'examCalendar'), payload);
      setExams((prev) =>
        [...prev, { id: ref.id, ...payload, createdAt: undefined }].sort((a, b) =>
          a.examDate.localeCompare(b.examDate)
        )
      );
      setExamSubject('');
      setExamDate('');
      showToast('Exam date added.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'examCalendar');
    }
  };

  const toggleTask = async (task: StudyTaskItem) => {
    if (!user) return;
    const next: StudyTaskItem['status'] = task.status === 'completed' ? 'pending' : 'completed';
    try {
      await updateDoc(doc(db, 'studyTasks', task.id), {
        status: next,
        updatedAt: serverTimestamp(),
      });
      const nextTasks = tasks.map((t) => (t.id === task.id ? { ...t, status: next } : t));
      setTasks(nextTasks);
      if (next === 'completed') {
        const res = await awardXpAndStreak(user.uid, XP_RULES.studyTask, {
          activityKey: `task_${task.id}`,
          label: `Task: ${task.subjectName} — ${task.topic}`.slice(0, 120),
        });
        await tryUnlockBadge(user.uid, 'first-spark').catch(() => {});
        const completedCount = nextTasks.filter((t) => t.status === 'completed').length;
        if (completedCount >= 10) await tryUnlockBadge(user.uid, 'task-finisher-10').catch(() => {});
        if (completedCount >= 25) await tryUnlockBadge(user.uid, 'study-planner-25').catch(() => {});
        if (res.awarded) {
          await recordActivityLog(user.uid, 'student', 'Study Task Completed', `${task.subjectName}: ${task.topic}`);
          showToast(
            res.leveledUp
              ? `Task completed! +${res.xpAwarded} XP — Level ${res.newLevel} reached.`
              : `Task completed! +${res.xpAwarded} XP awarded.`,
            'success'
          );
          await refreshProfile().catch(() => {});
        } else if (res.duplicate) {
          showToast('Task marked completed. XP for this task was already claimed.', 'info');
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `studyTasks/${task.id}`);
    }
  };

  const deleteTask = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'studyTasks', id));
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `studyTasks/${id}`);
    }
  };

  const rescheduleTask = async (task: StudyTaskItem, newDate: string) => {
    try {
      await updateDoc(doc(db, 'studyTasks', task.id), {
        scheduledDate: newDate,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
      setTasks((prev) =>
        prev
          .map((t) => (t.id === task.id ? { ...t, scheduledDate: newDate, status: 'pending' as const } : t))
          .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
      );
      showToast('Task rescheduled.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `studyTasks/${task.id}`);
    }
  };

  const generatePlan = async () => {
    if (!user) return;
    setGenerating(true);
    try {
      const pendingBacklogs = backlogs.filter((b) => b.status === 'pending');
      const missed = tasks.filter(
        (t) => t.status === 'missed' || (t.status === 'pending' && t.scheduledDate < todayIso())
      );

      const res = await apiPost<{
        summary: string;
        tasks: {
          subjectName: string;
          topic: string;
          scheduledDate: string;
          durationMinutes: number;
          priority: StudyTaskItem['priority'];
          notes: string;
        }[];
      }>('/api/ai/study-plan', {
        dailyHours: Number(dailyHours),
        preferredSessionMinutes: Number(blockMinutes),
        startDate: todayIso(),
        days: 5,
        subjects: subjects.map((s) => s.name),
        exams: exams.map((e) => ({
          subjectName: e.subjectName,
          examDate: e.examDate,
          examType: e.examType,
        })),
        backlogs: pendingBacklogs.map((b) => ({
          subjectName: b.subjectName,
          weakTopics: b.weakTopics || '',
          nextExamDate: b.nextExamDate || '',
        })),
        weakTopics: pendingBacklogs
          .flatMap((b) => (b.weakTopics || '').split(','))
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 15),
        missedTasks: missed.map((t) => ({ subjectName: t.subjectName, topic: t.topic })),
      });

      const created: StudyTaskItem[] = [];
      for (const item of (res.tasks || []).slice(0, 15)) {
        const payload = {
          ownerId: user.uid,
          subjectName: item.subjectName.slice(0, 140),
          topic: item.topic.slice(0, 200),
          scheduledDate: item.scheduledDate || todayIso(),
          durationMinutes: Math.min(240, Math.max(15, Number(item.durationMinutes) || 45)),
          priority: item.priority,
          status: 'pending' as const,
          notes: (item.notes || '').slice(0, 600),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const ref = await addDoc(collection(db, 'studyTasks'), payload);
        created.push({ id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined });
      }

      if (res.summary) {
        await addDoc(collection(db, 'studySchedules'), {
          ownerId: user.uid,
          title: `Adaptive Plan (${todayIso()})`,
          dailyHours: Number(dailyHours),
          summary: res.summary.slice(0, 4000),
          createdAt: serverTimestamp(),
        });
      }

      setTasks((prev) =>
        [...prev, ...created].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
      );
      showToast(`Added ${created.length} prioritized study tasks.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to generate study plan.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Adaptive Study Planner"
        subtitle="Prioritizes upcoming examinations, backlogs, weak topics, incomplete syllabus, and revision inside your available daily hours."
      />

      {loadError && (
        <div className="mb-5 rounded-xl border border-red-300/60 dark:border-red-500/30 bg-red-50/70 dark:bg-red-950/25 px-4 py-3 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="text-xs font-semibold underline shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Generator Bar */}
      <Card className="mb-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="grid grid-cols-2 gap-3 flex-1 max-w-md">
            <div>
              <label className="block text-xs font-medium mb-1">Daily Hours Available</label>
              <input
                type="number"
                min={0.5}
                max={14}
                step={0.5}
                value={dailyHours}
                onChange={(e) => setDailyHours(Number(e.target.value))}
                className={`${inputCls} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Session Block (min)</label>
              <input
                type="number"
                min={20}
                max={120}
                step={5}
                value={blockMinutes}
                onChange={(e) => setBlockMinutes(Number(e.target.value))}
                className={`${inputCls} tabular-nums`}
              />
            </div>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={generatePlan}
            className={btnPrimaryCls}
          >
            <Sparkles className="w-4 h-4" />
            {generating ? 'Generating 5-Day Plan...' : 'Auto-Generate Adaptive Plan'}
          </button>
        </div>
      </Card>

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-5">
          {/* Manual Task Creator */}
          <Card>
            <h2 className="font-display text-base font-bold mb-3">Add Study Task</h2>
            <form onSubmit={handleAddTask} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                required
                placeholder="Subject"
                value={taskSubject}
                onChange={(e) => setTaskSubject(e.target.value)}
                className={inputCls}
              />
              <input
                required
                placeholder="Topic / Chapter"
                value={taskTopic}
                onChange={(e) => setTaskTopic(e.target.value)}
                className={inputCls}
              />
              <input
                type="date"
                value={taskDate}
                onChange={(e) => setTaskDate(e.target.value)}
                className={inputCls}
              />
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as StudyTaskItem['priority'])}
                className={inputCls}
              >
                <option value="exam">Exam</option>
                <option value="backlog">Backlog</option>
                <option value="weak-topic">Weak Topic</option>
                <option value="syllabus">Syllabus</option>
                <option value="revision">Revision</option>
              </select>
              <button type="submit" className={btnPrimaryCls}>
                <Plus className="w-4 h-4" />
                Add
              </button>
            </form>
          </Card>

          {/* Task Schedule */}
          <Card>
            <h2 className="font-display text-base font-bold mb-4">Scheduled Tasks</h2>
            {loading ? (
              <LoadingBlock />
            ) : tasks.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-6 h-6" />}
                title="No study tasks yet"
                description="Add a task above or generate a 5-day adaptive schedule."
              />
            ) : (
              <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                {tasks.map((t) => {
                  const overdue = t.status === 'pending' && t.scheduledDate < todayIso();
                  return (
                    <div key={t.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => toggleTask(t)}
                          aria-label="Toggle task completion"
                          className="mt-0.5 text-[#287C68] dark:text-[#D9A85B] cursor-pointer"
                        >
                          {t.status === 'completed' ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Circle className="w-5 h-5" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-medium ${
                              t.status === 'completed' ? 'line-through opacity-60' : ''
                            }`}
                          >
                            {t.topic}
                          </div>
                          <div className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/60 mt-0.5">
                            {t.subjectName} · {t.durationMinutes} min · {t.priority}
                            {overdue ? ' · Overdue' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="date"
                          value={t.scheduledDate}
                          onChange={(e) => rescheduleTask(t, e.target.value)}
                          aria-label="Reschedule date"
                          className="text-xs px-2 py-1 rounded border border-[#142C2B]/15 dark:border-[#E3EAE3]/15 bg-transparent tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => deleteTask(t.id)}
                          aria-label="Delete task"
                          className="p-1.5 text-[#263A35]/45 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Exam Calendar Sidebar */}
        <div className="lg:col-span-4 space-y-5">
          <Card>
            <h2 className="font-display text-base font-bold mb-3">Exam Calendar</h2>
            <form onSubmit={handleAddExam} className="space-y-2.5 mb-5">
              <input
                required
                placeholder="Exam subject name"
                value={examSubject}
                onChange={(e) => setExamSubject(e.target.value)}
                className={inputCls}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className={inputCls}
                />
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as ExamCalendarEntry['examType'])}
                  className={inputCls}
                >
                  <option value="Internal">Internal</option>
                  <option value="Semester">Semester</option>
                  <option value="Backlog">Backlog</option>
                  <option value="Practical">Practical</option>
                </select>
              </div>
              <button type="submit" className={`${btnSecondaryCls} w-full`}>
                <Plus className="w-4 h-4" />
                Add Exam Date
              </button>
            </form>

            {exams.length === 0 ? (
              <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                No exam dates scheduled yet.
              </p>
            ) : (
              <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                {exams.map((ex) => (
                  <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{ex.subjectName}</div>
                      <div className="opacity-65">
                        {ex.examType} · {ex.isOfficial ? 'Official' : 'Personal'}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-[#287C68] dark:text-[#D9A85B]">
                      {ex.examDate}
                    </span>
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
