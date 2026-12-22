export type AdminTab =
  | 'analytics'
  | 'students'
  | 'structure'
  | 'subjects'
  | 'materials'
  | 'announcements'
  | 'exams'
  | 'institution'
  | 'audit';

export function formatAdminDate(
  value?: { toDate?: () => Date } | string | null,
  includeTime = false
): string {
  if (!value) return '—';
  let dt: Date;
  if (typeof value === 'string') {
    dt = new Date(value);
  } else if (typeof value.toDate === 'function') {
    dt = value.toDate();
  } else {
    return '—';
  }
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

/** Neutralize spreadsheet formula prefixes (=, +, -, @, tab, CR) before CSV quoting. */
export function escapeCsvCell(raw: unknown): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function toDateKey(ts?: { toDate?: () => Date } | null): string | null {
  if (!ts || typeof ts.toDate !== 'function') return null;
  const dt = ts.toDate();
  if (Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
