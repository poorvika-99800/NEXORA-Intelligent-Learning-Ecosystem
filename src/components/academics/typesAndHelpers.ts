import {
  calculateGrade,
  GRADE_SCALE,
  type BacklogItem,
  type QuizAttemptItem,
  type StudentMarkItem,
  type SubjectItem,
  type SyllabusUnitItem,
} from '../../lib/types';

export { calculateGrade, GRADE_SCALE };

export interface SemesterGpaRow {
  semester: number;
  label: string;
  courses: number;
  credits: number;
  passedCredits: number;
  weightedPoints: number;
  sgpa: number;
}

export interface GpaSummary {
  cgpa: number | null;
  cgpaDisplay: string;
  gradedCourses: number;
  totalCredits: number;
  passedCredits: number;
  failedCourses: number;
  verifiedCount: number;
  selfReportedCount: number;
  sgpaRows: SemesterGpaRow[];
}

/**
 * Computes credit-weighted SGPA and CGPA strictly from recorded graded courses.
 * Only Pass, Fail, and Absent entries are included (Pending courses are excluded).
 */
export function computeGpaSummary(marks: StudentMarkItem[]): GpaSummary {
  const graded = marks.filter(
    (m) => m.examStatus === 'Pass' || m.examStatus === 'Fail' || m.examStatus === 'Absent'
  );

  let totalCredits = 0;
  let passedCredits = 0;
  let totalWeighted = 0;
  let failedCourses = 0;

  const bySem = new Map<
    number,
    { courses: number; credits: number; passedCredits: number; weightedPoints: number }
  >();

  for (const m of graded) {
    const cr = Number(m.credits) || 0;
    const gp = Number(m.gradePoints) || 0;
    totalCredits += cr;
    totalWeighted += gp * cr;
    if (m.examStatus === 'Pass') {
      passedCredits += cr;
    } else {
      failedCourses += 1;
    }

    const bucket = bySem.get(m.semester) || {
      courses: 0,
      credits: 0,
      passedCredits: 0,
      weightedPoints: 0,
    };
    bucket.courses += 1;
    bucket.credits += cr;
    if (m.examStatus === 'Pass') bucket.passedCredits += cr;
    bucket.weightedPoints += gp * cr;
    bySem.set(m.semester, bucket);
  }

  const sgpaRows: SemesterGpaRow[] = Array.from(bySem.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([semester, val]) => ({
      semester,
      label: `Sem ${semester}`,
      courses: val.courses,
      credits: Number(val.credits.toFixed(1)),
      passedCredits: Number(val.passedCredits.toFixed(1)),
      weightedPoints: Number(val.weightedPoints.toFixed(2)),
      sgpa: val.credits > 0 ? Number((val.weightedPoints / val.credits).toFixed(2)) : 0,
    }));

  const cgpa = totalCredits > 0 ? Number((totalWeighted / totalCredits).toFixed(2)) : null;
  const verifiedCount = marks.filter((m) => m.verificationStatus === 'verified').length;

  return {
    cgpa,
    cgpaDisplay: cgpa !== null ? cgpa.toFixed(2) : '—',
    gradedCourses: graded.length,
    totalCredits: Number(totalCredits.toFixed(1)),
    passedCredits: Number(passedCredits.toFixed(1)),
    failedCourses,
    verifiedCount,
    selfReportedCount: marks.length - verifiedCount,
    sgpaRows,
  };
}

export interface AttemptHistoryEntry {
  attemptNumber: number;
  date: string;
  result: 'Fail' | 'Absent' | 'Cleared';
  note: string;
}

export function parseAttemptHistory(raw?: string): AttemptHistoryEntry[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is AttemptHistoryEntry =>
          item &&
          typeof item.attemptNumber === 'number' &&
          typeof item.date === 'string' &&
          typeof item.result === 'string'
      );
    }
  } catch {
    // Legacy plain-text history string
  }
  return [
    {
      attemptNumber: 1,
      date: '',
      result: 'Fail',
      note: raw.trim(),
    },
  ];
}

export function serializeAttemptHistory(entries: AttemptHistoryEntry[]): string {
  const safe = entries.slice(-15).map((e, idx) => ({
    attemptNumber: e.attemptNumber || idx + 1,
    date: e.date.slice(0, 16),
    result: e.result,
    note: (e.note || '').slice(0, 160),
  }));
  const json = JSON.stringify(safe);
  return json.length <= 1500 ? json : JSON.stringify(safe.slice(-8)).slice(0, 1500);
}

export interface WeakSubjectInsight {
  key: string;
  subjectName: string;
  subjectCode?: string;
  reasons: string[];
  severity: 'high' | 'medium';
  recommendedTopics: string[];
}

