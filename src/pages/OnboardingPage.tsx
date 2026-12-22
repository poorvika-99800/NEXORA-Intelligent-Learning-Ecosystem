import React, { useEffect, useState } from 'react';
import { collection, doc, getDocs, limit, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ArrowRight, BookOpen, Clock, Globe, LogOut, Mail, Moon, Sun } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { NexoraLogo } from '../components/NexoraLogo';
import { btnPrimaryCls, Card, inputCls } from '../components/ui';
import type { AnswerLanguage } from '../lib/types';

const DEFAULT_ACADEMIC_YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

export function OnboardingPage() {
  const { user, profile, refreshProfile, logout, theme, toggleTheme, institutionLabel, displayCollege } =
    useAuth();
  const { showToast } = useToast();

  const [branches, setBranches] = useState<string[]>([]);
  const [regulations, setRegulations] = useState<string[]>([]);
  const [academicYears, setAcademicYears] = useState<string[]>(DEFAULT_ACADEMIC_YEARS);

  const [fullName, setFullName] = useState(profile?.fullName || user?.displayName || '');
  const [studentId, setStudentId] = useState(profile?.studentId || '');
  const collegeEmail = profile?.email || user?.email || '';
  const [branch, setBranch] = useState(profile?.branch || '');
  const [academicYear, setAcademicYear] = useState(profile?.academicYear || DEFAULT_ACADEMIC_YEARS[0]);
  const [semester, setSemester] = useState(profile?.semester || 1);
  const [regulation, setRegulation] = useState(profile?.regulation || '');
  const [studyGoals, setStudyGoals] = useState(
    profile?.studyGoals || ''
  );
  const [dailyStudyHours, setDailyStudyHours] = useState(profile?.dailyStudyHours || 3);
  const [preferredLanguage, setPreferredLanguage] = useState<AnswerLanguage>(
    profile?.preferredLanguage || 'English'
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const loadCatalog = async () => {
      try {
        const [bSnap, rSnap, aySnap] = await Promise.all([
          getDocs(query(collection(db, 'branches'), limit(40))),
          getDocs(query(collection(db, 'regulations'), limit(30))),
          getDocs(query(collection(db, 'academicYears'), limit(20))),
        ]);
        if (!bSnap.empty) {
          const names = bSnap.docs.map((d) => String(d.data().name || '')).filter(Boolean);
          setBranches(names);
        }
        if (!rSnap.empty) {
          const codes = rSnap.docs
            .map((d) => String(d.data().code || d.data().name || ''))
            .filter(Boolean);
          setRegulations(codes);
        }
        if (!aySnap.empty) {
          const yrs = aySnap.docs.map((d) => String(d.data().name || '')).filter(Boolean);
          if (yrs.length > 0) setAcademicYears(yrs);
        }
      } catch {
        // Keep manual inputs available when admin hasn't populated catalog collections yet
      }
    };
    loadCatalog();
  }, []);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      errs.fullName = 'Please enter your full name (at least 2 characters).';
    }
    if (studentId.trim().length < 3) {
      errs.studentId = 'Please enter your Student ID / Register Number.';
    }
    if (!branch.trim()) {
      errs.branch = 'Enter or select your branch.';
    }
    if (!academicYear.trim()) {
      errs.academicYear = 'Select your academic year.';
    }
    if (semester < 1 || semester > 8) {
      errs.semester = 'Select a valid semester.';
    }
    if (!regulation.trim()) {
      errs.regulation = 'Enter or select your regulation.';
    }
    if (Number.isNaN(dailyStudyHours) || dailyStudyHours < 0.5 || dailyStudyHours > 14) {
      errs.dailyStudyHours = 'Enter between 0.5 and 14 hours.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg('');
    if (!validate()) return;

    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        fullName: fullName.trim().slice(0, 120),
        studentId: studentId.trim().slice(0, 40),
        college: institutionLabel.slice(0, 160),
        branch: branch.trim().slice(0, 80),
        academicYear: academicYear.trim().slice(0, 32),
        semester: Number(semester),
        regulation: regulation.trim().slice(0, 32),
        studyGoals: studyGoals.trim().slice(0, 500),
        dailyStudyHours: Number(dailyStudyHours),
        preferredLanguage,
        onboardingCompleted: true,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      showToast('Your personalized workspace is ready.', 'success');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Could not save your profile: ${err.message}`
          : 'Could not save your profile. Please check your connection and try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const errRing = (key: string) =>
    fieldErrors[key] ? 'border-red-500 dark:border-red-400 focus:ring-red-500/30' : '';

  const renderFieldError = (key: string) =>
    fieldErrors[key] ? (
      <p role="alert" className="mt-1 text-[11px] text-red-700 dark:text-red-300">
        {fieldErrors[key]}
      </p>
    ) : null;

  return (
    <div className="min-h-screen bg-[#F4F1E8] dark:bg-[#0D1C1B] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-2xl">
        <div className="flex items-center justify-between mb-6 gap-4">
          <NexoraLogo size="md" />
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 mr-1">
              Academic Profile Setup
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light and dark theme"
              className="p-2 rounded-lg bg-white dark:bg-[#142C2B] border border-[#142C2B]/12 dark:border-[#E3EAE3]/14 text-[#142C2B] dark:text-[#F4F1E8] hover:bg-[#E3EAE3]/70 dark:hover:bg-[#1D3B39] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#D9A85B]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#142C2B] border border-[#142C2B]/12 dark:border-[#E3EAE3]/14 text-xs font-medium text-[#142C2B] dark:text-[#F4F1E8] hover:bg-[#E3EAE3]/70 dark:hover:bg-[#1D3B39] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        <Card className="p-7 sm:p-9">
          <p className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] mb-1">
            {displayCollege(profile?.college)}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#142C2B] dark:text-[#F4F1E8]">
            Confirm your academic profile
          </h1>
          <p className="mt-2 text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/70">
            Verify your B.Tech student details and set your study preferences so NEXORA can tailor
            your workspace. You can update these anytime in Settings.
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mt-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/50 text-sm text-red-800 dark:text-red-200"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    clearFieldError('fullName');
                  }}
                  placeholder="Enter your full name"
                  className={`${inputCls} ${errRing('fullName')}`}
                />
                {renderFieldError('fullName')}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                  Student ID / Register No.
                </label>
                <input
                  type="text"
                  value={studentId}
                  onChange={(e) => {
                    setStudentId(e.target.value);
                    clearFieldError('studentId');
                  }}
                  placeholder="Enter your Student ID"
                  className={`${inputCls} ${errRing('studentId')}`}
                />
                {renderFieldError('studentId')}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                <Mail className="w-3.5 h-3.5 text-[#287C68]" />
                College Email
              </label>
              <input
                type="email"
                value={collegeEmail}
                readOnly
                className={`${inputCls} opacity-75 cursor-not-allowed`}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                  Branch
                </label>
                {branches.length > 0 ? (
                  <select
                    value={branch}
                    onChange={(e) => {
                      setBranch(e.target.value);
                      clearFieldError('branch');
                    }}
                    className={`${inputCls} ${errRing('branch')}`}
                  >
                    <option value="">Select branch</option>
                    {branches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                    {branch && !branches.includes(branch) && (
                      <option value={branch}>{branch}</option>
                    )}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => {
                      setBranch(e.target.value);
                      clearFieldError('branch');
                    }}
                    placeholder="Enter your branch"
                    className={`${inputCls} ${errRing('branch')}`}
                  />
                )}
                {renderFieldError('branch')}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                  Academic Year
                </label>
                <select
                  value={academicYear}
                  onChange={(e) => {
                    setAcademicYear(e.target.value);
                    clearFieldError('academicYear');
                  }}
                  className={`${inputCls} ${errRing('academicYear')}`}
                >
                  {academicYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                {renderFieldError('academicYear')}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                  Semester
                </label>
                <select
                  value={semester}
                  onChange={(e) => {
                    setSemester(Number(e.target.value));
                    clearFieldError('semester');
                  }}
                  className={`${inputCls} tabular-nums ${errRing('semester')}`}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>
                      Semester {s}
                    </option>
                  ))}
                </select>
                {renderFieldError('semester')}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                  Regulation
                </label>
                {regulations.length > 0 ? (
                  <select
                    value={regulation}
                    onChange={(e) => {
                      setRegulation(e.target.value);
                      clearFieldError('regulation');
                    }}
                    className={`${inputCls} ${errRing('regulation')}`}
                  >
                    <option value="">Select regulation</option>
                    {regulations.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                    {regulation && !regulations.includes(regulation) && (
                      <option value={regulation}>{regulation}</option>
                    )}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={regulation}
                    onChange={(e) => {
                      setRegulation(e.target.value);
                      clearFieldError('regulation');
                    }}
                    placeholder="Enter your regulation"
                    className={`${inputCls} ${errRing('regulation')}`}
                  />
                )}
                {renderFieldError('regulation')}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[#287C68]" />
                Primary Study Goals
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={studyGoals}
                onChange={(e) => setStudyGoals(e.target.value)}
                className={inputCls}
                placeholder="What would you like to achieve this semester?"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#287C68]" />
                  Daily Available Study Hours
                </label>
                <input
                  type="number"
                  min={0.5}
                  max={14}
                  step={0.5}
                  value={dailyStudyHours}
                  onChange={(e) => {
                    setDailyStudyHours(Number(e.target.value));
                    clearFieldError('dailyStudyHours');
                  }}
                  className={`${inputCls} tabular-nums ${errRing('dailyStudyHours')}`}
                />
                {renderFieldError('dailyStudyHours')}
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#287C68]" />
                  Preferred Learning Language
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#E3EAE3]/70 dark:bg-[#0D1C1B] rounded-lg">
                  {(['English', 'Telugu', 'Simple English'] as AnswerLanguage[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setPreferredLanguage(lang)}
                      className={`px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                        preferredLanguage === lang
                          ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68]'
                          : 'text-[#263A35] dark:text-[#E3EAE3]/80 hover:bg-white/60 dark:hover:bg-white/5'
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button type="submit" disabled={saving} className={btnPrimaryCls}>
                {saving ? 'Saving profile...' : 'Enter NEXORA Workspace'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
