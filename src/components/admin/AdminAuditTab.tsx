import { useMemo, useState } from 'react';
import { Download, RefreshCw, ScrollText, Search, ShieldCheck, User } from 'lucide-react';
import { btnSecondaryCls, Card, EmptyState, inputCls } from '../ui';
import { escapeCsvCell, formatAdminDate } from './adminTypes';
import type { ActivityLogEntry } from '../../lib/types';

interface AdminAuditTabProps {
  logs: ActivityLogEntry[];
  onRefreshLogs: () => Promise<void>;
}

export function AdminAuditTab({ logs, onRefreshLogs }: AdminAuditTabProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'student'>('all');
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs
      .filter((entry) => {
        if (roleFilter !== 'all' && entry.actorRole !== roleFilter) return false;
        if (q && !`${entry.action} ${entry.detail} ${entry.actorId} ${entry.actorRole}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, [logs, search, roleFilter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshLogs();
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Timestamp', 'Role', 'Actor UID', 'Action', 'Detail'];
    const rows = filtered.map((entry) => [
      escapeCsvCell(formatAdminDate(entry.createdAt, true)),
      escapeCsvCell(entry.actorRole),
      escapeCsvCell(entry.actorId),
      escapeCsvCell(entry.action),
      escapeCsvCell(entry.detail),
    ]);
    const csv = [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexora-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="font-display text-base font-bold">
            Platform Audit & Activity Logs ({filtered.length})
          </h2>
          <p className="text-xs opacity-65">
            Immutable record of important administrative changes and student activity events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void handleRefresh()} disabled={refreshing} className={btnSecondaryCls}>
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className={btnSecondaryCls}
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-3 mb-4">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search actions, details, actor ID..." className={`${inputCls} pl-9`} />
        </div>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'all' | 'admin' | 'student')} className={inputCls}>
          <option value="all">All Roles</option>
          <option value="admin">Admin Only</option>
          <option value="student">Student Only</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="w-6 h-6" />}
          title="No matching audit events"
          description="Important admin changes and verified academic events will appear here."
        />
      ) : (
        <div className="divide-y divide-[#142C2B]/8 dark:divide-[#E3EAE3]/10 text-xs">
          {filtered.map((entry) => (
            <div key={entry.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    entry.actorRole === 'admin'
                      ? 'bg-[#D9A85B]/18 text-[#B8832E] dark:text-[#D9A85B]'
                      : 'bg-[#E3EAE3] dark:bg-[#0E1F1E] text-[#287C68]'
                  }`}
                >
                  {entry.actorRole === 'admin' ? (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  ) : (
                    <User className="w-3.5 h-3.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm">{entry.action}</div>
                  <div className="opacity-75 mt-0.5 break-words">{entry.detail}</div>
                </div>
              </div>
              <div className="text-left sm:text-right shrink-0 pl-9 sm:pl-0">
                <div className="font-mono uppercase text-[10px] font-semibold opacity-70">
                  {entry.actorRole}
                </div>
                <div className="opacity-55 tabular-nums">{formatAdminDate(entry.createdAt, true)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
