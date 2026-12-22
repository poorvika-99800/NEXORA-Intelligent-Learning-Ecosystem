import React, { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  AlertCircle,
  BookMarked,
  Calculator,
  LayoutDashboard,
  RefreshCw,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { LoadingBlock, PageHeader } from '../components/ui';
import { TrackerOverviewTab } from '../components/academics/TrackerOverviewTab';
import { SubjectsTab } from '../components/academics/SubjectsTab';
import { MarksGpaTab } from '../components/academics/MarksGpaTab';
import { BacklogsTab } from '../components/academics/BacklogsTab';
import type {
  AcademicConfigItem,
  BacklogItem,
  QuizAttemptItem,
  StudentMarkItem,
  SubjectItem,
  SyllabusUnitItem,
} from '../lib/types';

export type AcademicTabKey = 'overview' | 'subjects' | 'marks' | 'backlogs';

interface AcademicTrackerPageProps {
  initialTab?: AcademicTabKey;
}

const TABS: { key: AcademicTabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'overview', label: 'Overview & Analytics', icon: LayoutDashboard },
  { key: 'subjects', label: 'Subjects & Syllabus', icon: BookMarked },
  { key: 'marks', label: 'Marks & CGPA', icon: Calculator },
  { key: 'backlogs', label: 'Backlogs', icon: RefreshCw },
];

