import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Plus,
  Send,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  BookOpenCheck,
  MessageSquare,
  Search,
  PanelLeftOpen,
  PanelLeftClose,
  AlertCircle,
  Sparkles,
  FileText,
  Calculator,
  Code2,
  Database,
  MailWarning,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { apiPost } from '../lib/api';
import { MarkdownView } from '../components/MarkdownView';
import { NexoraLogo } from '../components/NexoraLogo';
import { btnPrimaryCls, btnSecondaryCls, inputCls, LoadingBlock } from '../components/ui';
import mentorOrbitHeroImg from '../assets/images/mentor_orbit_hero_1797944145814.jpg';
import type {
  AnswerFormat,
  AnswerLanguage,
  ChatMessageItem,
  ChatSessionItem,
  StudyMaterialItem,
  SubjectItem,
} from '../lib/types';

const FORMAT_OPTIONS: { value: AnswerFormat; label: string; short: string }[] = [
  { value: '2-mark', label: '2-Mark Exam', short: '2-Mark' },
  { value: '5-mark', label: '5-Mark Exam', short: '5-Mark' },
  { value: '10-mark', label: '10-Mark Exam', short: '10-Mark' },
  { value: 'conceptual', label: 'Conceptual', short: 'Concept' },
  { value: 'beginner', label: 'Beginner', short: 'Simple' },
];

const LANGUAGE_OPTIONS: { value: AnswerLanguage; label: string }[] = [
  { value: 'English', label: 'English' },
  { value: 'Telugu', label: 'తెలుగు' },
  { value: 'Simple English', label: 'Simple EN' },
];

const CORE_SUBJECTS = [
  'Computer Science',
  'Data Science & AI/ML',
  'Engineering Mathematics',
  'Programming (C / C++ / Java / Python)',
  'Data Structures & Algorithms',
  'DBMS',
  'Operating Systems',
  'Computer Networks',
  'Digital Logic & Architecture',
  'Core Engineering',
];

const STARTER_PROMPTS: {
  title: string;
  prompt: string;
  subject: string;
  format: AnswerFormat;
  language: AnswerLanguage;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    title: 'Eigenvalues & Eigenvectors',
    prompt:
      'Explain Eigenvalues and Eigenvectors with step-by-step derivation and solve a 2×2 matrix example using LaTeX.',
    subject: 'Engineering Mathematics',
    format: '10-mark',
    language: 'English',
    icon: Calculator,
  },
  {
    title: 'DBMS Normalization (1NF–BCNF)',
    prompt:
      'Explain 1NF, 2NF, 3NF, and BCNF in DBMS with a clear table example and key examination points.',
    subject: 'DBMS',
    format: '5-mark',
    language: 'English',
    icon: Database,
  },
  {
    title: 'Binary Search in Python',
    prompt:
      'Explain Binary Search with Python code, dry-run trace, edge cases, and time/space complexity.',
    subject: 'Programming (C / C++ / Java / Python)',
    format: 'conceptual',
    language: 'English',
    icon: Code2,
  },
  {
    title: 'Bias-Variance Tradeoff (తెలుగు)',
    prompt:
      'Machine Learning లో Bias-Variance Tradeoff ను ఉదాహరణతో మరియు formula తో సులభంగా వివరించండి.',
    subject: 'Data Science & AI/ML',
    format: '5-mark',
    language: 'Telugu',
    icon: Sparkles,
  },
];

