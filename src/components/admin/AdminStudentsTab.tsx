import { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, isLegacyInstitutionName, OperationType } from '../../lib/firebase';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { recordActivityLog } from '../../lib/gamification';
import { btnPrimaryCls, btnSecondaryCls, Card, EmptyState, inputCls } from '../ui';
import { formatAdminDate } from './adminTypes';
import type { AcademicConfigItem, UserProfile } from '../../lib/types';

interface AdminStudentsTabProps {
  students: UserProfile[];
  setStudents: React.Dispatch<React.SetStateAction<UserProfile[]>>;
  branches: AcademicConfigItem[];
  onRefreshLogs: () => Promise<void>;
}

export function AdminStudentsTab({
  students,
  setStudents,
  branches,
  onRefreshLogs,
}: AdminStudentsTabProps) {
  const { user, displayCollege, institutionLabel } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [semesterFilter, setSemesterFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [selectedStudent, setSelectedStudent] = useState<UserProfile | null>(null);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [migratingLegacy, setMigratingLegacy] = useState(false);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const b of branches) set.add(b.name);
    for (const s of students) if (s.branch) set.add(s.branch);
    return Array.from(set).sort();
  }, [branches, students]);

  const legacyStudents = useMemo(
    () => students.filter((s) => isLegacyInstitutionName(s.college)),
    [students]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((st) => {
      const status = st.accountStatus || 'active';
      if (branchFilter !== 'all' && (st.branch || '') !== branchFilter) return false;
      if (semesterFilter !== 'all' && String(st.semester || 1) !== semesterFilter) return false;
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (q) {
        const hay = `${st.fullName} ${st.studentId || ''} ${st.email} ${st.branch || ''} ${st.regulation || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, search, branchFilter, semesterFilter, statusFilter]);

  const toggleAccountStatus = async (student: UserProfile) => {
    if (!user) return;
    if (student.uid === user.uid) {
      showToast('You cannot suspend your own administrator account.', 'error');
      return;
    }
    const current = student.accountStatus || 'active';
    const next: 'active' | 'suspended' = current === 'suspended' ? 'active' : 'suspended';
    setUpdatingUid(student.uid);
    try {
      await updateDoc(doc(db, 'users', student.uid), {
        accountStatus: next,
        updatedAt: serverTimestamp(),
      });
      setStudents((prev) =>
        prev.map((s) => (s.uid === student.uid ? { ...s, accountStatus: next } : s))
      );
      if (selectedStudent?.uid === student.uid) {
        setSelectedStudent({ ...selectedStudent, accountStatus: next });
      }
      await recordActivityLog(
        user.uid,
        'admin',
        next === 'suspended' ? 'Student Account Suspended' : 'Student Account Reactivated',
        `${student.fullName} (${student.email})`
      );
      await onRefreshLogs();
      showToast(
        next === 'suspended'
          ? `${student.fullName} suspended.`
          : `${student.fullName} reactivated.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${student.uid}`);
    } finally {
      setUpdatingUid(null);
    }
  };

  const migrateLegacyRecords = async () => {
    if (!user || legacyStudents.length === 0) return;
    setMigratingLegacy(true);
    try {
      const targetCollege = institutionLabel.slice(0, 160);
      await Promise.all(
        legacyStudents.map((st) =>
          updateDoc(doc(db, 'users', st.uid), {
            college: targetCollege,
            updatedAt: serverTimestamp(),
          })
        )
      );
      setStudents((prev) =>
        prev.map((st) =>
          isLegacyInstitutionName(st.college) ? { ...st, college: targetCollege } : st
        )
      );
      await recordActivityLog(
        user.uid,
        'admin',
        'Updated Legacy College Records',
        `Updated ${legacyStudents.length} record(s) to ${targetCollege}`
      );
      await onRefreshLogs();
      showToast(`Updated ${legacyStudents.length} legacy student record(s).`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update legacy student records.',
        'error'
      );
    } finally {
      setMigratingLegacy(false);
    }
  };

  return (
    <div className="space-y-5">
      {legacyStudents.length > 0 && (
        <Card className="border-[#D9A85B]/45 bg-[#D9A85B]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm">
            <p className="font-semibold">
              {legacyStudents.length} student record(s) reference a previous institution name
            </p>
            <p className="text-xs opacity-75 mt-0.5">
              Update only the college label to <strong>{institutionLabel}</strong> while keeping all academic data intact.
            </p>
          </div>
          <button
            type="button"
            disabled={migratingLegacy}
            onClick={() => void migrateLegacyRecords()}
            className={btnPrimaryCls}
          >
            <RefreshCw className={`w-4 h-4 ${migratingLegacy ? 'animate-spin' : ''}`} />
            {migratingLegacy ? 'Updating...' : 'Update Records'}
          </button>
        </Card>
      )}

      <Card>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-base font-bold">
              Student & Account Directory ({filtered.length} / {students.length})
            </h2>
            <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
              Inspect profiles and manage account status. Role elevation stays strictly protected by Firestore security rules.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, email..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className={inputCls}>
            <option value="all">All Branches</option>
            {branchOptions.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <select value={semesterFilter} onChange={(e) => setSemesterFilter(e.target.value)} className={inputCls}>
            <option value="all">All Semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
              <option key={sem} value={String(sem)}>Semester {sem}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
            className={inputCls}
          >
            <option value="all">All Account Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No matching accounts"
            description="Adjust your search or filters to view student records."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#142C2B]/12 dark:border-[#E3EAE3]/12 text-xs text-left opacity-70">
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">Student ID</th>
                  <th className="py-2 pr-3">Branch / Sem</th>
                  <th className="py-2 pr-3">XP / Streak</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                {filtered.map((st) => {
                  const isSuspended = st.accountStatus === 'suspended';
                  const isSelf = st.uid === user?.uid;
                  return (
                    <tr key={st.uid} className="hover:bg-[#E3EAE3]/35 dark:hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 pr-3">
                        <div className="font-medium">{st.fullName}</div>
                        <div className="text-xs opacity-65">{st.email}</div>
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs">{st.studentId || '—'}</td>
                      <td className="py-3 pr-3 text-xs">
                        <div>{st.branch || '—'}</div>
                        <div className="opacity-60">
                          Sem {st.semester || 1} {st.regulation ? `· ${st.regulation}` : ''}
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs tabular-nums">
                        <div>{st.xp || 0} XP</div>
                        <div className="opacity-60">{st.currentStreak || 0}d streak</div>
                      </td>
                      <td className="py-3 pr-3">
                        <span className="inline-flex items-center gap-1 text-xs capitalize">
                          {st.role === 'admin' && <ShieldCheck className="w-3.5 h-3.5 text-[#D9A85B]" />}
                          {st.role}
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            isSuspended
                              ? 'bg-red-500/12 text-red-700 dark:text-red-300'
                              : 'bg-[#287C68]/12 text-[#206655] dark:bg-[#287C68]/25 dark:text-[#9BE0CC]'
                          }`}
                        >
                          {isSuspended ? <UserX className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                          {isSuspended ? 'Suspended' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedStudent(st)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#142C2B]/15 dark:border-[#E3EAE3]/15 text-xs font-medium hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={updatingUid === st.uid}
                              onClick={() => void toggleAccountStatus(st)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 ${
                                isSuspended
                                  ? 'border-[#287C68]/35 text-[#287C68] hover:bg-[#287C68]/10'
                                  : 'border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10'
                              }`}
                            >
                              {isSuspended ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Activate
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  Suspend
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Profile Detail Modal */}
      {selectedStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0D1C1B]/65 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Student profile details"
        >
          <Card className="w-full max-w-xl max-h-[85vh] overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/12">
              <div>
                <h3 className="font-display text-lg font-bold">{selectedStudent.fullName}</h3>
                <p className="text-xs opacity-70 mt-0.5">{selectedStudent.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                aria-label="Close student profile"
                className="p-1.5 rounded-lg hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5 py-5 text-sm">
              {[
                { label: 'Student ID', value: selectedStudent.studentId || '—' },
                { label: 'Institution', value: displayCollege(selectedStudent.college) },
                { label: 'Branch', value: selectedStudent.branch || '—' },
                { label: 'Academic Year', value: selectedStudent.academicYear || '—' },
                { label: 'Semester', value: `Semester ${selectedStudent.semester || 1}` },
                { label: 'Regulation', value: selectedStudent.regulation || '—' },
                { label: 'Phone', value: selectedStudent.phone || '—' },
                { label: 'Preferred Language', value: selectedStudent.preferredLanguage || 'English' },
                { label: 'Role', value: selectedStudent.role },
                {
                  label: 'Account Status',
                  value: selectedStudent.accountStatus === 'suspended' ? 'Suspended' : 'Active',
                },
                { label: 'Onboarding', value: selectedStudent.onboardingCompleted ? 'Completed' : 'Pending' },
                { label: 'Joined', value: formatAdminDate(selectedStudent.createdAt) },
                { label: 'Total XP / Level', value: `${selectedStudent.xp || 0} XP · Level ${selectedStudent.level || 1}` },
                { label: 'Streaks', value: `${selectedStudent.currentStreak || 0}d current · ${selectedStudent.longestStreak || 0}d best` },
              ].map((row) => (
                <div key={row.label} className="rounded-lg bg-[#E3EAE3]/45 dark:bg-[#0E1F1E] p-3">
                  <div className="text-[11px] uppercase tracking-wider opacity-60 font-semibold">
                    {row.label}
                  </div>
                  <div className="mt-0.5 text-sm font-medium break-words">{row.value}</div>
                </div>
              ))}
            </div>

            {selectedStudent.studyGoals && (
              <div className="pb-4 text-xs">
                <div className="font-semibold uppercase tracking-wider opacity-60 mb-1">
                  Study Goals
                </div>
                <p className="opacity-85 leading-relaxed">{selectedStudent.studyGoals}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/12">
              {selectedStudent.uid !== user?.uid && (
                <button
                  type="button"
                  disabled={updatingUid === selectedStudent.uid}
                  onClick={() => void toggleAccountStatus(selectedStudent)}
                  className={selectedStudent.accountStatus === 'suspended' ? btnPrimaryCls : btnSecondaryCls}
                >
                  {selectedStudent.accountStatus === 'suspended' ? 'Reactivate Account' : 'Suspend Account'}
                </button>
              )}
              <button type="button" onClick={() => setSelectedStudent(null)} className={btnSecondaryCls}>
                Close
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
