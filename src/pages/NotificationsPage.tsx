import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AlertCircle, Bell, CheckCheck, Megaphone } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { btnSecondaryCls, Card, EmptyState, LoadingBlock, PageHeader } from '../components/ui';
import type { AnnouncementItem, NotificationItem } from '../lib/types';

export function NotificationsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const uid = user.uid;
    setLoading(true);
    setError(null);
    try {
      const [nSnap, aSnap] = await Promise.all([
        getDocs(query(collection(db, 'notifications'), where('ownerId', '==', uid), limit(40))),
        getDocs(query(collection(db, 'announcements'), limit(20))),
      ]);
      setItems(
        nSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
      );
      setAnnouncements(
        aSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications right now.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const markRead = async (item: NotificationItem) => {
    if (item.isRead) return;
    try {
      await updateDoc(doc(db, 'notifications', item.id), { isRead: true });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)));
    } catch {
      showToast('Could not mark notification as read. Please try again.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notification Center"
        subtitle="Academic alerts, quiz milestones, achievements, and official announcements."
      />

      {error && (
        <Card className="border-red-500/30 bg-red-500/5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => void load()} className={btnSecondaryCls}>
              Retry
            </button>
          </div>
        </Card>
      )}

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-3">
          <h2 className="font-display text-base font-bold">Personal Notifications</h2>
          {loading ? (
            <LoadingBlock />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-5 h-5" />}
              title="All caught up"
              description="Notifications for quizzes, achievements, and exams will appear here."
            />
          ) : (
            items.map((n) => (
              <Card
                key={n.id}
                className={n.isRead ? 'opacity-75' : 'border-[#287C68]/50'}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#287C68] dark:text-[#D9A85B] capitalize mb-0.5">
                      {n.category} · {n.isRead ? 'Read' : 'Unread'}
                    </div>
                    <h3 className="font-display text-sm font-bold">{n.title}</h3>
                    <p className="text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/75 mt-1">
                      {n.message}
                    </p>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => void markRead(n)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline shrink-0 cursor-pointer"
                    >
                      <CheckCheck className="w-4 h-4" />
                      Mark read
                    </button>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>

        <div className="lg:col-span-5 space-y-3">
          <h2 className="font-display text-base font-bold">College Announcements</h2>
          {loading ? (
            <LoadingBlock />
          ) : announcements.length === 0 ? (
            <EmptyState
              icon={<Megaphone className="w-5 h-5" />}
              title="No announcements yet"
              description="Official notices from college administrators will be listed here."
            />
          ) : (
            announcements.map((a) => (
              <Card key={a.id}>
                <div className="text-xs text-[#B8832E] dark:text-[#D9A85B] capitalize">
                  {a.priority} · {a.targetBranch}
                </div>
                <h3 className="font-display text-sm font-bold mt-1">{a.title}</h3>
                <p className="text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/75 mt-1.5 whitespace-pre-wrap">
                  {a.content}
                </p>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
