import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  ArrowRight,
  Mail,
  Lock,
  User,
  GraduationCap,
  Sun,
  Moon,
  BookOpen,
  ClipboardCheck,
  RefreshCw,
} from 'lucide-react';
import { DEFAULT_COLLEGE } from '../lib/firebase';
import { NexoraLogo } from '../components/NexoraLogo';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { btnPrimaryCls, btnSecondaryCls, inputCls } from '../components/ui';
import authBotanicalCampusImg from '../assets/images/auth_botanical_campus_1797944145190.jpg';

type AuthMode = 'login' | 'register' | 'forgot';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[\d\s\-()]{7,20}$/;

function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err);

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method). Please enable Email/Password or use Google Sign-In.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in or reset your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose at least 6 characters with a mix of letters and numbers.';
    case 'auth/invalid-email':
      return 'Please enter a valid college email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact your NEXORA administrator.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network connection error. Please check your internet connection and try again.';
    case 'auth/popup-blocked':
      return 'The Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in window was closed before completing authentication.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Please sign in with that method instead.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase sign-in. Add it under Firebase Console > Authentication > Settings > Authorized domains.';
    default:
      return msg || 'Authentication failed. Please try again.';
  }
}

export function AuthPage() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Login / Forgot fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [college, setCollege] = useState(DEFAULT_COLLEGE);
  const [branch, setBranch] = useState('');
  const [admissionYear, setAdmissionYear] = useState(new Date().getFullYear());
  const [academicYear, setAcademicYear] = useState('1st Year');
  const [semester, setSemester] = useState(1);
  const [regulation, setRegulation] = useState('');
  const [phone, setPhone] = useState('');

  const { loginWithEmail, registerWithEmail, loginWithGoogle, sendPasswordReset, theme, toggleTheme } =
    useAuth();
  const { showToast } = useToast();

  const clearFeedback = () => {
    setErrorMsg('');
    setInfoMsg('');
    setFieldErrors({});
  };

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const switchMode = (nextMode: AuthMode) => {
    clearFeedback();
    setMode(nextMode);
  };

  const validateLogin = (): boolean => {
    const errs: Record<string, string> = {};
    if (!email.trim()) {
      errs.email = 'College email is required.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errs.email = 'Enter a valid email address.';
    }
    if (!password) {
      errs.password = 'Password is required.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateRegister = (): boolean => {
    const errs: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      errs.fullName = 'Enter your full name (at least 2 characters).';
    }
    if (studentId.trim().length < 3) {
      errs.studentId = 'Enter a valid Student ID / Register No.';
    }
    if (!email.trim()) {
      errs.email = 'College email is required.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errs.email = 'Enter a valid email address.';
    }
    if (password.length < 6) {
      errs.password = 'Password must be at least 6 characters.';
    }
    if (!confirmPassword) {
      errs.confirmPassword = 'Please confirm your password.';
    } else if (password !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match.';
    }
    if (!college.trim()) {
      errs.college = 'College name is required.';
    }
    if (Number.isNaN(admissionYear) || admissionYear < 2018 || admissionYear > 2032) {
      errs.admissionYear = 'Year must be 2018–2032.';
    }
    if (phone.trim() && !PHONE_REGEX.test(phone.trim())) {
      errs.phone = 'Enter a valid phone number.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateForgot = (): boolean => {
    const errs: Record<string, string> = {};
    if (!email.trim()) {
      errs.email = 'Registered email is required.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errs.email = 'Enter a valid email address.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleGoogleSignIn = async () => {
    clearFeedback();
    setBusy(true);
    try {
      await loginWithGoogle(rememberMe);
      showToast('Welcome to NEXORA', 'success');
    } catch (err) {
      setErrorMsg(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!validateLogin()) return;
    setBusy(true);
    try {
      await loginWithEmail(email, password, rememberMe);
      showToast('Signed in successfully', 'success');
    } catch (err) {
      setErrorMsg(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!validateRegister()) return;
    setBusy(true);
    try {
      const { verificationEmailSent } = await registerWithEmail({
        fullName,
        studentId,
        email,
        password,
        college,
        branch,
        admissionYear,
        academicYear,
        semester,
        regulation,
        phone,
        rememberMe,
      });
      if (verificationEmailSent) {
        showToast('Account created. Verification email sent.', 'success');
      } else {
        showToast('Account created. Please complete your academic setup.', 'success');
      }
    } catch (err) {
      setErrorMsg(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!validateForgot()) return;
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setInfoMsg(
        'If an account exists for this email, a password reset link has been sent. Please check your inbox and spam folder.'
      );
    } catch (err) {
      setErrorMsg(friendlyAuthError(err));
    } finally {
      setBusy(false);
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
    <div className="min-h-screen bg-[#F4F1E8] dark:bg-[#0D1C1B] grid lg:grid-cols-12">
      {/* Editorial Botanical Visual Panel */}
      <div className="relative lg:col-span-5 overflow-hidden bg-[#142C2B] flex flex-col justify-between p-6 sm:p-10 min-h-[240px] lg:min-h-screen">
        <img
          src={authBotanicalCampusImg}
          alt="Serene botanical university courtyard library"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#142C2B] via-[#142C2B]/65 to-[#142C2B]/40" />

        <div className="relative z-10 flex items-center justify-between">
          <NexoraLogo variant="dark" size="lg" />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle light and dark theme"
            className="lg:hidden p-2 rounded-lg bg-white/10 text-[#F4F1E8] hover:bg-white/20 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-[#D9A85B]" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="relative z-10 max-w-md mt-10 lg:mt-0">
          <div className="rounded-2xl bg-[#142C2B]/60 backdrop-blur-md border border-white/12 p-5 sm:p-6">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F1E8] leading-tight">
              Your Potential. Your Pace. Your Future.
            </h1>
            <p className="mt-3 text-sm text-[#E3EAE3]/88 leading-relaxed">
              Intelligent learning, document-grounded mentoring, and structured academic recovery
              designed for B.Tech students at Annamacharya Institute of Technology and Sciences
              (AITS), Tirupati, Andhra Pradesh, India.
            </p>
            <div className="mt-5 pt-4 border-t border-white/15 grid grid-cols-3 gap-3 text-[11px] text-[#E3EAE3]/90">
              <div className="flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[#D9A85B] shrink-0" />
                <span className="truncate">Notes AI</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ClipboardCheck className="w-3.5 h-3.5 text-[#D9A85B] shrink-0" />
                <span className="truncate">Quiz Studio</span>
              </div>
              <div className="flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-[#D9A85B] shrink-0" />
                <span className="truncate">Recovery</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Form Panel */}
      <div className="lg:col-span-7 flex flex-col justify-center items-center p-6 sm:p-10 lg:p-14 overflow-y-auto relative">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle light and dark theme"
          className="hidden lg:inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#142C2B] border border-[#142C2B]/12 dark:border-[#E3EAE3]/14 text-xs font-medium text-[#142C2B] dark:text-[#F4F1E8] hover:bg-[#E3EAE3]/60 dark:hover:bg-[#1D3B39] transition-colors absolute top-6 right-6 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#D9A85B]" /> : <Moon className="w-3.5 h-3.5" />}
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>

        <div className="w-full max-w-lg nexora-page-enter">
          <div className="bg-white dark:bg-[#142C2B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/12 rounded-2xl p-6 sm:p-8 shadow-[0_2px_8px_rgba(20,44,43,0.04),0_20px_44px_-24px_rgba(20,44,43,0.16)]">
            {/* Segmented Mode Switch */}
            {mode !== 'forgot' && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#E3EAE3]/80 dark:bg-[#0D1C1B] mb-6">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68] shadow-sm'
                      : 'text-[#263A35] dark:text-[#E3EAE3]/75 hover:bg-white/60 dark:hover:bg-white/5'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68] shadow-sm'
                      : 'text-[#263A35] dark:text-[#E3EAE3]/75 hover:bg-white/60 dark:hover:bg-white/5'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            <div className="mb-6">
              <h2 className="font-display text-2xl font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                {mode === 'login'
                  ? 'Welcome back'
                  : mode === 'register'
                  ? 'Create student account'
                  : 'Reset password'}
              </h2>
              <p className="mt-1.5 text-sm text-[#263A35]/72 dark:text-[#E3EAE3]/70">
                {mode === 'login'
                  ? 'Sign in to access your personalized NEXORA workspace.'
                  : mode === 'register'
                  ? 'Register with your Annamacharya Institute of Technology and Sciences (AITS) details.'
                  : 'Enter your registered email to receive a password reset link.'}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/50 text-sm text-red-800 dark:text-red-200"
              >
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div
                role="status"
                className="mb-5 p-3.5 rounded-xl bg-[#E3EAE3] dark:bg-[#1D3B39] border border-[#287C68]/30 text-sm text-[#142C2B] dark:text-[#F4F1E8]"
              >
                {infoMsg}
              </div>
            )}

            {mode !== 'forgot' && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={busy}
                  className={`${btnSecondaryCls} w-full py-3`}
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  Continue with Google
                </button>

                <div className="my-5 flex items-center gap-3 text-xs text-[#263A35]/55 dark:text-[#E3EAE3]/50">
                  <div className="h-px flex-1 bg-[#142C2B]/12 dark:bg-[#E3EAE3]/12" />
                  <span>or with email</span>
                  <div className="h-px flex-1 bg-[#142C2B]/12 dark:bg-[#E3EAE3]/12" />
                </div>
              </>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} noValidate className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                    College Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#263A35]/45 dark:text-[#E3EAE3]/45 absolute left-3 top-3" />
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError('email');
                      }}
                      placeholder="Enter your college email"
                      className={`${inputCls} pl-9 ${errRing('email')}`}
                    />
                  </div>
                  {renderFieldError('email')}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#263A35]/45 dark:text-[#E3EAE3]/45 absolute left-3 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        clearFieldError('password');
                      }}
                      placeholder="Enter your password"
                      className={`${inputCls} pl-9 pr-10 ${errRing('password')}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-2.5 text-[#263A35]/55 dark:text-[#E3EAE3]/55 hover:text-[#142C2B] dark:hover:text-[#F4F1E8] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {renderFieldError('password')}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 text-[#263A35]/80 dark:text-[#E3EAE3]/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="accent-[#287C68] rounded"
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                <button type="submit" disabled={busy} className={`${btnPrimaryCls} w-full py-3`}>
                  {busy ? 'Signing in...' : 'Sign In'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegister} noValidate className="space-y-3.5">
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#263A35]/45 absolute left-3 top-3" />
                      <input
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          clearFieldError('fullName');
                        }}
                        placeholder="Full name"
                        className={`${inputCls} pl-9 ${errRing('fullName')}`}
                      />
                    </div>
                    {renderFieldError('fullName')}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Student ID / Register No.
                    </label>
                    <div className="relative">
                      <GraduationCap className="w-4 h-4 text-[#263A35]/45 absolute left-3 top-3" />
                      <input
                        type="text"
                        value={studentId}
                        onChange={(e) => {
                          setStudentId(e.target.value);
                          clearFieldError('studentId');
                        }}
                        placeholder="Enter Student ID / Register No."
                        className={`${inputCls} pl-9 ${errRing('studentId')}`}
                      />
                    </div>
                    {renderFieldError('studentId')}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                    College Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#263A35]/45 absolute left-3 top-3" />
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError('email');
                      }}
                      placeholder="Enter your college email"
                      className={`${inputCls} pl-9 ${errRing('email')}`}
                    />
                  </div>
                  {renderFieldError('email')}
                </div>

                <div className="grid sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          clearFieldError('password');
                        }}
                        placeholder="Min 6 characters"
                        className={`${inputCls} pr-10 ${errRing('password')}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-2.5 text-[#263A35]/55 dark:text-[#E3EAE3]/55 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {renderFieldError('password')}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          clearFieldError('confirmPassword');
                        }}
                        placeholder="Re-enter password"
                        className={`${inputCls} pr-10 ${errRing('confirmPassword')}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((s) => !s)}
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-2.5 text-[#263A35]/55 dark:text-[#E3EAE3]/55 cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {renderFieldError('confirmPassword')}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                    College
                  </label>
                  <input
                    type="text"
                    value={college}
                    onChange={(e) => {
                      setCollege(e.target.value);
                      clearFieldError('college');
                    }}
                    className={`${inputCls} ${errRing('college')}`}
                  />
                  {renderFieldError('college')}
                </div>

                <div className="grid sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Branch
                    </label>
                    <input
                      type="text"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      placeholder="Enter your branch"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Regulation
                    </label>
                    <input
                      type="text"
                      value={regulation}
                      onChange={(e) => setRegulation(e.target.value)}
                      placeholder="Enter your regulation"
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Admission Year
                    </label>
                    <input
                      type="number"
                      min={2018}
                      max={2032}
                      value={admissionYear}
                      onChange={(e) => {
                        setAdmissionYear(Number(e.target.value));
                        clearFieldError('admissionYear');
                      }}
                      className={`${inputCls} tabular-nums ${errRing('admissionYear')}`}
                    />
                    {renderFieldError('admissionYear')}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Academic Year
                    </label>
                    <select
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      className={inputCls}
                    >
                      <option>1st Year</option>
                      <option>2nd Year</option>
                      <option>3rd Year</option>
                      <option>4th Year</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                      Semester
                    </label>
                    <select
                      value={semester}
                      onChange={(e) => setSemester(Number(e.target.value))}
                      className={`${inputCls} tabular-nums`}
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                        <option key={s} value={s}>
                          Sem {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1">
                    Phone Number (Optional)
                  </label>
                  <input
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      clearFieldError('phone');
                    }}
                    placeholder="+91 98765 43210"
                    className={`${inputCls} ${errRing('phone')}`}
                  />
                  {renderFieldError('phone')}
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#263A35]/80 dark:text-[#E3EAE3]/80 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="accent-[#287C68] rounded"
                  />
                  Keep me signed in on this device
                </label>

                <button type="submit" disabled={busy} className={`${btnPrimaryCls} w-full py-3 mt-1`}>
                  {busy ? 'Creating account...' : 'Create Student Account'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} noValidate className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#263A35] dark:text-[#E3EAE3] mb-1.5">
                    Registered Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#263A35]/45 dark:text-[#E3EAE3]/45 absolute left-3 top-3" />
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError('email');
                      }}
                      placeholder="Enter your registered email"
                      className={`${inputCls} pl-9 ${errRing('email')}`}
                    />
                  </div>
                  {renderFieldError('email')}
                </div>
                <button type="submit" disabled={busy} className={`${btnPrimaryCls} w-full py-3`}>
                  {busy ? 'Sending link...' : 'Send Reset Link'}
                </button>
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
