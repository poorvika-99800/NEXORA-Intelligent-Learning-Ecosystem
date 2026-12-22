import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  DEFAULT_COLLEGE,
  DEFAULT_INSTITUTION,
  formatInstitutionLabel,
  googleProvider,
  isLegacyInstitutionName,
} from '../lib/firebase';
import { apiVerifyAdmin } from '../lib/api';
import type { InstitutionConfig, UserProfile } from '../lib/types';

export interface RegisterPayload {
  fullName: string;
  studentId: string;
  email: string;
  password: string;
  college: string;
  branch: string;
  admissionYear: number;
  academicYear: string;
  semester: number;
  regulation: string;
  phone?: string;
  rememberMe?: boolean;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  profileLoading: boolean;
  profileError: string;
  emailVerified: boolean;
  isAdmin: boolean;
  adminLoading: boolean;
  adminSource: 'owner' | 'admins-registry' | 'none';
  reverifyAdmin: () => Promise<boolean>;
  institution: InstitutionConfig;
  institutionLabel: string;
  displayCollege: (raw?: string | null) => string;
  refreshInstitution: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  refreshProfile: () => Promise<void>;
  retryProfileLoad: () => Promise<void>;
  ensureUserProfile: (u: User, extras?: Partial<UserProfile>) => Promise<UserProfile>;
  loginWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  registerWithEmail: (payload: RegisterPayload) => Promise<{ verificationEmailSent: boolean }>;
  loginWithGoogle: (rememberMe: boolean) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  authReady: false,
  profileLoading: false,
  profileError: '',
  emailVerified: false,
  isAdmin: false,
  adminLoading: false,
  adminSource: 'none',
  reverifyAdmin: async () => false,
  institution: DEFAULT_INSTITUTION,
  institutionLabel: DEFAULT_COLLEGE,
  displayCollege: () => DEFAULT_COLLEGE,
  refreshInstitution: async () => {},
  theme: 'light',
  toggleTheme: () => {},
  refreshProfile: async () => {},
  retryProfileLoad: async () => {},
  ensureUserProfile: async () => {
    throw new Error('AuthProvider not ready');
  },
  loginWithEmail: async () => {
    throw new Error('AuthProvider not ready');
  },
  registerWithEmail: async () => {
    throw new Error('AuthProvider not ready');
  },
  loginWithGoogle: async () => {
    throw new Error('AuthProvider not ready');
  },
  sendPasswordReset: async () => {
    throw new Error('AuthProvider not ready');
  },
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [adminVerified, setAdminVerified] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminSource, setAdminSource] = useState<'owner' | 'admins-registry' | 'none'>('none');
  const [institution, setInstitution] = useState<InstitutionConfig>(DEFAULT_INSTITUTION);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('nexora_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  // Tracks active explicit auth flow (login/register/google) so onAuthStateChanged
  // does not race to create an empty profile before extras are written.
  const activeAuthFlowRef = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('nexora_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const refreshInstitution = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'institutionConfig', 'default'));
      if (snap.exists()) {
        const data = snap.data() as InstitutionConfig;
        if (data.institutionName) {
          setInstitution({
            institutionName: data.institutionName,
            shortName: data.shortName || DEFAULT_INSTITUTION.shortName,
            location: data.location || DEFAULT_INSTITUTION.location,
            studentCategory: data.studentCategory || DEFAULT_INSTITUTION.studentCategory,
            updatedBy: data.updatedBy,
            updatedAt: data.updatedAt,
          });
        }
      }
    } catch {
      // Keep default institution details if config doc does not exist yet
    }
  }, []);

  const checkAdminStatus = useCallback(async (u: User): Promise<boolean> => {
    if (!u.emailVerified) {
      setAdminVerified(false);
      setAdminSource('none');
      setAdminLoading(false);
      return false;
    }
    setAdminLoading(true);
    try {
      const result = await apiVerifyAdmin();
      const verified = Boolean(result.isAdmin && result.emailVerified);
      setAdminVerified(verified);
      setAdminSource(verified ? result.source : 'none');
      return verified;
    } catch {
      setAdminVerified(false);
      setAdminSource('none');
      return false;
    } finally {
      setAdminLoading(false);
    }
  }, []);

  const ensureUserProfile = useCallback(
    async (u: User, extras: Partial<UserProfile> = {}): Promise<UserProfile> => {
      const ref = doc(db, 'users', u.uid);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const existing = snap.data() as UserProfile;
        setProfile(existing);
        setProfileError('');
        if (existing.themePreference) {
          setTheme(existing.themePreference);
        }
        return existing;
      }

      const isBootstrapAdmin = u.emailVerified && u.email === ADMIN_EMAIL;
      const newProfile: Record<string, unknown> = {
        uid: u.uid,
        fullName: (
          extras.fullName ||
          u.displayName ||
          u.email?.split('@')[0] ||
          'Student'
        ).trim().slice(0, 120),
        email: (extras.email || u.email || '').trim().slice(0, 160),
        college: (extras.college || DEFAULT_COLLEGE).trim().slice(0, 160),
        role: isBootstrapAdmin ? 'admin' : 'student',
        onboardingCompleted: Boolean(extras.onboardingCompleted ?? false),
        xp: 0,
        level: 1,
        currentStreak: 0,
        longestStreak: 0,
        preferredLanguage: extras.preferredLanguage || 'English',
        themePreference: theme,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (extras.studentId) newProfile.studentId = extras.studentId.trim().slice(0, 40);
      if (extras.phone) newProfile.phone = extras.phone.trim().slice(0, 24);
      if (extras.branch) newProfile.branch = extras.branch.trim().slice(0, 80);
      if (typeof extras.admissionYear === 'number' && !Number.isNaN(extras.admissionYear)) {
        newProfile.admissionYear = extras.admissionYear;
      }
      if (extras.academicYear) newProfile.academicYear = extras.academicYear.trim().slice(0, 32);
      if (typeof extras.semester === 'number' && !Number.isNaN(extras.semester)) {
        newProfile.semester = extras.semester;
      }
      if (extras.regulation) newProfile.regulation = extras.regulation.trim().slice(0, 32);

      await setDoc(ref, newProfile);
      const created = await getDoc(ref);
      if (!created.exists()) {
        throw new Error('Unable to load your newly created student profile.');
      }
      const result = created.data() as UserProfile;
      setProfile(result);
      setProfileError('');
      return result;
    },
    [theme]
  );

  const loadProfileAndRole = useCallback(
    async (u: User, allowAutoCreate = false) => {
      setProfileLoading(true);
      setProfileError('');
      try {
        const userSnap = await getDoc(doc(db, 'users', u.uid));
        if (userSnap.exists()) {
          const data = userSnap.data() as UserProfile;
          setProfile(data);
          if (data.themePreference) {
            setTheme(data.themePreference);
          }
        } else if (allowAutoCreate && !activeAuthFlowRef.current) {
          await ensureUserProfile(u);
        } else if (!activeAuthFlowRef.current) {
          setProfile(null);
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not sync your student profile from Cloud Firestore.';
        setProfileError(message);
        setProfile(null);
      } finally {
        setProfileLoading(false);
      }

      await checkAdminStatus(u);
    },
    [checkAdminStatus, ensureUserProfile]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setEmailVerified(Boolean(u?.emailVerified));
      if (u) {
        await refreshInstitution();
        // When an explicit sign-in / registration flow is running, let that flow
        // finish creating the Firestore profile with full registration fields.
        if (!activeAuthFlowRef.current) {
          await loadProfileAndRole(u, true);
        }
      } else {
        setProfile(null);
        setProfileError('');
        setProfileLoading(false);
        setAdminVerified(false);
        setAdminSource('none');
        setAdminLoading(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadProfileAndRole, refreshInstitution]);

  const loginWithEmail = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      activeAuthFlowRef.current = true;
      setProfileLoading(true);
      setProfileError('');
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        setUser(cred.user);
        setEmailVerified(cred.user.emailVerified);
        await ensureUserProfile(cred.user);
        await checkAdminStatus(cred.user);
      } catch (err) {
        setProfileError('');
        throw err;
      } finally {
        activeAuthFlowRef.current = false;
        setProfileLoading(false);
      }
    },
    [checkAdminStatus, ensureUserProfile]
  );

  const registerWithEmail = useCallback(
    async (payload: RegisterPayload): Promise<{ verificationEmailSent: boolean }> => {
      activeAuthFlowRef.current = true;
      setProfileLoading(true);
      setProfileError('');
      try {
        await setPersistence(
          auth,
          payload.rememberMe === false ? browserSessionPersistence : browserLocalPersistence
        );
        const cred = await createUserWithEmailAndPassword(
          auth,
          payload.email.trim(),
          payload.password
        );
        setUser(cred.user);
        setEmailVerified(cred.user.emailVerified);

        try {
          await updateProfile(cred.user, { displayName: payload.fullName.trim().slice(0, 120) });
        } catch {
          // Non-fatal: Firestore profile holds the authoritative fullName
        }

        let verificationEmailSent = false;
        try {
          await sendEmailVerification(cred.user);
          verificationEmailSent = true;
        } catch {
          verificationEmailSent = false;
        }

        await ensureUserProfile(cred.user, {
          fullName: payload.fullName.trim(),
          studentId: payload.studentId.trim(),
          email: payload.email.trim(),
          college: payload.college.trim() || DEFAULT_COLLEGE,
          branch: payload.branch,
          admissionYear: Number(payload.admissionYear),
          academicYear: payload.academicYear,
          semester: Number(payload.semester),
          regulation: payload.regulation,
          phone: payload.phone?.trim() || undefined,
          onboardingCompleted: false,
        });
        await checkAdminStatus(cred.user);
        return { verificationEmailSent };
      } catch (err) {
        if (auth.currentUser && !profile) {
          setProfileError(
            err instanceof Error
              ? err.message
              : 'Account created, but saving your profile failed. Please retry.'
          );
        }
        throw err;
      } finally {
        activeAuthFlowRef.current = false;
        setProfileLoading(false);
      }
    },
    [checkAdminStatus, ensureUserProfile, profile]
  );

  const loginWithGoogle = useCallback(
    async (rememberMe: boolean) => {
      activeAuthFlowRef.current = true;
      setProfileLoading(true);
      setProfileError('');
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
        const cred = await signInWithPopup(auth, googleProvider);
        setUser(cred.user);
        setEmailVerified(cred.user.emailVerified);
        await ensureUserProfile(cred.user);
        await checkAdminStatus(cred.user);
      } catch (err) {
        if (auth.currentUser && !profile) {
          setProfileError(
            err instanceof Error
              ? err.message
              : 'Signed in with Google, but saving your profile failed. Please retry.'
          );
        }
        throw err;
      } finally {
        activeAuthFlowRef.current = false;
        setProfileLoading(false);
      }
    },
    [checkAdminStatus, ensureUserProfile, profile]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    try {
      // Force-refresh ID token so Firestore rules see updated email_verified claim immediately
      await auth.currentUser.getIdToken(true);
    } catch {
      // ignore transient token refresh failure
    }
    setUser(auth.currentUser);
    setEmailVerified(Boolean(auth.currentUser.emailVerified));
    await loadProfileAndRole(auth.currentUser, false);
  }, [loadProfileAndRole]);

  const retryProfileLoad = useCallback(async () => {
    if (!auth.currentUser) return;
    await loadProfileAndRole(auth.currentUser, true);
  }, [loadProfileAndRole]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setProfile(null);
    setProfileError('');
    setEmailVerified(false);
    setAdminVerified(false);
    setAdminSource('none');
    setAdminLoading(false);
  }, []);

  const reverifyAdmin = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) {
      setAdminVerified(false);
      setAdminSource('none');
      return false;
    }
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setUser(auth.currentUser);
      setEmailVerified(Boolean(auth.currentUser.emailVerified));
    } catch {
      // proceed with server verification using current token
    }
    return checkAdminStatus(auth.currentUser);
  }, [checkAdminStatus]);

  const institutionLabel = formatInstitutionLabel(institution);

  const displayCollege = useCallback(
    (raw?: string | null) => {
      if (!raw || isLegacyInstitutionName(raw)) return institutionLabel;
      return raw;
    },
    [institutionLabel]
  );

  // Admin privileges come strictly from trusted server verification (/api/admin/verify),
  // never from a mutable client profile.role field.
  const isAdmin = Boolean(user && emailVerified && adminVerified);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        profileLoading,
        profileError,
        emailVerified,
        isAdmin,
        adminLoading,
        adminSource,
        reverifyAdmin,
        institution,
        institutionLabel,
        displayCollege,
        refreshInstitution,
        theme,
        toggleTheme,
        refreshProfile,
        retryProfileLoad,
        ensureUserProfile,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        sendPasswordReset,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
