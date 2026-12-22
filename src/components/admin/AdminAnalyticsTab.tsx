import { useMemo } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookMarked,
  ClipboardCheck,
  FolderOpen,
  Megaphone,
  Users,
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
import { Card, EmptyState, StatTile } from '../ui';
import { formatAdminDate, toDateKey } from './adminTypes';
import type {
  ActivityLogEntry,
  AnnouncementItem,
  ExamCalendarEntry,
  QuizAttemptItem,
  StudyMaterialItem,
  SubjectItem,
  SyllabusUnitItem,
  UserProfile,
} from '../../lib/types';

interface AdminAnalyticsTabProps {
  students: UserProfile[];
  subjects: SubjectItem[];
  units: SyllabusUnitItem[];
  materials: StudyMaterialItem[];
  quizAttempts: QuizAttemptItem[];
  announcements: AnnouncementItem[];
  exams: ExamCalendarEntry[];
  logs: ActivityLogEntry[];
}

export function AdminAnalyticsTab({
  students,
  subjects,
  units,
  materials,
  quizAttempts,
  announcements,
  exams,
  logs,
}: AdminAnalyticsTabProps) {
  const activeStudents = students.filter((s) => s.accountStatus !== 'suspended').length;
  const suspendedStudents = students.length - activeStudents;
  const officialSubjects = subjects.filter((s) => s.isOfficial).length;
  const officialUnits = units.filter((u) => u.isOfficial).length;
  const officialMaterials = materials.filter((m) => m.visibility === 'official').length;
  const avgQuizScore =
    quizAttempts.length > 0
      ? Math.round(
          quizAttempts.reduce((sum, q) => sum + (Number(q.percentage) || 0), 0) /
            quizAttempts.length
        )
      : null;

  const studentNameByUid = useMemo(() => {
    const map = new Map<string, { name: string; branch?: string }>();
    for (const s of students) {
      map.set(s.uid, { name: s.fullName, branch: s.branch });
    }
    return map;
  }, [students]);

  const branchChartData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of students) {
      const label = (s.branch || 'Unassigned').trim();
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [students]);

  const quizBySubjectData = useMemo(() => {
    const buckets = new Map<string, { sum: number; attempts: number }>();
    for (const q of quizAttempts) {
      const key = (q.subjectName || 'General').trim();
      const prev = buckets.get(key) || { sum: 0, attempts: 0 };
      buckets.set(key, {
        sum: prev.sum + (Number(q.percentage) || 0),
        attempts: prev.attempts + 1,
      });
    }
    return Array.from(buckets.entries())
      .map(([subject, stat]) => ({
        subject: subject.length > 18 ? `${subject.slice(0, 17)}…` : subject,
        fullSubject: subject,
        avgPct: Math.round(stat.sum / stat.attempts),
        attempts: stat.attempts,
      }))
      .sort((a, b) => b.attempts - a.attempts)
      .slice(0, 7);
  }, [quizAttempts]);

  const activityTrendData = useMemo(() => {
    const buckets = new Map<string, { events: number; quizzes: number }>();
    const today = new Date();
    const keys: string[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      keys.push(key);
      buckets.set(key, { events: 0, quizzes: 0 });
    }
    for (const entry of logs) {
      const key = toDateKey(entry.createdAt);
      if (key && buckets.has(key)) {
        buckets.get(key)!.events += 1;
      }
    }
    for (const q of quizAttempts) {
      const key = toDateKey(q.createdAt);
      if (key && buckets.has(key)) {
        buckets.get(key)!.quizzes += 1;
      }
    }
    return keys.map((key) => ({
      day: key.slice(5),
      events: buckets.get(key)!.events,
      quizzes: buckets.get(key)!.quizzes,
    }));
  }, [logs, quizAttempts]);

  const hasActivityTrend = activityTrendData.some((d) => d.events > 0 || d.quizzes > 0);
  const recentQuizzes = useMemo(
    () =>
      [...quizAttempts]
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
        .slice(0, 8),
    [quizAttempts]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile
          label="Registered Students"
          value={students.length}
          meta={`${activeStudents} active · ${suspendedStudents} suspended`}
          icon={<Users className="w-4 h-4" />}
          tone="emerald"
        />
        <StatTile
          label="Aggregate Quiz Avg"
          value={avgQuizScore !== null ? `${avgQuizScore}%` : '—'}
          meta={`${quizAttempts.length} submitted attempt${quizAttempts.length === 1 ? '' : 's'}`}
          icon={<ClipboardCheck className="w-4 h-4" />}
          tone="gold"
        />
        <StatTile
          label="Official Curriculum"
          value={officialSubjects}
          meta={`${officialUnits} syllabus units · ${officialMaterials} materials`}
          icon={<BookMarked className="w-4 h-4" />}
        />
        <StatTile
          label="Notices & Exams"
          value={announcements.length}
          meta={`${exams.filter((e) => e.isOfficial).length} official exams · ${logs.length} logs`}
          icon={<Megaphone className="w-4 h-4" />}
        />
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold">Students by Branch</h2>
              <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                Live distribution from verified Firestore user profiles.
              </p>
            </div>
            <Users className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
          </div>
          {branchChartData.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No student records yet"
              description="Student enrollment charts will appear once students register."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={branchChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,44,43,0.08)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'currentColor' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'currentColor' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#142C2B',
                      border: '1px solid rgba(217,168,91,0.4)',
                      borderRadius: 10,
                      color: '#F4F1E8',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="count" name="Students" fill="#287C68" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold">Quiz Performance by Subject</h2>
              <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
                Aggregate average percentage across real submitted Quiz Studio attempts.
              </p>
            </div>
            <BarChart3 className="w-4 h-4 text-[#D9A85B]" />
          </div>
          {quizBySubjectData.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="w-5 h-5" />}
              title="No quiz attempts recorded"
              description="Aggregate subject scores appear automatically once students complete quizzes."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={quizBySubjectData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,44,43,0.08)" />
                  <XAxis dataKey="subject" tick={{ fontSize: 10, fill: 'currentColor' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'currentColor' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#142C2B',
                      border: '1px solid rgba(217,168,91,0.4)',
                      borderRadius: 10,
                      color: '#F4F1E8',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="avgPct" name="Avg Score %" fill="#D9A85B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-base font-bold">14-Day Platform Activity Trend</h2>
            <p className="text-xs text-[#263A35]/65 dark:text-[#E3EAE3]/65">
              Recorded activity log events and quiz submissions over the last two weeks.
            </p>
          </div>
          <Activity className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
        </div>
        {!hasActivityTrend ? (
          <EmptyState
            icon={<Activity className="w-5 h-5" />}
            title="No recent platform activity"
            description="Daily events and assessment activity will chart here as real actions occur."
          />
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityTrendData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,44,43,0.08)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'currentColor' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'currentColor' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#142C2B',
                    border: '1px solid rgba(217,168,91,0.4)',
                    borderRadius: 10,
                    color: '#F4F1E8',
                    fontSize: 12,
                  }}
                />
                <Area type="monotone" dataKey="events" name="Activity Logs" stroke="#287C68" fill="#287C68" fillOpacity={0.18} strokeWidth={2} />
                <Area type="monotone" dataKey="quizzes" name="Quiz Attempts" stroke="#D9A85B" fill="#D9A85B" fillOpacity={0.2} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <div className="grid lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold">Recent Quiz Attempts</h2>
            <span className="text-xs opacity-65 font-mono tabular-nums">
              {quizAttempts.length} total
            </span>
          </div>
          {recentQuizzes.length === 0 ? (
            <EmptyState
              icon={<Award className="w-5 h-5" />}
              title="No quiz submissions yet"
              description="Student AI Mentor chats remain strictly private; only aggregate assessment results appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/12 text-xs text-left opacity-70">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Subject</th>
                    <th className="py-2 pr-3">Quiz</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2 pr-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10">
                  {recentQuizzes.map((q) => {
                    const meta = studentNameByUid.get(q.ownerId);
                    return (
                      <tr key={q.id}>
                        <td className="py-2.5 pr-3 font-medium">
                          {meta?.name || 'Student'}
                          {meta?.branch && (
                            <span className="block text-[11px] opacity-60">{meta.branch}</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs">{q.subjectName}</td>
                        <td className="py-2.5 pr-3 text-xs max-w-[180px] truncate">{q.quizTitle}</td>
                        <td className="py-2.5 pr-3 font-mono text-xs font-semibold tabular-nums">
                          {q.correctCount}/{q.totalQuestions} ({q.percentage}%)
                        </td>
                        <td className="py-2.5 pr-3 text-xs opacity-70 whitespace-nowrap">
                          {formatAdminDate(q.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-4">
          <div className="flex items-center gap-2 mb-3">
            <FolderOpen className="w-4 h-4 text-[#287C68] dark:text-[#D9A85B]" />
            <h2 className="font-display text-base font-bold">Content Inventory</h2>
          </div>
          <div className="space-y-3 text-sm">
            {[
              { label: 'Official Subjects', value: officialSubjects },
              { label: 'Official Syllabus Units', value: officialUnits },
              { label: 'Verified Official Materials', value: officialMaterials },
              { label: 'Student Private Materials', value: materials.length - officialMaterials },
              { label: 'Official Exam Dates', value: exams.filter((e) => e.isOfficial).length },
              { label: 'Published Announcements', value: announcements.length },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between py-2 border-b border-[#142C2B]/8 dark:border-[#E3EAE3]/10 last:border-0"
              >
                <span className="text-xs opacity-75">{item.label}</span>
                <span className="font-mono text-sm font-semibold tabular-nums">{item.value}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] text-[#263A35]/65 dark:text-[#E3EAE3]/60 leading-relaxed">
            Privacy guarantee: Student AI Mentor conversations are locked to the owning student in Firestore security rules and are never accessible to administrators.
          </p>
        </Card>
      </div>
    </div>
  );
}
