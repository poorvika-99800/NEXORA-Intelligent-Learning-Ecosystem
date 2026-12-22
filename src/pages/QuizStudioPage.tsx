import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  Flag,
  History,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '../lib/firebase';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { apiPost } from '../lib/api';
import { awardXpAndStreak, pushNotification, recordActivityLog, tryUnlockBadge } from '../lib/gamification';
import { MarkdownView } from '../components/MarkdownView';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  Card,
  EmptyState,
  inputCls,
  LoadingBlock,
  PageHeader,
  StatTile,
} from '../components/ui';
import type {
  QuizAttemptItem,
  QuizDifficulty,
  QuizMode,
  QuizQuestion,
  StudyMaterialItem,
  SubjectItem,
  SyllabusUnitItem,
} from '../lib/types';

type ExplanationLanguage = 'English' | 'Telugu';
type PublicQuizQuestion = Omit<QuizQuestion, 'correctAnswer' | 'explanation'>;

interface EvaluatedQuestionResult extends QuizQuestion {
  userAnswer: string;
  isCorrect: boolean;
  feedback: string;
}

interface TopicBreakdownRow {
  topic: string;
  correct: number;
  total: number;
  accuracy: number;
}

interface EvalResultPayload {
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  percentage: number;
  explanationLanguage?: ExplanationLanguage;
  weakTopics: string[];
  topicBreakdown: TopicBreakdownRow[];
  results: EvaluatedQuestionResult[];
}

