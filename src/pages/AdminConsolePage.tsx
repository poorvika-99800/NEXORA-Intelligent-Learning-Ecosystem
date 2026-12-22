import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  BarChart3,
  BookMarked,
  Building2,
  Calendar,
  FolderOpen,
  Layers,
  LogOut,
  Megaphone,
  RefreshCw,
  Save,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  db,
  formatInstitutionLabel,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { apiGetAdminSystemStatus, type StorageStatusResponse } from '../lib/api';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { recordActivityLog } from '../lib/gamification';
import { btnPrimaryCls, btnSecondaryCls, Card, inputCls, LoadingBlock, PageHeader } from '../components/ui';
import { AdminAnalyticsTab } from '../components/admin/AdminAnalyticsTab';
import { AdminStudentsTab } from '../components/admin/AdminStudentsTab';
import { AdminStructureTab } from '../components/admin/AdminStructureTab';
import { AdminSubjectsTab } from '../components/admin/AdminSubjectsTab';
import { AdminMaterialsTab } from '../components/admin/AdminMaterialsTab';
import { AdminAnnouncementsTab } from '../components/admin/AdminAnnouncementsTab';
import { AdminExamsTab } from '../components/admin/AdminExamsTab';
import { AdminAuditTab } from '../components/admin/AdminAuditTab';
import type { AdminTab } from '../components/admin/adminTypes';
import type {
  AcademicConfigItem,
  ActivityLogEntry,
  AnnouncementItem,
  ExamCalendarEntry,
  QuizAttemptItem,
  StudyMaterialItem,
  SubjectItem,
  SyllabusUnitItem,
  UserProfile,
} from '../lib/types';

const NAV_ITEMS: {
  id: AdminTab;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'analytics', label: 'Analytics', description: 'Live metrics & charts', icon: BarChart3 },
  { id: 'students', label: 'Students', description: 'Profiles & account status', icon: Users },
  { id: 'structure', label: 'Academic Structure', description: 'Branches, years, regs', icon: Layers },
  { id: 'subjects', label: 'Subjects & Syllabus', description: 'Official curriculum', icon: BookMarked },
  { id: 'materials', label: 'Study Materials', description: 'Verified uploads', icon: FolderOpen },
  { id: 'announcements', label: 'Announcements', description: 'Notices & notifications', icon: Megaphone },
  { id: 'exams', label: 'Exam Calendar', description: 'Schedules & dates', icon: Calendar },
  { id: 'institution', label: 'Institution', description: 'AITS Tirupati details', icon: Building2 },
  { id: 'audit', label: 'Audit Logs', description: 'Change history & CSV', icon: ScrollText },
];

