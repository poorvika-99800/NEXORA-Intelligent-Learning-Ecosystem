import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  MessageSquareText,
  FolderOpen,
  ClipboardCheck,
  BookMarked,
  GraduationCap,
  LineChart,
  RefreshCw,
  CalendarClock,
  Timer,
  Award,
  Bell,
  UserCircle,
  Settings,
  ShieldCheck,
  Menu,
  X,
  Sun,
  Moon,
  LogOut,
  MailWarning,
  Flame,
} from 'lucide-react';
import { sendEmailVerification } from 'firebase/auth';
import { NexoraLogo } from './NexoraLogo';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { auth } from '../lib/firebase';
import { levelFromXp } from '../lib/types';

interface NavGroup {
  label: string;
  items: { to: string; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const STUDENT_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard },
      { to: '/mentor', label: 'NEXORA Mentor', icon: MessageSquareText },
      { to: '/library', label: 'Learning Library', icon: FolderOpen },
      { to: '/quizzes', label: 'Quiz Studio', icon: ClipboardCheck },
    ],
  },
  {
    label: 'Academics',
    items: [
      { to: '/academics', label: 'Academic Tracker', icon: GraduationCap },
      { to: '/subjects', label: 'My Subjects', icon: BookMarked },
      { to: '/intelligence', label: 'Marks & CGPA', icon: LineChart },
      { to: '/backlogs', label: 'Backlog Recovery', icon: RefreshCw },
    ],
  },
  {
    label: 'Planning & Focus',
    items: [
      { to: '/planner', label: 'Study Planner', icon: CalendarClock },
      { to: '/focus', label: 'Focus Space', icon: Timer },
      { to: '/achievements', label: 'Achievements', icon: Award },
    ],
  },
  {
    label: 'Account',
    items: [
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/profile', label: 'My Profile', icon: UserCircle },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

const FLAT_NAV = STUDENT_GROUPS.flatMap((g) => g.items);

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const {
    user,
    profile,
    emailVerified,
    isAdmin,
    institutionLabel,
    theme,
    toggleTheme,
    logout,
    refreshProfile,
  } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const { level, progressPct, nextLevelXp } = levelFromXp(profile?.xp || 0);
  const initials = (profile?.fullName || user?.displayName || 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/', { replace: true });
    } catch {
      showToast('Unable to sign out right now. Please try again.', 'error');
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      showToast('Verification email sent. Check your inbox.', 'success');
    } catch {
      showToast('Unable to send email right now. Try again shortly.', 'error');
    }
  };

  const renderSidebarLinks = () => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
      {STUDENT_GROUPS.map((group) => (
        <div key={group.label}>
          <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-[#E3EAE3]/45">
            {group.label}
          </div>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `group flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13.5px] font-medium transition-all duration-150 whitespace-nowrap ${
                      isActive
                        ? 'bg-[#287C68] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                        : 'text-[#E3EAE3]/78 hover:text-white hover:bg-white/[0.06]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                          isActive ? 'text-[#F4F1E8]' : 'text-[#89B4A6] group-hover:text-[#D9A85B]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}

      {isAdmin && (
        <div className="pt-4 border-t border-white/10">
          <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-[#D9A85B]/85">
            Administration
          </div>
          <NavLink
            to="/admin"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13.5px] font-medium transition-all duration-150 whitespace-nowrap ${
                isActive
                  ? 'bg-[#D9A85B] text-[#142C2B] font-semibold'
                  : 'text-[#D9A85B]/90 hover:bg-white/[0.06]'
              }`
            }
          >
            <ShieldCheck className="w-[17px] h-[17px] shrink-0" />
            <span className="truncate">Admin Console</span>
          </NavLink>
        </div>
      )}
    </nav>
  );

  const activeTitle =
    location.pathname === '/admin'
      ? 'Admin Console'
      : FLAT_NAV.find((n) => n.to === location.pathname)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-[#F4F1E8] dark:bg-[#0D1C1B] text-[#263A35] dark:text-[#F0EDE4] flex">
      {/* Desktop Deep Forest-Green Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[264px] bg-[#142C2B] text-[#F4F1E8] shrink-0 sticky top-0 h-screen border-r border-white/[0.06] overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-[#287C68]/20 blur-3xl"
        />
        <div className="relative px-5 py-5 border-b border-white/10 flex flex-col gap-1">
          <NexoraLogo variant="dark" size="md" />
          <span className="text-[11px] text-[#E3EAE3]/55 pl-[44px] tracking-wide">
            Your Potential. Your Pace.
          </span>
        </div>

        <div className="relative flex-1 overflow-hidden flex flex-col">
          {renderSidebarLinks()}
        </div>

        <div className="relative p-4 border-t border-white/10 bg-[#102423]/75">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-9 h-9 rounded-xl bg-[#D9A85B]/18 border border-[#D9A85B]/35 flex items-center justify-center font-display text-xs font-bold text-[#D9A85B] shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-white truncate">
                {profile?.fullName || user?.displayName || 'Student'}
              </div>
              <div className="text-[11px] text-[#E3EAE3]/65 tabular-nums truncate">
                Level {level} · {profile?.xp || 0} / {nextLevelXp} XP
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light and dark theme"
              className="p-2 rounded-lg text-[#E3EAE3]/80 hover:bg-white/10 hover:text-[#D9A85B] transition-colors cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden mb-3">
            <div
              className="h-full bg-[#D9A85B] rounded-full transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#E3EAE3] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0D1C1B]/65 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] bg-[#142C2B] text-[#F4F1E8] flex flex-col h-full shadow-2xl">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <NexoraLogo variant="dark" size="sm" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="p-2 rounded-lg text-[#E3EAE3] hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarLinks()}
            <div className="p-4 border-t border-white/10 flex items-center justify-between gap-2 bg-[#102423]/75">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/8 text-xs font-medium text-[#E3EAE3] cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-[#D9A85B]" /> : <Moon className="w-4 h-4" />}
                {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/8 text-xs font-medium text-[#E3EAE3] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 lg:px-8 bg-[#F4F1E8]/92 dark:bg-[#0D1C1B]/92 backdrop-blur-md border-b border-[#142C2B]/8 dark:border-[#E3EAE3]/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-[#142C2B]/10 dark:hover:bg-white/10 cursor-pointer"
            >
              <Menu className="w-5 h-5 text-[#142C2B] dark:text-[#F4F1E8]" />
            </button>
            <span className="font-display text-sm font-semibold text-[#142C2B] dark:text-[#F4F1E8] truncate">
              {activeTitle}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0 text-xs">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[#263A35]/75 dark:text-[#E3EAE3]/70 tabular-nums whitespace-nowrap">
              <span>Sem {profile?.semester || 1}</span>
              <span aria-hidden="true">·</span>
              <Flame className="w-3.5 h-3.5 text-[#D9A85B]" />
              <span>{profile?.currentStreak || 0}d streak</span>
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="lg:hidden p-2 rounded-lg hover:bg-[#142C2B]/10 dark:hover:bg-white/10 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#D9A85B]" />
              ) : (
                <Moon className="w-4 h-4 text-[#142C2B]" />
              )}
            </button>
            <NavLink
              to="/notifications"
              aria-label="Notifications"
              className="p-2 rounded-lg hover:bg-[#E3EAE3] dark:hover:bg-white/10 text-[#142C2B] dark:text-[#F4F1E8] transition-colors"
            >
              <Bell className="w-4 h-4" />
            </NavLink>
          </div>
        </header>

        {/* Email verification notice for unverified email/password users */}
        {user && !emailVerified && (
          <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 px-4 py-3 rounded-xl bg-[#D9A85B]/16 border border-[#D9A85B]/40 flex flex-wrap items-center justify-between gap-3 text-sm text-[#142C2B] dark:text-[#F4F1E8]">
            <div className="flex items-center gap-2.5">
              <MailWarning className="w-4 h-4 text-[#A97524] dark:text-[#D9A85B] shrink-0" />
              <span>Please verify your email address ({user.email}) to enable saving records.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResendVerification}
                className="px-3 py-1.5 rounded-lg bg-[#142C2B] text-white text-xs font-medium hover:bg-[#1D3E3C] cursor-pointer"
              >
                Resend email
              </button>
              <button
                type="button"
                onClick={refreshProfile}
                className="px-3 py-1.5 rounded-lg border border-[#142C2B]/20 dark:border-white/20 text-xs font-medium hover:bg-white/40 cursor-pointer"
              >
                I verified
              </button>
            </div>
          </div>
        )}

        <main
          key={location.pathname}
          className="nexora-page-enter flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1380px] w-full mx-auto"
        >
          {children}
        </main>

        <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-[#142C2B]/8 dark:border-[#E3EAE3]/10 text-[11px] text-[#263A35]/60 dark:text-[#E3EAE3]/55">
          <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>NEXORA · Your Potential. Your Pace. Your Future.</span>
            <span>{institutionLabel}</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
