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
  BookMarked,
  Check,
  CheckCircle2,
  Circle,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { awardXpAndStreak, tryUnlockBadge } from '../../lib/gamification';
import { btnPrimaryCls, btnSecondaryCls, Card, EmptyState, inputCls } from '../ui';
import type { AcademicConfigItem, SubjectItem, SyllabusUnitItem } from '../../lib/types';

interface SubjectsTabProps {
  subjects: SubjectItem[];
  setSubjects: React.Dispatch<React.SetStateAction<SubjectItem[]>>;
  units: SyllabusUnitItem[];
  setUnits: React.Dispatch<React.SetStateAction<SyllabusUnitItem[]>>;
  branchOptions: AcademicConfigItem[];
  yearOptions: AcademicConfigItem[];
  regulationOptions: AcademicConfigItem[];
  canWrite: boolean;
}

export function SubjectsTab({
  subjects,
  setSubjects,
  units,
  setUnits,
  branchOptions,
  yearOptions,
  regulationOptions,
  canWrite,
}: SubjectsTabProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [selectedId, setSelectedId] = useState<string | null>(subjects[0]?.id || null);
  const [search, setSearch] = useState('');
  const [filterSem, setFilterSem] = useState('All');
  const [filterYear, setFilterYear] = useState('All');

  // Add subject form
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [branch, setBranch] = useState(profile?.branch || '');
  const [academicYear, setAcademicYear] = useState(profile?.academicYear || '');
  const [semester, setSemester] = useState(profile?.semester || 1);
  const [regulation, setRegulation] = useState(profile?.regulation || '');
  const [credits, setCredits] = useState<number>(3);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit subject state
  const [editingSubj, setEditingSubj] = useState(false);
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editBranch, setEditBranch] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editSemester, setEditSemester] = useState(1);
  const [editRegulation, setEditRegulation] = useState('');
  const [editCredits, setEditCredits] = useState(3);
  const [editDescription, setEditDescription] = useState('');

  // Confirm delete subject
  const [confirmDeleteSubjId, setConfirmDeleteSubjId] = useState<string | null>(null);

  // Syllabus unit add / edit / delete
  const [unitTitle, setUnitTitle] = useState('');
  const [unitTopics, setUnitTopics] = useState('');
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editUnitTitle, setEditUnitTitle] = useState('');
  const [editUnitTopics, setEditUnitTopics] = useState('');
  const [confirmDeleteUnitId, setConfirmDeleteUnitId] = useState<string | null>(null);

  const uniqueYears = useMemo(
    () => ['All', ...Array.from(new Set(subjects.map((s) => s.academicYear || '').filter(Boolean))).sort()],
    [subjects]
  );

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subjects
      .filter((s) => {
        if (filterSem !== 'All' && String(s.semester) !== filterSem) return false;
        if (filterYear !== 'All' && (s.academicYear || '') !== filterYear) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          (s.branch || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));
  }, [subjects, search, filterSem, filterYear]);

  const activeSubject =
    subjects.find((s) => s.id === selectedId) || filteredSubjects[0] || null;
  const activeUnits = useMemo(
    () =>
      activeSubject
        ? units
            .filter((u) => u.subjectId === activeSubject.id)
            .sort((a, b) => a.unitNumber - b.unitNumber)
        : [],
    [units, activeSubject]
  );

  const startEditSubject = (s: SubjectItem) => {
    setEditName(s.name);
    setEditCode(s.code);
    setEditBranch(s.branch || '');
    setEditYear(s.academicYear || '');
    setEditSemester(s.semester);
    setEditRegulation(s.regulation || '');
    setEditCredits(s.credits);
    setEditDescription(s.description || '');
    setEditingSubj(true);
    setConfirmDeleteSubjId(null);
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim() || !code.trim()) return;
    if (!canWrite) {
      showToast('Verify your email address to add subjects.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim().slice(0, 140),
        code: code.trim().toUpperCase().slice(0, 32),
        branch: (branch.trim() || profile?.branch || 'General').slice(0, 80),
        academicYear: academicYear.trim().slice(0, 32),
        semester: Number(semester),
        regulation: regulation.trim().slice(0, 32),
        credits: Math.min(10, Math.max(0, Number(credits) || 0)),
        description: description.trim().slice(0, 600),
        isOfficial: false,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'subjects'), payload);
      setSubjects((prev) => [{ id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined }, ...prev]);
      setSelectedId(ref.id);
      setName('');
      setCode('');
      setDescription('');
      setShowAdd(false);
      showToast('Subject added to your academic tracker.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'subjects');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubjectEdit = async () => {
    if (!activeSubject || !user || !editName.trim() || !editCode.trim()) return;
    setSaving(true);
    try {
      const updates = {
        name: editName.trim().slice(0, 140),
        code: editCode.trim().toUpperCase().slice(0, 32),
        branch: (editBranch.trim() || profile?.branch || 'General').slice(0, 80),
        academicYear: editYear.trim().slice(0, 32),
        semester: Number(editSemester),
        regulation: editRegulation.trim().slice(0, 32),
        credits: Math.min(10, Math.max(0, Number(editCredits) || 0)),
        description: editDescription.trim().slice(0, 600),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'subjects', activeSubject.id), updates);
      setSubjects((prev) =>
        prev.map((s) =>
          s.id === activeSubject.id
            ? {
                ...s,
                name: updates.name,
                code: updates.code,
                branch: updates.branch,
                academicYear: updates.academicYear,
                semester: updates.semester,
                regulation: updates.regulation,
                credits: updates.credits,
                description: updates.description,
              }
            : s
        )
      );
      setEditingSubj(false);
      showToast('Subject updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `subjects/${activeSubject.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSubject = async (id: string) => {
    try {
      const childUnits = units.filter((u) => u.subjectId === id && !u.isOfficial && u.ownerId === user?.uid);
      await Promise.all(childUnits.map((u) => deleteDoc(doc(db, 'syllabusUnits', u.id)).catch(() => {})));
      await deleteDoc(doc(db, 'subjects', id));
      setUnits((prev) => prev.filter((u) => u.subjectId !== id || u.isOfficial));
      setSubjects((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (selectedId === id) setSelectedId(next[0]?.id || null);
        return next;
      });
      setConfirmDeleteSubjId(null);
      showToast('Subject and its personal syllabus units were deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${id}`);
    }
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeSubject || !unitTitle.trim()) return;
    if (!canWrite) {
      showToast('Verify your email address to add syllabus units.', 'error');
      return;
    }
    const maxNum = activeUnits.reduce((m, u) => Math.max(m, u.unitNumber || 0), 0);
    try {
      const payload = {
        subjectId: activeSubject.id,
        unitNumber: Math.min(12, maxNum + 1),
        title: unitTitle.trim().slice(0, 180),
        topics: unitTopics.trim().slice(0, 2000),
        ownerId: user.uid,
        isCompleted: false,
        isOfficial: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'syllabusUnits'), payload);
      setUnits((prev) => [...prev, { id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined }]);
      setUnitTitle('');
      setUnitTopics('');
      showToast('Syllabus unit added.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'syllabusUnits');
    }
  };

  const toggleUnit = async (u: SyllabusUnitItem) => {
    if (!user || u.isOfficial) return;
    const next = !u.isCompleted;
    try {
      await updateDoc(doc(db, 'syllabusUnits', u.id), {
        isCompleted: next,
        updatedAt: serverTimestamp(),
      });
      const updatedUnits = units.map((x) => (x.id === u.id ? { ...x, isCompleted: next } : x));
      setUnits(updatedUnits);
      if (next) {
        await awardXpAndStreak(user.uid, 20, {
          activityKey: `unit_${u.id}`,
          label: `Syllabus Unit: ${u.title}`.slice(0, 120),
        }).catch(() => {});
        await tryUnlockBadge(user.uid, 'first-spark').catch(() => {});
        if (updatedUnits.filter((x) => x.isCompleted).length >= 5) {
          await tryUnlockBadge(user.uid, 'syllabus-builder').catch(() => {});
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `syllabusUnits/${u.id}`);
    }
  };

  const handleSaveUnitEdit = async (u: SyllabusUnitItem) => {
    if (!editUnitTitle.trim()) return;
    try {
      await updateDoc(doc(db, 'syllabusUnits', u.id), {
        title: editUnitTitle.trim().slice(0, 180),
        topics: editUnitTopics.trim().slice(0, 2000),
        updatedAt: serverTimestamp(),
      });
      setUnits((prev) =>
        prev.map((x) =>
          x.id === u.id
            ? { ...x, title: editUnitTitle.trim().slice(0, 180), topics: editUnitTopics.trim().slice(0, 2000) }
            : x
        )
      );
      setEditingUnitId(null);
      showToast('Syllabus unit updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `syllabusUnits/${u.id}`);
    }
  };

  const handleDeleteUnit = async (unitId: string) => {
    try {
      await deleteDoc(doc(db, 'syllabusUnits', unitId));
      setUnits((prev) => prev.filter((u) => u.id !== unitId));
      setConfirmDeleteUnitId(null);
      showToast('Syllabus unit deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `syllabusUnits/${unitId}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#263A35]/45 dark:text-[#E3EAE3]/45 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search subjects by name, code, or branch..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select
          value={filterSem}
          onChange={(e) => setFilterSem(e.target.value)}
          className={`${inputCls} sm:w-40`}
        >
          <option value="All">All Semesters</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
            <option key={s} value={String(s)}>
              Semester {s}
            </option>
          ))}
        </select>
        {uniqueYears.length > 1 && (
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className={`${inputCls} sm:w-44`}
          >
            {uniqueYears.map((y) => (
              <option key={y} value={y}>
                {y === 'All' ? 'All Years' : y}
              </option>
            ))}
          </select>
        )}
        <button type="button" onClick={() => setShowAdd((s) => !s)} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          {showAdd ? 'Close' : 'Add Subject'}
        </button>
      </div>

      {/* Add Subject Form */}
      {showAdd && (
        <Card>
          <h3 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-4">
            Add New Subject
          </h3>
          <form onSubmit={handleAddSubject} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Subject Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter subject name"
                maxLength={140}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Subject Code *</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter official code"
                maxLength={32}
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Semester</label>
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
                  value={credits}
                  onChange={(e) => setCredits(Number(e.target.value))}
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Branch</label>
              <input
                type="text"
                list="nexora-subj-branches"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="Enter branch"
                maxLength={80}
                className={inputCls}
              />
              <datalist id="nexora-subj-branches">
                {branchOptions.map((b) => (
                  <option key={b.id} value={b.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Academic Year</label>
              <input
                type="text"
                list="nexora-subj-years"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="e.g. 2nd Year"
                maxLength={32}
                className={inputCls}
              />
              <datalist id="nexora-subj-years">
                {yearOptions.map((y) => (
                  <option key={y.id} value={y.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Regulation</label>
              <input
                type="text"
                list="nexora-subj-regs"
                value={regulation}
                onChange={(e) => setRegulation(e.target.value)}
                placeholder="Enter regulation"
                maxLength={32}
                className={inputCls}
              />
              <datalist id="nexora-subj-regs">
                {regulationOptions.map((r) => (
                  <option key={r.id} value={r.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description (Optional)</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={600}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className={btnSecondaryCls}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={btnPrimaryCls}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Save Subject
              </button>
            </div>
          </form>
        </Card>
      )}

      {filteredSubjects.length === 0 ? (
        <EmptyState
          icon={<BookMarked className="w-6 h-6" />}
          title={subjects.length === 0 ? 'No subjects added yet' : 'No matching subjects'}
          description={
            subjects.length === 0
              ? 'Add your semester courses to track syllabus units, credits, marks, and backlogs in one place.'
              : 'Try adjusting your search or semester/year filters.'
          }
          action={
            subjects.length === 0 ? (
              <button type="button" onClick={() => setShowAdd(true)} className={btnPrimaryCls}>
                <Plus className="w-4 h-4" />
                Add First Subject
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Subject List */}
          <div className="lg:col-span-4 space-y-2.5 lg:max-h-[70vh] lg:overflow-y-auto lg:pr-1">
            {filteredSubjects.map((s) => {
              const sUnits = units.filter((u) => u.subjectId === s.id);
              const pct =
                sUnits.length > 0
                  ? Math.round((sUnits.filter((u) => u.isCompleted).length / sUnits.length) * 100)
                  : 0;
              const isSelected = activeSubject?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(s.id);
                    setEditingSubj(false);
                    setConfirmDeleteSubjId(null);
                  }}
                  className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#142C2B] text-[#F4F1E8] border-[#142C2B]'
                      : 'bg-white dark:bg-[#142C2B] border-[#142C2B]/10 dark:border-[#E3EAE3]/10 hover:border-[#287C68]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#D9A85B]">{s.code}</span>
                    <span className="text-[11px] opacity-75 tabular-nums">
                      {s.credits} cr · Sem {s.semester}
                    </span>
                  </div>
                  <div className="mt-1 font-display text-sm font-semibold truncate">{s.name}</div>
                  {s.academicYear && (
                    <div className="text-[11px] opacity-65 mt-0.5 truncate">
                      {s.academicYear}{s.regulation ? ` · ${s.regulation}` : ''}
                    </div>
                  )}
                  <div className="mt-2.5 h-1.5 rounded-full bg-black/15 dark:bg-white/10 overflow-hidden">
                    <div className="h-full bg-[#287C68] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1 text-[11px] opacity-75 tabular-nums">
                    {sUnits.length > 0 ? `${pct}% syllabus done` : 'No units yet'} ·{' '}
                    {s.isOfficial ? 'Official' : 'Personal'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Subject Detail & Syllabus Units */}
          {activeSubject && (
            <Card className="lg:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 mb-5 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
                {editingSubj ? (
                  <div className="grid sm:grid-cols-2 gap-2.5 w-full">
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Subject name"
                      className={inputCls}
                    />
                    <input
                      value={editCode}
                      onChange={(e) => setEditCode(e.target.value)}
                      placeholder="Subject code"
                      className={inputCls}
                    />
                    <input
                      value={editBranch}
                      onChange={(e) => setEditBranch(e.target.value)}
                      placeholder="Branch"
                      className={inputCls}
                    />
                    <input
                      value={editYear}
                      onChange={(e) => setEditYear(e.target.value)}
                      placeholder="Academic year"
                      className={inputCls}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={editSemester}
                        onChange={(e) => setEditSemester(Number(e.target.value))}
                        className={inputCls}
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                          <option key={s} value={s}>
                            Sem {s}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.5}
                        value={editCredits}
                        onChange={(e) => setEditCredits(Number(e.target.value))}
                        className={inputCls}
                      />
                    </div>
                    <input
                      value={editRegulation}
                      onChange={(e) => setEditRegulation(e.target.value)}
                      placeholder="Regulation"
                      className={inputCls}
                    />
                    <input
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Description"
                      className={`${inputCls} sm:col-span-2`}
                    />
                    <div className="sm:col-span-2 flex justify-end gap-2">
                      <button type="button" onClick={() => setEditingSubj(false)} className={btnSecondaryCls}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleSaveSubjectEdit}
                        className={btnPrimaryCls}
                      >
                        <Check className="w-4 h-4" />
                        Save Changes
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-xs text-[#287C68] dark:text-[#D9A85B]">
                        {activeSubject.code} · Semester {activeSubject.semester} · {activeSubject.credits} Credits
                        {activeSubject.academicYear ? ` · ${activeSubject.academicYear}` : ''}
                      </div>
                      <h2 className="font-display text-xl font-bold text-[#142C2B] dark:text-[#F4F1E8] mt-1">
                        {activeSubject.name}
                      </h2>
                      <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 mt-0.5">
                        {activeSubject.branch}
                        {activeSubject.regulation ? ` · ${activeSubject.regulation}` : ''}
                      </p>
                      {activeSubject.description && (
                        <p className="text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/75 mt-2">
                          {activeSubject.description}
                        </p>
                      )}
                    </div>
                    {!activeSubject.isOfficial && activeSubject.ownerId === user?.uid && (
                      <div className="flex items-center gap-2 shrink-0">
                        {confirmDeleteSubjId === activeSubject.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDeleteSubject(activeSubject.id)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSubjId(null)}
                              className={`${btnSecondaryCls} py-1.5 px-3 text-xs`}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditSubject(activeSubject)}
                              aria-label="Edit subject"
                              className="p-2 rounded-lg border border-[#142C2B]/15 dark:border-[#E3EAE3]/20 hover:bg-[#E3EAE3]/50 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSubjId(activeSubject.id)}
                              aria-label="Delete subject"
                              className="p-2 rounded-lg border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Syllabus Units */}
              <div className="space-y-2.5 mb-6">
                <h3 className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                  Syllabus Units ({activeUnits.length})
                </h3>
                {activeUnits.length === 0 ? (
                  <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                    No syllabus units added for this course yet.
                  </p>
                ) : (
                  activeUnits.map((u) => (
                    <div
                      key={u.id}
                      className="p-3.5 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/8 dark:border-[#E3EAE3]/10"
                    >
                      {editingUnitId === u.id ? (
                        <div className="space-y-2">
                          <input
                            value={editUnitTitle}
                            onChange={(e) => setEditUnitTitle(e.target.value)}
                            className={inputCls}
                            placeholder="Unit title"
                          />
                          <input
                            value={editUnitTopics}
                            onChange={(e) => setEditUnitTopics(e.target.value)}
                            className={inputCls}
                            placeholder="Topics (comma-separated)"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingUnitId(null)}
                              className={`${btnSecondaryCls} py-1.5 px-3 text-xs`}
                            >
                              <X className="w-3.5 h-3.5" />
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveUnitEdit(u)}
                              className={`${btnPrimaryCls} py-1.5 px-3 text-xs`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => toggleUnit(u)}
                            disabled={u.isOfficial}
                            aria-label="Toggle unit completion"
                            className="mt-0.5 text-[#287C68] dark:text-[#D9A85B] cursor-pointer disabled:opacity-50"
                          >
                            {u.isCompleted ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <Circle className="w-5 h-5" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className={`text-sm font-semibold ${u.isCompleted ? 'line-through opacity-65' : ''}`}>
                              Unit {u.unitNumber}: {u.title}
                            </div>
                            {u.topics && (
                              <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/65 mt-0.5">
                                {u.topics}
                              </p>
                            )}
                          </div>
                          {!u.isOfficial && u.ownerId === user?.uid && (
                            <div className="flex items-center gap-1 shrink-0">
                              {confirmDeleteUnitId === u.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUnit(u.id)}
                                    className="text-[11px] font-semibold text-red-700 dark:text-red-300 hover:underline cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUnitId(null)}
                                    className="text-[11px] text-[#263A35]/60 dark:text-[#E3EAE3]/60 hover:underline cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingUnitId(u.id);
                                      setEditUnitTitle(u.title);
                                      setEditUnitTopics(u.topics || '');
                                    }}
                                    aria-label="Edit unit"
                                    className="p-1 text-[#263A35]/55 hover:text-[#142C2B] dark:hover:text-[#F4F1E8] cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUnitId(u.id)}
                                    aria-label="Delete unit"
                                    className="p-1 text-[#263A35]/55 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleAddUnit}
                className="pt-4 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/10 grid sm:grid-cols-2 gap-3"
              >
                <input
                  type="text"
                  required
                  value={unitTitle}
                  onChange={(e) => setUnitTitle(e.target.value)}
                  placeholder="New syllabus unit title"
                  maxLength={180}
                  className={inputCls}
                />
                <input
                  type="text"
                  value={unitTopics}
                  onChange={(e) => setUnitTopics(e.target.value)}
                  placeholder="Key topics (comma-separated)"
                  maxLength={2000}
                  className={inputCls}
                />
                <div className="sm:col-span-2 flex justify-end">
                  <button type="submit" className={btnPrimaryCls}>
                    <Plus className="w-4 h-4" />
                    Add Syllabus Unit
                  </button>
                </div>
              </form>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
