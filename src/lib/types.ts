import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'student' | 'admin';
export type AnswerLanguage = 'English' | 'Telugu' | 'Simple English';
export type AnswerFormat = '2-mark' | '5-mark' | '10-mark' | 'conceptual' | 'beginner';
export type QuizDifficulty = 'Easy' | 'Medium' | 'Hard';
export type QuizMode = 'subject' | 'unit' | 'topic' | 'document' | 'random' | 'exam';
export type NoteType =
  | 'summary'
  | 'notes'
  | 'definitions'
  | 'formulas'
  | 'concepts'
  | 'questions'
  | 'flashcards'
  | 'revision';

export interface UserProfile {
  uid: string;
  fullName: string;
  studentId?: string;
  email: string;
  phone?: string;
  college: string;
  branch?: string;
  admissionYear?: number;
  academicYear?: string;
  semester?: number;
  regulation?: string;
  role: UserRole;
  accountStatus?: 'active' | 'suspended';
  onboardingCompleted: boolean;
  studyGoals?: string;
  dailyStudyHours?: number;
  preferredLanguage?: AnswerLanguage;
  xp?: number;
  level?: number;
  currentStreak?: number;
  longestStreak?: number;
  lastActiveDate?: string;
  themePreference?: 'light' | 'dark';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AcademicConfigItem {
  id: string;
  name: string;
  code: string;
  description?: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InstitutionConfig {
  institutionName: string;
  shortName: string;
  location: string;
  studentCategory: string;
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export interface SubjectItem {
  id: string;
  name: string;
  code: string;
  branch: string;
  academicYear?: string;
  semester: number;
  regulation?: string;
  credits: number;
  description?: string;
  isOfficial: boolean;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SyllabusUnitItem {
  id: string;
  subjectId: string;
  unitNumber: number;
  title: string;
  topics?: string;
  ownerId: string;
  isCompleted?: boolean;
  isOfficial: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StudyMaterialItem {
  id: string;
  ownerId: string;
  title: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'image';
  fileSizeBytes?: number;
  storageUrl?: string;
  storagePath?: string;
  branch?: string;
  academicYear?: string;
  semester?: number;
  subjectId?: string;
  subjectName: string;
  unit?: string;
  topic?: string;
  extractedText?: string;
  pageCount?: number;
  processingStatus: 'ready' | 'processing' | 'failed';
  visibility: 'private' | 'official';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GeneratedNoteItem {
  id: string;
  ownerId: string;
  materialId: string;
  noteType: NoteType;
  title: string;
  content: string;
  visibility: 'private' | 'official';
  createdAt?: Timestamp;
}

export interface ChatSessionItem {
  id: string;
  ownerId: string;
  title: string;
  subjectName?: string;
  answerFormat: AnswerFormat;
  language: AnswerLanguage;
  materialId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessageItem {
  id: string;
  sessionId: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  groundingLabel?: 'document' | 'mixed' | 'general';
  citations?: string;
  createdAt?: Timestamp;
}

export interface QuizQuestion {
  id: string;
  type: 'mcq' | 'true-false' | 'short-answer';
  topic: string;
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
}

export interface QuizItem {
  id: string;
  ownerId: string;
  title: string;
  subjectName: string;
  unit?: string;
  topic?: string;
  quizType: QuizMode;
  difficulty: QuizDifficulty;
  durationMinutes?: number;
  questionCount: number;
  questionsJson: string;
  createdAt?: Timestamp;
}

export interface QuizAttemptItem {
  id: string;
  ownerId: string;
  quizId: string;
  quizTitle: string;
  subjectName: string;
  difficulty?: QuizDifficulty;
  totalQuestions: number;
  correctCount: number;
  incorrectCount?: number;
  unansweredCount?: number;
  percentage: number;
  timeTakenSeconds?: number;
  weakTopics?: string;
  resultsJson?: string;
  status: 'submitted';
  createdAt?: Timestamp;
}

export interface StudentMarkItem {
  id: string;
  ownerId: string;
  subjectCode: string;
  subjectName: string;
  semester: number;
  credits: number;
  internalMarks?: number;
  assignmentMarks?: number;
  externalMarks?: number;
  totalMarks?: number;
  grade?: string;
  gradePoints?: number;
  examStatus: 'Pass' | 'Fail' | 'Pending' | 'Absent';
  verificationStatus: 'self-reported' | 'verified';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BacklogItem {
  id: string;
  ownerId: string;
  subjectCode: string;
  subjectName: string;
  originalSemester: number;
  attemptCount: number;
  attemptHistory?: string;
  status: 'pending' | 'cleared';
  nextExamDate?: string;
  weakTopics?: string;
  recoveryPlan?: string;
  preparationNotes?: string;
  progressPercent: number;
  clearedAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StudyTaskItem {
  id: string;
  ownerId: string;
  subjectName: string;
  topic: string;
  scheduledDate: string;
  durationMinutes: number;
  priority: 'exam' | 'backlog' | 'weak-topic' | 'syllabus' | 'revision';
  status: 'pending' | 'completed' | 'missed';
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FocusSessionItem {
  id: string;
  ownerId: string;
  subjectName: string;
  mode: 'focus-25' | 'short-break-5' | 'long-break-15' | 'custom';
  durationMinutes: number;
  completedAt?: Timestamp;
}

export interface AchievementRecord {
  id: string;
  ownerId: string;
  badgeId: string;
  title: string;
  xpAwarded: number;
  unlockedAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  ownerId: string;
  category: 'exam' | 'task' | 'material' | 'quiz' | 'achievement' | 'study' | 'announcement';
  title: string;
  message: string;
  isRead: boolean;
  createdAt?: Timestamp;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  targetBranch: string;
  priority: 'normal' | 'important' | 'urgent';
  createdBy: string;
  createdAt?: Timestamp;
}

export interface ExamCalendarEntry {
  id: string;
  ownerId: string;
  subjectCode?: string;
  subjectName: string;
  branch?: string;
  semester?: number;
  examDate: string;
  examType: 'Internal' | 'Semester' | 'Backlog' | 'Practical';
  isOfficial: boolean;
  createdAt?: Timestamp;
}

export interface ActivityLogEntry {
  id: string;
  actorId: string;
  actorRole: UserRole;
  action: string;
  detail: string;
  createdAt?: Timestamp;
}

export type BadgeCategory = 'learning' | 'consistency' | 'academic';

export interface BadgeDefinition {
  id: string;
  title: string;
  description: string;
  category: BadgeCategory;
  xp: number;
  emoji: string;
  target: number;
  unitLabel: string;
}

export const BADGE_CATEGORIES: Record<BadgeCategory, { label: string; shortLabel: string; description: string }> = {
  learning: {
    label: 'Learning',
    shortLabel: 'Learning',
    description: 'Milestones earned from completing tasks, syllabus units, and building your library.',
  },
  consistency: {
    label: 'Consistency',
    shortLabel: 'Consistency',
    description: 'Daily streaks, weekly study rhythm, and sustained deep-focus blocks.',
  },
  academic: {
    label: 'Academic Performance',
    shortLabel: 'Academic',
    description: 'Verified quiz mastery and cleared backlog milestones.',
  },
};

export const XP_RULES = {
  studyTask: 25,
  syllabusUnit: 20,
  quizBase: 40,
  quizPctMultiplier: 0.4,
  focusMinXp: 15,
  focusMaxXp: 120,
  focusEarlyMinSeconds: 300,
} as const;

export const XP_RECEIPT_PREFIX = 'xp_';

export function isXpReceiptRecord(rec: Pick<AchievementRecord, 'badgeId'>): boolean {
  return rec.badgeId.startsWith(XP_RECEIPT_PREFIX);
}

export function isBadgeRecord(rec: Pick<AchievementRecord, 'badgeId'>): boolean {
  return !rec.badgeId.startsWith(XP_RECEIPT_PREFIX);
}

export const BADGE_CATALOG: readonly BadgeDefinition[] = [
  // Learning
  {
    id: 'first-spark',
    title: 'First Spark',
    description: 'Completed your first study task, quiz, syllabus unit, or focus session.',
    category: 'learning',
    xp: 50,
    emoji: '✨',
    target: 1,
    unitLabel: 'activities',
  },
  {
    id: 'knowledge-explorer',
    title: 'Knowledge Explorer',
    description: 'Uploaded at least 3 learning documents to your library.',
    category: 'learning',
    xp: 120,
    emoji: '📚',
    target: 3,
    unitLabel: 'materials',
  },
  {
    id: 'syllabus-builder',
    title: 'Syllabus Builder',
    description: 'Marked 5 syllabus units completed across your subjects.',
    category: 'learning',
    xp: 100,
    emoji: '🗂️',
    target: 5,
    unitLabel: 'units',
  },
  {
    id: 'task-finisher-10',
    title: 'Task Momentum',
    description: 'Completed 10 scheduled study planner tasks.',
    category: 'learning',
    xp: 140,
    emoji: '✅',
    target: 10,
    unitLabel: 'tasks',
  },
  {
    id: 'study-planner-25',
    title: 'Dedicated Planner',
    description: 'Completed 25 scheduled study planner tasks.',
    category: 'learning',
    xp: 220,
    emoji: '🧭',
    target: 25,
    unitLabel: 'tasks',
  },
  // Consistency
  {
    id: 'focus-master',
    title: 'Focus Master',
    description: 'Completed 5 distraction-free focus sessions.',
    category: 'consistency',
    xp: 150,
    emoji: '🎯',
    target: 5,
    unitLabel: 'sessions',
  },
  {
    id: 'deep-focus-300m',
    title: 'Deep Focus Scholar',
    description: 'Logged 300 total minutes in distraction-free focus mode.',
    category: 'consistency',
    xp: 180,
    emoji: '⏳',
    target: 300,
    unitLabel: 'minutes',
  },
  {
    id: 'weekly-rhythm-4',
    title: 'Weekly Rhythm',
    description: 'Maintained a 4-week consecutive study streak.',
    category: 'consistency',
    xp: 220,
    emoji: '📅',
    target: 4,
    unitLabel: 'weeks',
  },
  {
    id: 'seven-day-consistency',
    title: 'Seven-Day Consistency',
    description: 'Maintained a 7-day daily learning streak.',
    category: 'consistency',
    xp: 200,
    emoji: '🔥',
    target: 7,
    unitLabel: 'days',
  },
  {
    id: 'thirty-day-discipline',
    title: 'Thirty-Day Discipline',
    description: 'Maintained a 30-day daily learning streak.',
    category: 'consistency',
    xp: 500,
    emoji: '👑',
    target: 30,
    unitLabel: 'days',
  },
  // Academic Performance
  {
    id: 'quiz-champion',
    title: 'Quiz Champion',
    description: 'Scored 80% or higher on a Quiz Studio assessment.',
    category: 'academic',
    xp: 150,
    emoji: '🏆',
    target: 80,
    unitLabel: '% best score',
  },
  {
    id: 'high-achiever-90',
    title: 'Distinction Scorer',
    description: 'Scored 90% or higher on a Quiz Studio assessment.',
    category: 'academic',
    xp: 200,
    emoji: '🥇',
    target: 90,
    unitLabel: '% best score',
  },
  {
    id: 'quiz-veteran-5',
    title: 'Assessment Veteran',
    description: 'Submitted 5 Quiz Studio assessments.',
    category: 'academic',
    xp: 160,
    emoji: '📝',
    target: 5,
    unitLabel: 'quizzes',
  },
  {
    id: 'backlog-breakthrough',
    title: 'Backlog Breakthrough',
    description: 'Recorded a cleared backlog in Backlog Recovery.',
    category: 'academic',
    xp: 300,
    emoji: '🌟',
    target: 1,
    unitLabel: 'cleared',
  },
] as const;

export const GRADE_SCALE = [
  { grade: 'O', points: 10, min: 91 },
  { grade: 'A+', points: 9, min: 81 },
  { grade: 'A', points: 8, min: 71 },
  { grade: 'B+', points: 7, min: 61 },
  { grade: 'B', points: 6, min: 56 },
  { grade: 'C', points: 5, min: 50 },
  { grade: 'U', points: 0, min: 0 },
] as const;

export function calculateGrade(total: number, status: StudentMarkItem['examStatus']) {
  if (status === 'Fail' || status === 'Absent') return { grade: 'U', points: 0 };
  if (status === 'Pending') return { grade: '-', points: 0 };
  for (const row of GRADE_SCALE) {
    if (total >= row.min) return { grade: row.grade, points: row.points };
  }
  return { grade: 'U', points: 0 };
}

export function levelFromXp(xp: number): { level: number; progressPct: number; nextLevelXp: number } {
  const safeXp = Math.max(0, xp || 0);
  const level = Math.floor(safeXp / 250) + 1;
  const currentBase = (level - 1) * 250;
  const nextLevelXp = level * 250;
  return {
    level,
    progressPct: Math.min(100, Math.round(((safeXp - currentBase) / 250) * 100)),
    nextLevelXp,
  };
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