/**
 * Identifies weak subjects and suggests revision topics strictly from real student data
 * (failed/low marks, pending backlogs, low quiz scores, and incomplete syllabus units).
 */
export function identifyWeakSubjects(params: {
  marks: StudentMarkItem[];
  backlogs: BacklogItem[];
  attempts: QuizAttemptItem[];
  subjects: SubjectItem[];
  units: SyllabusUnitItem[];
}): WeakSubjectInsight[] {
  const map = new Map<string, WeakSubjectInsight>();

  const getOrCreate = (subjectName: string, subjectCode?: string) => {
    const norm = subjectName.trim().toLowerCase();
    const existing = map.get(norm);
    if (existing) {
      if (!existing.subjectCode && subjectCode) existing.subjectCode = subjectCode;
      return existing;
    }
    const created: WeakSubjectInsight = {
      key: norm,
      subjectName: subjectName.trim(),
      subjectCode,
      reasons: [],
      severity: 'medium',
      recommendedTopics: [],
    };
    map.set(norm, created);
    return created;
  };

  // 1. Failed, absent, or low marks (< 60 total)
  for (const m of params.marks) {
    const total = m.totalMarks;
    if (m.examStatus === 'Fail' || m.examStatus === 'Absent') {
      const item = getOrCreate(m.subjectName, m.subjectCode);
      item.severity = 'high';
      item.reasons.push(`${m.examStatus} in Sem ${m.semester}${typeof total === 'number' ? ` (${total}/100)` : ''}`);
    } else if (m.examStatus === 'Pass' && typeof total === 'number' && total < 60) {
      const item = getOrCreate(m.subjectName, m.subjectCode);
      item.reasons.push(`Low total score (${total}/100) in Sem ${m.semester}`);
    }
  }

  // 2. Pending backlogs
  for (const b of params.backlogs) {
    if (b.status !== 'pending') continue;
    const item = getOrCreate(b.subjectName, b.subjectCode);
    item.severity = 'high';
    item.reasons.push(`Pending backlog (${b.attemptCount} attempt${b.attemptCount === 1 ? '' : 's'})`);
    if (b.weakTopics) {
      b.weakTopics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .forEach((t) => {
          if (!item.recommendedTopics.includes(t)) item.recommendedTopics.push(t);
        });
    }
  }

  // 3. Quiz Studio weak topics / low accuracy (< 65%)
  const quizBySubj = new Map<string, { sum: number; count: number; weak: Set<string>; displayName: string }>();
  for (const a of params.attempts) {
    const norm = a.subjectName.trim().toLowerCase();
    const b = quizBySubj.get(norm) || {
      sum: 0,
      count: 0,
      weak: new Set<string>(),
      displayName: a.subjectName.trim(),
    };
    b.sum += a.percentage || 0;
    b.count += 1;
    (a.weakTopics || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .forEach((t) => b.weak.add(t));
    quizBySubj.set(norm, b);
  }
  quizBySubj.forEach((stats, norm) => {
    const avg = stats.count > 0 ? Math.round(stats.sum / stats.count) : 100;
    if (avg < 65 || stats.weak.size > 0) {
      const existing = map.get(norm);
      if (avg < 65) {
        const item = existing || getOrCreate(stats.displayName);
        item.reasons.push(`Quiz average ${avg}% across ${stats.count} attempt${stats.count === 1 ? '' : 's'}`);
        stats.weak.forEach((t) => {
          if (!item.recommendedTopics.includes(t)) item.recommendedTopics.push(t);
        });
      } else if (existing) {
        stats.weak.forEach((t) => {
          if (!existing.recommendedTopics.includes(t)) existing.recommendedTopics.push(t);
        });
      }
    }
  });

  // 4. Attach real incomplete syllabus unit topics for flagged weak subjects
  map.forEach((insight) => {
    const matchedSubj = params.subjects.find(
      (s) =>
        s.name.trim().toLowerCase() === insight.key ||
        (insight.subjectCode && s.code.trim().toLowerCase() === insight.subjectCode.toLowerCase())
    );
    if (!matchedSubj) return;
    const incompleteUnits = params.units
      .filter((u) => u.subjectId === matchedSubj.id && !u.isCompleted)
      .sort((a, b) => a.unitNumber - b.unitNumber);
    for (const u of incompleteUnits.slice(0, 3)) {
      const label = `Unit ${u.unitNumber}: ${u.title}`;
      if (!insight.recommendedTopics.includes(label)) {
        insight.recommendedTopics.push(label);
      }
    }
  });

  return Array.from(map.values()).sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    return b.reasons.length - a.reasons.length;
  });
}
