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
import { Plus, Sparkles, CheckCircle2, Trash2, RefreshCw } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { apiPost } from '../lib/api';
import { tryUnlockBadge, recordActivityLog } from '../lib/gamification';
import { MarkdownView } from '../components/MarkdownView';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  Card,
  EmptyState,
  inputCls,
  LoadingBlock,
  PageHeader,
  StatTile,
} from '../components/ui';
import type { BacklogItem } from '../lib/types';

export function BacklogsPage() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<BacklogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [planningId, setPlanningId] = useState<string | null>(null);

  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [originalSemester, setOriginalSemester] = useState(1);
  const [attemptCount, setAttemptCount] = useState(1);
  const [nextExamDate, setNextExamDate] = useState('');
  const [weakTopics, setWeakTopics] = useState('');
  const [preparationNotes, setPreparationNotes] = useState('');

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    async function load() {
      setLoading(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'backlogs'), where('ownerId', '==', uid), limit(40))
        );
        setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BacklogItem, 'id'>) })));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [user]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !subjectCode.trim() || !subjectName.trim()) return;
    try {
      const payload = {
        ownerId: user.uid,
        subjectCode: subjectCode.trim().toUpperCase().slice(0, 32),
        subjectName: subjectName.trim().slice(0, 140),
        originalSemester: Number(originalSemester),
        attemptCount: Number(attemptCount),
        attemptHistory: `Recorded ${attemptCount} attempt(s)`,
        status: 'pending' as const,
        nextExamDate: nextExamDate.slice(0, 24),
        weakTopics: weakTopics.trim().slice(0, 1000),
        recoveryPlan: '',
        preparationNotes: preparationNotes.trim().slice(0, 3000),
        progressPercent: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'backlogs'), payload);
      setItems((prev) => [{ id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined }, ...prev]);
      setSubjectCode('');
      setSubjectName('');
      setWeakTopics('');
      setPreparationNotes('');
      setShowAdd(false);
      showToast('Backlog added for recovery tracking.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'backlogs');
    }
  };

  const generatePlan = async (item: BacklogItem) => {
    setPlanningId(item.id);
    try {
      const res = await apiPost<{ plan: string }>('/api/ai/backlog-plan', {
        subjectName: item.subjectName,
        subjectCode: item.subjectCode,
        originalSemester: item.originalSemester,
        attemptCount: item.attemptCount,
        weakTopics: item.weakTopics || '',
        nextExamDate: item.nextExamDate || undefined,
        dailyHours: profile?.dailyStudyHours || 2,
      });
      await updateDoc(doc(db, 'backlogs', item.id), {
        recoveryPlan: res.plan.slice(0, 6000),
        updatedAt: serverTimestamp(),
      });
      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, recoveryPlan: res.plan.slice(0, 6000) } : x))
      );
      showToast('Recovery plan generated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to generate recovery plan.', 'error');
    } finally {
      setPlanningId(null);
    }
  };

  const updateProgress = async (item: BacklogItem, pct: number) => {
    try {
      await updateDoc(doc(db, 'backlogs', item.id), {
        progressPercent: pct,
        updatedAt: serverTimestamp(),
      });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, progressPercent: pct } : x)));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `backlogs/${item.id}`);
    }
  };

  const markCleared = async (item: BacklogItem) => {
    if (!user) return;
    try {
      const clearedAt = new Date().toISOString().slice(0, 10);
      await updateDoc(doc(db, 'backlogs', item.id), {
        status: 'cleared',
        progressPercent: 100,
        clearedAt,
        updatedAt: serverTimestamp(),
      });
      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id ? { ...x, status: 'cleared', progressPercent: 100, clearedAt } : x
        )
      );
      await tryUnlockBadge(user.uid, 'backlog-breakthrough');
      await recordActivityLog(user.uid, 'student', 'Backlog Cleared', `${item.subjectName} (${item.subjectCode})`);
      showToast('Congratulations! Backlog marked cleared.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `backlogs/${item.id}`);
    }
  };

  const removeItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'backlogs', id));
      setItems((prev) => prev.filter((x) => x.id !== id));
      showToast('Backlog entry removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `backlogs/${id}`);
    }
  };

  const active = items.filter((b) => b.status === 'pending').length;
  const cleared = items.filter((b) => b.status === 'cleared').length;
  const avgProgress =
    items.length > 0 ? Math.round(items.reduce((s, b) => s + b.progressPercent, 0) / items.length) : 0;

  return (
    <div>
      <PageHeader
        title="Backlog Recovery"
        subtitle="Turn pending arrears into structured, step-by-step recovery plans powered by your weak-topic diagnostics."
        action={
          <button type="button" onClick={() => setShowAdd((s) => !s)} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            Record Backlog
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
        <StatTile label="Active Backlogs" value={active} tone={active > 0 ? 'warning' : 'emerald'} />
        <StatTile label="Cleared Backlogs" value={cleared} tone="emerald" />
        <StatTile label="Total Recorded" value={items.length} />
        <StatTile label="Avg Recovery Progress" value={`${avgProgress}%`} tone="gold" />
      </div>

      {showAdd && (
        <Card className="mb-6">
          <form onSubmit={handleAdd} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Subject Code</label>
              <input
                type="text"
                required
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
                placeholder="MA3251"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Subject Name</label>
              <input
                type="text"
                required
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Engineering Mathematics II"
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Orig. Sem</label>
                <select
                  value={originalSemester}
                  onChange={(e) => setOriginalSemester(Number(e.target.value))}
                  className={inputCls}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Attempts</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={attemptCount}
                  onChange={(e) => setAttemptCount(Number(e.target.value))}
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Next Exam Date</label>
              <input
                type="date"
                value={nextExamDate}
                onChange={(e) => setNextExamDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Weak Topics</label>
              <input
                type="text"
                value={weakTopics}
                onChange={(e) => setWeakTopics(e.target.value)}
                placeholder="e.g. Vector Calculus, Complex Integration"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium mb-1">Preparation Notes</label>
              <textarea
                rows={2}
                value={preparationNotes}
                onChange={(e) => setPreparationNotes(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className={btnSecondaryCls}>
                Cancel
              </button>
              <button type="submit" className={btnPrimaryCls}>
                Save Backlog
              </button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <LoadingBlock label="Loading backlog records..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<RefreshCw className="w-6 h-6" />}
          title="No backlogs recorded"
          description="You have a clean slate. If you ever need to plan an arrear recovery, record the subject here to build a structured study roadmap."
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <Card key={item.id}>
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
                <div>
                  <div className="text-xs font-mono text-[#287C68] dark:text-[#D9A85B]">
                    {item.subjectCode} · Original Sem {item.originalSemester} · {item.attemptCount} attempt(s)
                  </div>
                  <h2 className="font-display text-lg font-bold mt-0.5">{item.subjectName}</h2>
                  <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 mt-1">
                    Status: <strong>{item.status === 'cleared' ? `Cleared (${item.clearedAt})` : 'Pending'}</strong>
                    {item.nextExamDate ? ` · Next Exam: ${item.nextExamDate}` : ''}
                    {item.weakTopics ? ` · Weak Topics: ${item.weakTopics}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {item.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        disabled={planningId === item.id}
                        onClick={() => generatePlan(item)}
                        className={btnSecondaryCls}
                      >
                        <Sparkles className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
                        {planningId === item.id ? 'Creating Plan...' : 'Generate Recovery Plan'}
                      </button>
                      <button type="button" onClick={() => markCleared(item)} className={btnPrimaryCls}>
                        <CheckCircle2 className="w-4 h-4" />
                        Mark Cleared
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label="Delete backlog"
                    className="p-2 rounded-lg text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span>Preparation Progress</span>
                  <span className="tabular-nums font-semibold">{item.progressPercent}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={item.status === 'cleared'}
                  value={item.progressPercent}
                  onChange={(e) => updateProgress(item, Number(e.target.value))}
                  className="w-full accent-[#287C68]"
                />
              </div>

              {item.recoveryPlan && (
                <div className="mt-5 p-4 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/8 dark:border-[#E3EAE3]/10">
                  <MarkdownView content={item.recoveryPlan} />
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
