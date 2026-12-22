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
import { Plus, Trash2, CheckCircle2, Circle, BookMarked } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { awardXpAndStreak, tryUnlockBadge } from '../lib/gamification';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  Card,
  EmptyState,
  inputCls,
  LoadingBlock,
  PageHeader,
} from '../components/ui';
import type { SubjectItem, SyllabusUnitItem } from '../lib/types';

export function SubjectsPage() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [units, setUnits] = useState<SyllabusUnitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [semester, setSemester] = useState(profile?.semester || 1);
  const [credits, setCredits] = useState(4);
  const [description, setDescription] = useState('');

  const [unitTitle, setUnitTitle] = useState('');
  const [unitTopics, setUnitTopics] = useState('');

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    async function load() {
      setLoading(true);
      try {
        const [ownS, offS, ownU, offU] = await Promise.all([
          getDocs(query(collection(db, 'subjects'), where('ownerId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'subjects'), where('isOfficial', '==', true), limit(50))),
          getDocs(query(collection(db, 'syllabusUnits'), where('ownerId', '==', uid), limit(150))),
          getDocs(query(collection(db, 'syllabusUnits'), where('isOfficial', '==', true), limit(150))),
        ]);
        const sMap = new Map<string, SubjectItem>();
        ownS.docs.forEach((d) => sMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
        offS.docs.forEach((d) => sMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
        const sList = Array.from(sMap.values());
        setSubjects(sList);
        if (sList.length > 0 && !selectedId) setSelectedId(sList[0].id);

        const uMap = new Map<string, SyllabusUnitItem>();
        ownU.docs.forEach((d) => uMap.set(d.id, { id: d.id, ...(d.data() as Omit<SyllabusUnitItem, 'id'>) }));
        offU.docs.forEach((d) => uMap.set(d.id, { id: d.id, ...(d.data() as Omit<SyllabusUnitItem, 'id'>) }));
        setUnits(Array.from(uMap.values()));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [user]);

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim() || !code.trim()) return;
    try {
      const payload = {
        name: name.trim().slice(0, 140),
        code: code.trim().toUpperCase().slice(0, 32),
        branch: profile?.branch || 'Computer Science and Engineering',
        academicYear: profile?.academicYear || '1st Year',
        semester: Number(semester),
        regulation: profile?.regulation || 'R2021',
        credits: Number(credits),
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
      showToast('Subject added.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'subjects');
    }
  };

  const handleDeleteSubject = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'subjects', id));
      setSubjects((prev) => prev.filter((s) => s.id !== id));
      if (selectedId === id) setSelectedId(null);
      showToast('Subject removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${id}`);
    }
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedId || !unitTitle.trim()) return;
    const currentUnits = units.filter((u) => u.subjectId === selectedId);
    try {
      const payload = {
        subjectId: selectedId,
        unitNumber: Math.min(12, currentUnits.length + 1),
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

  const activeSubject = subjects.find((s) => s.id === selectedId);
  const activeUnits = units
    .filter((u) => u.subjectId === selectedId)
    .sort((a, b) => a.unitNumber - b.unitNumber);

  return (
    <div>
      <PageHeader
        title="My Subjects"
        subtitle="Manage your B.Tech courses, credit distribution, and unit-by-unit syllabus completion."
        action={
          <button type="button" onClick={() => setShowAdd((s) => !s)} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            Add Subject
          </button>
        }
      />

      {showAdd && (
        <Card className="mb-6">
          <form onSubmit={handleAddSubject} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Subject Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Transforms and Partial Differential Equations"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Subject Code</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. MA3351"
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
                  min={1}
                  max={6}
                  step={0.5}
                  value={credits}
                  onChange={(e) => setCredits(Number(e.target.value))}
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium mb-1">Description (Optional)</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className={btnSecondaryCls}>
                Cancel
              </button>
              <button type="submit" className={btnPrimaryCls}>
                Save Subject
              </button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <LoadingBlock label="Loading subjects..." />
      ) : subjects.length === 0 ? (
        <EmptyState
          icon={<BookMarked className="w-6 h-6" />}
          title="No subjects added yet"
          description="Add your current semester courses to track syllabus units, credits, and exam progress."
          action={
            <button type="button" onClick={() => setShowAdd(true)} className={btnPrimaryCls}>
              <Plus className="w-4 h-4" />
              Add First Subject
            </button>
          }
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-2.5">
            {subjects.map((s) => {
              const sUnits = units.filter((u) => u.subjectId === s.id);
              const pct =
                sUnits.length > 0
                  ? Math.round((sUnits.filter((u) => u.isCompleted).length / sUnits.length) * 100)
                  : 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    selectedId === s.id
                      ? 'bg-[#142C2B] text-[#F4F1E8] border-[#142C2B]'
                      : 'bg-white dark:bg-[#142C2B] border-[#142C2B]/10 dark:border-[#E3EAE3]/10 hover:border-[#287C68]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#D9A85B]">{s.code}</span>
                    <span className="text-xs opacity-75 tabular-nums">{s.credits} cr · Sem {s.semester}</span>
                  </div>
                  <div className="mt-1 font-display text-sm font-semibold truncate">{s.name}</div>
                  <div className="mt-3 h-1.5 rounded-full bg-black/15 dark:bg-white/10 overflow-hidden">
                    <div className="h-full bg-[#287C68] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1 text-[11px] opacity-75 tabular-nums">
                    {pct}% syllabus completed · {s.isOfficial ? 'Official' : 'Personal'}
                  </div>
                </button>
              );
            })}
          </div>

          <Card className="lg:col-span-8">
            {activeSubject && (
              <>
                <div className="flex items-start justify-between gap-4 pb-4 mb-5 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
                  <div>
                    <div className="font-mono text-xs text-[#287C68] dark:text-[#D9A85B]">
                      {activeSubject.code} · Semester {activeSubject.semester} · {activeSubject.credits} Credits
                    </div>
                    <h2 className="font-display text-xl font-bold mt-1">{activeSubject.name}</h2>
                    {activeSubject.description && (
                      <p className="text-sm text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-1">
                        {activeSubject.description}
                      </p>
                    )}
                  </div>
                  {!activeSubject.isOfficial && activeSubject.ownerId === user?.uid && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSubject(activeSubject.id)}
                      aria-label="Delete subject"
                      className="p-2 rounded-lg text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 mb-6">
                  {activeUnits.length === 0 ? (
                    <p className="text-sm text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                      No syllabus units added yet for this subject.
                    </p>
                  ) : (
                    activeUnits.map((u) => (
                      <div
                        key={u.id}
                        className="p-3.5 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/8 dark:border-[#E3EAE3]/10 flex items-start gap-3"
                      >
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
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleAddUnit} className="pt-4 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/10 grid sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={unitTitle}
                    onChange={(e) => setUnitTitle(e.target.value)}
                    placeholder="New unit title"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={unitTopics}
                    onChange={(e) => setUnitTopics(e.target.value)}
                    placeholder="Key topics (comma-separated)"
                    className={inputCls}
                  />
                  <div className="sm:col-span-2 flex justify-end">
                    <button type="submit" className={btnPrimaryCls}>
                      <Plus className="w-4 h-4" />
                      Add Syllabus Unit
                    </button>
                  </div>
                </form>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