function timestampMs(ts: ChatSessionItem['updatedAt'] | ChatSessionItem['createdAt']): number {
  if (!ts) return 0;
  if (typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function MentorPage() {
  const { user, profile, emailVerified, theme } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    const paramSession = searchParams.get('session');
    if (paramSession) return paramSession;
    try {
      return sessionStorage.getItem('nexora_active_chat') || null;
    } catch {
      return null;
    }
  });
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [materials, setMaterials] = useState<StudyMaterialItem[]>([]);
  const [userSubjects, setUserSubjects] = useState<string[]>([]);

  const [answerFormat, setAnswerFormat] = useState<AnswerFormat>('5-mark');
  const [language, setLanguage] = useState<AnswerLanguage>(profile?.preferredLanguage || 'English');
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>('');
  const [subjectName, setSubjectName] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [historyQuery, setHistoryQuery] = useState('');
  const [showMobileHistory, setShowMobileHistory] = useState(false);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    retryPrompt: string;
    isRegenerate: boolean;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Sync URL query param & sessionStorage so refreshing re-opens the active chat
  const selectSession = (id: string | null) => {
    setActiveSessionId(id);
    setErrorBanner(null);
    setShowMobileHistory(false);
    try {
      if (id) {
        sessionStorage.setItem('nexora_active_chat', id);
      } else {
        sessionStorage.removeItem('nexora_active_chat');
      }
    } catch {
      // ignore storage errors
    }
    const next = new URLSearchParams(searchParams);
    if (id) {
      next.set('session', id);
    } else {
      next.delete('session');
    }
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    const topicParam = searchParams.get('topic');
    if (topicParam) {
      setQuestion(`Explain ${topicParam} clearly with step-by-step examples and exam points.`);
    }
  }, [searchParams]);

  // Auto-grow composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [question]);

  // Load chat history, study materials, and student subjects
  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    let cancelled = false;

    async function load() {
      setLoadingList(true);
      try {
        const [sessSnap, matOwn, matOff, subOwn] = await Promise.all([
          getDocs(
            query(
              collection(db, 'chatSessions'),
              where('ownerId', '==', uid),
              orderBy('updatedAt', 'desc'),
              limit(40)
            )
          ).catch(() =>
            getDocs(query(collection(db, 'chatSessions'), where('ownerId', '==', uid), limit(40)))
          ),
          getDocs(query(collection(db, 'studyMaterials'), where('ownerId', '==', uid), limit(30))).catch(
            () => null
          ),
          getDocs(
            query(collection(db, 'studyMaterials'), where('visibility', '==', 'official'), limit(30))
          ).catch(() => null),
          getDocs(query(collection(db, 'subjects'), where('ownerId', '==', uid), limit(25))).catch(
            () => null
          ),
        ]);

        if (cancelled) return;

        const list = sessSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatSessionItem, 'id'>) }))
          .sort(
            (a, b) =>
              (timestampMs(b.updatedAt) || timestampMs(b.createdAt)) -
              (timestampMs(a.updatedAt) || timestampMs(a.createdAt))
          );

        setSessions(list);

        if (activeSessionId && !list.some((s) => s.id === activeSessionId)) {
          selectSession(list.length > 0 ? list[0].id : null);
        } else if (!activeSessionId && list.length > 0 && !searchParams.get('topic')) {
          selectSession(list[0].id);
        }

        const matMap = new Map<string, StudyMaterialItem>();
        matOwn?.docs.forEach((d) =>
          matMap.set(d.id, { id: d.id, ...(d.data() as Omit<StudyMaterialItem, 'id'>) })
        );
        matOff?.docs.forEach((d) =>
          matMap.set(d.id, { id: d.id, ...(d.data() as Omit<StudyMaterialItem, 'id'>) })
        );
        setMaterials(Array.from(matMap.values()));

        if (subOwn) {
          const names = subOwn.docs
            .map((d) => (d.data() as SubjectItem).name)
            .filter(Boolean);
          setUserSubjects(names);
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : 'Unable to load conversation history right now.';
          showToast(msg, 'error');
        }
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Load messages for active conversation
  useEffect(() => {
    if (!activeSessionId || !user) {
      setMessages([]);
      return;
    }
    const uid = user.uid;
    const sess = sessions.find((s) => s.id === activeSessionId);
    if (sess) {
      setAnswerFormat(sess.answerFormat);
      setLanguage(sess.language);
      setSubjectName(sess.subjectName === 'General' ? '' : sess.subjectName || '');
      setSelectedMaterialId(sess.materialId || '');
    }

    let cancelled = false;
    async function loadMsgs() {
      setLoadingMsgs(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'chatMessages'),
            where('ownerId', '==', uid),
            where('sessionId', '==', activeSessionId),
            limit(100)
          )
        );
        if (cancelled) return;
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessageItem, 'id'>) }))
          .sort((a, b) => timestampMs(a.createdAt) - timestampMs(b.createdAt));
        setMessages(rows);
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : 'Could not load messages for this conversation.';
          setErrorBanner({ message: msg, retryPrompt: '', isRegenerate: false });
        }
      } finally {
        if (!cancelled) setLoadingMsgs(false);
      }
    }
    loadMsgs();
    return () => {
      cancelled = true;
    };
  }, [activeSessionId, user]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const subjectChoices = useMemo(() => {
    const set = new Set<string>([...userSubjects, ...CORE_SUBJECTS]);
    return Array.from(set);
  }, [userSubjects]);

  const filteredSessions = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.subjectName || '').toLowerCase().includes(q)
    );
  }, [sessions, historyQuery]);

  const startNewConversation = () => {
    selectSession(null);
    setMessages([]);
    setQuestion('');
    setErrorBanner(null);
    textareaRef.current?.focus();
  };

  const deleteConversation = async (id: string) => {
    if (!user) return;
    try {
      // Remove child messages belonging to this session first
      const msgSnap = await getDocs(
        query(
          collection(db, 'chatMessages'),
          where('ownerId', '==', user.uid),
          where('sessionId', '==', id),
          limit(200)
        )
      );
      await Promise.all(msgSnap.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(doc(db, 'chatSessions', id));

      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) {
        selectSession(null);
        setMessages([]);
      }
      showToast('Conversation deleted.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete this conversation.',
        'error'
      );
    }
  };

  const sendPrompt = async (
    promptText: string,
    opts?: {
      isRegenerate?: boolean;
      overrideFormat?: AnswerFormat;
      overrideLanguage?: AnswerLanguage;
      overrideSubject?: string;
    }
  ) => {
    const trimmed = promptText.trim();
    if (!user || !trimmed || sending) return;

    const isRegenerate = Boolean(opts?.isRegenerate);
    const useFormat = opts?.overrideFormat ?? answerFormat;
    const useLanguage = opts?.overrideLanguage ?? language;
    const useSubject = (opts?.overrideSubject ?? subjectName).trim();

    setErrorBanner(null);
    setSending(true);

    // Build clean history BEFORE the current turn so regenerate never duplicates the user prompt
    let historySource = messages;
    let assistantToReplace: ChatMessageItem | null = null;
    if (isRegenerate) {
      const lastUserIdx = [...messages]
        .map((m, i) => ({ role: m.role, i }))
        .filter((x) => x.role === 'user')
        .pop()?.i;
      if (lastUserIdx !== undefined) {
        historySource = messages.slice(0, lastUserIdx);
        const maybeAssistant = messages[lastUserIdx + 1];
        if (maybeAssistant && maybeAssistant.role === 'assistant') {
          assistantToReplace = maybeAssistant;
        }
      }
    }

    const historySnapshot = historySource
      .slice(-12)
      .filter((m) => m.content.trim().length > 0)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    try {
      let sessionId = activeSessionId;
      const canPersist = emailVerified;

      if (canPersist) {
        if (!sessionId) {
          const created = await addDoc(collection(db, 'chatSessions'), {
            ownerId: user.uid,
            title: trimmed.slice(0, 60),
            subjectName: useSubject || 'General',
            answerFormat: useFormat,
            language: useLanguage,
            materialId: selectedMaterialId || '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          sessionId = created.id;
          const newSess: ChatSessionItem = {
            id: sessionId,
            ownerId: user.uid,
            title: trimmed.slice(0, 60),
            subjectName: useSubject || 'General',
            answerFormat: useFormat,
            language: useLanguage,
            materialId: selectedMaterialId || '',
          };
          setSessions((prev) => [newSess, ...prev]);
          selectSession(sessionId);
        } else {
          await updateDoc(doc(db, 'chatSessions', sessionId), {
            subjectName: useSubject || 'General',
            answerFormat: useFormat,
            language: useLanguage,
            materialId: selectedMaterialId || '',
            updatedAt: serverTimestamp(),
          });
          // Move updated conversation to top of list
          setSessions((prev) => {
            const match = prev.find((s) => s.id === sessionId);
            if (!match) return prev;
            const rest = prev.filter((s) => s.id !== sessionId);
            return [
              {
                ...match,
                subjectName: useSubject || 'General',
                answerFormat: useFormat,
                language: useLanguage,
                materialId: selectedMaterialId || '',
              },
              ...rest,
            ];
          });
        }
      }

      if (!isRegenerate) {
        const tempId = `local_${Date.now()}`;
        if (canPersist && sessionId) {
          const userMsgDoc = await addDoc(collection(db, 'chatMessages'), {
            sessionId,
            ownerId: user.uid,
            role: 'user',
            content: trimmed,
            createdAt: serverTimestamp(),
          });
          setMessages((prev) => [
            ...prev,
            {
              id: userMsgDoc.id,
              sessionId: sessionId!,
              ownerId: user.uid,
              role: 'user',
              content: trimmed,
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: tempId,
              sessionId: sessionId || 'local',
              ownerId: user.uid,
              role: 'user',
              content: trimmed,
            },
          ]);
        }
        setQuestion('');
      }

      const attachedDoc = materials.find((m) => m.id === selectedMaterialId);
      const aiRes = await apiPost<{
        content: string;
        groundingLabel: 'document' | 'mixed' | 'general';
        citations: string;
      }>('/api/ai/mentor', {
        question: trimmed,
        history: historySnapshot,
        answerFormat: useFormat,
        language: useLanguage,
        subjectName: useSubject || undefined,
        documentContext: attachedDoc?.extractedText
          ? { title: attachedDoc.title, content: attachedDoc.extractedText }
          : null,
      });

      if (canPersist && sessionId) {
        // On regenerate, replace previous assistant doc so chat stays clean after refresh
        if (isRegenerate && assistantToReplace && !assistantToReplace.id.startsWith('local_')) {
          try {
            await deleteDoc(doc(db, 'chatMessages', assistantToReplace.id));
          } catch {
            // Non-fatal
          }
        }
        const assistantDoc = await addDoc(collection(db, 'chatMessages'), {
          sessionId,
          ownerId: user.uid,
          role: 'assistant',
          content: aiRes.content,
          groundingLabel: aiRes.groundingLabel,
          citations: aiRes.citations || '',
          createdAt: serverTimestamp(),
        });

        const nextMsg: ChatMessageItem = {
          id: assistantDoc.id,
          sessionId,
          ownerId: user.uid,
          role: 'assistant',
          content: aiRes.content,
          groundingLabel: aiRes.groundingLabel,
          citations: aiRes.citations,
        };
        setMessages((prev) =>
          isRegenerate && assistantToReplace
            ? prev.map((m) => (m.id === assistantToReplace!.id ? nextMsg : m))
            : [...prev, nextMsg]
        );
      } else {
        const nextMsg: ChatMessageItem = {
          id: `local_ai_${Date.now()}`,
          sessionId: sessionId || 'local',
          ownerId: user.uid,
          role: 'assistant',
          content: aiRes.content,
          groundingLabel: aiRes.groundingLabel,
          citations: aiRes.citations,
        };
        setMessages((prev) =>
          isRegenerate && assistantToReplace
            ? prev.map((m) => (m.id === assistantToReplace!.id ? nextMsg : m))
            : [...prev, nextMsg]
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to reach NEXORA Mentor. Please try again.';
      setErrorBanner({
        message: msg,
        retryPrompt: trimmed,
        isRegenerate,
      });
      showToast(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendPrompt(question);
  };

  const handleStarterClick = (starter: (typeof STARTER_PROMPTS)[number]) => {
    setSubjectName(starter.subject);
    setAnswerFormat(starter.format);
    setLanguage(starter.language);
    sendPrompt(starter.prompt, {
      overrideFormat: starter.format,
      overrideLanguage: starter.language,
      overrideSubject: starter.subject,
    });
  };

  const copyResponse = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('Copied response to clipboard.', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('Could not copy to clipboard.', 'error');
    }
  };

  const lastUserQuestion = [...messages].reverse().find((m) => m.role === 'user')?.content;
  const attachedDoc = materials.find((m) => m.id === selectedMaterialId);

  const renderHistorySidebar = () => (
    <div className="flex flex-col h-full bg-white dark:bg-[#142C2B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/12 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,44,43,0.04),0_8px_24px_-12px_rgba(20,44,43,0.08)]">
      <div className="p-3.5 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <span className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8]">
            Chat History
          </span>
          <button
            type="button"
            onClick={() => setShowMobileHistory(false)}
            aria-label="Close history"
            className="p-1.5 rounded-lg hover:bg-[#E3EAE3] dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <button type="button" onClick={startNewConversation} className={`${btnPrimaryCls} w-full`}>
          <Plus className="w-4 h-4" />
          New Conversation
        </button>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#263A35]/45 dark:text-[#E3EAE3]/45 absolute left-3 top-2.5" />
          <input
            type="text"
            value={historyQuery}
            onChange={(e) => setHistoryQuery(e.target.value)}
            placeholder="Search chats..."
            aria-label="Search conversation history"
            className="w-full rounded-lg border border-[#142C2B]/12 dark:border-[#E3EAE3]/14 bg-[#FAF8F3] dark:bg-[#0D1C1B] pl-8 pr-3 py-1.5 text-xs text-[#142C2B] dark:text-[#F4F1E8] placeholder:text-[#263A35]/45 dark:placeholder:text-[#E3EAE3]/40 focus:outline-none focus:ring-2 focus:ring-[#287C68]/35"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loadingList ? (
          <LoadingBlock label="Loading chats..." />
        ) : filteredSessions.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <MessageSquare className="w-6 h-6 mx-auto text-[#287C68]/50 dark:text-[#D9A85B]/50 mb-2" />
            <p className="text-xs text-[#263A35]/60 dark:text-[#E3EAE3]/60">
              {historyQuery
                ? 'No matching conversations found.'
                : 'Your saved mentor conversations will appear here.'}
            </p>
          </div>
        ) : (
          filteredSessions.map((s) => {
            const isActive = activeSessionId === s.id;
            return (
              <div
                key={s.id}
                onClick={() => selectSession(s.id)}
                className={`group flex items-start justify-between gap-2 px-3 py-2.5 rounded-xl text-xs cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68] dark:text-white'
                    : 'hover:bg-[#E3EAE3]/60 dark:hover:bg-white/[0.06] text-[#263A35]/85 dark:text-[#E3EAE3]/80'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{s.title}</div>
                  <div
                    className={`mt-0.5 text-[11px] truncate ${
                      isActive ? 'text-[#E3EAE3]/75' : 'text-[#263A35]/55 dark:text-[#E3EAE3]/50'
                    }`}
                  >
                    {s.subjectName || 'General'} · {s.answerFormat}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteConversation(s.id);
                  }}
                  aria-label="Delete conversation"
                  className={`p-1 rounded-md opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0 ${
                    isActive
                      ? 'hover:bg-white/15 text-[#F4F1E8]'
                      : 'hover:text-red-600 dark:hover:text-red-400'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="grid lg:grid-cols-12 gap-5 h-[calc(100vh-7.5rem)] min-h-[600px]">
      {/* Desktop History Sidebar */}
      <aside className="hidden lg:block lg:col-span-3 h-full overflow-hidden">
        {renderHistorySidebar()}
      </aside>

      {/* Mobile History Drawer */}
      {showMobileHistory && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0D1C1B]/65 backdrop-blur-[2px]"
            onClick={() => setShowMobileHistory(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[300px] max-w-[85vw] h-full p-3 bg-[#F4F1E8] dark:bg-[#0D1C1B]">
            {renderHistorySidebar()}
          </div>
        </div>
      )}

      {/* Main Chat Workspace */}
      <section className="lg:col-span-9 flex flex-col h-full bg-white dark:bg-[#142C2B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/12 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,44,43,0.04),0_8px_24px_-12px_rgba(20,44,43,0.08)]">
        {/* Top Controls Toolbar */}
        <div className="p-3.5 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10 bg-[#FAF8F3] dark:bg-[#0E1F1E]/75 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowMobileHistory((v) => !v)}
                aria-label="Toggle chat history"
                className="lg:hidden p-2 rounded-lg bg-white dark:bg-[#142C2B] border border-[#142C2B]/12 dark:border-[#E3EAE3]/14 text-[#142C2B] dark:text-[#F4F1E8] cursor-pointer"
              >
                {showMobileHistory ? (
                  <PanelLeftClose className="w-4 h-4" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4" />
                )}
              </button>
              <NexoraLogo variant={theme === 'dark' ? 'dark' : 'light'} size="sm" showWordmark={false} />
              <span className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8] truncate">
                NEXORA AI Mentor
              </span>
            </div>

            {/* Answer Format Segmented Bar */}
            <div
              role="group"
              aria-label="Answer format"
              className="flex items-center gap-1 p-1 rounded-xl bg-[#E3EAE3]/80 dark:bg-[#142C2B] border border-[#142C2B]/8 dark:border-[#E3EAE3]/10 overflow-x-auto max-w-full"
            >
              {FORMAT_OPTIONS.map((opt) => {
                const active = answerFormat === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setAnswerFormat(opt.value)}
                    title={opt.label}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68] dark:text-white shadow-sm'
                        : 'text-[#263A35]/80 dark:text-[#E3EAE3]/75 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    {opt.short}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-12 gap-2.5 items-center">
            {/* Language Toggle */}
            <div
              role="group"
              aria-label="Response language"
              className="sm:col-span-4 grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E3EAE3]/80 dark:bg-[#142C2B] border border-[#142C2B]/8 dark:border-[#E3EAE3]/10"
            >
              {LANGUAGE_OPTIONS.map((lang) => {
                const active = language === lang.value;
                return (
                  <button
                    key={lang.value}
                    type="button"
                    onClick={() => setLanguage(lang.value)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
                      active
                        ? 'bg-[#287C68] text-white'
                        : 'text-[#263A35]/80 dark:text-[#E3EAE3]/75 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>

            {/* Subject Selector */}
            <div className="sm:col-span-4">
              <select
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                aria-label="Subject focus"
                className={`${inputCls} py-2 text-xs`}
              >
                <option value="">All B.Tech Subjects</option>
                {subjectChoices.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>

            {/* Optional Document Grounding */}
            <div className="sm:col-span-4">
              <select
                value={selectedMaterialId}
                onChange={(e) => setSelectedMaterialId(e.target.value)}
                aria-label="Attach study document"
                className={`${inputCls} py-2 text-xs`}
              >
                <option value="">General Academic Knowledge</option>
                {materials
                  .filter((m) => (m.extractedText || '').length > 20)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      Doc: {m.title}
                    </option>
                  ))}
              </select>
            </div>
          </div>
        </div>

        {/* Unverified email notice (chat works live, history saving requires verification) */}
        {user && !emailVerified && (
          <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-[#D9A85B]/15 border border-[#D9A85B]/35 flex items-center gap-2 text-xs text-[#142C2B] dark:text-[#F4F1E8]">
            <MailWarning className="w-4 h-4 text-[#A97524] dark:text-[#D9A85B] shrink-0" />
            <span>
              You can ask AI Mentor questions right now, and verifying your email will automatically
              save chat history to your account.
            </span>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {loadingMsgs ? (
            <LoadingBlock label="Loading conversation..." />
          ) : messages.length === 0 ? (
            <div className="max-w-3xl mx-auto space-y-5 nexora-page-enter">
              <div className="relative rounded-2xl overflow-hidden bg-[#142C2B] text-[#F4F1E8] p-6 sm:p-8">
                <img
                  src={mentorOrbitHeroImg}
                  alt="NEXORA Mentor orbital banner"
                  className="absolute inset-0 w-full h-full object-cover opacity-55"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#142C2B]/90 via-[#142C2B]/70 to-[#142C2B]/40" />
                <div className="relative z-10 max-w-xl">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
                    Ask anything. Master every concept.
                  </h1>
                  <p className="mt-2 text-sm text-[#E3EAE3]/88 leading-relaxed">
                    Get step-by-step explanations, mathematical derivations, runnable code examples,
                    and exam-ready 2, 5, or 10-mark answers in English or Telugu.
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((starter) => {
                  const Icon = starter.icon;
                  return (
                    <button
                      key={starter.title}
                      type="button"
                      disabled={sending}
                      onClick={() => handleStarterClick(starter)}
                      className="text-left p-4 rounded-xl bg-[#FAF8F3] dark:bg-[#0D1C1B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/12 hover:border-[#287C68]/50 dark:hover:border-[#D9A85B]/45 hover:bg-[#E3EAE3]/45 dark:hover:bg-[#1D3B39]/60 transition-all cursor-pointer disabled:opacity-60"
                    >
                      <div className="flex items-center gap-2 mb-1.5">
                        <Icon className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B] shrink-0" />
                        <span className="font-display text-sm font-semibold text-[#142C2B] dark:text-[#F4F1E8] truncate">
                          {starter.title}
                        </span>
                      </div>
                      <p className="text-xs text-[#263A35]/72 dark:text-[#E3EAE3]/70 line-clamp-2 leading-relaxed">
                        {starter.prompt}
                      </p>
                      <div className="mt-2.5 text-[11px] font-medium text-[#287C68] dark:text-[#D9A85B]">
                        {starter.format} · {starter.language}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            messages.map((m, idx) => {
              const isAssistant = m.role === 'assistant';
              const isLatestAssistant =
                isAssistant &&
                idx === messages.map((item) => item.role).lastIndexOf('assistant');
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isAssistant ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`rounded-2xl px-4 sm:px-5 py-3.5 ${
                      isAssistant
                        ? 'w-full max-w-[96%] bg-[#FAF8F3] dark:bg-[#0D1C1B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/12 text-[#263A35] dark:text-[#F0EDE4]'
                        : 'max-w-[85%] bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68] dark:text-white'
                    }`}
                  >
                    {isAssistant ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 mb-3 border-b border-[#142C2B]/8 dark:border-[#E3EAE3]/10 text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/60">
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <BookOpenCheck className="w-3.5 h-3.5 text-[#287C68] dark:text-[#D9A85B] shrink-0" />
                            <span className="truncate">
                              {m.groundingLabel === 'document'
                                ? `Grounded in: ${m.citations}`
                                : m.groundingLabel === 'mixed'
                                ? `Document + general knowledge · ${m.citations}`
                                : 'NEXORA Mentor · Academic knowledge'}
                            </span>
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => copyResponse(m.id, m.content)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[#E3EAE3] dark:hover:bg-white/10 hover:text-[#142C2B] dark:hover:text-white transition-colors cursor-pointer"
                            >
                              {copiedId === m.id ? (
                                <>
                                  <Check className="w-3 h-3 text-[#287C68] dark:text-[#D9A85B]" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy
                                </>
                              )}
                            </button>
                            {isLatestAssistant && lastUserQuestion && (
                              <button
                                type="button"
                                disabled={sending}
                                onClick={() =>
                                  sendPrompt(lastUserQuestion, { isRegenerate: true })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[#E3EAE3] dark:hover:bg-white/10 hover:text-[#142C2B] dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Regenerate
                              </button>
                            )}
                          </div>
                        </div>
                        <MarkdownView content={m.content} />
                      </>
                    ) : (
                      <p className="text-[14.5px] leading-relaxed whitespace-pre-wrap">
                        {m.content}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-start">
              <div className="inline-flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#E3EAE3]/70 dark:bg-[#0D1C1B] border border-[#287C68]/25 text-xs font-medium text-[#142C2B] dark:text-[#F4F1E8]">
                <RefreshCw className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B] animate-spin" />
                <span>
                  NEXORA Mentor is drafting a {answerFormat} response in {language}...
                </span>
              </div>
            </div>
          )}

          {errorBanner && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/50 flex flex-wrap items-center justify-between gap-3 text-sm text-red-800 dark:text-red-200"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorBanner.message}</span>
              </div>
              {errorBanner.retryPrompt && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() =>
                    sendPrompt(errorBanner.retryPrompt, {
                      isRegenerate: errorBanner.isRegenerate,
                    })
                  }
                  className={`${btnSecondaryCls} py-1.5 text-xs shrink-0`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Attached document hint bar */}
        {attachedDoc && (
          <div className="px-4 py-1.5 bg-[#E3EAE3]/55 dark:bg-[#0E1F1E] border-t border-[#142C2B]/8 dark:border-[#E3EAE3]/10 flex items-center justify-between text-[11px] text-[#142C2B] dark:text-[#E3EAE3]/85">
            <span className="inline-flex items-center gap-1.5 truncate">
              <FileText className="w-3.5 h-3.5 text-[#287C68] dark:text-[#D9A85B] shrink-0" />
              Grounding enabled: <strong className="truncate">{attachedDoc.title}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedMaterialId('')}
              className="text-[#263A35]/70 dark:text-[#E3EAE3]/65 hover:text-[#142C2B] dark:hover:text-white cursor-pointer ml-2 shrink-0"
            >
              Detach
            </button>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/10 bg-[#FAF8F3] dark:bg-[#0E1F1E]/75"
        >
          <div className="flex items-end gap-2.5">
            <textarea
              ref={textareaRef}
              rows={2}
              maxLength={6000}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendPrompt(question);
                }
              }}
              placeholder="Ask an academic question, paste code to debug, or ask a follow-up (Enter to send, Shift+Enter for new line)..."
              className={`${inputCls} resize-none leading-relaxed`}
            />
            <button
              type="submit"
              disabled={sending || !question.trim()}
              className={`${btnPrimaryCls} py-3 px-4 shrink-0`}
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          {question.length > 5000 && (
            <p className="mt-1 text-right text-[11px] text-[#263A35]/55 dark:text-[#E3EAE3]/50 tabular-nums">
              {question.length} / 6000
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
