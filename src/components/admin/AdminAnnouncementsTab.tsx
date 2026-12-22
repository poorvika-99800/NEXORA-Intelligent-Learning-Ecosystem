import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Check, Megaphone, Pencil, Search, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { recordActivityLog } from '../../lib/gamification';
import { btnPrimaryCls, Card, EmptyState, inputCls } from '../ui';
import { formatAdminDate } from './adminTypes';
import type { AcademicConfigItem, AnnouncementItem, UserProfile } from '../../lib/types';

interface AdminAnnouncementsTabProps {
  announcements: AnnouncementItem[];
  setAnnouncements: React.Dispatch<React.SetStateAction<AnnouncementItem[]>>;
  branches: AcademicConfigItem[];
  students: UserProfile[];
  onRefreshLogs: () => Promise<void>;
}

export function AdminAnnouncementsTab({
  announcements,
  setAnnouncements,
  branches,
  students,
  onRefreshLogs,
}: AdminAnnouncementsTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [targetBranch, setTargetBranch] = useState('All Branches');
  const [priority, setPriority] = useState<AnnouncementItem['priority']>('normal');
  const [sendNotifications, setSendNotifications] = useState(true);
  const [publishing, setPublishing] = useState(false);

  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | AnnouncementItem['priority']>('all');
  const [editing, setEditing] = useState<AnnouncementItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const branchOptions = useMemo(() => {
    const set = new Set<string>(['All Branches']);
    for (const b of branches) set.add(b.name);
    for (const s of students) if (s.branch) set.add(s.branch);
    return Array.from(set);
  }, [branches, students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return announcements
      .filter((a) => {
        if (priorityFilter !== 'all' && a.priority !== priorityFilter) return false;
        if (q && !`${a.title} ${a.content} ${a.targetBranch}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, [announcements, search, priorityFilter]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim() || !content.trim()) return;
    setPublishing(true);
    try {
      const payload = {
        title: title.trim().slice(0, 180),
        content: content.trim().slice(0, 3000),
        targetBranch: (targetBranch.trim() || 'All Branches').slice(0, 80),
        priority,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'announcements'), payload);
      setAnnouncements((prev) => [{ id: ref.id, ...payload, createdAt: undefined }, ...prev]);

      let notifiedCount = 0;
      if (sendNotifications) {
        const recipients = students.filter((st) => {
          if (st.accountStatus === 'suspended') return false;
          if (payload.targetBranch === 'All Branches') return true;
          return (st.branch || '').toLowerCase() === payload.targetBranch.toLowerCase();
        });
        const batches = recipients.slice(0, 50);
        await Promise.all(
          batches.map((st) =>
            addDoc(collection(db, 'notifications'), {
              ownerId: st.uid,
              category: 'announcement',
              title: payload.title.slice(0, 160),
              message: payload.content.slice(0, 800),
              isRead: false,
              createdAt: serverTimestamp(),
            }).catch(() => null)
          )
        );
        notifiedCount = batches.length;
      }

      await recordActivityLog(
        user.uid,
        'admin',
        'Announcement Published',
        `${payload.title} (${payload.targetBranch}${notifiedCount > 0 ? `, notified ${notifiedCount}` : ''})`
      );
      await onRefreshLogs();
      setTitle('');
      setContent('');
      showToast(
        notifiedCount > 0
          ? `Announcement published and ${notifiedCount} student(s) notified.`
          : 'Announcement published.',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'announcements');
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!user || !editing || !editing.title.trim() || !editing.content.trim()) return;
    try {
      const patch = {
        title: editing.title.trim().slice(0, 180),
        content: editing.content.trim().slice(0, 3000),
        targetBranch: (editing.targetBranch.trim() || 'All Branches').slice(0, 80),
        priority: editing.priority,
      };
      await updateDoc(doc(db, 'announcements', editing.id), patch);
      setAnnouncements((prev) => prev.map((a) => (a.id === editing.id ? { ...a, ...patch } : a)));
      await recordActivityLog(user.uid, 'admin', 'Announcement Updated', patch.title);
      await onRefreshLogs();
      setEditing(null);
      showToast('Announcement updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `announcements/${editing.id}`);
    }
  };

  const handleDelete = async (a: AnnouncementItem) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'announcements', a.id));
      setAnnouncements((prev) => prev.filter((x) => x.id !== a.id));
      setConfirmDeleteId(null);
      await recordActivityLog(user.uid, 'admin', 'Announcement Deleted', a.title);
      await onRefreshLogs();
      showToast('Announcement deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `announcements/${a.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="font-display text-base font-bold mb-3">Publish Announcement & Notification</h2>
        <form onSubmit={handlePublish} className="space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <input required placeholder="Announcement title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
            <select value={targetBranch} onChange={(e) => setTargetBranch(e.target.value)} className={inputCls}>
              {branchOptions.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select value={priority} onChange={(e) => setPriority(e.target.value as AnnouncementItem['priority'])} className={inputCls}>
              <option value="normal">Normal</option>
              <option value="important">Important</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <textarea required rows={3} placeholder="Write the official notice for AITS Tirupati students..." value={content} onChange={(e) => setContent(e.target.value)} className={inputCls} />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={sendNotifications}
                onChange={(e) => setSendNotifications(e.target.checked)}
                className="accent-[#287C68]"
              />
              Also send an in-app notification to matching active students
            </label>
            <button type="submit" disabled={publishing} className={btnPrimaryCls}>
              <Megaphone className="w-4 h-4" />
              {publishing ? 'Publishing...' : 'Publish Notice'}
            </button>
          </div>
        </form>
      </Card>

      <div className="grid sm:grid-cols-3 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search announcements..." className={`${inputCls} pl-9`} />
        </div>
        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as 'all' | AnnouncementItem['priority'])} className={inputCls}>
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="important">Important</option>
          <option value="normal">Normal</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Megaphone className="w-6 h-6" />}
            title="No announcements found"
            description="Publish a college notice above to inform students."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((a) => {
            const isEditing = editing?.id === a.id;
            return (
              <Card key={a.id}>
                {isEditing && editing ? (
                  <div className="space-y-2.5">
                    <div className="grid sm:grid-cols-3 gap-2">
                      <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className={inputCls} />
                      <select value={editing.targetBranch} onChange={(e) => setEditing({ ...editing, targetBranch: e.target.value })} className={inputCls}>
                        {branchOptions.map((b) => <option key={b} value={b}>{b}</option>)}
                      </select>
                      <select value={editing.priority} onChange={(e) => setEditing({ ...editing, priority: e.target.value as AnnouncementItem['priority'] })} className={inputCls}>
                        <option value="normal">Normal</option>
                        <option value="important">Important</option>
                        <option value="urgent">Urgent</option>
                      </select>
                    </div>
                    <textarea rows={3} value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} className={inputCls} />
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => void handleSaveEdit()} className="px-3 py-1.5 rounded-lg bg-[#287C68] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer">
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border border-[#142C2B]/15 text-xs cursor-pointer inline-flex items-center gap-1">
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold capitalize ${
                            a.priority === 'urgent'
                              ? 'text-red-600 dark:text-red-400'
                              : a.priority === 'important'
                                ? 'text-[#B8832E] dark:text-[#D9A85B]'
                                : 'text-[#287C68] dark:text-[#89B4A6]'
                          }`}
                        >
                          {a.priority}
                        </span>
                        <span className="opacity-55">· {a.targetBranch}</span>
                        <span className="opacity-50">· {formatAdminDate(a.createdAt)}</span>
                      </div>
                      <h3 className="font-display text-sm font-bold mt-1">{a.title}</h3>
                      <p className="text-sm opacity-80 mt-1 whitespace-pre-line">{a.content}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => setEditing(a)} aria-label="Edit announcement" className="p-1.5 rounded hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === a.id ? (
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => void handleDelete(a)} className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer">
                            Confirm
                          </button>
                          <button type="button" onClick={() => setConfirmDeleteId(null)} className="px-1.5 py-0.5 rounded border border-[#142C2B]/15 text-[10px] cursor-pointer">
                            No
                          </button>
                        </div>
                      ) : (
                        <button type="button" onClick={() => setConfirmDeleteId(a.id)} aria-label="Delete announcement" className="p-1.5 rounded text-red-600 hover:bg-red-500/10 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
