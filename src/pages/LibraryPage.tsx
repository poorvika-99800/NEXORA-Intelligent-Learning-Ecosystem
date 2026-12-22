import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Upload,
  Search,
  FileText,
  FileImage,
  FileType,
  File as FileIcon,
  Trash2,
  Download,
  Sparkles,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Pencil,
  Check,
  X,
  Copy,
  HardDrive,
  AlertCircle,
  Eye,
  Filter,
  Loader2,
  CloudOff,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import {
  apiDeleteStoredFile,
  apiGetSignedUrl,
  apiGetStorageStatus,
  apiPost,
  apiUploadDocument,
  type StorageStatusResponse,
} from '../lib/api';
import { recordActivityLog, tryUnlockBadge } from '../lib/gamification';
import { MarkdownView } from '../components/MarkdownView';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  Card,
  EmptyState,
  inputCls,
  LoadingBlock,
  PageHeader,
} from '../components/ui';
import type {
  AcademicConfigItem,
  AnswerLanguage,
  GeneratedNoteItem,
  NoteType,
  StudyMaterialItem,
  SubjectItem,
} from '../lib/types';

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['pdf', 'docx', 'txt', 'png', 'jpg', 'jpeg', 'webp']);

const AI_ACTIONS: { type: NoteType; label: string }[] = [
  { type: 'summary', label: 'Concise Summary' },
  { type: 'notes', label: 'Detailed Notes' },
  { type: 'definitions', label: 'Definitions' },
  { type: 'formulas', label: 'Formulas' },
  { type: 'concepts', label: 'Core Concepts' },
  { type: 'questions', label: 'Exam Questions' },
  { type: 'flashcards', label: 'Flashcards' },
  { type: 'revision', label: 'Revision Sheet' },
];

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtension(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderFileTypeIcon(fileType: StudyMaterialItem['fileType'], className = 'w-4 h-4') {
  if (fileType === 'image') return <FileImage className={className} />;
  if (fileType === 'pdf') return <FileText className={className} />;
  if (fileType === 'docx') return <FileType className={className} />;
  return <FileIcon className={className} />;
}

export function LibraryPage() {
  const { user, profile, isAdmin, emailVerified } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [materials, setMaterials] = useState<StudyMaterialItem[]>([]);
  const [notes, setNotes] = useState<GeneratedNoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [storageStatus, setStorageStatus] = useState<StorageStatusResponse | null>(null);
  const [storageStatusError, setStorageStatusError] = useState('');

  // Optional Firestore suggestions (never hardcoded/invented)
  const [branchSuggestions, setBranchSuggestions] = useState<string[]>([]);
  const [yearSuggestions, setYearSuggestions] = useState<string[]>([]);
  const [subjectSuggestions, setSubjectSuggestions] = useState<string[]>([]);

  // Search & multi-dimensional filters
  const [search, setSearch] = useState('');
  const [filterBranch, setFilterBranch] = useState('All');
  const [filterYear, setFilterYear] = useState('All');
  const [filterSemester, setFilterSemester] = useState('All');
  const [filterSubject, setFilterSubject] = useState('All');
  const [filterUnit, setFilterUnit] = useState('All');
  const [showFilters, setShowFilters] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [generatingType, setGeneratingType] = useState<NoteType | null>(null);
  const [genLanguage, setGenLanguage] = useState<AnswerLanguage>(profile?.preferredLanguage || 'English');
  const [actionError, setActionError] = useState('');

  // Preview state
  const [previewTab, setPreviewTab] = useState<'text' | 'original'>('text');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [downloadingOriginal, setDownloadingOriginal] = useState(false);

  // Upload form
  const [showUpload, setShowUpload] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [branch, setBranch] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [semester, setSemester] = useState<number>(1);
  const [subjectName, setSubjectName] = useState('');
  const [unit, setUnit] = useState('Unit 1');
  const [topic, setTopic] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'official'>('private');

  // Edit metadata
  const [editingMeta, setEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBranch, setEditBranch] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editSemester, setEditSemester] = useState<number>(1);
  const [editSubject, setEditSubject] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Two-step inline delete confirm (no window.confirm)
  const [confirmDeleteMatId, setConfirmDeleteMatId] = useState<string | null>(null);
  const [deletingMatId, setDeletingMatId] = useState<string | null>(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Flashcards state
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Sync defaults from profile once loaded without inventing values
  useEffect(() => {
    if (profile) {
      setBranch((prev) => prev || profile.branch || '');
      setAcademicYear((prev) => prev || profile.academicYear || '');
      if (profile.semester) setSemester((prev) => prev || profile.semester || 1);
      if (profile.preferredLanguage) setGenLanguage(profile.preferredLanguage);
    }
  }, [profile]);

  const checkStorageStatus = useCallback(async () => {
    setStorageStatusError('');
    try {
      const status = await apiGetStorageStatus();
      setStorageStatus(status);
    } catch (err) {
      setStorageStatus(null);
      setStorageStatusError(err instanceof Error ? err.message : 'Unable to check storage status.');
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;

    async function load() {
      setLoading(true);
      try {
        const [ownSnap, offSnap, branchSnap, yearSnap, subjSnap] = await Promise.all([
          getDocs(query(collection(db, 'studyMaterials'), where('ownerId', '==', uid), limit(100))),
          getDocs(query(collection(db, 'studyMaterials'), where('visibility', '==', 'official'), limit(60))),
          getDocs(query(collection(db, 'branches'), limit(40))).catch(() => null),
          getDocs(query(collection(db, 'academicYears'), limit(20))).catch(() => null),
          getDocs(query(collection(db, 'subjects'), where('ownerId', '==', uid), limit(60))).catch(() => null),
        ]);

        const map = new Map<string, StudyMaterialItem>();
        ownSnap.docs.forEach((d) =>
          map.set(d.id, { id: d.id, ...(d.data() as Omit<StudyMaterialItem, 'id'>) })
        );
        offSnap.docs.forEach((d) =>
          map.set(d.id, { id: d.id, ...(d.data() as Omit<StudyMaterialItem, 'id'>) })
        );
        const list = Array.from(map.values()).sort(
          (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setMaterials(list);
        if (list.length > 0) {
          setSelectedId((prev) => (prev && map.has(prev) ? prev : list[0].id));
        }

        if (branchSnap) {
          const names = branchSnap.docs
            .map((d) => (d.data() as AcademicConfigItem).name)
            .filter(Boolean);
          setBranchSuggestions(Array.from(new Set(names)));
        }
        if (yearSnap) {
          const names = yearSnap.docs
            .map((d) => (d.data() as AcademicConfigItem).name)
            .filter(Boolean);
          setYearSuggestions(Array.from(new Set(names)));
        }
        if (subjSnap) {
          const names = subjSnap.docs
            .map((d) => (d.data() as SubjectItem).name)
            .filter(Boolean);
          setSubjectSuggestions(Array.from(new Set(names)));
        }
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to load learning materials.');
      } finally {
        setLoading(false);
      }
    }

    load();
    checkStorageStatus();
  }, [user, checkStorageStatus]);

  const activeMat = useMemo(
    () => materials.find((m) => m.id === selectedId) || null,
    [materials, selectedId]
  );

  // Load notes & reset preview/edit state whenever selected document changes
  useEffect(() => {
    setPreviewUrl('');
    setPreviewError('');
    setPreviewTab('text');
    setConfirmDeleteMatId(null);
    setConfirmDeleteNoteId(null);
    setActionError('');
    setCardIndex(0);
    setFlipped(false);

    if (!selectedId || !user) {
      setNotes([]);
      return;
    }

    const uid = user.uid;
    const mat = materials.find((m) => m.id === selectedId);
    if (mat) {
      setEditTitle(mat.title);
      setEditBranch(mat.branch || '');
      setEditYear(mat.academicYear || '');
      setEditSemester(mat.semester || 1);
      setEditSubject(mat.subjectName);
      setEditUnit(mat.unit || '');
      setEditTopic(mat.topic || '');
      setEditingMeta(false);
    }

    async function loadNotes() {
      try {
        const [ownN, offN] = await Promise.all([
          getDocs(
            query(
              collection(db, 'generatedNotes'),
              where('ownerId', '==', uid),
              where('materialId', '==', selectedId),
              limit(30)
            )
          ),
          getDocs(
            query(
              collection(db, 'generatedNotes'),
              where('visibility', '==', 'official'),
              where('materialId', '==', selectedId),
              limit(30)
            )
          ),
        ]);
        const map = new Map<string, GeneratedNoteItem>();
        ownN.docs.forEach((d) =>
          map.set(d.id, { id: d.id, ...(d.data() as Omit<GeneratedNoteItem, 'id'>) })
        );
        offN.docs.forEach((d) =>
          map.set(d.id, { id: d.id, ...(d.data() as Omit<GeneratedNoteItem, 'id'>) })
        );
        const list = Array.from(map.values()).sort(
          (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setNotes(list);
      } catch {
        setNotes([]);
      }
    }
    loadNotes();
  }, [selectedId, user]);

  // Fetch signed URL lazily when user switches to Original File tab
  const loadOriginalPreview = useCallback(async (mat: StudyMaterialItem) => {
    if (!mat.storagePath) {
      setPreviewError('No original file is stored in Supabase Storage for this document.');
      return;
    }
    setPreviewLoading(true);
    setPreviewError('');
    try {
      const res = await apiGetSignedUrl(mat.storagePath, { download: false });
      if (!isSafeHttpUrl(res.signedUrl)) {
        throw new Error('Received an invalid file preview URL.');
      }
      setPreviewUrl(res.signedUrl);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Could not load original file preview.');
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (previewTab === 'original' && activeMat && activeMat.storagePath && !previewUrl && !previewError && !previewLoading) {
      if (storageStatus?.configured) {
        loadOriginalPreview(activeMat);
      }
    }
  }, [previewTab, activeMat, previewUrl, previewError, previewLoading, storageStatus, loadOriginalPreview]);

  // Filter options derived solely from actual stored documents
  const branchOptions = useMemo(
    () => ['All', ...Array.from(new Set(materials.map((m) => m.branch || '').filter(Boolean))).sort()],
    [materials]
  );
  const yearOptions = useMemo(
    () => ['All', ...Array.from(new Set(materials.map((m) => m.academicYear || '').filter(Boolean))).sort()],
    [materials]
  );
  const semesterOptions = useMemo(
    () =>
      ['All', ...Array.from(new Set(materials.map((m) => m.semester).filter((v): v is number => Boolean(v)))).sort((a, b) => a - b).map(String)],
    [materials]
  );
  const subjectOptions = useMemo(
    () => ['All', ...Array.from(new Set(materials.map((m) => m.subjectName).filter(Boolean))).sort()],
    [materials]
  );
  const unitOptions = useMemo(
    () => ['All', ...Array.from(new Set(materials.map((m) => m.unit || '').filter(Boolean))).sort()],
    [materials]
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    filterBranch !== 'All' ||
    filterYear !== 'All' ||
    filterSemester !== 'All' ||
    filterSubject !== 'All' ||
    filterUnit !== 'All';

  const resetFilters = () => {
    setSearch('');
    setFilterBranch('All');
    setFilterYear('All');
    setFilterSemester('All');
    setFilterSubject('All');
    setFilterUnit('All');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (filterBranch !== 'All' && (m.branch || '') !== filterBranch) return false;
      if (filterYear !== 'All' && (m.academicYear || '') !== filterYear) return false;
      if (filterSemester !== 'All' && String(m.semester || '') !== filterSemester) return false;
      if (filterSubject !== 'All' && m.subjectName !== filterSubject) return false;
      if (filterUnit !== 'All' && (m.unit || '') !== filterUnit) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q) ||
        m.subjectName.toLowerCase().includes(q) ||
        (m.branch || '').toLowerCase().includes(q) ||
        (m.unit || '').toLowerCase().includes(q) ||
        (m.topic || '').toLowerCase().includes(q)
      );
    });
  }, [materials, search, filterBranch, filterYear, filterSemester, filterSubject, filterUnit]);

  const validateAndPickFile = (picked: File | null) => {
    setUploadNotice(null);
    if (!picked) {
      setFile(null);
      return;
    }
    const ext = getFileExtension(picked.name);
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      setUploadNotice({
        kind: 'error',
        text: 'Unsupported file format. Please select a PDF, DOCX, TXT, PNG, JPG, or WEBP file.',
      });
      setFile(null);
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      setUploadNotice({
        kind: 'error',
        text: `File is ${formatBytes(picked.size)}. Maximum allowed file size is 12 MB.`,
      });
      setFile(null);
      return;
    }
    setFile(picked);
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.[^.]+$/, '').slice(0, 120));
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0] || null;
    validateAndPickFile(dropped);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadNotice(null);

    if (!user) return;
    if (!emailVerified && !isAdmin) {
      setUploadNotice({
        kind: 'error',
        text: 'Please verify your email address before saving study materials to your library.',
      });
      return;
    }
    if (!file) {
      setUploadNotice({ kind: 'error', text: 'Select a study file to upload.' });
      return;
    }
    if (!subjectName.trim()) {
      setUploadNotice({ kind: 'error', text: 'Enter the subject name for this material.' });
      return;
    }

    const finalVis: 'private' | 'official' =
      isAdmin && visibility === 'official' ? 'official' : 'private';

    setUploading(true);
    try {
      const extracted = await apiUploadDocument(file, finalVis);
      const storageStored = extracted.storage?.stored === true && Boolean(extracted.storage.storagePath);

      const payload = {
        ownerId: user.uid,
        title: (title.trim() || file.name.replace(/\.[^.]+$/, '')).slice(0, 180),
        fileName: extracted.fileName.slice(0, 200),
        fileType: extracted.fileType,
        fileSizeBytes: extracted.fileSizeBytes,
        // Never persist a permanent public URL for private Supabase buckets; fetch short-lived signed URLs on demand.
        storageUrl: '',
        storagePath: storageStored ? extracted.storage.storagePath.slice(0, 400) : '',
        branch: branch.trim().slice(0, 80),
        academicYear: academicYear.trim().slice(0, 32),
        semester: Number(semester) || 1,
        subjectName: subjectName.trim().slice(0, 140),
        unit: unit.trim().slice(0, 120),
        topic: topic.trim().slice(0, 180),
        extractedText: (extracted.extractedText || '').slice(0, 180000),
        pageCount: extracted.pageCount || 1,
        processingStatus: 'ready' as const,
        visibility: finalVis,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const created = await addDoc(collection(db, 'studyMaterials'), payload);
      const createdItem: StudyMaterialItem = {
        id: created.id,
        ...payload,
        createdAt: undefined,
        updatedAt: undefined,
      };
      setMaterials((prev) => [createdItem, ...prev]);
      setSelectedId(created.id);
      setShowUpload(false);
      setFile(null);
      setTitle('');
      setTopic('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      await recordActivityLog(user.uid, isAdmin ? 'admin' : 'student', 'Document Uploaded', payload.title);
      const totalOwned = materials.filter((m) => m.ownerId === user.uid).length + 1;
      if (totalOwned >= 3) {
        await tryUnlockBadge(user.uid, 'knowledge-explorer');
      }

      if (storageStored) {
        showToast(
          extracted.emptyWarning
            ? 'Original file stored in Supabase Storage; little readable text was extracted.'
            : 'Original file stored in Supabase Storage and indexed for AI study tools.',
          'success'
        );
      } else {
        const msg = extracted.storage?.message ||
          'Metadata and extracted text saved. Permanent original-file storage requires Supabase configuration.';
        showToast(msg, 'info');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setUploadNotice({ kind: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerate = async (noteType: NoteType) => {
    if (!user || !activeMat) return;
    setActionError('');
    if (!emailVerified && !isAdmin) {
      setActionError('Verify your email address to save AI-generated study assets.');
      return;
    }
    if ((activeMat.extractedText || '').length < 20) {
      setActionError('This document has insufficient extracted text for Gemini AI generation.');
      return;
    }
    setGeneratingType(noteType);
    try {
      const res = await apiPost<{ isJson: boolean; content: string }>('/api/ai/document-artifact', {
        title: activeMat.title,
        subjectName: activeMat.subjectName,
        extractedText: activeMat.extractedText,
        noteType,
        language: genLanguage,
      });
      const label = AI_ACTIONS.find((a) => a.type === noteType)?.label || noteType;
      const docRef = await addDoc(collection(db, 'generatedNotes'), {
        ownerId: user.uid,
        materialId: activeMat.id,
        noteType,
        title: `${label} — ${activeMat.title}`.slice(0, 180),
        content: res.content.slice(0, 60000),
        visibility: activeMat.visibility === 'official' && isAdmin ? 'official' : 'private',
        createdAt: serverTimestamp(),
      });
      setNotes((prev) => [
        {
          id: docRef.id,
          ownerId: user.uid,
          materialId: activeMat.id,
          noteType,
          title: `${label} — ${activeMat.title}`,
          content: res.content,
          visibility: activeMat.visibility === 'official' && isAdmin ? 'official' : 'private',
        },
        ...prev,
      ]);
      if (noteType === 'flashcards') {
        setCardIndex(0);
        setFlipped(false);
      }
      showToast(`${label} generated and saved.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI generation failed.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setGeneratingType(null);
    }
  };

  const saveMeta = async () => {
    if (!activeMat || !user) return;
    if (!editTitle.trim() || !editSubject.trim()) {
      setActionError('Title and subject name are required.');
      return;
    }
    setSavingMeta(true);
    setActionError('');
    try {
      const updates = {
        title: editTitle.trim().slice(0, 180),
        branch: editBranch.trim().slice(0, 80),
        academicYear: editYear.trim().slice(0, 32),
        semester: Number(editSemester) || 1,
        subjectName: editSubject.trim().slice(0, 140),
        unit: editUnit.trim().slice(0, 120),
        topic: editTopic.trim().slice(0, 180),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'studyMaterials', activeMat.id), updates);
      setMaterials((prev) =>
        prev.map((m) =>
          m.id === activeMat.id
            ? {
                ...m,
                title: updates.title,
                branch: updates.branch,
                academicYear: updates.academicYear,
                semester: updates.semester,
                subjectName: updates.subjectName,
                unit: updates.unit,
                topic: updates.topic,
              }
            : m
        )
      );
      setEditingMeta(false);
      showToast('Document details updated.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `studyMaterials/${activeMat.id}`);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDeleteMaterial = async (mat: StudyMaterialItem) => {
    if (!user) return;
    setDeletingMatId(mat.id);
    setActionError('');
    try {
      // Remove child generated notes owned by this user (or all visible if admin)
      const notesQuery = isAdmin
        ? query(collection(db, 'generatedNotes'), where('materialId', '==', mat.id), limit(50))
        : query(
            collection(db, 'generatedNotes'),
            where('ownerId', '==', user.uid),
            where('materialId', '==', mat.id),
            limit(50)
          );
      const childSnap = await getDocs(notesQuery).catch(() => null);
      if (childSnap && !childSnap.empty) {
        await Promise.all(childSnap.docs.map((d) => deleteDoc(doc(db, 'generatedNotes', d.id)).catch(() => {})));
      }

      await deleteDoc(doc(db, 'studyMaterials', mat.id));

      if (mat.storagePath && storageStatus?.configured) {
        await apiDeleteStoredFile(mat.storagePath).catch(() => {});
      }

      setMaterials((prev) => {
        const next = prev.filter((m) => m.id !== mat.id);
        if (selectedId === mat.id) {
          setSelectedId(next[0]?.id || null);
        }
        return next;
      });
      setConfirmDeleteMatId(null);
      showToast('Document and its saved notes were removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `studyMaterials/${mat.id}`);
    } finally {
      setDeletingMatId(null);
    }
  };

  const handleDeleteNote = async (note: GeneratedNoteItem) => {
    try {
      await deleteDoc(doc(db, 'generatedNotes', note.id));
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
      setConfirmDeleteNoteId(null);
      showToast('Study note removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `generatedNotes/${note.id}`);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
      showToast('Copied to clipboard.', 'success');
    } catch {
      showToast('Could not copy text in this browser.', 'error');
    }
  };

  const handleDownloadOriginal = async (mat: StudyMaterialItem) => {
    if (!mat.storagePath) return;
    setDownloadingOriginal(true);
    setActionError('');
    try {
      const res = await apiGetSignedUrl(mat.storagePath, { download: true, fileName: mat.fileName });
      if (!isSafeHttpUrl(res.signedUrl)) {
        throw new Error('Received an invalid download link.');
      }
      const a = document.createElement('a');
      a.href = res.signedUrl;
      a.download = mat.fileName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to download original file.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setDownloadingOriginal(false);
    }
  };

  const handleDownloadText = (mat: StudyMaterialItem) => {
    const content = mat.extractedText || '';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mat.title.replace(/[^a-zA-Z0-9._ -]/g, '_')}_extracted.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const parsedFlashcards = useMemo(() => {
    const fc = notes.find((n) => n.noteType === 'flashcards');
    if (!fc) return [];
    try {
      const arr = JSON.parse(fc.content);
      return Array.isArray(arr) ? (arr as { front: string; back: string; topic: string }[]) : [];
    } catch {
      return [];
    }
  }, [notes]);

  const activeFlashcardNote = useMemo(() => notes.find((n) => n.noteType === 'flashcards') || null, [notes]);
  const hasSupabaseOriginal = Boolean(activeMat?.storagePath);
  const wordCount = useMemo(() => {
    const text = (activeMat?.extractedText || '').trim();
    return text ? text.split(/\s+/).length : 0;
  }, [activeMat?.extractedText]);

  return (
    <div>
      <PageHeader
        title="Learning Library"
        subtitle="Upload, organize, preview, and transform PDF, DOCX, TXT, and image study materials into exam-ready Gemini notes."
        action={
          <button
            type="button"
            onClick={() => {
              setShowUpload((s) => !s);
              setUploadNotice(null);
            }}
            className={btnPrimaryCls}
          >
            <Upload className="w-4 h-4" />
            {showUpload ? 'Close Upload' : 'Upload Material'}
          </button>
        }
      />

      {/* Honest Server Storage Status Banner */}
      {storageStatus && !storageStatus.configured && (
        <div className="mb-5 rounded-xl border border-[#D9A85B]/45 bg-[#D9A85B]/10 dark:bg-[#D9A85B]/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
          <CloudOff className="w-5 h-5 text-[#9A6B1C] dark:text-[#D9A85B] shrink-0" />
          <div className="text-xs leading-relaxed text-[#142C2B] dark:text-[#F4F1E8] flex-1">
            <span className="font-semibold">Supabase Storage setup pending:</span> Permanent original-file storage is not active yet because server storage credentials are not configured. Uploads currently extract text and save organized metadata to Cloud Firestore so previews of extracted text and Gemini AI study tools remain available.
          </div>
          <button
            type="button"
            onClick={checkStorageStatus}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#142C2B] dark:text-[#D9A85B] hover:underline shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Recheck
          </button>
        </div>
      )}
      {storageStatus?.configured && (
        <div className="mb-5 rounded-xl border border-[#287C68]/25 bg-[#E3EAE3]/45 dark:bg-[#287C68]/15 px-4 py-2.5 flex items-center gap-2.5 text-xs text-[#142C2B] dark:text-[#E3EAE3]">
          <CheckCircle2 className="w-4 h-4 text-[#287C68] dark:text-[#6EC6B0] shrink-0" />
          <span>
            Supabase Storage connected (<span className="font-medium">{storageStatus.bucket}</span>). Original files are stored privately and accessed via short-lived signed links.
          </span>
        </div>
      )}
      {storageStatusError && (
        <div className="mb-5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/25 px-4 py-2.5 flex items-center gap-2 text-xs text-red-800 dark:text-red-200">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{storageStatusError}</span>
        </div>
      )}

      {!emailVerified && !isAdmin && (
        <div className="mb-5 rounded-xl border border-[#D9A85B]/40 bg-white dark:bg-[#142C2B] px-4 py-3 flex items-center gap-2.5 text-xs text-[#263A35] dark:text-[#E3EAE3]">
          <AlertCircle className="w-4 h-4 text-[#9A6B1C] dark:text-[#D9A85B] shrink-0" />
          <span>Verify your email address using the link sent to your inbox to upload materials or save newly generated AI study assets.</span>
        </div>
      )}

      {/* Upload Drawer */}
      {showUpload && (
        <Card className="mb-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                Upload Study Material
              </h2>
              <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 mt-0.5">
                {storageStatus?.configured
                  ? 'Original files are uploaded securely to Supabase Storage and extracted text is indexed in Cloud Firestore.'
                  : 'Text extraction and metadata are saved in Cloud Firestore. Original binary uploads activate after Supabase Storage is configured.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              aria-label="Close upload form"
              className="p-1.5 rounded-lg text-[#263A35]/60 dark:text-[#E3EAE3]/60 hover:bg-[#E3EAE3]/60 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {uploadNotice && (
            <div
              className={`mb-4 rounded-lg px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                uploadNotice.kind === 'error'
                  ? 'bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300'
                  : 'bg-[#E3EAE3]/60 dark:bg-[#287C68]/20 border border-[#287C68]/25 text-[#142C2B] dark:text-[#E3EAE3]'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{uploadNotice.text}</span>
            </div>
          )}

          <form onSubmit={handleUpload} className="space-y-4">
            {/* Drag-and-drop picker */}
            <div
              onDragEnter={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setDragActive(false);
              }}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors cursor-pointer ${
                dragActive
                  ? 'border-[#287C68] bg-[#E3EAE3]/60 dark:bg-[#287C68]/20'
                  : 'border-[#142C2B]/20 dark:border-[#E3EAE3]/20 bg-[#FAF8F3] dark:bg-[#0E1F1E]/70 hover:border-[#287C68]/70'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"
                onChange={(e) => validateAndPickFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              {file ? (
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#287C68]/15 text-[#287C68] dark:text-[#D9A85B] flex items-center justify-center">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="text-left min-w-0">
                    <div className="text-sm font-semibold text-[#142C2B] dark:text-[#F4F1E8] truncate max-w-xs sm:max-w-md">
                      {file.name}
                    </div>
                    <div className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                      {getFileExtension(file.name).toUpperCase()} · {formatBytes(file.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-xs font-medium text-red-700 dark:text-red-300 hover:underline px-2 py-1 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <>
                  <Upload className="w-6 h-6 text-[#287C68] dark:text-[#D9A85B] mx-auto mb-2" />
                  <p className="text-sm font-medium text-[#142C2B] dark:text-[#F4F1E8]">
                    Drop a study document here, or click to browse
                  </p>
                  <p className="text-xs text-[#263A35]/60 dark:text-[#E3EAE3]/60 mt-1">
                    Supports PDF, DOCX, TXT, PNG, JPG, and WEBP · Up to 12 MB
                  </p>
                </>
              )}
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Optional display title"
                  maxLength={180}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                  Subject Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  list="nexora-subject-suggestions"
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="Enter subject name"
                  maxLength={140}
                  className={inputCls}
                />
                <datalist id="nexora-subject-suggestions">
                  {subjectSuggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                  Branch
                </label>
                <input
                  type="text"
                  list="nexora-branch-suggestions"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="Enter your branch"
                  maxLength={80}
                  className={inputCls}
                />
                <datalist id="nexora-branch-suggestions">
                  {branchSuggestions.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                  Academic Year
                </label>
                <input
                  type="text"
                  list="nexora-year-suggestions"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="e.g. 2nd Year"
                  maxLength={32}
                  className={inputCls}
                />
                <datalist id="nexora-year-suggestions">
                  {yearSuggestions.map((y) => (
                    <option key={y} value={y} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                  Semester
                </label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(Number(e.target.value))}
                  className={inputCls}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>
                      Semester {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                  Unit
                </label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="e.g. Unit 1"
                  maxLength={120}
                  className={inputCls}
                />
              </div>
              <div className={isAdmin ? 'sm:col-span-1 lg:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
                <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                  Topic (Optional)
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Optional topic or chapter label"
                  maxLength={180}
                  className={inputCls}
                />
              </div>
              {isAdmin && (
                <div>
                  <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                    Visibility
                  </label>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as 'private' | 'official')}
                    className={inputCls}
                  >
                    <option value="private">Private</option>
                    <option value="official">Official College Resource</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
              <div className="flex items-center gap-2 text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                <HardDrive className="w-3.5 h-3.5" />
                <span>
                  {storageStatus?.configured
                    ? 'Uploads to Supabase Storage (private bucket)'
                    : 'Saves extracted text & metadata only (Supabase unconfigured)'}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button type="button" onClick={() => setShowUpload(false)} className={btnSecondaryCls}>
                  Cancel
                </button>
                <button type="submit" disabled={uploading} className={btnPrimaryCls}>
                  {uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Processing…
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      Process & Save
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </Card>
      )}

      {/* Search & Filter Toolbar */}
      <div className="mb-5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#263A35]/45 dark:text-[#E3EAE3]/45 absolute left-3 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, filename, subject, branch, unit, or topic..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            aria-label="Filter by subject"
            className={`${inputCls} sm:w-52`}
          >
            {subjectOptions.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Subjects' : s}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowFilters((s) => !s)}
            className={`${btnSecondaryCls} shrink-0`}
          >
            <Filter className="w-4 h-4" />
            Filters
          </button>
        </div>

        {(showFilters || hasActiveFilters) && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-[#E3EAE3]/45 dark:bg-[#142C2B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
            <select
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
              aria-label="Filter by branch"
              className={`${inputCls} text-xs py-2`}
            >
              {branchOptions.map((b) => (
                <option key={b} value={b}>
                  {b === 'All' ? 'All Branches' : b}
                </option>
              ))}
            </select>
            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              aria-label="Filter by academic year"
              className={`${inputCls} text-xs py-2`}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y === 'All' ? 'All Years' : y}
                </option>
              ))}
            </select>
            <select
              value={filterSemester}
              onChange={(e) => setFilterSemester(e.target.value)}
              aria-label="Filter by semester"
              className={`${inputCls} text-xs py-2`}
            >
              {semesterOptions.map((s) => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All Semesters' : `Semester ${s}`}
                </option>
              ))}
            </select>
            <select
              value={filterUnit}
              onChange={(e) => setFilterUnit(e.target.value)}
              aria-label="Filter by unit"
              className={`${inputCls} text-xs py-2`}
            >
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  {u === 'All' ? 'All Units' : u}
                </option>
              ))}
            </select>
            <div className="col-span-2 sm:col-span-4 flex items-center justify-between text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 pt-1">
              <span>
                Showing <span className="font-semibold text-[#142C2B] dark:text-[#F4F1E8]">{filtered.length}</span> of{' '}
                {materials.length} materials
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <LoadingBlock label="Loading study materials..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-6 h-6" />}
          title={hasActiveFilters ? 'No matching materials found' : 'No study materials yet'}
          description={
            hasActiveFilters
              ? 'Try clearing one or more filters to view all saved documents.'
              : 'Upload PDF lecture notes, DOCX handouts, TXT files, or photos of handwritten notes to organize them by unit and generate AI summaries, notes, definitions, formulas, and exam questions.'
          }
          action={
            hasActiveFilters ? (
              <button type="button" onClick={resetFilters} className={btnSecondaryCls}>
                Clear Filters
              </button>
            ) : (
              <button type="button" onClick={() => setShowUpload(true)} className={btnPrimaryCls}>
                <Upload className="w-4 h-4" />
                Upload First Material
              </button>
            )
          }
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Document List */}
          <div className="lg:col-span-4 space-y-2.5 lg:max-h-[76vh] lg:overflow-y-auto lg:pr-1">
            {filtered.map((mat) => {
              const isSelected = selectedId === mat.id;
              const storedInCloud = Boolean(mat.storagePath);
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => setSelectedId(mat.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#142C2B] text-[#F4F1E8] border-[#142C2B] shadow-sm'
                      : 'bg-white dark:bg-[#142C2B] border-[#142C2B]/10 dark:border-[#E3EAE3]/10 hover:border-[#287C68]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#287C68] text-[#F4F1E8]'
                          : 'bg-[#E3EAE3]/70 dark:bg-[#0E1F1E] text-[#287C68] dark:text-[#D9A85B]'
                      }`}
                    >
                      {renderFileTypeIcon(mat.fileType, 'w-4 h-4')}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-sm font-semibold truncate">{mat.title}</div>
                      <div
                        className={`mt-0.5 text-xs truncate ${
                          isSelected ? 'text-[#E3EAE3]/80' : 'text-[#263A35]/65 dark:text-[#E3EAE3]/65'
                        }`}
                      >
                        {mat.subjectName}
                        {mat.unit ? ` · ${mat.unit}` : ''}
                      </div>
                      <div
                        className={`mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] ${
                          isSelected ? 'text-[#D9A85B]' : 'text-[#287C68] dark:text-[#D9A85B]'
                        }`}
                      >
                        <span>{mat.fileType.toUpperCase()}</span>
                        <span>·</span>
                        <span>{formatBytes(mat.fileSizeBytes)}</span>
                        <span>·</span>
                        <span>{storedInCloud ? 'Supabase file' : 'Text indexed'}</span>
                        {mat.visibility === 'official' && (
                          <>
                            <span>·</span>
                            <span>Official</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail, Preview & AI Workspace */}
          <div className="lg:col-span-8 space-y-5 min-w-0">
            {activeMat ? (
              <>
                {actionError && (
                  <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/75 dark:bg-red-950/25 px-4 py-3 flex items-center gap-2.5 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="flex-1">{actionError}</span>
                    <button
                      type="button"
                      onClick={() => setActionError('')}
                      aria-label="Dismiss error"
                      className="cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
                    <div className="min-w-0 flex-1">
                      {editingMeta ? (
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          <input
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            placeholder="Document title"
                            className={`${inputCls} sm:col-span-2`}
                          />
                          <input
                            value={editSubject}
                            onChange={(e) => setEditSubject(e.target.value)}
                            placeholder="Subject name"
                            className={inputCls}
                          />
                          <input
                            value={editBranch}
                            onChange={(e) => setEditBranch(e.target.value)}
                            placeholder="Branch"
                            className={inputCls}
                          />
                          <input
                            value={editYear}
                            onChange={(e) => setEditYear(e.target.value)}
                            placeholder="Academic year"
                            className={inputCls}
                          />
                          <select
                            value={editSemester}
                            onChange={(e) => setEditSemester(Number(e.target.value))}
                            className={inputCls}
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                              <option key={s} value={s}>
                                Semester {s}
                              </option>
                            ))}
                          </select>
                          <input
                            value={editUnit}
                            onChange={(e) => setEditUnit(e.target.value)}
                            placeholder="Unit"
                            className={inputCls}
                          />
                          <input
                            value={editTopic}
                            onChange={(e) => setEditTopic(e.target.value)}
                            placeholder="Topic"
                            className={inputCls}
                          />
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#287C68] dark:text-[#D9A85B] mb-1">
                            <span>{activeMat.visibility === 'official' ? 'Official Resource' : 'Personal Material'}</span>
                            <span>·</span>
                            <span>{activeMat.fileType.toUpperCase()}</span>
                            <span>·</span>
                            <span>{formatBytes(activeMat.fileSizeBytes)}</span>
                            <span>·</span>
                            <span>{activeMat.pageCount || 1} pg</span>
                          </div>
                          <h2 className="font-display text-xl font-bold text-[#142C2B] dark:text-[#F4F1E8] break-words">
                            {activeMat.title}
                          </h2>
                          <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-1 break-words">
                            {[
                              activeMat.branch,
                              activeMat.academicYear,
                              activeMat.semester ? `Sem ${activeMat.semester}` : '',
                              activeMat.subjectName,
                              activeMat.unit,
                              activeMat.topic,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <p className="text-[11px] text-[#263A35]/55 dark:text-[#E3EAE3]/55 mt-1.5 flex items-center gap-1.5">
                            {hasSupabaseOriginal ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#287C68] dark:text-[#6EC6B0]" />
                                Original file saved in Supabase Storage ({activeMat.fileName})
                              </>
                            ) : (
                              <>
                                <CloudOff className="w-3.5 h-3.5 text-[#9A6B1C] dark:text-[#D9A85B]" />
                                Extracted text & metadata saved only (original file pending Supabase Storage configuration)
                              </>
                            )}
                          </p>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {editingMeta ? (
                        <>
                          <button type="button" onClick={saveMeta} disabled={savingMeta} className={btnPrimaryCls}>
                            {savingMeta ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                            Save
                          </button>
                          <button type="button" onClick={() => setEditingMeta(false)} className={btnSecondaryCls}>
                            <X className="w-4 h-4" />
                            Cancel
                          </button>
                        </>
                      ) : confirmDeleteMatId === activeMat.id ? (
                        <>
                          <button
                            type="button"
                            disabled={deletingMatId === activeMat.id}
                            onClick={() => handleDeleteMaterial(activeMat)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer disabled:opacity-60"
                          >
                            {deletingMatId === activeMat.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMatId(null)}
                            className={`${btnSecondaryCls} py-2 px-3 text-xs`}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          {hasSupabaseOriginal && storageStatus?.configured ? (
                            <button
                              type="button"
                              disabled={downloadingOriginal}
                              onClick={() => handleDownloadOriginal(activeMat)}
                              className={`${btnSecondaryCls} py-2 px-3 text-xs`}
                            >
                              {downloadingOriginal ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              Download Original
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDownloadText(activeMat)}
                              disabled={!activeMat.extractedText}
                              className={`${btnSecondaryCls} py-2 px-3 text-xs`}
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download Text (.txt)
                            </button>
                          )}
                          {(activeMat.ownerId === user?.uid || isAdmin) && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingMeta(true)}
                                aria-label="Edit metadata"
                                title="Edit metadata"
                                className="p-2 rounded-lg border border-[#142C2B]/15 dark:border-[#E3EAE3]/20 text-[#142C2B] dark:text-[#E3EAE3] hover:bg-[#E3EAE3]/50 dark:hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMatId(activeMat.id)}
                                aria-label="Delete document"
                                title="Delete document"
                                className="p-2 rounded-lg border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* AI Study Generators */}
                  <div className="mt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <div className="text-xs font-semibold text-[#263A35]/75 dark:text-[#E3EAE3]/75">
                        Gemini AI Study Generators
                      </div>
                      <select
                        value={genLanguage}
                        onChange={(e) => setGenLanguage(e.target.value as AnswerLanguage)}
                        aria-label="Generation language"
                        className="text-xs rounded-lg border border-[#142C2B]/15 dark:border-[#E3EAE3]/20 bg-[#FAF8F3] dark:bg-[#0E1F1E] text-[#142C2B] dark:text-[#F4F1E8] px-2.5 py-1.5"
                      >
                        <option value="English">English</option>
                        <option value="Simple English">Simple English</option>
                        <option value="Telugu">Telugu</option>
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {AI_ACTIONS.map((act) => (
                        <button
                          key={act.type}
                          type="button"
                          disabled={generatingType !== null}
                          onClick={() => handleGenerate(act.type)}
                          className={`${btnSecondaryCls} py-2 px-3 text-xs`}
                        >
                          {generatingType === act.type ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#287C68] dark:text-[#D9A85B]" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-[#287C68] dark:text-[#D9A85B]" />
                          )}
                          {generatingType === act.type ? 'Generating…' : act.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => navigate(`/quizzes?materialId=${activeMat.id}`)}
                        className={`${btnPrimaryCls} py-2 px-3 text-xs`}
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        Generate Quiz
                      </button>
                    </div>
                  </div>
                </Card>

                {/* Preview Workspace */}
                <Card>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
                    <div className="flex items-center gap-1 bg-[#E3EAE3]/60 dark:bg-[#0E1F1E] p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setPreviewTab('text')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                          previewTab === 'text'
                            ? 'bg-white dark:bg-[#142C2B] text-[#142C2B] dark:text-[#F4F1E8] shadow-xs'
                            : 'text-[#263A35]/70 dark:text-[#E3EAE3]/70'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Extracted Text
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewTab('original')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                          previewTab === 'original'
                            ? 'bg-white dark:bg-[#142C2B] text-[#142C2B] dark:text-[#F4F1E8] shadow-xs'
                            : 'text-[#263A35]/70 dark:text-[#E3EAE3]/70'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Original File
                      </button>
                    </div>
                    {previewTab === 'text' && activeMat.extractedText && (
                      <div className="flex items-center gap-3 text-xs text-[#263A35]/60 dark:text-[#E3EAE3]/60">
                        <span>{wordCount.toLocaleString()} words</span>
                        <button
                          type="button"
                          onClick={() => handleCopy('extracted', activeMat.extractedText || '')}
                          className="inline-flex items-center gap-1 text-[#287C68] dark:text-[#D9A85B] font-medium hover:underline cursor-pointer"
                        >
                          {copiedKey === 'extracted' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'extracted' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>

                  {previewTab === 'text' ? (
                    activeMat.extractedText ? (
                      <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-xs font-mono leading-relaxed text-[#263A35]/85 dark:text-[#E3EAE3]/80 bg-[#FAF8F3] dark:bg-[#0E1F1E] p-4 rounded-lg border border-[#142C2B]/8 dark:border-[#E3EAE3]/10">
                        {activeMat.extractedText.slice(0, 12000)}
                        {activeMat.extractedText.length > 12000
                          ? '\n\n… Preview truncated. Use "Download Text (.txt)" for the complete extracted text.'
                          : ''}
                      </pre>
                    ) : (
                      <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 py-6 text-center">
                        No readable text was extracted from this document.
                      </p>
                    )
                  ) : !hasSupabaseOriginal ? (
                    <div className="rounded-lg bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 p-6 text-center">
                      <CloudOff className="w-6 h-6 text-[#9A6B1C] dark:text-[#D9A85B] mx-auto mb-2" />
                      <p className="text-sm font-semibold text-[#142C2B] dark:text-[#F4F1E8]">
                        Original file not stored yet
                      </p>
                      <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-1 max-w-md mx-auto">
                        This material was saved with extracted text and metadata only. Configure Supabase Storage on the server and re-upload the document to enable permanent binary storage and original-file previews.
                      </p>
                    </div>
                  ) : !storageStatus?.configured ? (
                    <div className="rounded-lg bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 p-6 text-center">
                      <AlertCircle className="w-6 h-6 text-[#9A6B1C] dark:text-[#D9A85B] mx-auto mb-2" />
                      <p className="text-sm font-semibold text-[#142C2B] dark:text-[#F4F1E8]">
                        Supabase Storage is currently unconfigured
                      </p>
                      <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-1 max-w-md mx-auto">
                        Configure Supabase Storage credentials on the server to preview or download the stored original file.
                      </p>
                    </div>
                  ) : previewLoading ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Requesting short-lived preview link…
                    </div>
                  ) : previewError ? (
                    <div className="rounded-lg bg-red-50/70 dark:bg-red-950/25 border border-red-200 dark:border-red-900/50 p-5 text-center">
                      <p className="text-xs text-red-700 dark:text-red-300">{previewError}</p>
                      <button
                        type="button"
                        onClick={() => loadOriginalPreview(activeMat)}
                        className={`${btnSecondaryCls} mt-3 text-xs py-1.5 px-3`}
                      >
                        Retry Preview
                      </button>
                    </div>
                  ) : previewUrl && activeMat.fileType === 'image' ? (
                    <div className="rounded-lg overflow-hidden bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 p-2">
                      <img
                        src={previewUrl}
                        alt={activeMat.title}
                        className="max-h-[460px] mx-auto rounded-md object-contain"
                      />
                    </div>
                  ) : previewUrl && activeMat.fileType === 'pdf' ? (
                    <iframe
                      title={activeMat.title}
                      src={previewUrl}
                      className="w-full h-[460px] rounded-lg border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 bg-white"
                    />
                  ) : previewUrl ? (
                    <div className="rounded-lg bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 p-6 text-center">
                      <FileIcon className="w-6 h-6 text-[#287C68] dark:text-[#D9A85B] mx-auto mb-2" />
                      <p className="text-sm font-medium text-[#142C2B] dark:text-[#F4F1E8]">
                        Inline preview is not available for {activeMat.fileType.toUpperCase()} files
                      </p>
                      <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-1">
                        Use Download Original to open the file locally, or review the Extracted Text tab.
                      </p>
                    </div>
                  ) : null}
                </Card>

                {/* Interactive Flashcards Viewer */}
                {parsedFlashcards.length > 0 && (
                  <Card>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                        Flashcards ({cardIndex + 1} / {parsedFlashcards.length})
                      </h3>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-[#263A35]/60 dark:text-[#E3EAE3]/60">
                          {parsedFlashcards[cardIndex]?.topic}
                        </span>
                        {activeFlashcardNote && (activeFlashcardNote.ownerId === user?.uid || isAdmin) && (
                          confirmDeleteNoteId === activeFlashcardNote.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteNote(activeFlashcardNote)}
                                className="text-[11px] font-semibold text-red-700 dark:text-red-300 hover:underline cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteNoteId(null)}
                                className="text-[11px] text-[#263A35]/60 dark:text-[#E3EAE3]/60 hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNoteId(activeFlashcardNote.id)}
                              aria-label="Delete flashcards"
                              className="p-1 text-[#263A35]/50 dark:text-[#E3EAE3]/50 hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFlipped((f) => !f)}
                      className="w-full min-h-[160px] p-6 rounded-xl bg-[#142C2B] text-[#F4F1E8] flex flex-col items-center justify-center text-center cursor-pointer transition-transform hover:scale-[1.005]"
                    >
                      <span className="text-[11px] text-[#D9A85B] mb-2">
                        {flipped ? 'Answer' : 'Question — Click to flip'}
                      </span>
                      <p className="text-base font-medium max-w-xl">
                        {flipped ? parsedFlashcards[cardIndex]?.back : parsedFlashcards[cardIndex]?.front}
                      </p>
                    </button>
                    <div className="mt-3 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setFlipped(false);
                          setCardIndex((i) => (i - 1 + parsedFlashcards.length) % parsedFlashcards.length);
                        }}
                        className={btnSecondaryCls}
                      >
                        <ChevronLeft className="w-4 h-4" />
                        Prev
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlipped((f) => !f)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#287C68] dark:text-[#D9A85B] cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        Flip Card
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFlipped(false);
                          setCardIndex((i) => (i + 1) % parsedFlashcards.length);
                        }}
                        className={btnSecondaryCls}
                      >
                        Next
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </Card>
                )}

                {/* Generated Markdown Notes */}
                {notes
                  .filter((n) => n.noteType !== 'flashcards')
                  .map((note) => (
                    <Card key={note.id}>
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
                        <h3 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8] break-words">
                          {note.title}
                        </h3>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopy(note.id, note.content)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
                          >
                            {copiedKey === note.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedKey === note.id ? 'Copied' : 'Copy'}
                          </button>
                          {(note.ownerId === user?.uid || isAdmin) &&
                            (confirmDeleteNoteId === note.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteNote(note)}
                                  className="text-xs font-semibold text-red-700 dark:text-red-300 hover:underline cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteNoteId(null)}
                                  className="text-xs text-[#263A35]/60 dark:text-[#E3EAE3]/60 hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteNoteId(note.id)}
                                aria-label="Delete generated note"
                                className="p-1 text-[#263A35]/50 dark:text-[#E3EAE3]/50 hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </div>
                      <MarkdownView content={note.content} />
                    </Card>
                  ))}
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
