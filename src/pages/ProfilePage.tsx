import React, { useEffect, useState } from 'react';
import { collection, doc, getDocs, limit, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Save } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { btnPrimaryCls, Card, inputCls, PageHeader } from '../components/ui';

export function ProfilePage() {
  const { user, profile, refreshProfile, displayCollege, institution } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [studentId, setStudentId] = useState(profile?.studentId || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [branch, setBranch] = useState(profile?.branch || '');
  const [academicYear, setAcademicYear] = useState(profile?.academicYear || '1st Year');
  const [semester, setSemester] = useState(profile?.semester || 1);
  const [regulation, setRegulation] = useState(profile?.regulation || '');
  const [studyGoals, setStudyGoals] = useState(profile?.studyGoals || '');
  const [configuredBranches, setConfiguredBranches] = useState<string[]>([]);
  const [configuredRegulations, setConfiguredRegulations] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName || '');
    setStudentId(profile.studentId || '');
    setPhone(profile.phone || '');
    setBranch(profile.branch || '');
    setAcademicYear(profile.academicYear || '1st Year');
    setSemester(profile.semester || 1);
    setRegulation(profile.regulation || '');
    setStudyGoals(profile.studyGoals || '');
  }, [profile]);

  useEffect(() => {
    const loadOptions = async () => {
      try {
        const [bSnap, rSnap] = await Promise.all([
          getDocs(query(collection(db, 'branches'), limit(40))),
          getDocs(query(collection(db, 'regulations'), limit(30))),
        ]);
        setConfiguredBranches(
          bSnap.docs.map((d) => String(d.data().name || '')).filter(Boolean)
        );
        setConfiguredRegulations(
          rSnap.docs.map((d) => String(d.data().code || d.data().name || '')).filter(Boolean)
        );
      } catch {
        // Keep manual entry available
      }
    };
    loadOptions();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        fullName: fullName.trim().slice(0, 120),
        studentId: studentId.trim().slice(0, 40),
        phone: phone.trim().slice(0, 24),
        branch: branch.trim().slice(0, 80),
        academicYear,
        semester: Number(semester),
        regulation: regulation.trim().slice(0, 32),
        studyGoals: studyGoals.trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      showToast('Profile updated successfully.', 'success');
    } catch (err) {
      showToast('Unable to save profile changes. Please verify your email and try again.', 'error');
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="My Profile"
        subtitle="Review and update your academic registration details."
      />

      <Card>
        <div className="pb-4 mb-5 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-display text-lg font-bold">{profile?.fullName}</div>
            <div className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 mt-0.5">
              {user?.email} · {institution.studentCategory} · Role:{' '}
              {profile?.role === 'admin' ? 'Administrator' : 'Student'}
            </div>
          </div>
          <span className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B]">
            {displayCollege(profile?.college)}
          </span>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputCls} required />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Student ID</label>
              <input value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="Enter Student ID" className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone Number</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Branch</label>
              <input
                list="profile-branch-options"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="Enter your branch"
                className={inputCls}
              />
              {configuredBranches.length > 0 && (
                <datalist id="profile-branch-options">
                  {configuredBranches.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Academic Year</label>
              <select value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className={inputCls}>
                <option>1st Year</option>
                <option>2nd Year</option>
                <option>3rd Year</option>
                <option>4th Year</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Semester</label>
                <select value={semester} onChange={(e) => setSemester(Number(e.target.value))} className={inputCls}>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>
                      Sem {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Regulation</label>
                <input
                  list="profile-regulation-options"
                  value={regulation}
                  onChange={(e) => setRegulation(e.target.value)}
                  placeholder="Enter regulation"
                  className={inputCls}
                />
                {configuredRegulations.length > 0 && (
                  <datalist id="profile-regulation-options">
                    {configuredRegulations.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Study Goals</label>
            <textarea rows={3} value={studyGoals} onChange={(e) => setStudyGoals(e.target.value)} className={inputCls} />
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}