function formatTimer(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDuration(sec?: number): string {
  if (!sec || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatAttemptDate(att: QuizAttemptItem): string {
  const ms = att.createdAt?.toMillis?.();
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function buildTopicBreakdownFromResults(results: EvaluatedQuestionResult[]): TopicBreakdownRow[] {
  const map: Record<string, { correct: number; total: number }> = {};
  for (const r of results) {
    const t = r.topic || 'General';
    if (!map[t]) map[t] = { correct: 0, total: 0 };
    map[t].total += 1;
    if (r.isCorrect) map[t].correct += 1;
  }
  return Object.entries(map).map(([topic, s]) => ({
    topic,
    correct: s.correct,
    total: s.total,
    accuracy: Math.round((s.correct / s.total) * 100),
  }));
}

function questionTypeLabel(type: QuizQuestion['type']): string {
  if (type === 'true-false') return 'True / False';
  if (type === 'short-answer') return 'Short Answer';
  return 'MCQ';
}

export function QuizStudioPage() {
  const { user, profile, isAdmin, emailVerified, institutionLabel } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const autoSubmittedRef = useRef(false);

  const [phase, setPhase] = useState<'setup' | 'active' | 'result'>('setup');
  const [setupTab, setSetupTab] = useState<'new' | 'analytics'>('new');

  // Real Firestore data
  const [materials, setMaterials] = useState<StudyMaterialItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [syllabusUnits, setSyllabusUnits] = useState<SyllabusUnitItem[]>([]);
  const [history, setHistory] = useState<QuizAttemptItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState('');

  // Setup state (never invent subject names)
  const [subjectName, setSubjectName] = useState('');
  const [semester, setSemester] = useState<number>(1);
  const [unit, setUnit] = useState('');
  const [topic, setTopic] = useState('');
  const [quizType, setQuizType] = useState<QuizMode>('subject');
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('Medium');
  const [questionCount, setQuestionCount] = useState(6);
  const [durationMinutes, setDurationMinutes] = useState(10);
  const [explanationLanguage, setExplanationLanguage] = useState<ExplanationLanguage>('English');
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [generating, setGenerating] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Active quiz state (strictly NO correctAnswer or explanation in browser state)
  const [quizId, setQuizId] = useState('');
  const [quizTitle, setQuizTitle] = useState('');
  const [quizGroundingLabel, setQuizGroundingLabel] = useState('');
  const [answerKeyToken, setAnswerKeyToken] = useState('');
  const [questions, setQuestions] = useState<PublicQuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [startTimeMs, setStartTimeMs] = useState(0);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Result / History Review state
  const [evaluation, setEvaluation] = useState<EvalResultPayload | null>(null);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewSubject, setReviewSubject] = useState('');
  const [timeTaken, setTimeTaken] = useState(0);
  const [reviewFromHistory, setReviewFromHistory] = useState(false);

  // History filters
  const [historySearch, setHistorySearch] = useState('');
  const [historySubjectFilter, setHistorySubjectFilter] = useState('All');
  const [historyDiffFilter, setHistoryDiffFilter] = useState('All');

  // Sync defaults from profile once loaded
  useEffect(() => {
    if (profile?.semester) {
      setSemester(profile.semester);
    }
    if (profile?.preferredLanguage === 'Telugu') {
      setExplanationLanguage('Telugu');
    }
  }, [profile?.semester, profile?.preferredLanguage]);

  // Honor ?materialId=... link from Learning Library
  useEffect(() => {
    const matId = searchParams.get('materialId');
    if (matId) {
      setSelectedMaterialId(matId);
      setQuizType('document');
      setSetupTab('new');
    }
  }, [searchParams]);

  const loadData = useCallback(async () => {
    if (!user) return;
    const uid = user.uid;
    setDataLoading(true);
    setDataError('');
    try {
      const [matOwn, matOff, subjOwn, subjOff, unitOwn, unitOff, attSnap] = await Promise.all([
        getDocs(query(collection(db, 'studyMaterials'), where('ownerId', '==', uid), limit(60))),
        getDocs(query(collection(db, 'studyMaterials'), where('visibility', '==', 'official'), limit(40))),
        getDocs(query(collection(db, 'subjects'), where('ownerId', '==', uid), limit(60))).catch(() => null),
        getDocs(query(collection(db, 'subjects'), where('isOfficial', '==', true), limit(60))).catch(() => null),
        getDocs(query(collection(db, 'syllabusUnits'), where('ownerId', '==', uid), limit(120))).catch(() => null),
        getDocs(query(collection(db, 'syllabusUnits'), where('isOfficial', '==', true), limit(120))).catch(() => null),
        getDocs(query(collection(db, 'quizAttempts'), where('ownerId', '==', uid), limit(100))),
      ]);

      const matMap = new Map<string, StudyMaterialItem>();
      matOwn.docs.forEach((d) => matMap.set(d.id, { id: d.id, ...(d.data() as Omit<StudyMaterialItem, 'id'>) }));
      matOff.docs.forEach((d) => matMap.set(d.id, { id: d.id, ...(d.data() as Omit<StudyMaterialItem, 'id'>) }));
      const mats = Array.from(matMap.values()).sort(
        (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
      );
      setMaterials(mats);

      const subjMap = new Map<string, SubjectItem>();
      subjOwn?.docs.forEach((d) => subjMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
      subjOff?.docs.forEach((d) => subjMap.set(d.id, { id: d.id, ...(d.data() as Omit<SubjectItem, 'id'>) }));
      const subjList = Array.from(subjMap.values()).sort((a, b) => a.name.localeCompare(b.name));
      setSubjects(subjList);

      const unitMap = new Map<string, SyllabusUnitItem>();
      unitOwn?.docs.forEach((d) => unitMap.set(d.id, { id: d.id, ...(d.data() as Omit<SyllabusUnitItem, 'id'>) }));
      unitOff?.docs.forEach((d) => unitMap.set(d.id, { id: d.id, ...(d.data() as Omit<SyllabusUnitItem, 'id'>) }));
      setSyllabusUnits(
        Array.from(unitMap.values()).sort((a, b) => (a.unitNumber || 0) - (b.unitNumber || 0))
      );

      const paramMat = searchParams.get('materialId');
      if (paramMat) {
        const found = mats.find((m) => m.id === paramMat);
        if (found) {
          setSubjectName(found.subjectName);
          if (found.semester) setSemester(found.semester);
          if (found.unit) setUnit(found.unit);
        }
      }

      setHistory(
        attSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<QuizAttemptItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
      );
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load quiz studio data.');
    } finally {
      setDataLoading(false);
    }
  }, [user, searchParams]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Suggestions strictly from real Firestore records
  const subjectSuggestions = useMemo(() => {
    const names = new Set<string>();
    subjects.forEach((s) => {
      if (s.name) names.add(s.name);
    });
    materials.forEach((m) => {
      if (m.subjectName) names.add(m.subjectName);
    });
    return Array.from(names).sort();
  }, [subjects, materials]);

  const matchedSubject = useMemo(() => {
    const norm = subjectName.trim().toLowerCase();
    if (!norm) return null;
    return subjects.find((s) => s.name.trim().toLowerCase() === norm) || null;
  }, [subjects, subjectName]);

  const matchingSyllabusUnits = useMemo(() => {
    if (!matchedSubject) return [];
    return syllabusUnits.filter((u) => u.subjectId === matchedSubject.id);
  }, [matchedSubject, syllabusUnits]);

  const readableMaterials = useMemo(
    () => materials.filter((m) => (m.extractedText || '').trim().length >= 20),
    [materials]
  );

  // Selected unit's real syllabus topics (or all units of matched subject)
  const activeSyllabusContext = useMemo(() => {
    if (matchingSyllabusUnits.length === 0) return '';
    const normUnit = unit.trim().toLowerCase();
    const targetUnits = normUnit
      ? matchingSyllabusUnits.filter(
          (u) =>
            u.title.toLowerCase().includes(normUnit) ||
            `unit ${u.unitNumber}` === normUnit ||
            String(u.unitNumber) === normUnit
        )
      : matchingSyllabusUnits;
    const chosen = targetUnits.length > 0 ? targetUnits : matchingSyllabusUnits;
    return chosen
      .map(
        (u) =>
          `Unit ${u.unitNumber}: ${u.title}${u.topics ? `\nTopics: ${u.topics}` : ''}`
      )
      .join('\n\n');
  }, [matchingSyllabusUnits, unit]);

  const submitQuiz = useCallback(async () => {
    if (!user || submitting || phase !== 'active' || !answerKeyToken) return;
    setShowConfirmSubmit(false);
    setSubmitting(true);
    setSubmitError('');
    const elapsed = Math.max(1, Math.round((Date.now() - startTimeMs) / 1000));
    setTimeTaken(elapsed);

    try {
      const evalRes = await apiPost<EvalResultPayload>('/api/ai/quiz/evaluate', {
        answerKeyToken,
        answers,
      });
      setEvaluation(evalRes);
      setReviewTitle(quizTitle);
      setReviewSubject(subjectName.trim());
      setReviewFromHistory(false);

      const attemptId = `${user.uid}_${quizId}`;
      const canPersist = emailVerified || isAdmin;
      if (canPersist) {
        await setDoc(doc(db, 'quizAttempts', attemptId), {
          ownerId: user.uid,
          quizId,
          quizTitle: quizTitle.slice(0, 180),
          subjectName: subjectName.trim().slice(0, 140),
          difficulty,
          totalQuestions: evalRes.totalQuestions,
          correctCount: evalRes.correctCount,
          incorrectCount: evalRes.incorrectCount,
          unansweredCount: evalRes.unansweredCount,
          percentage: evalRes.percentage,
          timeTakenSeconds: elapsed,
          weakTopics: evalRes.weakTopics.join(', ').slice(0, 1000),
          resultsJson: JSON.stringify(evalRes.results).slice(0, 78000),
          status: 'submitted',
          createdAt: serverTimestamp(),
        });

        setHistory((prev) => [
          {
            id: attemptId,
            ownerId: user.uid,
            quizId,
            quizTitle,
            subjectName: subjectName.trim(),
            difficulty,
            totalQuestions: evalRes.totalQuestions,
            correctCount: evalRes.correctCount,
            incorrectCount: evalRes.incorrectCount,
            unansweredCount: evalRes.unansweredCount,
            percentage: evalRes.percentage,
            timeTakenSeconds: elapsed,
            weakTopics: evalRes.weakTopics.join(', '),
            resultsJson: JSON.stringify(evalRes.results).slice(0, 78000),
            status: 'submitted',
          },
          ...prev,
        ]);

        await awardXpAndStreak(user.uid, 40 + Math.round(evalRes.percentage * 0.4), {
          activityKey: `quiz_${attemptId}`,
          label: `Quiz: ${quizTitle} (${evalRes.percentage}%)`.slice(0, 120),
        }).catch(() => {});
        await tryUnlockBadge(user.uid, 'first-spark').catch(() => {});
        if (evalRes.percentage >= 80) {
          await tryUnlockBadge(user.uid, 'quiz-champion').catch(() => {});
        }
        if (evalRes.percentage >= 90) {
          await tryUnlockBadge(user.uid, 'high-achiever-90').catch(() => {});
        }
        if (history.length + 1 >= 5) {
          await tryUnlockBadge(user.uid, 'quiz-veteran-5').catch(() => {});
        }
        await pushNotification(
          user.uid,
          'quiz',
          `Quiz Completed: ${evalRes.percentage}%`,
          `You scored ${evalRes.correctCount}/${evalRes.totalQuestions} in ${quizTitle}.`
        ).catch(() => {});
        await recordActivityLog(user.uid, isAdmin ? 'admin' : 'student', 'Quiz Completed', `${quizTitle} (${evalRes.percentage}%)`).catch(() => {});
      }

      setAnswerKeyToken('');
      setPhase('result');
      showToast(
        canPersist
          ? `Quiz submitted & saved! Score: ${evalRes.percentage}%`
          : `Quiz evaluated (${evalRes.percentage}%). Verify your email to persist attempts.`,
        canPersist ? 'success' : 'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Evaluation failed. Please retry.';
      setSubmitError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }, [
    user,
    submitting,
    phase,
    answerKeyToken,
    startTimeMs,
    answers,
    quizTitle,
    subjectName,
    quizId,
    difficulty,
    emailVerified,
    isAdmin,
    showToast,
  ]);

  // Countdown timer with automatic submission on timeout
  useEffect(() => {
    if (phase !== 'active') {
      autoSubmittedRef.current = false;
      return;
    }
    if (secondsLeft <= 0) {
      if (!autoSubmittedRef.current && !submitting) {
        autoSubmittedRef.current = true;
        submitQuiz();
      }
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [phase, secondsLeft, submitting, submitQuiz]);

  const handleStartQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    if (!user) return;
    if (!subjectName.trim()) {
      setSetupError('Please enter or select a subject name.');
      return;
    }
    if (quizType === 'document' && !selectedMaterialId) {
      setSetupError('Please select an uploaded study material for Document-based mode.');
      return;
    }

    const selectedMat = materials.find((m) => m.id === selectedMaterialId);
    if (quizType === 'document' && (!selectedMat || (selectedMat.extractedText || '').trim().length < 20)) {
      setSetupError('The selected material does not have enough readable extracted text.');
      return;
    }

    const safeCount = Math.min(Math.max(Number(questionCount) || 6, 3), 20);
    const safeMinutes = Math.min(Math.max(Number(durationMinutes) || 10, 3), 60);

    setGenerating(true);
    try {
      const res = await apiPost<{
        questions: PublicQuizQuestion[];
        answerKeyToken: string;
        explanationLanguage: ExplanationLanguage;
      }>('/api/ai/quiz/generate', {
        subjectName: subjectName.trim(),
        semester: Number(semester) || undefined,
        unit: unit.trim() || undefined,
        topic: topic.trim() || undefined,
        quizType,
        difficulty,
        questionCount: safeCount,
        explanationLanguage,
        documentText: selectedMat?.extractedText ? selectedMat.extractedText : undefined,
        syllabusContext: activeSyllabusContext || undefined,
      });

      if (!res.questions || res.questions.length === 0 || !res.answerKeyToken) {
        throw new Error('Could not generate quiz questions. Please refine your subject or unit and retry.');
      }

      const grounding = selectedMat
        ? `Document: ${selectedMat.title}`
        : activeSyllabusContext
          ? 'Verified Syllabus'
          : 'Standard B.Tech Knowledge';

      const title = `${subjectName.trim()} — Sem ${semester} (${difficulty})`;
      let createdQuizId = `quiz_${Date.now()}`;

      // Save ONLY sanitized questions (without correctAnswer/explanation) in Firestore
      if (emailVerified || isAdmin) {
        const created = await addDoc(collection(db, 'quizzes'), {
          ownerId: user.uid,
          title: title.slice(0, 180),
          subjectName: subjectName.trim().slice(0, 140),
          unit: unit.trim().slice(0, 120),
          topic: topic.trim().slice(0, 160),
          quizType,
          difficulty,
          durationMinutes: safeMinutes,
          questionCount: res.questions.length,
          questionsJson: JSON.stringify(res.questions).slice(0, 78000),
          createdAt: serverTimestamp(),
        });
        createdQuizId = created.id;
      }

      setQuizId(createdQuizId);
      setQuizTitle(title);
      setQuizGroundingLabel(grounding);
      setAnswerKeyToken(res.answerKeyToken);
      setQuestions(res.questions);
      setAnswers({});
      setFlagged({});
      setCurrentIdx(0);
      setSecondsLeft(safeMinutes * 60);
      setStartTimeMs(Date.now());
      setShowConfirmSubmit(false);
      setSubmitError('');
      autoSubmittedRef.current = false;
      setPhase('active');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Quiz generation failed.';
      setSetupError(msg);
      showToast(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const openHistoryReview = (att: QuizAttemptItem) => {
    if (!att.resultsJson) {
      showToast('Detailed question breakdown is not available for this attempt.', 'info');
      return;
    }
    try {
      const parsed = JSON.parse(att.resultsJson) as EvaluatedQuestionResult[];
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error('Empty results');
      }
      const weak = (att.weakTopics || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      setEvaluation({
        totalQuestions: att.totalQuestions,
        correctCount: att.correctCount,
        incorrectCount: att.incorrectCount ?? Math.max(0, att.totalQuestions - att.correctCount),
        unansweredCount: att.unansweredCount ?? 0,
        percentage: att.percentage,
        weakTopics: weak,
        topicBreakdown: buildTopicBreakdownFromResults(parsed),
        results: parsed,
      });
      setReviewTitle(att.quizTitle);
      setReviewSubject(att.subjectName);
      setTimeTaken(att.timeTakenSeconds || 0);
      setReviewFromHistory(true);
      setPhase('result');
    } catch {
      showToast('Could not open this saved review.', 'error');
    }
  };

  // Analytics computed strictly from real Firestore quizAttempts
  const analytics = useMemo(() => {
    if (history.length === 0) {
      return {
        avgScore: 0,
        bestScore: 0,
        weakTopicCounts: [] as { topic: string; count: number }[],
        trendData: [] as { label: string; score: number; subject: string }[],
        subjectData: [] as { subject: string; avgScore: number; attempts: number }[],
      };
    }

    const totalPct = history.reduce((acc, h) => acc + (h.percentage || 0), 0);
    const best = Math.max(...history.map((h) => h.percentage || 0));

    const weakMap: Record<string, number> = {};
    const subjMap: Record<string, { sum: number; count: number }> = {};

    history.forEach((h) => {
      const subj = h.subjectName || 'General';
      if (!subjMap[subj]) subjMap[subj] = { sum: 0, count: 0 };
      subjMap[subj].sum += h.percentage || 0;
      subjMap[subj].count += 1;

      (h.weakTopics || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .forEach((t) => {
          weakMap[t] = (weakMap[t] || 0) + 1;
        });
    });

    const chronological = [...history].reverse().slice(-12);
    const trendData = chronological.map((h, i) => ({
      label: `#${i + 1}`,
      score: h.percentage || 0,
      subject: h.subjectName,
    }));

    const subjectData = Object.entries(subjMap)
      .map(([subject, s]) => ({
        subject: subject.length > 18 ? `${subject.slice(0, 16)}…` : subject,
        avgScore: Math.round(s.sum / s.count),
        attempts: s.count,
      }))
      .sort((a, b) => b.avgScore - a.avgScore);

    const weakTopicCounts = Object.entries(weakMap)
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    return {
      avgScore: Math.round(totalPct / history.length),
      bestScore: best,
      weakTopicCounts,
      trendData,
      subjectData,
    };
  }, [history]);

  const historySubjects = useMemo(
    () => ['All', ...Array.from(new Set(history.map((h) => h.subjectName).filter(Boolean))).sort()],
    [history]
  );

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return history.filter((h) => {
      if (historySubjectFilter !== 'All' && h.subjectName !== historySubjectFilter) return false;
      if (historyDiffFilter !== 'All' && (h.difficulty || 'Medium') !== historyDiffFilter) return false;
      if (!q) return true;
      return (
        h.quizTitle.toLowerCase().includes(q) ||
        h.subjectName.toLowerCase().includes(q) ||
        (h.weakTopics || '').toLowerCase().includes(q)
      );
    });
  }, [history, historySearch, historySubjectFilter, historyDiffFilter]);

  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean((answers[q.id] || '').trim())).length,
    [questions, answers]
  );
  const flaggedCount = useMemo(
    () => questions.filter((q) => Boolean(flagged[q.id])).length,
    [questions, flagged]
  );
  const unansweredCount = questions.length - answeredCount;
  const activeQ = questions[currentIdx];

  return (
    <div>
      <PageHeader
        title="NEXORA Quiz Studio"
        subtitle={`Adaptive MCQ, True/False, and Short Answer assessments for ${institutionLabel}. Answers remain sealed on the server until submission.`}
        action={
          phase === 'setup' ? (
            <div className="flex items-center gap-1 bg-[#E3EAE3]/70 dark:bg-[#142C2B] p-1 rounded-xl border border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
              <button
                type="button"
                onClick={() => setSetupTab('new')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  setupTab === 'new'
                    ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68]'
                    : 'text-[#263A35]/75 dark:text-[#E3EAE3]/75'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                New Quiz
              </button>
              <button
                type="button"
                onClick={() => setSetupTab('analytics')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  setupTab === 'analytics'
                    ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68]'
                    : 'text-[#263A35]/75 dark:text-[#E3EAE3]/75'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                History & Analytics
              </button>
            </div>
          ) : undefined
        }
      />

      {!emailVerified && !isAdmin && (
        <div className="mb-5 rounded-xl border border-[#D9A85B]/45 bg-[#D9A85B]/10 px-4 py-3 flex items-center gap-2.5 text-xs text-[#142C2B] dark:text-[#F4F1E8]">
          <AlertCircle className="w-4 h-4 text-[#9A6B1C] dark:text-[#D9A85B] shrink-0" />
          <span>Verify your email address to save quiz attempts, analytics, and XP permanently in Cloud Firestore.</span>
        </div>
      )}

      {dataError && (
        <div className="mb-5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/75 dark:bg-red-950/25 px-4 py-3 flex flex-wrap items-center gap-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{dataError}</span>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* ─── SETUP VIEW: NEW QUIZ ─────────────────────────────────────────────── */}
      {phase === 'setup' && setupTab === 'new' && (
        dataLoading ? (
          <LoadingBlock label="Loading your syllabus, materials, and quiz history..." />
        ) : (
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            <Card className="lg:col-span-7">
              <h2 className="font-display text-lg font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-1">
                Configure Assessment
              </h2>
              <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 mb-5">
                Ground questions in your uploaded Learning Library notes or verified syllabus units.
              </p>

              {setupError && (
                <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/75 dark:bg-red-950/25 px-3.5 py-2.5 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="flex-1">{setupError}</span>
                  <button
                    type="button"
                    onClick={() => setSetupError('')}
                    aria-label="Dismiss error"
                    className="cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={handleStartQuiz} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                      Assessment Mode
                    </label>
                    <select
                      value={quizType}
                      onChange={(e) => setQuizType(e.target.value as QuizMode)}
                      className={inputCls}
                    >
                      <option value="subject">Subject-wise</option>
                      <option value="unit">Unit-wise</option>
                      <option value="topic">Topic-wise</option>
                      <option value="document">Uploaded Material</option>
                      <option value="random">Mixed Practice</option>
                      <option value="exam">Examination Mode</option>
                    </select>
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
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                    Subject <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    list="nexora-quiz-subjects"
                    value={subjectName}
                    onChange={(e) => setSubjectName(e.target.value)}
                    placeholder="Enter or pick a subject from your syllabus"
                    maxLength={140}
                    className={inputCls}
                  />
                  <datalist id="nexora-quiz-subjects">
                    {subjectSuggestions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                  {matchedSubject && matchingSyllabusUnits.length > 0 && (
                    <p className="mt-1.5 text-[11px] text-[#287C68] dark:text-[#6EC6B0] flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      {matchingSyllabusUnits.length} verified syllabus unit(s) found and ready to ground this quiz.
                    </p>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                      Unit (Optional)
                    </label>
                    <input
                      type="text"
                      list="nexora-quiz-units"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder="e.g. Unit 1"
                      maxLength={120}
                      className={inputCls}
                    />
                    <datalist id="nexora-quiz-units">
                      {matchingSyllabusUnits.map((u) => (
                        <option key={u.id} value={`Unit ${u.unitNumber}: ${u.title}`} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                      Topic (Optional)
                    </label>
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="Focus topic"
                      maxLength={160}
                      className={inputCls}
                    />
                  </div>
                </div>

                {/* Source Material picker (required in document mode, optional otherwise) */}
                <div>
                  <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                    {quizType === 'document' ? 'Uploaded Study Material *' : 'Attach Study Material (Optional)'}
                  </label>
                  {readableMaterials.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#142C2B]/20 dark:border-[#E3EAE3]/20 bg-[#FAF8F3] dark:bg-[#0E1F1E] px-3.5 py-3 text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 flex flex-wrap items-center justify-between gap-2">
                      <span>No uploaded study materials with extracted text yet.</span>
                      <Link to="/library" className="font-semibold text-[#287C68] dark:text-[#D9A85B] hover:underline">
                        Open Learning Library
                      </Link>
                    </div>
                  ) : (
                    <select
                      value={selectedMaterialId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedMaterialId(id);
                        const mat = readableMaterials.find((m) => m.id === id);
                        if (mat) {
                          if (!subjectName.trim()) setSubjectName(mat.subjectName);
                          if (mat.semester) setSemester(mat.semester);
                          if (mat.unit && !unit.trim()) setUnit(mat.unit);
                        }
                      }}
                      required={quizType === 'document'}
                      className={inputCls}
                    >
                      <option value="">
                        {quizType === 'document' ? 'Select uploaded study material...' : 'None (use syllabus / standard knowledge)'}
                      </option>
                      {readableMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.title} — {m.subjectName}{m.unit ? ` (${m.unit})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Difficulty & Explanation Language */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                      Difficulty
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 bg-[#E3EAE3]/60 dark:bg-[#0E1F1E] p-1 rounded-xl">
                      {(['Easy', 'Medium', 'Hard'] as QuizDifficulty[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setDifficulty(lvl)}
                          className={`py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                            difficulty === lvl
                              ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68]'
                              : 'text-[#263A35]/75 dark:text-[#E3EAE3]/75 hover:bg-white/60 dark:hover:bg-white/5'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                      Explanation Language
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 bg-[#E3EAE3]/60 dark:bg-[#0E1F1E] p-1 rounded-xl">
                      {(['English', 'Telugu'] as ExplanationLanguage[]).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setExplanationLanguage(lang)}
                          className={`py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                            explanationLanguage === lang
                              ? 'bg-[#142C2B] text-[#F4F1E8] dark:bg-[#287C68]'
                              : 'text-[#263A35]/75 dark:text-[#E3EAE3]/75 hover:bg-white/60 dark:hover:bg-white/5'
                          }`}
                        >
                          {lang === 'Telugu' ? 'Telugu (తెలుగు)' : 'English'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                      Number of Questions (3–20)
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={20}
                      value={questionCount}
                      onChange={(e) => setQuestionCount(Number(e.target.value))}
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#142C2B] dark:text-[#E3EAE3] mb-1">
                      Timer Duration (Minutes)
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={60}
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Number(e.target.value))}
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={generating || (quizType === 'document' && readableMaterials.length === 0)}
                  className={`${btnPrimaryCls} w-full py-3`}
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Generating Sealed Assessment…
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Generate & Start Quiz
                    </>
                  )}
                </button>
              </form>
            </Card>

            {/* Quick Recent History & Grounding Overview */}
            <div className="lg:col-span-5 space-y-5">
              <Card>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                    Recent Attempts
                  </h2>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSetupTab('analytics')}
                      className="text-xs font-semibold text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
                    >
                      View all ({history.length})
                    </button>
                  )}
                </div>
                {history.length === 0 ? (
                  <EmptyState
                    icon={<History className="w-5 h-5" />}
                    title="No attempts yet"
                    description="Complete your first assessment to see real scores, topic analytics, and explanations saved to your account."
                  />
                ) : (
                  <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                    {history.slice(0, 6).map((att) => (
                      <div key={att.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-[#142C2B] dark:text-[#F4F1E8] truncate">
                            {att.quizTitle}
                          </div>
                          <div className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                            {att.correctCount}/{att.totalQuestions} · {att.difficulty || 'Medium'} · {formatAttemptDate(att)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-display text-base font-bold tabular-nums text-[#287C68] dark:text-[#D9A85B]">
                            {att.percentage}%
                          </span>
                          {att.resultsJson && (
                            <button
                              type="button"
                              onClick={() => openHistoryReview(att)}
                              aria-label="Review attempt"
                              className="p-1.5 rounded-lg border border-[#142C2B]/12 dark:border-[#E3EAE3]/15 hover:bg-[#E3EAE3]/50 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <h3 className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-2">
                  How Assessments Stay Fair
                </h3>
                <ul className="space-y-2 text-xs text-[#263A35]/75 dark:text-[#E3EAE3]/75">
                  <li className="flex items-start gap-2">
                    <Target className="w-3.5 h-3.5 text-[#287C68] dark:text-[#D9A85B] shrink-0 mt-0.5" />
                    Mixes MCQ, True/False, and Short Answer questions calibrated to your chosen difficulty.
                  </li>
                  <li className="flex items-start gap-2">
                    <FileText className="w-3.5 h-3.5 text-[#287C68] dark:text-[#D9A85B] shrink-0 mt-0.5" />
                    Answer keys are encrypted on the server and never sent to your browser before submission.
                  </li>
                  <li className="flex items-start gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#287C68] dark:text-[#D9A85B] shrink-0 mt-0.5" />
                    Short answers and detailed explanations are graded by Gemini in English or Telugu.
                  </li>
                </ul>
              </Card>
            </div>
          </div>
        )
      )}

      {/* ─── SETUP VIEW: HISTORY & ANALYTICS ──────────────────────────────────── */}
      {phase === 'setup' && setupTab === 'analytics' && (
        dataLoading ? (
          <LoadingBlock label="Loading performance analytics..." />
        ) : history.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="w-6 h-6" />}
            title="No quiz analytics yet"
            description="Complete a quiz to track your score trends, subject averages, and weak topics over time."
            action={
              <button type="button" onClick={() => setSetupTab('new')} className={btnPrimaryCls}>
                <Sparkles className="w-4 h-4" />
                Start First Quiz
              </button>
            }
          />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <StatTile label="Completed Quizzes" value={history.length} />
              <StatTile label="Average Score" value={`${analytics.avgScore}%`} tone="emerald" />
              <StatTile label="Best Score" value={`${analytics.bestScore}%`} tone="gold" />
              <StatTile label="Weak Topics Tracked" value={analytics.weakTopicCounts.length} tone="warning" />
            </div>

            <div className="grid lg:grid-cols-2 gap-5">
              <Card>
                <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-4">
                  Score Trend (Last {analytics.trendData.length} Attempts)
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={analytics.trendData}>
                      <defs>
                        <linearGradient id="nexoraScoreGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#287C68" stopOpacity={0.32} />
                          <stop offset="95%" stopColor="#287C68" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#287C68" strokeOpacity={0.14} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                      <Tooltip formatter={(val) => [`${val}%`, 'Score']} />
                      <Area
                        type="monotone"
                        dataKey="score"
                        stroke="#287C68"
                        strokeWidth={2.5}
                        fill="url(#nexoraScoreGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card>
                <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-4">
                  Subject-Wise Average Performance
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.subjectData} margin={{ bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#287C68" strokeOpacity={0.14} />
                      <XAxis dataKey="subject" tick={{ fontSize: 11 }} interval={0} angle={-12} textAnchor="end" />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                      <Tooltip formatter={(val) => [`${val}%`, 'Average']} />
                      <Bar dataKey="avgScore" fill="#142C2B" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            {analytics.weakTopicCounts.length > 0 && (
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                    Focus Topics to Revise
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate('/mentor')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Ask AI Mentor
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {analytics.weakTopicCounts.map((w) => (
                    <span
                      key={w.topic}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#D9A85B]/15 border border-[#D9A85B]/40 text-[#142C2B] dark:text-[#F4F1E8]"
                    >
                      {w.topic} ({w.count}x)
                    </span>
                  ))}
                </div>
              </Card>
            )}

            <Card>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                  Complete Attempt History
                </h2>
                <div className="flex flex-wrap gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#263A35]/45 dark:text-[#E3EAE3]/45" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search history..."
                      className={`${inputCls} pl-8 py-1.5 text-xs w-44`}
                    />
                  </div>
                  <select
                    value={historySubjectFilter}
                    onChange={(e) => setHistorySubjectFilter(e.target.value)}
                    className={`${inputCls} py-1.5 text-xs w-40`}
                  >
                    {historySubjects.map((s) => (
                      <option key={s} value={s}>
                        {s === 'All' ? 'All Subjects' : s}
                      </option>
                    ))}
                  </select>
                  <select
                    value={historyDiffFilter}
                    onChange={(e) => setHistoryDiffFilter(e.target.value)}
                    className={`${inputCls} py-1.5 text-xs w-32`}
                  >
                    <option value="All">All Levels</option>
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 py-6 text-center">
                  No quiz attempts match the selected filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10 text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                      <tr>
                        <th className="py-2.5 pr-3 font-semibold">Quiz</th>
                        <th className="py-2.5 pr-3 font-semibold">Date</th>
                        <th className="py-2.5 pr-3 font-semibold">Difficulty</th>
                        <th className="py-2.5 pr-3 font-semibold">Score</th>
                        <th className="py-2.5 pr-3 font-semibold">Time</th>
                        <th className="py-2.5 font-semibold text-right">Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                      {filteredHistory.map((att) => (
                        <tr key={att.id}>
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-[#142C2B] dark:text-[#F4F1E8]">{att.quizTitle}</div>
                            {att.weakTopics && (
                              <div className="text-[11px] text-[#9A6B1C] dark:text-[#D9A85B] truncate max-w-xs">
                                Weak: {att.weakTopics}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap text-[#263A35]/70 dark:text-[#E3EAE3]/70">
                            {formatAttemptDate(att)}
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap">{att.difficulty || 'Medium'}</td>
                          <td className="py-3 pr-3 whitespace-nowrap font-semibold tabular-nums text-[#287C68] dark:text-[#D9A85B]">
                            {att.percentage}% ({att.correctCount}/{att.totalQuestions})
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap tabular-nums text-[#263A35]/70 dark:text-[#E3EAE3]/70">
                            {formatDuration(att.timeTakenSeconds)}
                          </td>
                          <td className="py-3 text-right">
                            {att.resultsJson ? (
                              <button
                                type="button"
                                onClick={() => openHistoryReview(att)}
                                className={`${btnSecondaryCls} py-1.5 px-2.5 text-xs`}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Review
                              </button>
                            ) : (
                              <span className="text-[#263A35]/45 dark:text-[#E3EAE3]/45">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )
      )}

      {/* ─── ACTIVE QUIZ ──────────────────────────────────────────────────────── */}
      {phase === 'active' && activeQ && (
        <div className="space-y-4">
          {submitError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/80 dark:bg-red-950/30 px-4 py-3 flex flex-wrap items-center gap-3 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1">{submitError}</span>
              <button
                type="button"
                onClick={submitQuiz}
                disabled={submitting}
                className="font-semibold underline cursor-pointer"
              >
                Retry Submission
              </button>
            </div>
          )}

          {/* Top Session Bar */}
          <Card className="py-3.5 px-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8] truncate">
                  {quizTitle}
                </div>
                <div className="text-[11px] text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                  {quizGroundingLabel} · {explanationLanguage} explanations after submit
                </div>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums px-3 py-1.5 rounded-lg border ${
                  secondsLeft <= 30
                    ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
                    : secondsLeft <= 120
                      ? 'bg-[#D9A85B]/20 border-[#D9A85B] text-[#7D5510] dark:text-[#D9A85B]'
                      : 'bg-[#E3EAE3]/60 dark:bg-[#0E1F1E] border-[#287C68]/25 text-[#142C2B] dark:text-[#F4F1E8]'
                }`}
              >
                <Clock className="w-4 h-4" />
                {formatTimer(secondsLeft)}
              </div>
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-[#E3EAE3] dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#287C68] transition-all duration-300"
                style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }}
              />
            </div>
          </Card>

          <div className="grid lg:grid-cols-12 gap-5 items-start">
            <Card className="lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/10">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[#142C2B] dark:text-[#F4F1E8] tabular-nums">
                    Question {currentIdx + 1} of {questions.length}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[#E3EAE3]/80 dark:bg-[#0E1F1E] text-[#142C2B] dark:text-[#D9A85B] font-medium">
                    {questionTypeLabel(activeQ.type)}
                  </span>
                  <span className="text-[#263A35]/65 dark:text-[#E3EAE3]/65">{activeQ.topic}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFlagged((prev) => ({ ...prev, [activeQ.id]: !prev[activeQ.id] }))}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                    flagged[activeQ.id]
                      ? 'bg-[#D9A85B]/20 border-[#D9A85B] text-[#7D5510] dark:text-[#D9A85B]'
                      : 'border-[#142C2B]/15 dark:border-[#E3EAE3]/15 text-[#263A35]/70 dark:text-[#E3EAE3]/70 hover:border-[#D9A85B]'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  {flagged[activeQ.id] ? 'Marked' : 'Mark for Review'}
                </button>
              </div>

              <div className="mb-6 text-[#142C2B] dark:text-[#F4F1E8] text-base font-medium leading-relaxed">
                <MarkdownView content={activeQ.question} />
              </div>

              {activeQ.type === 'short-answer' ? (
                <div>
                  <textarea
                    rows={5}
                    value={answers[activeQ.id] || ''}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [activeQ.id]: e.target.value }))}
                    placeholder="Write a concise, conceptually accurate answer..."
                    maxLength={2000}
                    className={inputCls}
                  />
                  <div className="mt-1 text-right text-[11px] text-[#263A35]/55 dark:text-[#E3EAE3]/55 tabular-nums">
                    {(answers[activeQ.id] || '').length} / 2000 characters
                  </div>
                </div>
              ) : activeQ.type === 'true-false' ? (
                <div className="grid grid-cols-2 gap-3">
                  {(['True', 'False'] as const).map((opt) => {
                    const selected = answers[activeQ.id] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [activeQ.id]: opt }))}
                        className={`px-4 py-4 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#142C2B] text-[#F4F1E8] border-[#142C2B] dark:bg-[#287C68] dark:border-[#287C68] shadow-sm'
                            : 'bg-[#FAF8F3] dark:bg-[#0E1F1E] border-[#142C2B]/15 dark:border-[#E3EAE3]/15 hover:border-[#287C68]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(activeQ.options || []).map((opt, optIdx) => {
                    const selected = answers[activeQ.id] === opt;
                    const letter = String.fromCharCode(65 + optIdx);
                    return (
                      <button
                        key={`${activeQ.id}_${optIdx}`}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [activeQ.id]: opt }))}
                        className={`w-full text-left px-4 py-3.5 rounded-xl border text-sm transition-all flex items-start gap-3 cursor-pointer ${
                          selected
                            ? 'bg-[#142C2B] text-[#F4F1E8] border-[#142C2B] dark:bg-[#287C68] dark:border-[#287C68] shadow-sm'
                            : 'bg-[#FAF8F3] dark:bg-[#0E1F1E] border-[#142C2B]/12 dark:border-[#E3EAE3]/12 hover:border-[#287C68]'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-md text-xs font-bold flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-[#D9A85B] text-[#142C2B]'
                              : 'bg-[#E3EAE3]/80 dark:bg-white/10 text-[#142C2B] dark:text-[#E3EAE3]'
                          }`}
                        >
                          {letter}
                        </span>
                        <span className="flex-1 pt-0.5">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-6 pt-4 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/10 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className={btnSecondaryCls}
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className={btnPrimaryCls}
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setShowConfirmSubmit(true)}
                    className={btnPrimaryCls}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Evaluating…
                      </>
                    ) : (
                      'Review & Submit'
                    )}
                  </button>
                )}
              </div>
            </Card>

            {/* Navigator */}
            <Card className="lg:col-span-4">
              <h3 className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-3">
                Question Navigator
              </h3>
              <div className="grid grid-cols-5 gap-2">
                {questions.map((q, idx) => {
                  const answered = Boolean((answers[q.id] || '').trim());
                  const isFlag = Boolean(flagged[q.id]);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`h-10 rounded-lg text-xs font-semibold tabular-nums border transition-all cursor-pointer ${
                        idx === currentIdx ? 'ring-2 ring-[#287C68] ring-offset-1 dark:ring-offset-[#142C2B]' : ''
                      } ${
                        isFlag
                          ? 'bg-[#D9A85B]/30 border-[#D9A85B] text-[#142C2B] dark:text-[#F4F1E8]'
                          : answered
                            ? 'bg-[#287C68] text-white border-[#287C68]'
                            : 'bg-[#FAF8F3] dark:bg-[#0E1F1E] border-[#142C2B]/15 dark:border-[#E3EAE3]/15 text-[#142C2B] dark:text-[#E3EAE3]'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-3 border-t border-[#142C2B]/10 dark:border-[#E3EAE3]/10 space-y-1.5 text-xs text-[#263A35]/75 dark:text-[#E3EAE3]/75">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#287C68]" /> Answered
                  </span>
                  <span className="font-semibold tabular-nums">{answeredCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#D9A85B]" /> Marked for Review
                  </span>
                  <span className="font-semibold tabular-nums">{flaggedCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm border border-[#142C2B]/30 dark:border-[#E3EAE3]/30" /> Unanswered
                  </span>
                  <span className="font-semibold tabular-nums">{unansweredCount}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmSubmit(true)}
                className={`${btnPrimaryCls} w-full mt-5`}
              >
                {submitting ? 'Evaluating…' : 'Submit Quiz'}
              </button>
            </Card>
          </div>

          {/* Submission Confirmation Modal */}
          {showConfirmSubmit && (
            <div className="fixed inset-0 z-50 bg-[#0E1F1E]/65 backdrop-blur-xs flex items-center justify-center p-4">
              <Card className="w-full max-w-md shadow-xl">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                      Submit Assessment?
                    </h3>
                    <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-0.5">
                      Once submitted, your answers will be graded and explanations will be unlocked.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowConfirmSubmit(false)}
                    aria-label="Close confirmation"
                    className="p-1 text-[#263A35]/60 dark:text-[#E3EAE3]/60 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5 my-4">
                  <div className="rounded-lg bg-[#E3EAE3]/55 dark:bg-[#0E1F1E] p-3 text-center">
                    <div className="font-display text-lg font-bold text-[#287C68] dark:text-[#6EC6B0] tabular-nums">
                      {answeredCount}
                    </div>
                    <div className="text-[11px] text-[#263A35]/70 dark:text-[#E3EAE3]/70">Answered</div>
                  </div>
                  <div className="rounded-lg bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 p-3 text-center">
                    <div className="font-display text-lg font-bold text-[#142C2B] dark:text-[#F4F1E8] tabular-nums">
                      {unansweredCount}
                    </div>
                    <div className="text-[11px] text-[#263A35]/70 dark:text-[#E3EAE3]/70">Unanswered</div>
                  </div>
                  <div className="rounded-lg bg-[#D9A85B]/15 border border-[#D9A85B]/40 p-3 text-center">
                    <div className="font-display text-lg font-bold text-[#9A6B1C] dark:text-[#D9A85B] tabular-nums">
                      {flaggedCount}
                    </div>
                    <div className="text-[11px] text-[#263A35]/70 dark:text-[#E3EAE3]/70">Flagged</div>
                  </div>
                </div>

                {unansweredCount > 0 && (
                  <p className="text-xs text-[#9A6B1C] dark:text-[#D9A85B] mb-4">
                    You still have {unansweredCount} unanswered question{unansweredCount > 1 ? 's' : ''}. Unanswered questions are marked incorrect.
                  </p>
                )}

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowConfirmSubmit(false)}
                    className={btnSecondaryCls}
                  >
                    Return to Quiz
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={submitQuiz}
                    className={btnPrimaryCls}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Submitting…
                      </>
                    ) : (
                      'Confirm & Submit'
                    )}
                  </button>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* ─── RESULTS & DETAILED REVIEW ────────────────────────────────────────── */}
      {phase === 'result' && evaluation && (
        <div className="space-y-5">
          <Card className="bg-[#142C2B] text-[#F4F1E8] border-[#142C2B]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-[#D9A85B]/20 text-[#D9A85B] flex items-center justify-center shrink-0">
                  <Trophy className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[#D9A85B]">
                    {reviewFromHistory ? 'Saved Quiz Review' : 'Assessment Evaluated'}
                  </div>
                  <h2 className="font-display text-xl font-bold">{reviewTitle}</h2>
                  <p className="text-xs text-[#E3EAE3]/75">
                    {reviewSubject}
                    {evaluation.explanationLanguage ? ` · ${evaluation.explanationLanguage} explanations` : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPhase('setup');
                    setSetupTab('analytics');
                  }}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-[#E3EAE3]/25 text-[#F4F1E8] hover:bg-white/10 cursor-pointer"
                >
                  View Analytics
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhase('setup');
                    setSetupTab('new');
                  }}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#287C68] text-white hover:bg-[#226A59] cursor-pointer"
                >
                  Take Another Quiz
                </button>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
            <StatTile label="Score" value={`${evaluation.percentage}%`} tone="gold" />
            <StatTile label="Correct" value={evaluation.correctCount} tone="emerald" />
            <StatTile label="Incorrect" value={evaluation.incorrectCount} tone="warning" />
            <StatTile label="Unanswered" value={evaluation.unansweredCount} />
            <StatTile label="Time Taken" value={formatDuration(timeTaken)} />
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-lg font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                Topic-Wise Performance
              </h2>
              {evaluation.weakTopics.length > 0 && (
                <button
                  type="button"
                  onClick={() => navigate('/mentor')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Revise weak topics with AI Mentor
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {evaluation.topicBreakdown.map((tb) => {
                const isWeak = tb.accuracy < 65;
                return (
                  <div
                    key={tb.topic}
                    className="p-3.5 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#142C2B] dark:text-[#F4F1E8] truncate">
                        {tb.topic}
                      </span>
                      <span
                        className={`text-xs font-bold tabular-nums shrink-0 ${
                          isWeak ? 'text-[#9A6B1C] dark:text-[#D9A85B]' : 'text-[#287C68] dark:text-[#6EC6B0]'
                        }`}
                      >
                        {tb.accuracy}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-[#E3EAE3] dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${isWeak ? 'bg-[#D9A85B]' : 'bg-[#287C68]'}`}
                        style={{ width: `${tb.accuracy}%` }}
                      />
                    </div>
                    <div className="mt-1.5 text-[11px] text-[#263A35]/60 dark:text-[#E3EAE3]/60">
                      {tb.correct} of {tb.total} correct
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <h2 className="font-display text-lg font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-4">
              Correct Answers & Explanations
            </h2>
            <div className="space-y-4">
              {evaluation.results.map((r, i) => (
                <div
                  key={r.id || i}
                  className="p-4 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10"
                >
                  <div className="flex items-start gap-3">
                    {r.isCorrect ? (
                      <CheckCircle2 className="w-5 h-5 text-[#287C68] dark:text-[#6EC6B0] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#263A35]/60 dark:text-[#E3EAE3]/60 mb-1">
                        <span className="font-semibold text-[#142C2B] dark:text-[#F4F1E8]">Q{i + 1}</span>
                        <span>·</span>
                        <span>{questionTypeLabel(r.type)}</span>
                        <span>·</span>
                        <span>{r.topic}</span>
                      </div>
                      <div className="text-sm font-semibold text-[#142C2B] dark:text-[#F4F1E8]">
                        <MarkdownView content={r.question} />
                      </div>
                      <div className="mt-2.5 grid sm:grid-cols-2 gap-2 text-xs">
                        <div className="rounded-lg bg-white dark:bg-[#142C2B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 px-3 py-2">
                          <span className="text-[#263A35]/60 dark:text-[#E3EAE3]/60 block text-[10px] mb-0.5">
                            Your Answer
                          </span>
                          <span className="font-medium text-[#142C2B] dark:text-[#F4F1E8] break-words">
                            {r.userAnswer || 'Unanswered'}
                          </span>
                        </div>
                        <div className="rounded-lg bg-[#E3EAE3]/45 dark:bg-[#287C68]/15 border border-[#287C68]/20 px-3 py-2">
                          <span className="text-[#287C68] dark:text-[#6EC6B0] block text-[10px] mb-0.5">
                            Correct Answer
                          </span>
                          <span className="font-medium text-[#142C2B] dark:text-[#F4F1E8] break-words">
                            {r.correctAnswer}
                          </span>
                        </div>
                      </div>
                      {r.feedback && (
                        <div className="mt-2.5 pt-2.5 border-t border-[#142C2B]/8 dark:border-[#E3EAE3]/10 text-xs text-[#263A35]/80 dark:text-[#E3EAE3]/80">
                          <MarkdownView content={r.feedback} />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
