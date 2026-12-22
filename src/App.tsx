import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './components/AuthContext';
import { ToastProvider } from './components/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { AlertTriangle, LogOut, RefreshCw } from 'lucide-react';
import { btnPrimaryCls, btnSecondaryCls, Card, LoadingBlock } from './components/ui';
import { NexoraLogo } from './components/NexoraLogo';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { OverviewPage } from './pages/OverviewPage';
import { MentorPage } from './pages/MentorPage';
import { LibraryPage } from './pages/LibraryPage';
import { QuizStudioPage } from './pages/QuizStudioPage';
import { AcademicTrackerPage } from './pages/AcademicTrackerPage';
import { PlannerPage } from './pages/PlannerPage';
import { FocusSpacePage } from './pages/FocusSpacePage';
import { AchievementsPage } from './pages/AchievementsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminConsolePage } from './pages/AdminConsolePage';

function AppRoutes() {
  const {
    user,
    profile,
    isAdmin,
    institutionLabel,
    authReady,
    profileLoading,
    profileError,
    retryProfileLoad,
    logout,
  } = useAuth();

  if (!authReady || (user && profileLoading && !profile)) {
    return (
      <div className="min-h-screen bg-[#F4F1E8] dark:bg-[#0D1C1B] flex items-center justify-center">
        <LoadingBlock label="Initializing NEXORA..." />
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#F4F1E8] dark:bg-[#0D1C1B] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <NexoraLogo size="md" />
          </div>
          <Card className="p-7 text-center">
            <div className="w-11 h-11 rounded-xl bg-[#D9A85B]/16 border border-[#D9A85B]/35 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-5 h-5 text-[#A97524] dark:text-[#D9A85B]" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#142C2B] dark:text-[#F4F1E8]">
              Finish setting up your profile
            </h1>
            <p className="mt-2 text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/70">
              {profileError
                ? `We could not sync your student record (${profileError}). Please retry or sign out and try again.`
                : 'Your account is authenticated, but your student profile is not yet ready in Cloud Firestore.'}
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-2.5 justify-center">
              <button
                type="button"
                onClick={retryProfileLoad}
                disabled={profileLoading}
                className={btnPrimaryCls}
              >
                <RefreshCw className={`w-4 h-4 ${profileLoading ? 'animate-spin' : ''}`} />
                {profileLoading ? 'Retrying...' : 'Retry Setup'}
              </button>
              <button type="button" onClick={logout} className={btnSecondaryCls}>
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (profile.accountStatus === 'suspended' && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#F4F1E8] dark:bg-[#0D1C1B] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <NexoraLogo size="md" />
          </div>
          <Card className="p-7 text-center">
            <div className="w-11 h-11 rounded-xl bg-red-500/12 border border-red-500/30 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#142C2B] dark:text-[#F4F1E8]">
              Account suspended
            </h1>
            <p className="mt-2 text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/70">
              Your NEXORA account at {institutionLabel} has been suspended by an administrator.
              Please contact your department administrator to restore access.
            </p>
            <div className="mt-6 flex justify-center">
              <button type="button" onClick={logout} className={btnSecondaryCls}>
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (!profile.onboardingCompleted) {
    return <OnboardingPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/mentor" element={<MentorPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/quizzes" element={<QuizStudioPage />} />
        <Route path="/academics" element={<AcademicTrackerPage initialTab="overview" />} />
        <Route path="/subjects" element={<AcademicTrackerPage initialTab="subjects" />} />
        <Route path="/intelligence" element={<AcademicTrackerPage initialTab="marks" />} />
        <Route path="/backlogs" element={<AcademicTrackerPage initialTab="backlogs" />} />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/focus" element={<FocusSpacePage />} />
        <Route path="/achievements" element={<AchievementsPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin" element={<AdminConsolePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
