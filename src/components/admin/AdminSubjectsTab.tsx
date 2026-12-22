import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { BookMarked, Check, Layers, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { recordActivityLog } from '../../lib/gamification';
import { btnPrimaryCls, Card, EmptyState, inputCls } from '../ui';
import type { AcademicConfigItem, SubjectItem, SyllabusUnitItem } from '../../lib/types';

interface AdminSubjectsTabProps {
  subjects: SubjectItem[];
  setSubjects: React.Dispatch<React.SetStateAction<SubjectItem[]>>;
  units: SyllabusUnitItem[];
  setUnits: React.Dispatch<React.SetStateAction<SyllabusUnitItem[]>>;
  branches: AcademicConfigItem[];
  regulations: AcademicConfigItem[];
  onRefreshLogs: () => Promise<void>;
}

export function AdminSubjectsTab({
  subjects,
  setSubjects,
  units,
  setUnits,
  branches,
  regulations,
  onRefreshLogs,
}: AdminSubjectsTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  // New subject form
  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const [subBranch, setSubBranch] = useState('');
  const [subSem, setSubSem] = useState(1);
  const [subReg, setSubReg] = useState('');
  const [subCredits, setSubCredits] = useState(3);
  const [subDesc, setSubDesc] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [semFilter, setSemFilter] = useState('all');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);

  // Edit subject state
  const [editingSubject, setEditingSubject] = useState<SubjectItem | null>(null);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);

  // Syllabus unit form & edit state
  const [unitNumber, setUnitNumber] = useState(1);
  const [unitTitle, setUnitTitle] = useState('');
  const [unitTopics, setUnitTopics] = useState('');
  const [editingUnit, setEditingUnit] = useState<SyllabusUnitItem | null>(null);
  const [confirmDeleteUnitId, setConfirmDeleteUnitId] = useState<string | null>(null);

  const officialSubjects = useMemo(() => subjects.filter((s) => s.isOfficial), [subjects]);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const b of branches) set.add(b.name);
    for (const s of officialSubjects) if (s.branch) set.add(s.branch);
    return Array.from(set).sort();
  }, [branches, officialSubjects]);

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return officialSubjects.filter((s) => {
      if (branchFilter !== 'all' && s.branch !== branchFilter) return false;
      if (semFilter !== 'all' && String(s.semester) !== semFilter) return false;
      if (q && !`${s.code} ${s.name} ${s.branch} ${s.regulation || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [officialSubjects, search, branchFilter, semFilter]);

  const activeSubject = useMemo(
    () =>
      officialSubjects.find((s) => s.id === selectedSubjectId) ||
      filteredSubjects[0] ||
      null,
    [officialSubjects, filteredSubjects, selectedSubjectId]
  );

  const activeUnits = useMemo(
    () =>
      activeSubject
        ? units
            .filter((u) => u.subjectId === activeSubject.id && u.isOfficial)
            .sort((a, b) => a.unitNumber - b.unitNumber)
        : [],
    [units, activeSubject]
  );

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !subCode.trim() || !subName.trim()) return;
    try {
      const payload = {
        name: subName.trim().slice(0, 140),
        code: subCode.trim().toUpperCase().slice(0, 32),
        branch: (subBranch.trim() || 'CSE').slice(0, 80),
        semester: Number(subSem),
        regulation: subReg.trim().slice(0, 32),
        credits: Number(subCredits),
        description: subDesc.trim().slice(0, 600),
        isOfficial: true,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'subjects'), payload);
      const created: SubjectItem = { id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined };
      setSubjects((prev) => [created, ...prev]);
      setSelectedSubjectId(ref.id);
      setSubCode('');
      setSubName('');
      setSubDesc('');
      await recordActivityLog(user.uid, 'admin', 'Official Subject Created', `${payload.code} - ${payload.name}`);
      await onRefreshLogs();
      showToast('Official subject published.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'subjects');
    }
  };

  const handleSaveSubjectEdit = async () => {
    if (!user || !editingSubject || !editingSubject.code.trim() || !editingSubject.name.trim()) return;
    try {
      const patch = {
        name: editingSubject.name.trim().slice(0, 140),
        code: editingSubject.code.trim().toUpperCase().slice(0, 32),
        branch: editingSubject.branch.trim().slice(0, 80),
        semester: Number(editingSubject.semester),
        regulation: (editingSubject.regulation || '').trim().slice(0, 32),
        credits: Number(editingSubject.credits),
        description: (editingSubject.description || '').trim().slice(0, 600),
        isOfficial: true,
        ownerId: editingSubject.ownerId,
        createdAt: editingSubject.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'subjects', editingSubject.id), {
        name: patch.name,
        code: patch.code,
        branch: patch.branch,
        semester: patch.semester,
        regulation: patch.regulation,
        credits: patch.credits,
        description: patch.description,
        updatedAt: serverTimestamp(),
      });
      setSubjects((prev) =>
        prev.map((s) =>
          s.id === editingSubject.id
            ? {
                ...s,
                name: patch.name,
                code: patch.code,
                branch: patch.branch,
                semester: patch.semester,
                regulation: patch.regulation,
                credits: patch.credits,
                description: patch.description,
              }
            : s
        )
      );
      await recordActivityLog(user.uid, 'admin', 'Official Subject Updated', `${patch.code} - ${patch.name}`);
      await onRefreshLogs();
      setEditingSubject(null);
      showToast('Subject updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `subjects/${editingSubject.id}`);
    }
  };

  const handleDeleteSubject = async (sub: SubjectItem) => {
    if (!user) return;
    try {
      // Remove nested official syllabus units cleanly first
      const nestedUnits = units.filter((u) => u.subjectId === sub.id && u.isOfficial);
      await Promise.all(nestedUnits.map((u) => deleteDoc(doc(db, 'syllabusUnits', u.id))));
      await deleteDoc(doc(db, 'subjects', sub.id));
      setUnits((prev) => prev.filter((u) => u.subjectId !== sub.id || !u.isOfficial));
      setSubjects((prev) => prev.filter((s) => s.id !== sub.id));
      if (selectedSubjectId === sub.id) setSelectedSubjectId(null);
      setConfirmDeleteSubId(null);
      await recordActivityLog(user.uid, 'admin', 'Official Subject Deleted', `${sub.code} - ${sub.name}`);
      await onRefreshLogs();
      showToast('Subject deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${sub.id}`);
    }
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeSubject || !unitTitle.trim()) return;
    try {
      const payload = {
        subjectId: activeSubject.id,
        unitNumber: Math.min(12, Math.max(1, Number(unitNumber) || 1)),
        title: unitTitle.trim().slice(0, 180),
        topics: unitTopics.trim().slice(0, 2000),
        ownerId: user.uid,
        isOfficial: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'syllabusUnits'), payload);
      setUnits((prev) => [
        ...prev,
        { id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined },
      ]);
      setUnitNumber(payload.unitNumber + 1 <= 12 ? payload.unitNumber + 1 : 12);
      setUnitTitle('');
      setUnitTopics('');
      await recordActivityLog(
        user.uid,
        'admin',
        'Official Syllabus Unit Added',
        `${activeSubject.code} Unit ${payload.unitNumber}: ${payload.title}`
      );
      await onRefreshLogs();
      showToast('Syllabus unit added.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'syllabusUnits');
    }
  };

  const handleSaveUnitEdit = async () => {
    if (!user || !editingUnit || !editingUnit.title.trim()) return;
    try {
      const cleanTitle = editingUnit.title.trim().slice(0, 180);
      const cleanTopics = (editingUnit.topics || '').trim().slice(0, 2000);
      const cleanNum = Math.min(12, Math.max(1, Number(editingUnit.unitNumber) || 1));
      await updateDoc(doc(db, 'syllabusUnits', editingUnit.id), {
        unitNumber: cleanNum,
        title: cleanTitle,
        topics: cleanTopics,
        updatedAt: serverTimestamp(),
      });
      setUnits((prev) =>
        prev.map((u) =>
          u.id === editingUnit.id
            ? { ...u, unitNumber: cleanNum, title: cleanTitle, topics: cleanTopics }
            : u
        )
      );
      await recordActivityLog(
        user.uid,
        'admin',
        'Official Syllabus Unit Updated',
        `Unit ${cleanNum}: ${cleanTitle}`
      );
      await onRefreshLogs();
      setEditingUnit(null);
      showToast('Syllabus unit updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `syllabusUnits/${editingUnit.id}`);
    }
  };

  const handleDeleteUnit = async (u: SyllabusUnitItem) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'syllabusUnits', u.id));
      setUnits((prev) => prev.filter((x) => x.id !== u.id));
      setConfirmDeleteUnitId(null);
      await recordActivityLog(user.uid, 'admin', 'Official Syllabus Unit Deleted', `Unit ${u.unitNumber}: ${u.title}`);
      await onRefreshLogs();
      showToast('Syllabus unit deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `syllabusUnits/${u.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="font-display text-base font-bold mb-3">Publish Official Subject</h2>
        <form onSubmit={handleAddSubject} className="space-y-3">
          <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <input required placeholder="Code (e.g. CS301)" value={subCode} onChange={(e) => setSubCode(e.target.value)} className={inputCls} />
            <input required placeholder="Subject Name" value={subName} onChange={(e) => setSubName(e.target.value)} className={`${inputCls} lg:col-span-2`} />
            <input
              list="admin-branch-list"
              placeholder="Branch (e.g. CSE)"
              value={subBranch}
              onChange={(e) => setSubBranch(e.target.value)}
              className={inputCls}
            />
            <datalist id="admin-branch-list">
              {branchOptions.map((b) => <option key={b} value={b} />)}
            </datalist>
            <input
              list="admin-reg-list"
              placeholder="Regulation (e.g. R23)"
              value={subReg}
              onChange={(e) => setSubReg(e.target.value)}
              className={inputCls}
            />
            <datalist id="admin-reg-list">
              {regulations.map((r) => <option key={r.id} value={r.code} />)}
            </datalist>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={1} max={8} value={subSem} onChange={(e) => setSubSem(Number(e.target.value))} aria-label="Semester" title="Semester" className={`${inputCls} tabular-nums`} />
              <input type="number" min={0} max={10} step={0.5} value={subCredits} onChange={(e) => setSubCredits(Number(e.target.value))} aria-label="Credits" title="Credits" className={`${inputCls} tabular-nums`} />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input placeholder="Brief course description (optional)" value={subDesc} onChange={(e) => setSubDesc(e.target.value)} className={`${inputCls} flex-1`} />
            <button type="submit" className={btnPrimaryCls}>
              <Plus className="w-4 h-4" />
              Publish Subject
            </button>
          </div>
        </form>
      </Card>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Subjects list */}
        <Card className="lg:col-span-6 space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code or name..."
                className={`${inputCls} pl-9`}
              />
            </div>
            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className={`${inputCls} sm:w-32`}>
              <option value="all">Branch</option>
              {branchOptions.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select value={semFilter} onChange={(e) => setSemFilter(e.target.value)} className={`${inputCls} sm:w-28`}>
              <option value="all">Sem</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={String(n)}>Sem {n}</option>)}
            </select>
          </div>

          {filteredSubjects.length === 0 ? (
            <EmptyState
              icon={<BookMarked className="w-6 h-6" />}
              title="No official subjects"
              description="Publish your first official subject above to make it available to all students."
            />
          ) : (
            <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
              {filteredSubjects.map((s) => {
                const isSelected = activeSubject?.id === s.id;
                const isEditing = editingSubject?.id === s.id;
                const unitCount = units.filter((u) => u.subjectId === s.id && u.isOfficial).length;

                if (isEditing && editingSubject) {
                  return (
                    <div key={s.id} className="py-3 space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        <input value={editingSubject.code} onChange={(e) => setEditingSubject({ ...editingSubject, code: e.target.value })} className={inputCls} />
                        <input value={editingSubject.name} onChange={(e) => setEditingSubject({ ...editingSubject, name: e.target.value })} className={`${inputCls} col-span-2`} />
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        <input value={editingSubject.branch} onChange={(e) => setEditingSubject({ ...editingSubject, branch: e.target.value })} className={inputCls} placeholder="Branch" />
                        <input value={editingSubject.regulation || ''} onChange={(e) => setEditingSubject({ ...editingSubject, regulation: e.target.value })} className={inputCls} placeholder="Reg" />
                        <input type="number" min={1} max={8} value={editingSubject.semester} onChange={(e) => setEditingSubject({ ...editingSubject, semester: Number(e.target.value) })} className={inputCls} />
                        <input type="number" min={0} max={10} step={0.5} value={editingSubject.credits} onChange={(e) => setEditingSubject({ ...editingSubject, credits: Number(e.target.value) })} className={inputCls} />
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button type="button" onClick={() => void handleSaveSubjectEdit()} className="px-2.5 py-1 rounded-lg bg-[#287C68] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer">
                          <Check className="w-3.5 h-3.5" /> Save
                        </button>
                        <button type="button" onClick={() => setEditingSubject(null)} className="px-2.5 py-1 rounded-lg border border-[#142C2B]/15 text-xs cursor-pointer inline-flex items-center gap-1">
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={s.id}
                    onClick={() => setSelectedSubjectId(s.id)}
                    className={`py-3 px-2.5 -mx-2.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#287C68]/10 dark:bg-[#287C68]/20' : 'hover:bg-[#E3EAE3]/45 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        <span className="font-mono text-xs text-[#287C68] dark:text-[#D9A85B] mr-2">
                          {s.code}
                        </span>
                        {s.name}
                      </div>
                      <div className="text-[11px] opacity-65 mt-0.5">
                        {s.branch} · Sem {s.semester} · {s.credits} cr
                        {s.regulation ? ` · ${s.regulation}` : ''} · {unitCount} unit{unitCount === 1 ? '' : 's'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        aria-label={`Edit ${s.name}`}
                        onClick={() => setEditingSubject(s)}
                        className="p-1.5 rounded hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteSubId === s.id ? (
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => void handleDeleteSubject(s)} className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer">
                            Confirm
                          </button>
                          <button type="button" onClick={() => setConfirmDeleteSubId(null)} className="px-1.5 py-0.5 rounded border border-[#142C2B]/15 text-[10px] cursor-pointer">
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete ${s.name}`}
                          onClick={() => setConfirmDeleteSubId(s.id)}
                          className="p-1.5 rounded text-red-600 hover:bg-red-500/10 cursor-pointer"
                        >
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

        {/* Syllabus Units editor */}
        <Card className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
              <div>
                <h2 className="font-display text-base font-bold">
                  {activeSubject ? `${activeSubject.code} — Syllabus Units` : 'Syllabus Units'}
                </h2>
                <p className="text-xs opacity-65">
                  {activeSubject
                    ? `${activeSubject.name} · Official curriculum units visible to students and Quiz Studio.`
                    : 'Select an official subject on the left to manage its syllabus units.'}
                </p>
              </div>
            </div>
          </div>

          {activeSubject ? (
            <>
              <form onSubmit={handleAddUnit} className="space-y-2.5 p-3.5 rounded-xl bg-[#E3EAE3]/45 dark:bg-[#0E1F1E]">
                <div className="grid grid-cols-4 gap-2">
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={unitNumber}
                    onChange={(e) => setUnitNumber(Number(e.target.value))}
                    aria-label="Unit number"
                    className={`${inputCls} tabular-nums`}
                  />
                  <input
                    required
                    placeholder="Unit title (e.g. Trees & Graphs)"
                    value={unitTitle}
                    onChange={(e) => setUnitTitle(e.target.value)}
                    className={`${inputCls} col-span-3`}
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Key syllabus topics (comma-separated or bullet points)..."
                  value={unitTopics}
                  onChange={(e) => setUnitTopics(e.target.value)}
                  className={inputCls}
                />
                <div className="flex justify-end">
                  <button type="submit" className={btnPrimaryCls}>
                    <Plus className="w-4 h-4" />
                    Add Syllabus Unit
                  </button>
                </div>
              </form>

              {activeUnits.length === 0 ? (
                <EmptyState
                  icon={<Layers className="w-5 h-5" />}
                  title="No syllabus units yet"
                  description="Add official units above so students can track progress and generate unit quizzes."
                />
              ) : (
                <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                  {activeUnits.map((u) => {
                    const isEditingU = editingUnit?.id === u.id;
                    if (isEditingU && editingUnit) {
                      return (
                        <div key={u.id} className="py-3 space-y-2">
                          <div className="grid grid-cols-4 gap-2">
                            <input type="number" min={1} max={12} value={editingUnit.unitNumber} onChange={(e) => setEditingUnit({ ...editingUnit, unitNumber: Number(e.target.value) })} className={inputCls} />
                            <input value={editingUnit.title} onChange={(e) => setEditingUnit({ ...editingUnit, title: e.target.value })} className={`${inputCls} col-span-3`} />
                          </div>
                          <textarea rows={2} value={editingUnit.topics || ''} onChange={(e) => setEditingUnit({ ...editingUnit, topics: e.target.value })} className={inputCls} />
                          <div className="flex justify-end gap-1.5">
                            <button type="button" onClick={() => void handleSaveUnitEdit()} className="px-2.5 py-1 rounded-lg bg-[#287C68] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer">
                              <Check className="w-3.5 h-3.5" /> Save
                            </button>
                            <button type="button" onClick={() => setEditingUnit(null)} className="px-2.5 py-1 rounded-lg border border-[#142C2B]/15 text-xs cursor-pointer inline-flex items-center gap-1">
                              <X className="w-3.5 h-3.5" /> Cancel
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={u.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold">
                            <span className="font-mono text-xs text-[#287C68] dark:text-[#D9A85B] mr-1.5">
                              Unit {u.unitNumber}
                            </span>
                            {u.title}
                          </div>
                          {u.topics && (
                            <p className="text-xs opacity-70 mt-1 leading-relaxed">{u.topics}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => setEditingUnit(u)} aria-label={`Edit Unit ${u.unitNumber}`} className="p-1.5 rounded hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteUnitId === u.id ? (
                            <div className="inline-flex gap-1">
                              <button type="button" onClick={() => void handleDeleteUnit(u)} className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer">
                                Confirm
                              </button>
                              <button type="button" onClick={() => setConfirmDeleteUnitId(null)} className="px-1.5 py-0.5 rounded border border-[#142C2B]/15 text-[10px] cursor-pointer">
                                No
                              </button>
                            </div>
                          ) : (
                            <button type="button" onClick={() => setConfirmDeleteUnitId(u.id)} aria-label={`Delete Unit ${u.unitNumber}`} className="p-1.5 rounded text-red-600 hover:bg-red-500/10 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <EmptyState
              icon={<Layers className="w-5 h-5" />}
              title="Select a subject"
              description="Publish or select an official subject to add, edit, or remove syllabus units."
            />
          )}
        </Card>
      </div>
    </div>
  );
}