export function AcademicTrackerPage({ initialTab = 'overview' }: AcademicTrackerPageProps) {
  const { user, isAdmin, emailVerified, institutionLabel } = useAuth();

  const [tab, setTab] = useState<AcademicTabKey>(initialTab);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [units, setUnits] = useState<SyllabusUnitItem[]>([]);
  const [marks, setMarks] = useState<StudentMarkItem[]>([]);
  const [backlogs, setBacklogs] = useState<BacklogItem[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptItem[]>([]);
  const [branchOptions, setBranchOptions] = useState<AcademicConfigItem[]>([]);
  const [yearOptions, setYearOptions] = useState<AcademicConfigItem[]>([]);
  const [regulationOptions, setRegulationOptions] = useState<AcademicConfigItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [backlogPrefill, setBacklogPrefill] = useState<{
    subjectCode: string;
    subjectName: string;
    semester: number;
  } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadAll = useCallback(async () => {
    if (!user) return;
    const uid = user.uid;
    setLoading(true);
    setError('');
    try {
      const [
        ownSubj,
        offSubj,
        ownUnits,
        offUnits,
        marksSnap,
        backlogSnap,
        quizSnap,
        branchesSnap,
        yearsSnap,
        regsSnap,
      ] = await Promise.all([
        getDocs(query(collection(db, 'subjects'), where('ownerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'subjects'), where('isOfficial', '==', true), limit(100))).catch(() => null),
        getDocs(query(collection(db, 'syllabusUnits'), where('ownerId', '==', uid), limit(250))),
        getDocs(query(collection(db, 'syllabusUnits'), where('isOfficial', '==', true), limit(250))).catch(() => null),
        getDocs(query(collection(db, 'studentMarks'), where('ownerId', '==', uid), limit(150))),
        getDocs(query(collection(db, 'backlogs'), where('ownerId', '==', uid), limit(60))),
        getDocs(query(collection(db, 'quizAttempts'), where('ownerId', '==', uid), limit(80))).catch(() => null),
        getDocs(query(collection(db, 'branches'), limit(50))).catch(() => null),
        getDocs(query(collection(db, 'academicYears'), limit(20))).catch(() => null),
        getDocs(query(collection(db, 'regulations'), limit(20))).catch(() => null),
      ]);

      const sMap = new Map<string, SubjectItem>();
      ownSubj.docs.forEach((d) => sMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
      offSubj?.docs.forEach((d) => sMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
      setSubjects(
        Array.from(sMap.values()).sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code))
      );

      const uMap = new Map<string, SyllabusUnitItem>();
      ownUnits.docs.forEach((d) => uMap.set(d.id, { id: d.id, ...(d.data() as Omit<SyllabusUnitItem, 'id'>) }));
      offUnits?.docs.forEach((d) => uMap.set(d.id, { id: d.id, ...(d.data() as Omit<SyllabusUnitItem, 'id'>) }));
      setUnits(Array.from(uMap.values()));

      setMarks(
        marksSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StudentMarkItem, 'id'>) }))
          .sort((a, b) => a.semester - b.semester || a.subjectCode.localeCompare(b.subjectCode))
      );

      setBacklogs(
        backlogSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BacklogItem, 'id'>) }))
      );

      setAttempts(
        quizSnap
          ? quizSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuizAttemptItem, 'id'>) }))
          : []
      );

      if (branchesSnap) {
        setBranchOptions(
          branchesSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicConfigItem, 'id'>) }))
            .filter((b) => b.isActive !== false)
        );
      }
      if (yearsSnap) {
        setYearOptions(
          yearsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicConfigItem, 'id'>) }))
            .filter((y) => y.isActive !== false)
        );
      }
      if (regsSnap) {
        setRegulationOptions(
          regsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicConfigItem, 'id'>) }))
            .filter((r) => r.isActive !== false)
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your academic records.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const canWrite = Boolean(emailVerified || isAdmin);

  const handleTrackAsBacklog = (mark: StudentMarkItem) => {
    setBacklogPrefill({
      subjectCode: mark.subjectCode,
      subjectName: mark.subjectName,
      semester: mark.semester,
    });
    setTab('backlogs');
  };

  return (
    <div>
      <PageHeader
        title="Academic Tracker"
        subtitle={`Manage subjects, marks, SGPA/CGPA, backlogs, and weak-subject revision for ${institutionLabel}.`}
      />

      {!canWrite && (
        <div className="mb-5 rounded-xl border border-[#D9A85B]/45 bg-[#D9A85B]/10 px-4 py-3 flex items-center gap-2.5 text-xs text-[#142C2B] dark:text-[#F4F1E8]">
          <AlertCircle className="w-4 h-4 text-[#9A6B1C] dark:text-[#D9A85B] shrink-0" />
          <span>Verify your email address to add, update, or delete subjects, marks, and backlog entries.</span>
        </div>
      )}

      {error && (
        <div className="mb-5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/75 dark:bg-red-950/25 px-4 py-3 flex flex-wrap items-center gap-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="mb-6 flex flex-wrap gap-1.5 bg-[#E3EAE3]/65 dark:bg-[#142C2B] p-1.5 rounded-2xl border border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68] shadow-xs'
                  : 'text-[#263A35]/75 dark:text-[#E3EAE3]/75 hover:bg-white/60 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <LoadingBlock label="Loading your academic records..." />
      ) : tab === 'overview' ? (
        <TrackerOverviewTab
          subjects={subjects}
          units={units}
          marks={marks}
          backlogs={backlogs}
          attempts={attempts}
          onSwitchTab={setTab}
        />
      ) : tab === 'subjects' ? (
        <SubjectsTab
          subjects={subjects}
          setSubjects={setSubjects}
          units={units}
          setUnits={setUnits}
          branchOptions={branchOptions}
          yearOptions={yearOptions}
          regulationOptions={regulationOptions}
          canWrite={canWrite}
        />
      ) : tab === 'marks' ? (
        <MarksGpaTab
          marks={marks}
          setMarks={setMarks}
          subjects={subjects}
          canWrite={canWrite}
          onTrackAsBacklog={handleTrackAsBacklog}
        />
      ) : (
        <BacklogsTab
          backlogs={backlogs}
          setBacklogs={setBacklogs}
          subjects={subjects}
          canWrite={canWrite}
          prefill={backlogPrefill}
          onClearPrefill={() => setBacklogPrefill(null)}
        />
      )}
    </div>
  );
}
