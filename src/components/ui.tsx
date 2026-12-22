import React from 'react';
import { Loader2 } from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 mb-6 border-b border-[#142C2B]/10 dark:border-[#E3EAE3]/12">
      <div className="min-w-0">
        <h1 className="font-display text-2xl sm:text-[30px] font-bold tracking-tight text-[#142C2B] dark:text-[#F4F1E8] leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/72 max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="flex items-center gap-2.5 shrink-0">{action}</div>}
    </div>
  );
}

export function Card({
  children,
  className = '',
  surface = 'white',
}: {
  children: React.ReactNode;
  className?: string;
  surface?: 'white' | 'sage' | 'forest';
}) {
  const surfaceCls =
    surface === 'forest'
      ? 'bg-[#142C2B] text-[#F4F1E8] border-white/10 shadow-[0_10px_28px_-14px_rgba(20,44,43,0.45)]'
      : surface === 'sage'
      ? 'bg-[#E3EAE3]/75 dark:bg-[#193533] text-[#142C2B] dark:text-[#F4F1E8] border-[#142C2B]/8 dark:border-[#E3EAE3]/10'
      : 'bg-white dark:bg-[#142C2B] text-[#263A35] dark:text-[#F0EDE4] border-[#142C2B]/10 dark:border-[#E3EAE3]/10 shadow-[0_1px_2px_rgba(20,44,43,0.03),0_8px_24px_-16px_rgba(20,44,43,0.1)]';

  return (
    <div className={`border rounded-2xl p-5 sm:p-6 transition-colors ${surfaceCls} ${className}`}>
      {children}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 bg-[#FAF8F3] dark:bg-[#0E1F1E]/70 border border-dashed border-[#142C2B]/18 dark:border-[#D9A85B]/28 rounded-xl">
      <div className="w-11 h-11 rounded-xl bg-[#E3EAE3] dark:bg-[#1D3B39] flex items-center justify-center text-[#287C68] dark:text-[#D9A85B] mb-3.5">
        {icon}
      </div>
      <h3 className="font-display text-[15px] font-semibold text-[#142C2B] dark:text-[#F4F1E8]">
        {title}
      </h3>
      <p className="mt-1.5 text-sm text-[#263A35]/70 dark:text-[#E3EAE3]/68 max-w-md leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadingBlock({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-[#263A35]/70 dark:text-[#E3EAE3]/70">
      <Loader2 className="w-4 h-4 animate-spin text-[#287C68] dark:text-[#D9A85B]" />
      <span>{label}</span>
    </div>
  );
}

export function ProgressRing({
  value,
  size = 68,
  strokeWidth = 6,
  color = '#287C68',
  trackColor = 'rgba(227,234,227,0.22)',
  label,
  sublabel,
}: {
  value: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  sublabel?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="inline-flex flex-col items-center gap-1.5 shrink-0">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-display text-sm font-bold tabular-nums">
          {label ?? `${clamped}%`}
        </div>
      </div>
      {sublabel && (
        <span className="text-[11px] font-medium opacity-80 whitespace-nowrap">{sublabel}</span>
      )}
    </div>
  );
}

export function StatTile({
  label,
  value,
  meta,
  icon,
  progress,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  meta?: string;
  icon?: React.ReactNode;
  progress?: number;
  tone?: 'default' | 'emerald' | 'gold' | 'warning';
}) {
  const valueClass =
    tone === 'emerald'
      ? 'text-[#287C68] dark:text-[#7FD1B9]'
      : tone === 'gold'
      ? 'text-[#A97524] dark:text-[#D9A85B]'
      : tone === 'warning'
      ? 'text-[#B45309] dark:text-[#F59E0B]'
      : 'text-[#142C2B] dark:text-[#F4F1E8]';

  const barClass =
    tone === 'gold'
      ? 'bg-[#D9A85B]'
      : tone === 'warning'
      ? 'bg-[#D97706]'
      : 'bg-[#287C68]';

  const iconWrapClass =
    tone === 'gold'
      ? 'bg-[#D9A85B]/16 text-[#A97524] dark:text-[#D9A85B]'
      : tone === 'warning'
      ? 'bg-amber-500/12 text-[#B45309] dark:text-[#F59E0B]'
      : 'bg-[#E3EAE3] dark:bg-[#1E3D3A] text-[#287C68] dark:text-[#7FD1B9]';

  return (
    <div className="bg-white dark:bg-[#142C2B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,44,43,0.03),0_8px_20px_-16px_rgba(20,44,43,0.12)] transition-transform duration-200 hover:-translate-y-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#263A35]/70 dark:text-[#E3EAE3]/68 truncate">
          {label}
        </span>
        {icon && (
          <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconWrapClass}`}>
            {icon}
          </span>
        )}
      </div>
      <div className={`mt-2.5 font-display text-2xl sm:text-[26px] font-bold tabular-nums leading-none ${valueClass}`}>
        {value}
      </div>
      {typeof progress === 'number' && (
        <div className="mt-3 h-1.5 w-full rounded-full bg-[#E3EAE3] dark:bg-[#0E1F1E] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barClass}`}
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      )}
      {meta && (
        <div className="mt-2 text-xs text-[#263A35]/62 dark:text-[#E3EAE3]/58 truncate">
          {meta}
        </div>
      )}
    </div>
  );
}

export const inputCls =
  'w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] dark:bg-[#0E1F1E] border border-[#142C2B]/14 dark:border-[#E3EAE3]/14 text-sm text-[#142C2B] dark:text-[#F4F1E8] placeholder:text-[#263A35]/45 dark:placeholder:text-[#E3EAE3]/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#287C68]/40 focus:border-[#287C68] transition-colors';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#287C68] hover:bg-[#206655] active:scale-[0.99] text-white text-sm font-medium shadow-[0_1px_2px_rgba(20,44,43,0.12),0_4px_12px_-4px_rgba(40,124,104,0.4)] transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#287C68]/50 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#1A3533] border border-[#142C2B]/14 dark:border-[#E3EAE3]/14 hover:bg-[#E3EAE3]/70 dark:hover:bg-[#224340] active:scale-[0.99] text-[#142C2B] dark:text-[#F4F1E8] text-sm font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#287C68]/40 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer';

export const btnGoldCls =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D9A85B] hover:bg-[#C5954A] active:scale-[0.99] text-[#142C2B] text-sm font-semibold shadow-[0_1px_2px_rgba(20,44,43,0.12),0_4px_14px_-4px_rgba(217,168,91,0.45)] transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9A85B]/60 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer';
