import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BookMarked,
  LineChart as LineIcon,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { Card, EmptyState, StatTile, btnSecondaryCls } from '../ui';
import type {
  BacklogItem,
  QuizAttemptItem,
  StudentMarkItem,
  SubjectItem,
  SyllabusUnitItem,
} from '../../lib/types';
import { computeGpaSummary, identifyWeakSubjects } from './typesAndHelpers';

interface TrackerOverviewTabProps {
  subjects: SubjectItem[];
  units: SyllabusUnitItem[];
  marks: StudentMarkItem[];
  backlogs: BacklogItem[];
  attempts: QuizAttemptItem[];
  onSwitchTab: (tab: 'overview' | 'subjects' | 'marks' | 'backlogs') => void;
}

export function TrackerOverviewTab({
  subjects,
  units,
  marks,
  backlogs,
  attempts,
  onSwitchTab,
}: TrackerOverviewTabProps) {
  const navigate = useNavigate();

  const gpa = useMemo(() => computeGpaSummary(marks), [marks]);
  const weakSubjects = useMemo(
    () => identifyWeakSubjects({ marks, backlogs, attempts, subjects, units }),
    [marks, backlogs, attempts, subjects, units]
  );

  const pendingBacklogs = backlogs.filter((b) => b.status === 'pending').length;
  const clearedBacklogs = backlogs.filter((b) => b.status === 'cleared').length;

  const subjectMarksChart = useMemo(
    () =>
      marks
        .filter((m) => typeof m.totalMarks === 'number')
        .slice(0, 12)
        .map((m) => ({
          name: m.subjectCode || m.subjectName.slice(0, 10),
          fullName: m.subjectName,
          total: m.totalMarks || 0,
        })),
    [marks]
  );

  const syllabusCompletion = useMemo(() => {
    if (units.length === 0) return { done: 0, total: 0, pct: 0 };
    const done = units.filter((u) => u.isCompleted).length;
    return { done, total: units.length, pct: Math.round((done / units.length) * 100) };
  }, [units]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatTile
          label="Cumulative CGPA"
          value={gpa.cgpaDisplay}
          meta={gpa.gradedCourses > 0 ? `${gpa.gradedCourses} graded courses` : 'No grades entered yet'}
          tone="gold"
        />
        <StatTile
          label="Credits Recorded"
          value={gpa.totalCredits}
          meta={gpa.totalCredits > 0 ? `${gpa.passedCredits} passed` : `${subjects.length} subjects added`}
        />
        <StatTile
          label="Pending Backlogs"
          value={pendingBacklogs}
          meta={`${clearedBacklogs} cleared`}
          tone={pendingBacklogs > 0 ? 'warning' : 'emerald'}
        />
        <StatTile
          label="Weak Subjects"
          value={weakSubjects.length}
          meta={syllabusCompletion.total > 0 ? `${syllabusCompletion.pct}% syllabus done` : 'No alerts yet'}
          tone={weakSubjects.length > 0 ? 'warning' : 'emerald'}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
              Semester-wise SGPA Trend
            </h2>
            <button
              type="button"
              onClick={() => onSwitchTab('marks')}
              className="text-xs font-semibold text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
            >
              Manage marks
            </button>
          </div>
          {gpa.sgpaRows.length === 0 ? (
            <EmptyState
              icon={<LineIcon className="w-5 h-5" />}
              title="No semester SGPA yet"
              description="Record your internal and external marks in Marks & CGPA to calculate semester progression."
              action={
                <button type="button" onClick={() => onSwitchTab('marks')} className={btnSecondaryCls}>
                  Add Marks
                </button>
              }
            />
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gpa.sgpaRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#287C68" strokeOpacity={0.14} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => [`${val}`, 'SGPA']} />
                  <Line
                    type="monotone"
                    dataKey="sgpa"
                    stroke="#287C68"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#142C2B' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
              Subject-wise Total Marks
            </h2>
            <button
              type="button"
              onClick={() => onSwitchTab('subjects')}
              className="text-xs font-semibold text-[#287C68] dark:text-[#D9A85B] hover:underline cursor-pointer"
            >
              View subjects
            </button>
          </div>
          {subjectMarksChart.length === 0 ? (
            <EmptyState
              icon={<BookMarked className="w-5 h-5" />}
              title="No subject scores recorded"
              description="Add subject mark entries to compare performance across courses."
            />
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectMarksChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#287C68" strokeOpacity={0.14} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) => [`${val} / 100`, 'Total Marks']}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullName || ''
                    }
                  />
                  <Bar dataKey="total" fill="#D9A85B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Weak Subjects & Revision Recommendations */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#142C2B] dark:text-[#F4F1E8]">
              Weak Subjects & Revision Topics
            </h2>
            <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65 mt-0.5">
              Generated strictly from your recorded marks, pending backlogs, quiz results, and incomplete syllabus units.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate('/mentor')}
              className={`${btnSecondaryCls} py-2 px-3 text-xs`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Ask AI Mentor
            </button>
            <button
              type="button"
              onClick={() => navigate('/quizzes')}
              className={`${btnSecondaryCls} py-2 px-3 text-xs`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Practice Quiz
            </button>
          </div>
        </div>

        {weakSubjects.length === 0 ? (
          <div className="rounded-xl bg-[#E3EAE3]/40 dark:bg-[#0E1F1E] border border-[#287C68]/15 px-4 py-6 text-center">
            <p className="text-sm font-semibold text-[#142C2B] dark:text-[#F4F1E8]">
              {marks.length === 0 && backlogs.length === 0 && attempts.length === 0
                ? 'Add subjects, marks, or quizzes to unlock insights'
                : 'No weak subjects detected right now'}
            </p>
            <p className="text-xs text-[#263A35]/70 dark:text-[#E3EAE3]/70 mt-1 max-w-md mx-auto">
              Subjects with scores below 60%, failed exams, pending backlogs, or quiz averages below 65% will automatically appear here with targeted revision topics.
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3.5">
            {weakSubjects.map((item) => (
              <div
                key={item.key}
                className={`p-4 rounded-xl border ${
                  item.severity === 'high'
                    ? 'bg-red-50/50 dark:bg-red-950/20 border-red-200 dark:border-red-900/50'
                    : 'bg-[#D9A85B]/10 border-[#D9A85B]/40'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      item.severity === 'high' ? 'text-red-600 dark:text-red-400' : 'text-[#9A6B1C] dark:text-[#D9A85B]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-[#142C2B] dark:text-[#F4F1E8]">
                        {item.subjectName}
                      </span>
                      {item.subjectCode && (
                        <span className="font-mono text-[11px] text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                          {item.subjectCode}
                        </span>
                      )}
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-xs text-[#263A35]/80 dark:text-[#E3EAE3]/80">
                      {item.reasons.map((r, i) => (
                        <li key={i}>• {r}</li>
                      ))}
                    </ul>
                    {item.recommendedTopics.length > 0 && (
                      <div className="mt-2.5">
                        <div className="text-[11px] font-semibold text-[#142C2B] dark:text-[#F4F1E8] mb-1">
                          Recommended Revision Topics
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {item.recommendedTopics.slice(0, 5).map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded-md text-[11px] bg-white dark:bg-[#142C2B] border border-[#142C2B]/12 dark:border-[#E3EAE3]/15"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
