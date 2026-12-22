import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Plus, Trash2, LineChart as LineIcon } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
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
import { calculateGrade, type QuizAttemptItem, type StudentMarkItem } from '../lib/types';

export function IntelligencePage() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [marks, setMarks] = useState<StudentMarkItem[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [semester, setSemester] = useState(profile?.semester || 1);
  const [credits, setCredits] = useState(4);
  const [internalMarks, setInternalMarks] = useState(32);
  const [assignmentMarks, setAssignmentMarks] = useState(8);
  const [externalMarks, setExternalMarks] = useState(45);
  const [examStatus, setExamStatus] = useState<StudentMarkItem['examStatus']>('Pass');

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    async function load() {
      setLoading(true);
      try {
        const [mSnap, aSnap] = await Promise.all([
          getDocs(query(collection(db, 'studentMarks'), where('ownerId', '==', uid), limit(100))),
          getDocs(query(collection(db, 'quizAttempts'), where('ownerId', '==', uid), limit(50))),
        ]);
        setMarks(
          mSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<StudentMarkItem, 'id'>) }))
            .sort((a, b) => a.semester - b.semester)
        );
        setAttempts(
          aSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<QuizAttemptItem, 'id'>) }))
            .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0))
        );
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [user]);

  const handleAddMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !subjectCode.trim() || !subjectName.trim()) return;
    const total = Math.min(100, Number(internalMarks) + Number(assignmentMarks) + Number(externalMarks));
    const { grade, points } = calculateGrade(total, examStatus);

    try {
      const payload = {
        ownerId: user.uid,
        subjectCode: subjectCode.trim().toUpperCase().slice(0, 32),
        subjectName: subjectName.trim().slice(0, 140),
        semester: Number(semester),
        credits: Number(credits),
        internalMarks: Number(internalMarks),
        assignmentMarks: Number(assignmentMarks),
        externalMarks: Number(externalMarks),
        totalMarks: total,
        grade,
        gradePoints: points,
        examStatus,
        verificationStatus: 'self-reported' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'studentMarks'), payload);
      setMarks((prev) =>
        [...prev, { id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined }].sort(
          (a, b) => a.semester - b.semester
        )
      );
      setSubjectCode('');
      setSubjectName('');
      setShowAdd(false);
      showToast('Mark entry saved (self-reported).', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'studentMarks');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'studentMarks', id));
      setMarks((prev) => prev.filter((m) => m.id !== id));
      showToast('Entry removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `studentMarks/${id}`);
    }
  };

  const gpaStats = useMemo(() => {
    const valid = marks.filter((m) => m.examStatus === 'Pass' || m.examStatus === 'Fail');
    const totalCredits = valid.reduce((s, m) => s + m.credits, 0);
    const weighted = valid.reduce((s, m) => s + (m.gradePoints || 0) * m.credits, 0);
    const cgpa = totalCredits > 0 ? (weighted / totalCredits).toFixed(2) : '—';

    const bySem = new Map<number, { weighted: number; credits: number }>();
    valid.forEach((m) => {
      const b = bySem.get(m.semester) || { weighted: 0, credits: 0 };
      b.weighted += (m.gradePoints || 0) * m.credits;
      b.credits += m.credits;
      bySem.set(m.semester, b);
    });
    const sgpaSeries = Array.from(bySem.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([sem, val]) => ({
        semester: `Sem ${sem}`,
        sgpa: val.credits > 0 ? Number((val.weighted / val.credits).toFixed(2)) : 0,
      }));

    const verifiedCount = marks.filter((m) => m.verificationStatus === 'verified').length;
    return { cgpa, totalCredits, sgpaSeries, verifiedCount };
  }, [marks]);

  const quizTrend = useMemo(
    () =>
      attempts.map((a, i) => ({
        attempt: `#${i + 1}`,
        score: a.percentage,
      })),
    [attempts]
  );

  return (
    <div>
      <PageHeader
        title="Academic Intelligence"
        subtitle="Track internal, assignment, and external marks with SGPA/CGPA calculations. Self-reported entries are clearly distinguished from administrator-verified results."
        action={
          <button type="button" onClick={() => setShowAdd((s) => !s)} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            Add Mark Entry
          </button>
        }
      />

      {showAdd && (
        <Card className="mb-6">
          <form onSubmit={handleAddMark} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Subject Code</label>
              <input
                type="text"
                required
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
                placeholder="Enter subject code"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Subject Name</label>
              <input
                type="text"
                required
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Data Structures"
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
            <div>
              <label className="block text-xs font-medium mb-1">Internal Marks</label>
              <input
                type="number"
                min={0}
                max={40}
                value={internalMarks}
                onChange={(e) => setInternalMarks(Number(e.target.value))}
                className={`${inputCls} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Assignment Marks</label>
              <input
                type="number"
                min={0}
                max={20}
                value={assignmentMarks}
                onChange={(e) => setAssignmentMarks(Number(e.target.value))}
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
                onChange={(e) => setExternalMarks(Number(e.target.value))}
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
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className={btnSecondaryCls}>
                Cancel
              </button>
              <button type="submit" className={btnPrimaryCls}>
                Save Mark Entry
              </button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
        <StatTile label="Cumulative CGPA" value={gpaStats.cgpa} meta="10-point grading scale" tone="gold" />
        <StatTile label="Recorded Credits" value={gpaStats.totalCredits} meta={`${marks.length} courses`} />
        <StatTile label="Verified Results" value={gpaStats.verifiedCount} meta={`${marks.length - gpaStats.verifiedCount} self-reported`} tone="emerald" />
        <StatTile label="Quiz Attempts" value={attempts.length} meta="Tracked trend" />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mb-6">
        <Card>
          <h2 className="font-display text-base font-bold mb-4">Semester-wise SGPA Trend</h2>
          {gpaStats.sgpaSeries.length === 0 ? (
            <EmptyState
              icon={<LineIcon className="w-5 h-5" />}
              title="No semester grades yet"
              description="Add subject mark entries to calculate your SGPA progression."
            />
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gpaStats.sgpaSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,44,43,0.1)" />
                  <XAxis dataKey="semester" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="sgpa" stroke="#287C68" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="font-display text-base font-bold mb-4">Quiz Score Trend</h2>
          {quizTrend.length === 0 ? (
            <EmptyState
              icon={<LineIcon className="w-5 h-5" />}
              title="No quiz data yet"
              description="Complete quizzes in Quiz Studio to monitor accuracy over time."
            />
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={quizTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,44,43,0.1)" />
                  <XAxis dataKey="attempt" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="score" stroke="#D9A85B" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="font-display text-base font-bold mb-4">Academic History Ledger</h2>
        {loading ? (
          <LoadingBlock />
        ) : marks.length === 0 ? (
          <p className="text-sm text-[#263A35]/65 dark:text-[#E3EAE3]/65">
            No academic mark records entered yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#142C2B]/12 dark:border-[#E3EAE3]/12 text-xs text-left text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                  <th className="py-2.5 pr-3">Sem</th>
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 pr-3">Subject</th>
                  <th className="py-2.5 pr-3 text-right">Credits</th>
                  <th className="py-2.5 pr-3 text-right">Total</th>
                  <th className="py-2.5 pr-3">Grade</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Source</th>
                  <th className="py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                {marks.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-3 tabular-nums">{m.semester}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs">{m.subjectCode}</td>
                    <td className="py-2.5 pr-3 font-medium">{m.subjectName}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{m.credits}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{m.totalMarks ?? '—'}</td>
                    <td className="py-2.5 pr-3 font-semibold">{m.grade || '—'}</td>
                    <td className="py-2.5 pr-3">{m.examStatus}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70">
                      {m.verificationStatus === 'verified' ? 'Verified Official' : 'Self-reported'}
                    </td>
                    <td className="py-2.5 text-right">
                      {m.verificationStatus === 'self-reported' && (
                        <button
                          type="button"
                          onClick={() => handleDelete(m.id)}
                          aria-label="Delete mark entry"
                          className="p-1 text-[#263A35]/50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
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
