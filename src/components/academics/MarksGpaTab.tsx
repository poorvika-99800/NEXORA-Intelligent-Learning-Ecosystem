import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { btnPrimaryCls, btnSecondaryCls, Card, EmptyState, inputCls, StatTile } from '../ui';
import type { StudentMarkItem, SubjectItem } from '../../lib/types';
import { calculateGrade, computeGpaSummary, GRADE_SCALE } from './typesAndHelpers';

interface MarksGpaTabProps {
  marks: StudentMarkItem[];
  setMarks: React.Dispatch<React.SetStateAction<StudentMarkItem[]>>;
  subjects: SubjectItem[];
  canWrite: boolean;
  onTrackAsBacklog: (mark: StudentMarkItem) => void;
}

export function MarksGpaTab({
  marks,
  setMarks,
  subjects,
  canWrite,
  onTrackAsBacklog,
}: MarksGpaTabProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterSem, setFilterSem] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');

  // Form fields (start blank/zero — never pre-filled with fabricated marks)
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [semester, setSemester] = useState<number>(profile?.semester || 1);
  const [credits, setCredits] = useState<string>('3');
  const [internalMarks, setInternalMarks] = useState<string>('');
  const [assignmentMarks, setAssignmentMarks] = useState<string>('');
  const [externalMarks, setExternalMarks] = useState<string>('');
  const [examStatus, setExamStatus] = useState<StudentMarkItem['examStatus']>('Pass');
  const [formError, setFormError] = useState('');

  const gpa = useMemo(() => computeGpaSummary(marks), [marks]);

  const liveTotal = useMemo(() => {
    const i = internalMarks === '' ? 0 : Number(internalMarks);
    const a = assignmentMarks === '' ? 0 : Number(assignmentMarks);
    const e = externalMarks === '' ? 0 : Number(externalMarks);
    return i + a + e;
  }, [internalMarks, assignmentMarks, externalMarks]);

  const liveGrade = useMemo(
    () => calculateGrade(Math.min(100, Math.max(0, liveTotal)), examStatus),
    [liveTotal, examStatus]
  );

  const resetForm = () => {
    setEditingId(null);
    setSubjectCode('');
    setSubjectName('');
    setSemester(profile?.semester || 1);
    setCredits('3');
    setInternalMarks('');
    setAssignmentMarks('');
    setExternalMarks('');
    setExamStatus('Pass');
    setFormError('');
  };

  const openEdit = (m: StudentMarkItem) => {
    setEditingId(m.id);
    setSubjectCode(m.subjectCode);
    setSubjectName(m.subjectName);
    setSemester(m.semester);
    setCredits(String(m.credits));
    setInternalMarks(typeof m.internalMarks === 'number' ? String(m.internalMarks) : '');
    setAssignmentMarks(typeof m.assignmentMarks === 'number' ? String(m.assignmentMarks) : '');
    setExternalMarks(typeof m.externalMarks === 'number' ? String(m.externalMarks) : '');
    setExamStatus(m.examStatus);
    setFormError('');
    setShowForm(true);
  };

  const applySubjectPreset = (subjId: string) => {
    const found = subjects.find((s) => s.id === subjId);
    if (!found) return;
    setSubjectCode(found.code);
    setSubjectName(found.name);
    setSemester(found.semester);
    setCredits(String(found.credits));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!user) return;
    if (!canWrite) {
      setFormError('Verify your email address before saving academic mark entries.');
      return;
    }
    if (!subjectCode.trim() || !subjectName.trim()) {
      setFormError('Subject code and subject name are required.');
      return;
    }

    const internalVal = internalMarks === '' ? 0 : Number(internalMarks);
    const assignVal = assignmentMarks === '' ? 0 : Number(assignmentMarks);
    const externalVal = externalMarks === '' ? 0 : Number(externalMarks);
    const creditsVal = Number(credits);

    if (Number.isNaN(creditsVal) || creditsVal < 0 || creditsVal > 10) {
      setFormError('Credits must be between 0 and 10.');
      return;
    }
    if (internalVal < 0 || assignVal < 0 || externalVal < 0) {
      setFormError('Marks cannot be negative.');
      return;
    }
    const rawTotal = internalVal + assignVal + externalVal;
    if (rawTotal > 100) {
      setFormError(`Total marks (${rawTotal}) cannot exceed 100. Adjust internal, assignment, or external marks.`);
      return;
    }

    const { grade, points } = calculateGrade(rawTotal, examStatus);

    setSaving(true);
    try {
      const dataFields = {
        subjectCode: subjectCode.trim().toUpperCase().slice(0, 32),
        subjectName: subjectName.trim().slice(0, 140),
        semester: Number(semester),
        credits: creditsVal,
        internalMarks: internalVal,
        assignmentMarks: assignVal,
        externalMarks: externalVal,
        totalMarks: rawTotal,
        grade,
        gradePoints: points,
        examStatus,
      };

      if (editingId) {
        await updateDoc(doc(db, 'studentMarks', editingId), {
          ...dataFields,
          verificationStatus: 'self-reported',
          updatedAt: serverTimestamp(),
        });
        setMarks((prev) =>
          prev
            .map((m) => (m.id === editingId ? { ...m, ...dataFields } : m))
            .sort((a, b) => a.semester - b.semester || a.subjectCode.localeCompare(b.subjectCode))
        );
        showToast('Mark entry updated.', 'success');
      } else {
        const ref = await addDoc(collection(db, 'studentMarks'), {
          ownerId: user.uid,
          ...dataFields,
          verificationStatus: 'self-reported',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setMarks((prev) =>
          [
            ...prev,
            {
              id: ref.id,
              ownerId: user.uid,
              ...dataFields,
              verificationStatus: 'self-reported' as const,
            },
          ].sort((a, b) => a.semester - b.semester || a.subjectCode.localeCompare(b.subjectCode))
        );
        showToast('Mark entry saved (self-reported).', 'success');
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      handleFirestoreError(
        err,
        editingId ? OperationType.UPDATE : OperationType.CREATE,
        editingId ? `studentMarks/${editingId}` : 'studentMarks'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'studentMarks', id));
      setMarks((prev) => prev.filter((m) => m.id !== id));
      setConfirmDeleteId(null);
      showToast('Mark entry removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `studentMarks/${id}`);
    }
  };

  const filteredMarks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return marks.filter((m) => {
      if (filterSem !== 'All' && String(m.semester) !== filterSem) return false;
      if (filterStatus !== 'All' && m.examStatus !== filterStatus) return false;
      if (!q) return true;
      return (
        m.subjectName.toLowerCase().includes(q) ||
        m.subjectCode.toLowerCase().includes(q)
      );
    });
  }, [marks, search, filterSem, filterStatus]);

  return (
    <div className="space-y-5">
      {/* Live GPA Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatTile label="Cumulative CGPA" value={gpa.cgpaDisplay} meta="Credit-weighted 10-pt scale" tone="gold" />
        <StatTile label="Credits Attempted" value={gpa.totalCredits} meta={`${gpa.passedCredits} credits passed`} />
        <StatTile
          label="Verified Entries"
          value={gpa.verifiedCount}
          meta={`${gpa.selfReportedCount} self-reported`}
          tone="emerald"
        />
        <StatTile
          label="Failed / Absent"
          value={gpa.failedCourses}
          meta="Track as backlogs if pending"
          tone={gpa.failedCourses > 0 ? 'warning' : 'emerald'}
        />
      </div>

      {/* Verified Grading Rules Accordion */}
      <Card className="p-4">
        <button
          type="button"
          onClick={() => setShowRules((s) => !s)}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Calculator className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
            <div>
              <div className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                SGPA & CGPA Grading Rules
              </div>
              <div className="text-[11px] text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                Standard 10-point credit-weighted formula: SGPA = Σ(Credits × Grade Points) ÷ Σ(Credits)
              </div>
            </div>
          </div>
          {showRules ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showRules && (
          <div className="mt-4 pt-4 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/10 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {GRADE_SCALE.map((row) => (
                <div
                  key={row.grade}
                  className="rounded-lg bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 px-3 py-2 text-center"
                >
                  <div className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                    {row.grade}
                  </div>
                  <div className="text-[11px] text-[#287C68] dark:text-[#D9A85B] font-semibold tabular-nums">
                    {row.points} pts
                  </div>
                  <div className="text-[10px] text-[#263A35]/60 dark:text-[#E3EAE3]/60 tabular-nums">
                    {row.min === 0 ? '< 50' : `${row.min}+`}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#263A35]/70 dark:text-[#E3EAE3]/70">
              Pending exams are excluded from SGPA/CGPA calculations. Fail and Absent courses count as 0 grade points until updated. Self-reported entries are clearly distinguished from administrator-verified results.
            </p>
          </div>
        )}
      </Card>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#263A35]/45 dark:text-[#E3EAE3]/45 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search mark entries by code or subject..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select value={filterSem} onChange={(e) => setFilterSem(e.target.value)} className={`${inputCls} sm:w-40`}>
          <option value="All">All Semesters</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
            <option key={s} value={String(s)}>
              Semester {s}
            </option>
          ))}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={`${inputCls} sm:w-36`}>
          <option value="All">All Statuses</option>
          <option value="Pass">Pass</option>
          <option value="Fail">Fail</option>
          <option value="Pending">Pending</option>
          <option value="Absent">Absent</option>
        </select>
        <button
          type="button"
          onClick={() => {
            if (showForm && !editingId) {
              setShowForm(false);
            } else {
              resetForm();
              setShowForm(true);
            }
          }}
          className={btnPrimaryCls}
        >
          <Plus className="w-4 h-4" />
          Add Marks
        </button>
      </div>

      {/* Add / Edit Marks Form */}
      {showForm && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
              {editingId ? 'Edit Mark Entry' : 'Record Academic Marks'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              aria-label="Close form"
              className="p-1 text-[#263A35]/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50/75 dark:bg-red-950/25 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            {!editingId && subjects.length > 0 && (
              <div>
                <label className="block text-xs font-medium mb-1">Auto-fill from Your Subjects (Optional)</label>
                <select
                  defaultValue=""
                  onChange={(e) => applySubjectPreset(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Choose a subject...</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name} (Sem {s.semester}, {s.credits} cr)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Subject Code *</label>
                <input
                  type="text"
                  required
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  placeholder="Enter code"
                  maxLength={32}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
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
                  <label className="block text-xs font-medium mb-1">Sem</label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(Number(e.target.value))}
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
                  <label className="block text-xs font-medium mb-1">Credits</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    required
                    value={credits}
                    onChange={(e) => setCredits(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Internal Marks</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={internalMarks}
                  onChange={(e) => setInternalMarks(e.target.value)}
                  placeholder="0"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Assignment (Optional)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={assignmentMarks}
                  onChange={(e) => setAssignmentMarks(e.target.value)}
                  placeholder="0"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">External Marks</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={externalMarks}
                  onChange={(e) => setExternalMarks(e.target.value)}
                  placeholder="0"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Exam Status</label>
                <select
                  value={examStatus}
                  onChange={(e) => setExamStatus(e.target.value as StudentMarkItem['examStatus'])}
                  className={inputCls}
                >
                  <option value="Pass">Pass</option>
                  <option value="Fail">Fail</option>
                  <option value="Pending">Pending</option>
                  <option value="Absent">Absent</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
              <div className="text-xs text-[#263A35]/80 dark:text-[#E3EAE3]/80 tabular-nums">
                Live Total:{' '}
                <strong className={liveTotal > 100 ? 'text-red-600' : 'text-[#142C2B] dark:text-[#F4F1E8]'}>
                  {liveTotal} / 100
                </strong>{' '}
                · Grade: <strong>{liveGrade.grade}</strong> ({liveGrade.points} pts)
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    resetForm();
                  }}
                  className={btnSecondaryCls}
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={btnPrimaryCls}>
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {editingId ? 'Update Entry' : 'Save Mark Entry'}
                </button>
              </div>
            </div>
          </form>
        </Card>
      )}

      {/* Semester SGPA Breakdown */}
      {gpa.sgpaRows.length > 0 && (
        <Card>
          <h3 className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-3">
            Semester-by-Semester SGPA Summary
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {gpa.sgpaRows.map((row) => (
              <div
                key={row.semester}
                className="rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 p-3"
              >
                <div className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">{row.label}</div>
                <div className="font-display text-xl font-bold text-[#287C68] dark:text-[#D9A85B] tabular-nums mt-0.5">
                  {row.sgpa.toFixed(2)}
                </div>
                <div className="text-[11px] text-[#263A35]/60 dark:text-[#E3EAE3]/60 tabular-nums mt-0.5">
                  {row.credits} cr · {row.weightedPoints} pts
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Marks Ledger Table */}
      <Card>
        <h3 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-4">
          Subject Marks Ledger ({filteredMarks.length})
        </h3>
        {filteredMarks.length === 0 ? (
          <EmptyState
            icon={<Calculator className="w-6 h-6" />}
            title={marks.length === 0 ? 'No mark entries recorded yet' : 'No matching mark entries'}
            description={
              marks.length === 0
                ? 'Record your internal and external marks to calculate your real SGPA, CGPA, and subject performance.'
                : 'Adjust your search or semester/status filter to view entries.'
            }
            action={
              marks.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setShowForm(true);
                  }}
                  className={btnPrimaryCls}
                >
                  <Plus className="w-4 h-4" />
                  Add First Mark Entry
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#142C2B]/12 dark:border-[#E3EAE3]/12 text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                  <th className="py-2.5 pr-3">Sem</th>
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 pr-3">Subject</th>
                  <th className="py-2.5 pr-3 text-right">Cr</th>
                  <th className="py-2.5 pr-3 text-right">Int</th>
                  <th className="py-2.5 pr-3 text-right">Ext</th>
                  <th className="py-2.5 pr-3 text-right">Total</th>
                  <th className="py-2.5 pr-3">Grade</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Source</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                {filteredMarks.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 pr-3 tabular-nums">{m.semester}</td>
                    <td className="py-3 pr-3 font-mono">{m.subjectCode}</td>
                    <td className="py-3 pr-3 font-semibold text-[#142C2B] dark:text-[#F4F1E8]">{m.subjectName}</td>
                    <td className="py-3 pr-3 text-right tabular-nums">{m.credits}</td>
                    <td className="py-3 pr-3 text-right tabular-nums">
                      {(m.internalMarks ?? 0) + (m.assignmentMarks ?? 0)}
                    </td>
                    <td className="py-3 pr-3 text-right tabular-nums">{m.externalMarks ?? '—'}</td>
                    <td className="py-3 pr-3 text-right font-semibold tabular-nums">{m.totalMarks ?? '—'}</td>
                    <td className="py-3 pr-3 font-bold">{m.grade || '—'}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={
                          m.examStatus === 'Pass'
                            ? 'text-[#287C68] dark:text-[#6EC6B0] font-medium'
                            : m.examStatus === 'Fail' || m.examStatus === 'Absent'
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-[#9A6B1C] dark:text-[#D9A85B]'
                        }
                      >
                        {m.examStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                      {m.verificationStatus === 'verified' ? 'Verified' : 'Self-reported'}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {(m.examStatus === 'Fail' || m.examStatus === 'Absent') && (
                          <button
                            type="button"
                            onClick={() => onTrackAsBacklog(m)}
                            title="Track as backlog"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#D9A85B]/45 text-[#9A6B1C] dark:text-[#D9A85B] hover:bg-[#D9A85B]/15 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Backlog
                          </button>
                        )}
                        {m.verificationStatus === 'self-reported' &&
                          (confirmDeleteId === m.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDelete(m.id)}
                                className="font-semibold text-red-700 dark:text-red-300 hover:underline cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[#263A35]/60 hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(m)}
                                aria-label="Edit mark entry"
                                className="p-1 text-[#263A35]/55 hover:text-[#142C2B] dark:hover:text-[#F4F1E8] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(m.id)}
                                aria-label="Delete mark entry"
                                className="p-1 text-[#263A35]/55 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
