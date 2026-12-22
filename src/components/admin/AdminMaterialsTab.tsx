import React, { useMemo, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  apiDeleteStoredFile,
  apiGetSignedUrl,
  apiUploadDocument,
  type StorageStatusResponse,
} from '../../lib/api';
import { useAuth } from '../AuthContext';
import { useToast } from '../ToastContext';
import { recordActivityLog } from '../../lib/gamification';
import { btnPrimaryCls, btnSecondaryCls, Card, EmptyState, inputCls } from '../ui';
import { formatAdminDate, formatFileSize } from './adminTypes';
import type { AcademicConfigItem, StudyMaterialItem, SubjectItem } from '../../lib/types';

interface AdminMaterialsTabProps {
  materials: StudyMaterialItem[];
  setMaterials: React.Dispatch<React.SetStateAction<StudyMaterialItem[]>>;
  branches: AcademicConfigItem[];
  subjects: SubjectItem[];
  storageStatus: StorageStatusResponse | null;
  onRefreshLogs: () => Promise<void>;
}

export function AdminMaterialsTab({
  materials,
  setMaterials,
  branches,
  subjects,
  storageStatus,
  onRefreshLogs,
}: AdminMaterialsTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [branch, setBranch] = useState('');
  const [semester, setSemester] = useState(1);
  const [unit, setUnit] = useState('');
  const [uploading, setUploading] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | StudyMaterialItem['fileType']>('all');
  const [scopeFilter, setScopeFilter] = useState<'official' | 'all'>('official');
  const [editing, setEditing] = useState<StudyMaterialItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials
      .filter((m) => {
        if (scopeFilter === 'official' && m.visibility !== 'official') return false;
        if (typeFilter !== 'all' && m.fileType !== typeFilter) return false;
        if (
          q &&
          !`${m.title} ${m.fileName} ${m.subjectName} ${m.branch || ''} ${m.unit || ''}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, [materials, search, typeFilter, scopeFilter]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !file || !title.trim() || !subjectName.trim()) return;
    setUploading(true);
    try {
      const extracted = await apiUploadDocument(file, 'official');
      const storedPath = extracted.storage?.stored ? extracted.storage.storagePath : '';
      const payload = {
        ownerId: user.uid,
        title: title.trim().slice(0, 180),
        fileName: extracted.fileName.slice(0, 200),
        fileType: extracted.fileType,
        fileSizeBytes: extracted.fileSizeBytes,
        storagePath: storedPath,
        branch: branch.trim().slice(0, 80),
        semester: Number(semester),
        subjectName: subjectName.trim().slice(0, 140),
        unit: unit.trim().slice(0, 120),
        extractedText: extracted.extractedText.slice(0, 180000),
        pageCount: extracted.pageCount || 1,
        processingStatus: 'ready' as const,
        visibility: 'official' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'studyMaterials'), payload);
      setMaterials((prev) => [
        { id: ref.id, ...payload, createdAt: undefined, updatedAt: undefined },
        ...prev,
      ]);
      setFile(null);
      setTitle('');
      setUnit('');
      if (fileRef.current) fileRef.current.value = '';
      await recordActivityLog(
        user.uid,
        'admin',
        'Official Material Published',
        `${payload.title} (${payload.subjectName})`
      );
      await onRefreshLogs();
      showToast(
        storedPath
          ? 'Verified official material uploaded to Supabase Storage.'
          : 'Extracted text and metadata published. Configure Supabase Storage to store original files permanently.',
        storedPath ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload study material.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenFile = async (m: StudyMaterialItem, download: boolean) => {
    if (!m.storagePath) {
      showToast('No original file is stored in Supabase Storage for this record.', 'info');
      return;
    }
    try {
      const { signedUrl } = await apiGetSignedUrl(m.storagePath, {
        download,
        fileName: m.fileName,
      });
      // Safe anchor navigation (avoids window.open)
      const anchor = document.createElement('a');
      anchor.href = signedUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      if (download) anchor.download = m.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to generate download link.', 'error');
    }
  };

  const handleSaveEdit = async () => {
    if (!user || !editing || !editing.title.trim()) return;
    try {
      const patch = {
        title: editing.title.trim().slice(0, 180),
        subjectName: editing.subjectName.trim().slice(0, 140),
        branch: (editing.branch || '').trim().slice(0, 80),
        semester: Number(editing.semester) || 1,
        unit: (editing.unit || '').trim().slice(0, 120),
        visibility: editing.visibility,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'studyMaterials', editing.id), patch);
      setMaterials((prev) =>
        prev.map((m) => (m.id === editing.id ? { ...m, ...patch, updatedAt: undefined } : m))
      );
      await recordActivityLog(user.uid, 'admin', 'Material Updated', patch.title);
      await onRefreshLogs();
      setEditing(null);
      showToast('Material details updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `studyMaterials/${editing.id}`);
    }
  };

  const handleDelete = async (m: StudyMaterialItem) => {
    if (!user) return;
    try {
      if (m.storagePath) {
        await apiDeleteStoredFile(m.storagePath).catch(() => {});
      }
      await deleteDoc(doc(db, 'studyMaterials', m.id));
      setMaterials((prev) => prev.filter((x) => x.id !== m.id));
      setConfirmDeleteId(null);
      await recordActivityLog(user.uid, 'admin', 'Official Material Deleted', m.title);
      await onRefreshLogs();
      showToast('Material removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `studyMaterials/${m.id}`);
    }
  };

  return (
    <div className="space-y-5">
      {storageStatus && !storageStatus.configured && (
        <div className="rounded-xl border border-[#D9A85B]/45 bg-[#D9A85B]/10 p-4 flex items-start gap-3 text-sm">
          <AlertCircle className="w-5 h-5 text-[#C5954A] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Supabase Storage awaits server configuration</p>
            <p className="text-xs opacity-80 mt-0.5">
              Missing environment variable(s):{' '}
              <span className="font-mono">{storageStatus.missing.join(', ') || 'SUPABASE_URL, SUPABASE_SECRET_KEY'}</span>.
              Bucket: <span className="font-mono">{storageStatus.bucket}</span>. Uploads still extract
              text and metadata into Firestore, but original binary files are only permanently stored
              once configured.
            </p>
          </div>
        </div>
      )}

      <Card>
        <h2 className="font-display text-base font-bold mb-3">Upload Verified Official Study Material</h2>
        <form onSubmit={handleUpload} className="space-y-3">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input required placeholder="Material title" value={title} onChange={(e) => setTitle(e.target.value)} className={`${inputCls} lg:col-span-2`} />
            <input
              required
              list="admin-mat-subjects"
              placeholder="Subject name"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              className={inputCls}
            />
            <datalist id="admin-mat-subjects">
              {subjects.map((s) => <option key={s.id} value={s.name} />)}
            </datalist>
            <input
              list="admin-mat-branches"
              placeholder="Branch"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className={inputCls}
            />
            <datalist id="admin-mat-branches">
              {branches.map((b) => <option key={b.id} value={b.name} />)}
            </datalist>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={1} max={8} value={semester} onChange={(e) => setSemester(Number(e.target.value))} className={inputCls} aria-label="Semester" />
              <input placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              ref={fileRef}
              type="file"
              required
              accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="text-xs file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:bg-[#E3EAE3] file:text-[#142C2B] file:font-semibold file:cursor-pointer"
            />
            <button type="submit" disabled={uploading || !file} className={btnPrimaryCls}>
              <Upload className="w-4 h-4" />
              {uploading ? 'Processing & Publishing...' : 'Publish Verified Material'}
            </button>
          </div>
        </form>
      </Card>

      <Card>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search materials by title, subject, branch..." className={`${inputCls} pl-9`} />
          </div>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | StudyMaterialItem['fileType'])} className={inputCls}>
            <option value="all">All File Types</option>
            <option value="pdf">PDF</option>
            <option value="docx">DOCX</option>
            <option value="txt">TXT</option>
            <option value="image">Image</option>
          </select>
          <select value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value as 'official' | 'all')} className={inputCls}>
            <option value="official">Official Only</option>
            <option value="all">All Materials</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="w-6 h-6" />}
            title="No study materials found"
            description="Upload verified official PDFs, DOCX, TXT, or image resources above."
          />
        ) : (
          <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
            {filtered.map((m) => {
              const isEditing = editing?.id === m.id;
              if (isEditing && editing) {
                return (
                  <div key={m.id} className="py-3 space-y-2.5">
                    <div className="grid sm:grid-cols-3 gap-2">
                      <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className={inputCls} />
                      <input value={editing.subjectName} onChange={(e) => setEditing({ ...editing, subjectName: e.target.value })} className={inputCls} />
                      <select value={editing.visibility} onChange={(e) => setEditing({ ...editing, visibility: e.target.value as 'private' | 'official' })} className={inputCls}>
                        <option value="official">Official (Verified)</option>
                        <option value="private">Private</option>
                      </select>
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => void handleSaveEdit()} className="px-2.5 py-1 rounded-lg bg-[#287C68] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer">
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className="px-2.5 py-1 rounded-lg border border-[#142C2B]/15 text-xs cursor-pointer inline-flex items-center gap-1">
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={m.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#E3EAE3] dark:bg-[#0E1F1E] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{m.title}</div>
                      <div className="text-xs opacity-65 mt-0.5">
                        {m.subjectName} {m.branch ? `· ${m.branch}` : ''} · Sem {m.semester || 1}
                        {m.unit ? ` · ${m.unit}` : ''} · {m.fileType.toUpperCase()} · {formatFileSize(m.fileSizeBytes)} ·{' '}
                        {m.storagePath ? 'Stored in Supabase' : 'Text indexed only'} · {formatAdminDate(m.createdAt)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {m.storagePath && (
                      <>
                        <button type="button" onClick={() => void handleOpenFile(m, false)} className={`${btnSecondaryCls} !px-2.5 !py-1.5 !text-xs`}>
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        <button type="button" onClick={() => void handleOpenFile(m, true)} aria-label="Download" className="p-1.5 rounded-lg border border-[#142C2B]/15 hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer">
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button type="button" onClick={() => setEditing(m)} aria-label="Edit material" className="p-1.5 rounded-lg hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === m.id ? (
                      <div className="inline-flex gap-1">
                        <button type="button" onClick={() => void handleDelete(m)} className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer">
                          Confirm
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} className="px-1.5 py-1 rounded border border-[#142C2B]/15 text-[10px] cursor-pointer">
                          No
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteId(m.id)} aria-label="Delete material" className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
