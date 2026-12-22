import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { sendPasswordResetEmail } from 'firebase/auth';
import { Sun, Moon, Save, KeyRound } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { btnPrimaryCls, btnSecondaryCls, Card, inputCls, PageHeader } from '../components/ui';
import type { AnswerLanguage } from '../lib/types';

export function SettingsPage() {
  const { user, profile, theme, toggleTheme, refreshProfile, institution, institutionLabel } = useAuth();
  const { showToast } = useToast();

  const [preferredLanguage, setPreferredLanguage] = useState<AnswerLanguage>(
    profile?.preferredLanguage || 'English'
  );
  const [dailyStudyHours, setDailyStudyHours] = useState(profile?.dailyStudyHours || 3);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setPreferredLanguage(profile.preferredLanguage || 'English');
    setDailyStudyHours(profile.dailyStudyHours || 3);
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        preferredLanguage,
        dailyStudyHours: Number(dailyStudyHours),
        themePreference: theme,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      showToast('Preferences saved.', 'success');
    } catch (err) {
      showToast('Unable to save preferences right now.', 'error');
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    try {
      await sendPasswordResetEmail(auth, user.email);
      showToast('Password reset link sent to your email.', 'success');
    } catch {
      showToast('Could not send reset email right now.', 'error');
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Customize your learning language, daily target hours, and visual theme."
      />

      <Card>
        <h2 className="font-display text-base font-bold mb-3">Appearance</h2>
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/75">
            Switch between Warm Ivory light mode and Forest Green dark mode.
          </p>
          <button type="button" onClick={toggleTheme} className={btnSecondaryCls}>
            {theme === 'dark' ? <Sun className="w-4 h-4 text-[#D9A85B]" /> : <Moon className="w-4 h-4" />}
            {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
          </button>
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-base font-bold mb-4">Learning Preferences</h2>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Preferred Language</label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as AnswerLanguage)}
                className={inputCls}
              >
                <option value="English">English</option>
                <option value="Telugu">Telugu (తెలుగు)</option>
                <option value="Simple English">Simple English</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Daily Study Goal (Hours)</label>
              <input
                type="number"
                min={0.5}
                max={14}
                step={0.5}
                value={dailyStudyHours}
                onChange={(e) => setDailyStudyHours(Number(e.target.value))}
                className={`${inputCls} tabular-nums`}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="font-display text-base font-bold mb-2">Account Security</h2>
        <p className="text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/75 mb-4">
          Send a password reset email to {user?.email}.
        </p>
        <button type="button" onClick={handlePasswordReset} className={btnSecondaryCls}>
          <KeyRound className="w-4 h-4" />
          Send Password Reset Email
        </button>
      </Card>

      <Card>
        <h2 className="font-display text-base font-bold mb-2">About NEXORA & Institution</h2>
        <p className="text-sm text-[#263A35]/80 dark:text-[#E3EAE3]/80">
          <strong>NEXORA</strong> — Your Potential. Your Pace. Your Future.
        </p>
        <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-1.5">
          {institutionLabel} · Student Category: {institution.studentCategory}
        </p>
      </Card>
    </div>
  );
}
