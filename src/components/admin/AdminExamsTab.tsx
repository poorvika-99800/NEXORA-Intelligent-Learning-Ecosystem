import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Calendar, Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { recordActivityLog } from '../../lib/gamification';
import { btnPrimaryCls, Card, EmptyState, inputCls } from '../ui';
import { todayIso, type AcademicConfigItem, type ExamCalendarEntry } from '../../lib/types';

interface AdminExamsTabProps {
  exams: ExamCalendarEntry[];
  setExams: React.Dispatch<React.SetStateAction<ExamCalendarEntry[]>>;
  branches: AcademicConfigItem[];
  onRefreshLogs: () => Promise<void>;
}

export function AdminExamsTab({ exams, setExams, branches, onRefreshLogs }: AdminExamsTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [exCode, setExCode] = useState('');
  const [exSubject, setExSubject] = useState('');
  const [exBranch, setExBranch] = useState('');
  const [exSem, setExSem] = useState<string>('');
  const [exDate, setExDate] = useState('');
  const [exType, setExType] = useState<ExamCalendarEntry['examType']>('Semester');

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ExamCalendarEntry['examType']>('all');
  const [timeFilter, setTimeFilter] = useState<'all' | 'upcoming' | 'past'>('all');
  const [editing, setEditing] = useState<ExamCalendarEntry | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = todayIso();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exams
      .filter((e) => e.isOfficial)
      .filter((e) => {
        if (typeFilter !== 'all' && e.examType !== typeFilter) return false;
        if (timeFilter === 'upcoming' && e.examDate < today) return false;
        if (timeFilter === 'past' && e.examDate >= today) return false;
        if (q && !`${e.subjectName} ${e.subjectCode || ''} ${e.branch || ''} ${e.examType}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.examDate.localeCompare(b.examDate));
  }, [exams, search, typeFilter, timeFilter, today]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !exSubject.trim() || !exDate) return;
    try {
      const payload = {
        ownerId: user.uid,
        subjectCode: exCode.trim().toUpperCase().slice(0, 32),
        subjectName: exSubject.trim().slice(0, 140),
        branch: exBranch.trim().slice(0, 80),
        ...(exSem ? { semester: Number(exSem) } : {}),
        examDate: exDate,
        examType: exType,
        isOfficial: true,
        createdAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'examCalendar'), payload);
      setExams((prev) => [{ id: ref.id, ...payload, createdAt: undefined }, ...prev]);
      setExCode('');
      setExSubject('');
      setExDate('');
      await recordActivityLog(user.uid, 'admin', 'Exam Date Published', `${payload.subjectName} (${payload.examDate})`);
      await onRefreshLogs();
      showToast('Official exam scheduled.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'examCalendar');
    }
  };

  const handleSaveEdit = async () => {
    if (!user || !editing || !editing.subjectName.trim() || !editing.examDate) return;
    try {
      const patch = {
        subjectCode: (editing.subjectCode || '').trim().toUpperCase().slice(0, 32),
        subjectName: editing.subjectName.trim().slice(0, 140),
        branch: (editing.branch || '').trim().slice(0, 80),
        semester: editing.semester ? Number(editing.semester) : undefined,
        examDate: editing.examDate,
        examType: editing.examType,
      };
      const updatePayload: Record<string, unknown> = {
        subjectCode: patch.subjectCode,
        subjectName: patch.subjectName,
        branch: patch.branch,
        examDate: patch.examDate,
        examType: patch.examType,
      };
      if (patch.semester) updatePayload.semester = patch.semester;
      await updateDoc(doc(db, 'examCalendar', editing.id), updatePayload);
      setExams((prev) => prev.map((e) => (e.id === editing.id ? { ...e, ...patch } : e)));
      await recordActivityLog(user.uid, 'admin', 'Exam Date Updated', `${patch.subjectName} (${patch.examDate})`);
      await onRefreshLogs();
      setEditing(null);
      showToast('Exam schedule updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examCalendar/${editing.id}`);
    }
  };

  const handleDelete = async (ex: ExamCalendarEntry) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'examCalendar', ex.id));
      setExams((prev) => prev.filter((x) => x.id !== ex.id));
      setConfirmDeleteId(null);
      await recordActivityLog(user.uid, 'admin', 'Exam Date Deleted', `${ex.subjectName} (${ex.examDate})`);
      await onRefreshLogs();
      showToast('Exam entry removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `examCalendar/${ex.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="font-display text-base font-bold mb-3">Schedule Official Exam / Academic Date</h2>
        <form onSubmit={handleAdd} className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input placeholder="Code" value={exCode} onChange={(e) => setExCode(e.target.value)} className={inputCls} />
          <input required placeholder="Subject / Milestone" value={exSubject} onChange={(e) => setExSubject(e.target.value)} className={`${inputCls} lg:col-span-2`} />
          <input list="admin-exam-branches" placeholder="Branch (optional)" value={exBranch} onChange={(e) => setExBranch(e.target.value)} className={inputCls} />
          <datalist id="admin-exam-branches">
            {branches.map((b) => <option key={b.id} value={b.name} />)}
          </datalist>
          <select value={exSem} onChange={(e) => setExSem(e.target.value)} className={inputCls}>
            <option value="">Any Sem</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={String(n)}>Sem {n}</option>)}
          </select>
          <select value={exType} onChange={(e) => setExType(e.target.value as ExamCalendarEntry['examType'])} className={inputCls}>
            <option value="Semester">Semester</option>
            <option value="Internal">Internal</option>
            <option value="Backlog">Backlog</option>
            <option value="Practical">Practical</option>
          </select>
          <input required type="date" value={exDate} onChange={(e) => setExDate(e.target.value)} className={`${inputCls} lg:col-span-2`} />
          <div className="lg:col-span-4 flex justify-end">
            <button type="submit" className={btnPrimaryCls}>
              <Plus className="w-4 h-4" />
              Add Official Date
            </button>
          </div>
        </form>
      </Card>

      <Card>
        <div className="grid sm:grid-cols-3 gap-3 mb-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search exams..." className={`${inputCls} pl-9`} />
          </div>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | ExamCalendarEntry['examType'])} className={inputCls}>
            <option value="all">All Types</option>
            <option value="Semester">Semester</option>
            <option value="Internal">Internal</option>
            <option value="Backlog">Backlog</option>
            <option value="Practical">Practical</option>
          </select>
          <select value={timeFilter} onChange={(e) => setTimeFilter(e.target.value as 'all' | 'upcoming' | 'past')} className={inputCls}>
            <option value="all">All Dates</option>
            <option value="upcoming">Upcoming</option>
            <option value="past">Past</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Calendar className="w-6 h-6" />}
            title="No official exam dates"
            description="Schedule semester, internal, backlog, or practical exam dates above."
          />
        ) : (
          <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
            {filtered.map((ex) => {
              const isPast = ex.examDate < today;
              const isEditing = editing?.id === ex.id;
              if (isEditing && editing) {
                return (
                  <div key={ex.id} className="py-3 space-y-2">
                    <div className="grid sm:grid-cols-4 gap-2">
                      <input value={editing.subjectCode || ''} onChange={(e) => setEditing({ ...editing, subjectCode: e.target.value })} placeholder="Code" className={inputCls} />
                      <input value={editing.subjectName} onChange={(e) => setEditing({ ...editing, subjectName: e.target.value })} placeholder="Subject" className={`${inputCls} sm:col-span-2`} />
                      <input type="date" value={editing.examDate} onChange={(e) => setEditing({ ...editing, examDate: e.target.value })} className={inputCls} />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => void handleSaveEdit()} className="px-2.5 py-1 rounded-lg bg-[#287C68] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer">
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className="px-2.5 py-1 rounded-lg border border-[#142C2B]/15 text-xs cursor-pointer inline-flex items-center gap-1">
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={ex.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">
                      {ex.subjectCode && (
                        <span className="font-mono text-xs text-[#287C68] dark:text-[#D9A85B] mr-2">
                          {ex.subjectCode}
                        </span>
                      )}
                      {ex.subjectName}
                    </div>
                    <div className="text-xs opacity-65 mt-0.5">
                      {ex.examType}
                      {ex.branch ? ` · ${ex.branch}` : ''}
                      {ex.semester ? ` · Sem ${ex.semester}` : ''}
                      {isPast ? ' · Completed' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-mono text-xs font-semibold tabular-nums ${isPast ? 'opacity-55' : 'text-[#287C68] dark:text-[#D9A85B]'}`}>
                      {ex.examDate}
                    </span>
                    <button type="button" onClick={() => setEditing(ex)} aria-label="Edit exam" className="p-1.5 rounded hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === ex.id ? (
                      <div className="inline-flex gap-1">
                        <button type="button" onClick={() => void handleDelete(ex)} className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer">
                          Confirm
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} className="px-1.5 py-0.5 rounded border border-[#142C2B]/15 text-[10px] cursor-pointer">
                          No
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteId(ex.id)} aria-label="Delete exam" className="p-1.5 rounded text-red-600 hover:bg-red-500/10 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