export function AdminConsolePage() {
  const {
    user,
    isAdmin,
    adminLoading,
    adminSource,
    reverifyAdmin,
    institution,
    institutionLabel,
    refreshInstitution,
    logout,
  } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [storageStatus, setStorageStatus] = useState<StorageStatusResponse | null>(null);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [branches, setBranches] = useState<AcademicConfigItem[]>([]);
  const [regulations, setRegulations] = useState<AcademicConfigItem[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicConfigItem[]>([]);
  const [semesters, setSemesters] = useState<AcademicConfigItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [units, setUnits] = useState<SyllabusUnitItem[]>([]);
  const [materials, setMaterials] = useState<StudyMaterialItem[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttemptItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [exams, setExams] = useState<ExamCalendarEntry[]>([]);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);

  // Institution settings form
  const [instName, setInstName] = useState(institution.institutionName);
  const [instShort, setInstShort] = useState(institution.shortName);
  const [instLocation, setInstLocation] = useState(institution.location);
  const [instCategory, setInstCategory] = useState(institution.studentCategory);
  const [savingInst, setSavingInst] = useState(false);

  useEffect(() => {
    setInstName(institution.institutionName);
    setInstShort(institution.shortName);
    setInstLocation(institution.location);
    setInstCategory(institution.studentCategory);
  }, [institution]);

  const refreshLogs = useCallback(async () => {
    try {
      const snap = await getDocs(
        query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(120))
      ).catch(() => getDocs(query(collection(db, 'activityLogs'), limit(120))));
      setLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLogEntry, 'id'>) })));
    } catch {
      // Keep existing logs if transient refresh fails
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [
        sysRes,
        uSnap,
        bSnap,
        rSnap,
        aySnap,
        semSnap,
        subSnap,
        unitSnap,
        matSnap,
        quizSnap,
        annSnap,
        exSnap,
        logSnap,
      ] = await Promise.all([
        apiGetAdminSystemStatus().catch(() => null),
        getDocs(query(collection(db, 'users'), limit(200))),
        getDocs(query(collection(db, 'branches'), limit(50))),
        getDocs(query(collection(db, 'regulations'), limit(30))),
        getDocs(query(collection(db, 'academicYears'), limit(30))),
        getDocs(query(collection(db, 'semesters'), limit(20))),
        getDocs(query(collection(db, 'subjects'), limit(150))),
        getDocs(query(collection(db, 'syllabusUnits'), limit(300))),
        getDocs(query(collection(db, 'studyMaterials'), limit(150))),
        getDocs(query(collection(db, 'quizAttempts'), limit(200))),
        getDocs(query(collection(db, 'announcements'), limit(100))),
        getDocs(query(collection(db, 'examCalendar'), limit(100))),
        getDocs(
          query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(120))
        ).catch(() => getDocs(query(collection(db, 'activityLogs'), limit(120)))),
      ]);

      if (sysRes?.storage) setStorageStatus(sysRes.storage);
      setStudents(uSnap.docs.map((d) => d.data() as UserProfile));
      setBranches(bSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicConfigItem, 'id'>) })));
      setRegulations(rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicConfigItem, 'id'>) })));
      setAcademicYears(aySnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicConfigItem, 'id'>) })));
      setSemesters(semSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicConfigItem, 'id'>) })));
      setSubjects(subSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) })));
      setUnits(unitSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SyllabusUnitItem, 'id'>) })));
      setMaterials(matSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyMaterialItem, 'id'>) })));
      setQuizAttempts(quizSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuizAttemptItem, 'id'>) })));
      setAnnouncements(annSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementItem, 'id'>) })));
      setExams(exSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamCalendarEntry, 'id'>) })));
      setLogs(logSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLogEntry, 'id'>) })));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load administrator records from Cloud Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleReverify = async () => {
    setVerifying(true);
    try {
      const ok = await reverifyAdmin();
      showToast(
        ok
          ? 'Administrator role verified by the server.'
          : 'This account does not have server-verified administrator access.',
        ok ? 'success' : 'error'
      );
    } finally {
      setVerifying(false);
    }
  };

  const saveInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !instName.trim() || !instShort.trim() || !instLocation.trim()) return;
    setSavingInst(true);
    try {
      await setDoc(doc(db, 'institutionConfig', 'default'), {
        institutionName: instName.trim().slice(0, 160),
        shortName: instShort.trim().slice(0, 24),
        location: instLocation.trim().slice(0, 160),
        studentCategory: instCategory.trim().slice(0, 40) || 'B.Tech',
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      await refreshInstitution();
      await recordActivityLog(
        user.uid,
        'admin',
        'Updated Institution Details',
        formatInstitutionLabel({
          institutionName: instName,
          shortName: instShort,
          location: instLocation,
        })
      );
      await refreshLogs();
      showToast('Institution details saved.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'institutionConfig/default');
    } finally {
      setSavingInst(false);
    }
  };

  if (adminLoading) {
    return (
      <div className="py-16 flex justify-center">
        <LoadingBlock label="Verifying administrator credentials on the server..." />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <Card className="p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#D9A85B]/16 border border-[#D9A85B]/35 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6 text-[#A97524] dark:text-[#D9A85B]" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#142C2B] dark:text-[#F4F1E8]">
            Administrator access required
          </h1>
          <p className="mt-2 text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/70 leading-relaxed">
            This dashboard is protected by server-side role verification and Cloud Firestore security
            rules. Sign in with a verified administrator account for {institutionLabel} to continue.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row justify-center gap-2.5">
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleReverify()}
              className={btnPrimaryCls}
            >
              <RefreshCw className={`w-4 h-4 ${verifying ? 'animate-spin' : ''}`} />
              {verifying ? 'Verifying...' : 'Re-verify Access'}
            </button>
            <button type="button" onClick={() => void logout()} className={btnSecondaryCls}>
              <LogOut className="w-4 h-4" />
              Switch Account
            </button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="NEXORA Admin Dashboard"
        subtitle={`${institutionLabel} — Manage students, academic structure, official curriculum, verified materials, announcements, exams, and audit logs.`}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleReverify()}
              disabled={verifying}
              className={btnSecondaryCls}
              title={`Verified via ${adminSource === 'owner' ? 'Institution Owner' : 'Admins Registry'}`}
            >
              <ShieldCheck className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
              {verifying ? 'Checking...' : 'Server Verified'}
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className={btnSecondaryCls}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      <div className="flex flex-col xl:flex-row gap-6 items-start">
        {/* Responsive Admin Sidebar Rail */}
        <aside className="w-full xl:w-[236px] shrink-0 xl:sticky xl:top-20">
          <div className="rounded-2xl bg-[#142C2B] text-[#F4F1E8] p-2.5 border border-white/[0.06]">
            <div className="hidden xl:flex items-center gap-2 px-3 py-2.5 mb-1 border-b border-white/10">
              <ShieldCheck className="w-4 h-4 text-[#D9A85B]" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">Admin Console</div>
                <div className="text-[10px] text-[#E3EAE3]/55 truncate">
                  {adminSource === 'owner' ? 'Verified Owner' : 'Verified Admin'}
                </div>
              </div>
            </div>

            <nav
              aria-label="Admin sections"
              className="flex xl:flex-col gap-1 overflow-x-auto xl:overflow-visible pb-0.5 xl:pb-0"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#D9A85B] text-[#142C2B] font-semibold'
                        : 'text-[#E3EAE3]/80 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs leading-tight">{item.label}</div>
                      <div
                        className={`hidden xl:block text-[10px] leading-tight mt-0.5 ${
                          active ? 'text-[#142C2B]/75' : 'text-[#E3EAE3]/50'
                        }`}
                      >
                        {item.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {error && (
            <Card className="border-red-500/30 bg-red-500/5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
                <button type="button" onClick={() => void loadAll()} className={btnSecondaryCls}>
                  Retry
                </button>
              </div>
            </Card>
          )}

          {loading ? (
            <LoadingBlock label="Loading administrator workspace from Firestore..." />
          ) : (
            <>
              {tab === 'analytics' && (
                <AdminAnalyticsTab
                  students={students}
                  subjects={subjects}
                  units={units}
                  materials={materials}
                  quizAttempts={quizAttempts}
                  announcements={announcements}
                  exams={exams}
                  logs={logs}
                />
              )}

              {tab === 'students' && (
                <AdminStudentsTab
                  students={students}
                  setStudents={setStudents}
                  branches={branches}
                  onRefreshLogs={refreshLogs}
                />
              )}

              {tab === 'structure' && (
                <AdminStructureTab
                  branches={branches}
                  setBranches={setBranches}
                  academicYears={academicYears}
                  setAcademicYears={setAcademicYears}
                  semesters={semesters}
                  setSemesters={setSemesters}
                  regulations={regulations}
                  setRegulations={setRegulations}
                  onRefreshLogs={refreshLogs}
                />
              )}

              {tab === 'subjects' && (
                <AdminSubjectsTab
                  subjects={subjects}
                  setSubjects={setSubjects}
                  units={units}
                  setUnits={setUnits}
                  branches={branches}
                  regulations={regulations}
                  onRefreshLogs={refreshLogs}
                />
              )}

              {tab === 'materials' && (
                <AdminMaterialsTab
                  materials={materials}
                  setMaterials={setMaterials}
                  branches={branches}
                  subjects={subjects}
                  storageStatus={storageStatus}
                  onRefreshLogs={refreshLogs}
                />
              )}

              {tab === 'announcements' && (
                <AdminAnnouncementsTab
                  announcements={announcements}
                  setAnnouncements={setAnnouncements}
                  branches={branches}
                  students={students}
                  onRefreshLogs={refreshLogs}
                />
              )}

              {tab === 'exams' && (
                <AdminExamsTab
                  exams={exams}
                  setExams={setExams}
                  branches={branches}
                  onRefreshLogs={refreshLogs}
                />
              )}

              {tab === 'institution' && (
                <Card className="max-w-3xl">
                  <div className="flex items-center gap-2.5 mb-4">
                    <Building2 className="w-5 h-5 text-[#287C68] dark:text-[#D9A85B]" />
                    <div>
                      <h2 className="font-display text-base font-bold">Institution Details</h2>
                      <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                        Configure the official institution identity displayed across NEXORA.
                      </p>
                    </div>
                  </div>
                  <form onSubmit={saveInstitution} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium mb-1">Institution Name</label>
                      <input
                        required
                        value={instName}
                        onChange={(e) => setInstName(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="grid sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium mb-1">Short Name</label>
                        <input
                          required
                          value={instShort}
                          onChange={(e) => setInstShort(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Student Category</label>
                        <input
                          required
                          value={instCategory}
                          onChange={(e) => setInstCategory(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Location</label>
                        <input
                          required
                          value={instLocation}
                          onChange={(e) => setInstLocation(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                        Preview:{' '}
                        <strong>
                          {formatInstitutionLabel({
                            institutionName: instName,
                            shortName: instShort,
                            location: instLocation,
                          })}
                        </strong>
                      </span>
                      <button type="submit" disabled={savingInst} className={btnPrimaryCls}>
                        <Save className="w-4 h-4" />
                        {savingInst ? 'Saving...' : 'Save Institution'}
                      </button>
                    </div>
                  </form>
                </Card>
              )}

              {tab === 'audit' && (
                <AdminAuditTab logs={logs} onRefreshLogs={refreshLogs} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
