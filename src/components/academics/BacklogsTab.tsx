import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Check,
  CheckCircle2,
  History,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { apiPost } from '../../lib/api';
import { recordActivityLog, tryUnlockBadge } from '../../lib/gamification';
import { MarkdownView } from '../MarkdownView';
import { btnPrimaryCls, btnSecondaryCls, Card, EmptyState, inputCls, StatTile } from '../ui';
import type { BacklogItem, SubjectItem } from '../../lib/types';
import { parseAttemptHistory, serializeAttemptHistory, type AttemptHistoryEntry } from './typesAndHelpers';

interface BacklogsTabProps {
  backlogs: BacklogItem[];
  setBacklogs: React.Dispatch<React.SetStateAction<BacklogItem[]>>;
  subjects: SubjectItem[];
  canWrite: boolean;
  prefill?: { subjectCode: string; subjectName: string; semester: number } | null;
  onClearPrefill?: () => void;
}

export function BacklogsTab({
  backlogs,
  setBacklogs,
  subjects,
  canWrite,
  prefill,
  onClearPrefill,
}: BacklogsTabProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [showAdd, setShowAdd] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'cleared'>('all');
  const [search, setSearch] = useState('');
  const [planningId, setPlanningId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add form
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [originalSemester, setOriginalSemester] = useState(profile?.semester || 1);
  const [attemptCount, setAttemptCount] = useState(1);
  const [nextExamDate, setNextExamDate] = useState('');
  const [weakTopics, setWeakTopics] = useState('');
  const [preparationNotes, setPreparationNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit backlog state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNextExamDate, setEditNextExamDate] = useState('');
  const [editWeakTopics, setEditWeakTopics] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Record previous/new attempt state
  const [attemptTargetId, setAttemptTargetId] = useState<string | null>(null);
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attResult, setAttResult] = useState<AttemptHistoryEntry['result']>('Fail');
  const [attNote, setAttNote] = useState('');

  useEffect(() => {
    if (prefill) {
      setSubjectCode(prefill.subjectCode);
      setSubjectName(prefill.subjectName);
      setOriginalSemester(prefill.semester);
      setShowAdd(true);
      onClearPrefill?.();
    }
  }, [prefill, onClearPrefill]);

  const applySubjectPreset = (subjId: string) => {
    const found = subjects.find((s) => s.id === subjId);
    if (!found) return;
    setSubjectCode(found.code);
    setSubjectName(found.name);
    setOriginalSemester(found.semester);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !subjectCode.trim() || !subjectName.trim()) return;
    if (!canWrite) {
      showToast('Verify your email address to save backlog records.', 'error');
      return;
    }
    const count = Math.min(20, Math.max(1, Number(attemptCount) || 1));
    const initialHistory: AttemptHistoryEntry[] = [
      {
        attemptNumber: 1,
        date: new Date().toISOString().slice(0, 10),
        result: 'Fail',
        note: `Recorded initial status (${count} attempt${count === 1 ? '' : 's'}).`,
      },
    ];

    setSaving(true);
    try {
      const payload = {
        ownerId: user.uid,
        subjectCode: subjectCode.trim().toUpperCase().slice(0, 32),
        subjectName: subjectName.trim().slice(0, 140),
        originalSemester: Number(originalSemester),
        attemptCount: count,
        attemptHistory: serializeAttemptHistory(initialHistory),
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
      setBacklogs((prev) => [{ id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined }, ...prev]);
      setSubjectCode('');
      setSubjectName('');
      setNextExamDate('');
      setWeakTopics('');
      setPreparationNotes('');
      setAttemptCount(1);
      setShowAdd(false);
      showToast('Backlog added for tracking.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'backlogs');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (item: BacklogItem) => {
    try {
      await updateDoc(doc(db, 'backlogs', item.id), {
        nextExamDate: editNextExamDate.slice(0, 24),
        weakTopics: editWeakTopics.trim().slice(0, 1000),
        preparationNotes: editNotes.trim().slice(0, 3000),
        updatedAt: serverTimestamp(),
      });
      setBacklogs((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? {
                ...x,
                nextExamDate: editNextExamDate.slice(0, 24),
                weakTopics: editWeakTopics.trim().slice(0, 1000),
                preparationNotes: editNotes.trim().slice(0, 3000),
              }
            : x
        )
      );
      setEditingId(null);
      showToast('Backlog details updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `backlogs/${item.id}`);
    }
  };

  const handleAddAttempt = async (item: BacklogItem) => {
    const existing = parseAttemptHistory(item.attemptHistory);
    const nextNum = Math.max(item.attemptCount, existing.length) + 1;
    const nextHistory: AttemptHistoryEntry[] = [
      ...existing,
      {
        attemptNumber: nextNum,
        date: attDate,
        result: attResult,
        note: attNote.trim().slice(0, 160),
      },
    ];
    const serialized = serializeAttemptHistory(nextHistory);
    const newStatus = attResult === 'Cleared' ? 'cleared' : item.status;
    const clearedAt = attResult === 'Cleared' ? attDate : item.clearedAt || '';
    const newProgress = attResult === 'Cleared' ? 100 : item.progressPercent;

    try {
      await updateDoc(doc(db, 'backlogs', item.id), {
        attemptCount: Math.min(20, nextNum),
        attemptHistory: serialized,
        status: newStatus,
        clearedAt,
        progressPercent: newProgress,
        updatedAt: serverTimestamp(),
      });
      setBacklogs((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? {
                ...x,
                attemptCount: Math.min(20, nextNum),
                attemptHistory: serialized,
                status: newStatus,
                clearedAt,
                progressPercent: newProgress,
              }
            : x
        )
      );
      setAttemptTargetId(null);
      setAttNote('');
      setAttResult('Fail');
      if (attResult === 'Cleared' && user) {
        await tryUnlockBadge(user.uid, 'backlog-breakthrough').catch(() => {});
        await recordActivityLog(user.uid, 'student', 'Backlog Cleared', `${item.subjectName} (${item.subjectCode})`).catch(() => {});
      }
      showToast('Attempt recorded.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `backlogs/${item.id}`);
    }
  };

  const toggleStatus = async (item: BacklogItem) => {
    if (!user) return;
    const clearing = item.status === 'pending';
    const nextStatus = clearing ? 'cleared' : 'pending';
    const clearedAt = clearing ? new Date().toISOString().slice(0, 10) : '';
    const nextProgress = clearing ? 100 : item.progressPercent;

    try {
      await updateDoc(doc(db, 'backlogs', item.id), {
        status: nextStatus,
        progressPercent: nextProgress,
        clearedAt,
        updatedAt: serverTimestamp(),
      });
      setBacklogs((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? { ...x, status: nextStatus, progressPercent: nextProgress, clearedAt }
            : x
        )
      );
      if (clearing) {
        await tryUnlockBadge(user.uid, 'backlog-breakthrough').catch(() => {});
        await recordActivityLog(user.uid, 'student', 'Backlog Cleared', `${item.subjectName} (${item.subjectCode})`).catch(() => {});
        showToast('Backlog marked cleared.', 'success');
      } else {
        showToast('Backlog reopened as pending.', 'info');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `backlogs/${item.id}`);
    }
  };

  const updateProgress = async (item: BacklogItem, pct: number) => {
    try {
      await updateDoc(doc(db, 'backlogs', item.id), {
        progressPercent: pct,
        updatedAt: serverTimestamp(),
      });
      setBacklogs((prev) => prev.map((x) => (x.id === item.id ? { ...x, progressPercent: pct } : x)));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `backlogs/${item.id}`);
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
      setBacklogs((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, recoveryPlan: res.plan.slice(0, 6000) } : x))
      );
      showToast('AI recovery plan generated and saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to generate recovery plan.', 'error');
    } finally {
      setPlanningId(null);
    }
  };

  const removeItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'backlogs', id));
      setBacklogs((prev) => prev.filter((x) => x.id !== id));
      setConfirmDeleteId(null);
      showToast('Backlog entry removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `backlogs/${id}`);
    }
  };

  const pendingCount = backlogs.filter((b) => b.status === 'pending').length;
  const clearedCount = backlogs.filter((b) => b.status === 'cleared').length;
  const totalAttempts = backlogs.reduce((s, b) => s + (b.attemptCount || 0), 0);
  const avgProgress =
    backlogs.length > 0
      ? Math.round(backlogs.reduce((s, b) => s + (b.progressPercent || 0), 0) / backlogs.length)
      : 0;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return backlogs
      .filter((b) => {
        if (filterStatus !== 'all' && b.status !== filterStatus) return false;
        if (!q) return true;
        return (
          b.subjectName.toLowerCase().includes(q) ||
          b.subjectCode.toLowerCase().includes(q) ||
          (b.weakTopics || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        return a.originalSemester - b.originalSemester;
      });
  }, [backlogs, filterStatus, search]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatTile label="Pending Backlogs" value={pendingCount} tone={pendingCount > 0 ? 'warning' : 'emerald'} />
        <StatTile label="Cleared Backlogs" value={clearedCount} tone="emerald" />
        <StatTile label="Recorded Attempts" value={totalAttempts} />
        <StatTile label="Avg Prep Progress" value={`${avgProgress}%`} tone="gold" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#263A35]/45 dark:text-[#E3EAE3]/45 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search backlogs by subject, code, or weak topics..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="flex gap-1 bg-[#E3EAE3]/65 dark:bg-[#142C2B] p-1 rounded-xl border border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
          {(['all', 'pending', 'cleared'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                filterStatus === st
                  ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68]'
                  : 'text-[#263A35]/75 dark:text-[#E3EAE3]/75'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setShowAdd((s) => !s)} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          {showAdd ? 'Close' : 'Record Backlog'}
        </button>
      </div>

      {showAdd && (
        <Card>
          <h3 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-4">
            Record Backlog Subject
          </h3>
          <form onSubmit={handleAdd} className="space-y-4">
            {subjects.length > 0 && (
              <div>
                <label className="block text-xs font-medium mb-1">Auto-fill from Your Subjects (Optional)</label>
                <select defaultValue="" onChange={(e) => applySubjectPreset(e.target.value)} className={inputCls}>
                  <option value="">Choose a subject...</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name} (Sem {s.semester})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Subject Code *</label>
                <input
                  type="text"
                  required
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  placeholder="Enter subject code"
                  maxLength={32}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Subject Name *</label>
                <input
                  type="text"
                  required
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="Enter subject name"
                  maxLength={140}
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
                    max={20}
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
                <label className="block text-xs font-medium mb-1">Weak Topics (comma-separated)</label>
                <input
                  type="text"
                  value={weakTopics}
                  onChange={(e) => setWeakTopics(e.target.value)}
                  placeholder="List topics to focus on"
                  maxLength={1000}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-medium mb-1">Preparation Notes</label>
                <textarea
                  rows={2}
                  value={preparationNotes}
                  onChange={(e) => setPreparationNotes(e.target.value)}
                  maxLength={3000}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className={btnSecondaryCls}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={btnPrimaryCls}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Save Backlog
              </button>
            </div>
          </form>
        </Card>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<RefreshCw className="w-6 h-6" />}
          title={backlogs.length === 0 ? 'No backlogs recorded' : 'No matching backlog entries'}
          description={
            backlogs.length === 0
              ? 'You have a clean slate. If you need to track a pending or previously cleared backlog, record it here with attempt history and recovery plans.'
              : 'Try changing the status filter or search term.'
          }
          action={
            backlogs.length === 0 ? (
              <button type="button" onClick={() => setShowAdd(true)} className={btnPrimaryCls}>
                <Plus className="w-4 h-4" />
                Record Backlog
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const historyEntries = parseAttemptHistory(item.attemptHistory);
            return (
              <Card key={item.id}>
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-mono text-[#287C68] dark:text-[#D9A85B]">
                      {item.subjectCode} · Original Sem {item.originalSemester} · {item.attemptCount} attempt
                      {item.attemptCount === 1 ? '' : 's'}
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#142C2B] dark:text-[#F4F1E8] mt-0.5">
                      {item.subjectName}
                    </h3>
                    <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-1">
                      Status:{' '}
                      <strong className={item.status === 'cleared' ? 'text-[#287C68] dark:text-[#6EC6B0]' : 'text-[#9A6B1C] dark:text-[#D9A85B]'}>
                        {item.status === 'cleared' ? `Cleared${item.clearedAt ? ` (${item.clearedAt})` : ''}` : 'Pending'}
                      </strong>
                      {item.nextExamDate ? ` · Next Exam: ${item.nextExamDate}` : ''}
                      {item.weakTopics ? ` · Weak Topics: ${item.weakTopics}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAttemptTargetId(attemptTargetId === item.id ? null : item.id);
                        setEditingId(null);
                      }}
                      className={`${btnSecondaryCls} py-2 px-3 text-xs`}
                    >
                      <History className="w-3.5 h-3.5" />
                      Log Attempt
                    </button>
                    {item.status === 'pending' && (
                      <button
                        type="button"
                        disabled={planningId === item.id}
                        onClick={() => generatePlan(item)}
                        className={`${btnSecondaryCls} py-2 px-3 text-xs`}
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#287C68] dark:text-[#D9A85B]" />
                        {planningId === item.id ? 'Creating…' : 'Recovery Plan'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleStatus(item)}
                      className={`${item.status === 'pending' ? btnPrimaryCls : btnSecondaryCls} py-2 px-3 text-xs`}
                    >
                      {item.status === 'pending' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Cleared
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reopen
                        </>
                      )}
                    </button>
                    {confirmDeleteId === item.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-700 text-white cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className={`${btnSecondaryCls} py-1.5 px-2.5 text-xs`}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(editingId === item.id ? null : item.id);
                            setAttemptTargetId(null);
                            setEditNextExamDate(item.nextExamDate || '');
                            setEditWeakTopics(item.weakTopics || '');
                            setEditNotes(item.preparationNotes || '');
                          }}
                          aria-label="Edit backlog"
                          className="p-2 rounded-lg border border-[#142C2B]/15 dark:border-[#E3EAE3]/20 hover:bg-[#E3EAE3]/50 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label="Delete backlog"
                          className="p-2 rounded-lg border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Inline Edit Panel */}
                {editingId === item.id && (
                  <div className="mt-4 p-4 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">Next Exam Date</label>
                      <input
                        type="date"
                        value={editNextExamDate}
                        onChange={(e) => setEditNextExamDate(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Weak Topics</label>
                      <input
                        value={editWeakTopics}
                        onChange={(e) => setEditWeakTopics(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium mb-1">Preparation Notes</label>
                      <textarea
                        rows={2}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end gap-2">
                      <button type="button" onClick={() => setEditingId(null)} className={`${btnSecondaryCls} py-1.5 px-3 text-xs`}>
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                      <button type="button" onClick={() => handleSaveEdit(item)} className={`${btnPrimaryCls} py-1.5 px-3 text-xs`}>
                        <Check className="w-3.5 h-3.5" />
                        Save Details
                      </button>
                    </div>
                  </div>
                )}

                {/* Record Previous / New Attempt Panel */}
                {attemptTargetId === item.id && (
                  <div className="mt-4 p-4 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#287C68]/25 grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">Exam Date</label>
                      <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Result</label>
                      <select
                        value={attResult}
                        onChange={(e) => setAttResult(e.target.value as AttemptHistoryEntry['result'])}
                        className={inputCls}
                      >
                        <option value="Fail">Fail</option>
                        <option value="Absent">Absent</option>
                        <option value="Cleared">Cleared</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Notes (Optional)</label>
                      <input
                        value={attNote}
                        onChange={(e) => setAttNote(e.target.value)}
                        placeholder="Score or takeaway"
                        maxLength={160}
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-3 flex justify-end gap-2">
                      <button type="button" onClick={() => setAttemptTargetId(null)} className={`${btnSecondaryCls} py-1.5 px-3 text-xs`}>
                        Cancel
                      </button>
                      <button type="button" onClick={() => handleAddAttempt(item)} className={`${btnPrimaryCls} py-1.5 px-3 text-xs`}>
                        Save Attempt
                      </button>
                    </div>
                  </div>
                )}

                {/* Preparation Progress */}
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

                {/* Attempt History Timeline */}
                {historyEntries.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-[#142C2B]/8 dark:border-[#E3EAE3]/10">
                    <div className="text-xs font-semibold text-[#263A35]/75 dark:text-[#E3EAE3]/75 mb-2">
                      Attempt History
                    </div>
                    <div className="space-y-1.5">
                      {historyEntries.map((entry, idx) => (
                        <div
                          key={`${entry.attemptNumber}_${idx}`}
                          className="flex flex-wrap items-center gap-2 text-xs text-[#263A35]/80 dark:text-[#E3EAE3]/80"
                        >
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#E3EAE3]/70 dark:bg-white/10">
                            #{entry.attemptNumber}
                          </span>
                          {entry.date && <span className="tabular-nums">{entry.date}</span>}
                          <span
                            className={`font-semibold ${
                              entry.result === 'Cleared'
                                ? 'text-[#287C68] dark:text-[#6EC6B0]'
                                : 'text-[#9A6B1C] dark:text-[#D9A85B]'
                            }`}
                          >
                            {entry.result}
                          </span>
                          {entry.note && <span className="text-[#263A35]/65 dark:text-[#E3EAE3]/65">— {entry.note}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {item.preparationNotes && (
                  <p className="mt-3 text-xs text-[#263A35]/75 dark:text-[#E3EAE3]/75 italic">
                    Notes: {item.preparationNotes}
                  </p>
                )}

                {item.recoveryPlan && (
                  <div className="mt-4 p-4 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/8 dark:border-[#E3EAE3]/10">
                    <MarkdownView content={item.recoveryPlan} />
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
