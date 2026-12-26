'use client';
import React from 'react';
import clsx from 'clsx';
import { twMerge } from 'tailwind-merge';

const COLOR_MAP: Record<string, string> = {
  cyan: 'text-[var(--accent)] from-[var(--accent)]/10 to-transparent border-[var(--accent)]/10',
  green: 'text-[var(--green)] from-[var(--green)]/10 to-transparent border-[var(--green)]/10',
  amber: 'text-[var(--amber)] from-[var(--amber)]/10 to-transparent border-[var(--amber)]/10',
  red: 'text-[var(--red)] from-[var(--red)]/10 to-transparent border-[var(--red)]/10',
  purple: 'text-[var(--purple)] from-[var(--purple)]/10 to-transparent border-[var(--purple)]/10',
};

interface StatCardProps {
  label: string;
  value: string | number | undefined;
  sub?: string;
  color?: string;
  change?: string;
  changeDir?: 'up' | 'down';
  loading?: boolean;
}

export function StatCard({ label, value, sub, color = 'cyan', change, changeDir, loading }: StatCardProps) {
  const colorClass = COLOR_MAP[color] || 'text-[var(--accent)] from-[var(--accent)]/10 to-transparent border-[var(--accent)]/10';
  
  return (
    <div className="bg-[var(--bg2)] border border-[var(--border)] rounded-xl p-5 relative overflow-hidden transition-all duration-200 group shadow-sm hover:border-[var(--border-secondary)]">
      {/* Decorative colored glow corner */}
      <div className={twMerge('absolute top-0 right-0 w-20 h-20 bg-gradient-to-bl opacity-10 blur-lg rounded-full group-hover:scale-125 transition-transform duration-300', colorClass.split(' ')[1])} />
      
      <div className="text-[10px] text-slate-400 font-extrabold uppercase tracking-widest mb-2.5">
        {label}
      </div>

      {loading ? (
        <div className="h-8 bg-slate-800/50 rounded-lg animate-pulse w-2/3" />
      ) : (
        <div className={twMerge('text-2xl font-black font-sans tracking-tight leading-none', colorClass.split(' ')[0])}>
          {value ?? '–'}
        </div>
      )}

      {sub && <div className="text-[10px] text-slate-500 font-bold mt-2">{sub}</div>}
      
      {change && (
        <div className={clsx(
          'inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-lg mt-2 border',
          changeDir === 'up' 
            ? 'bg-emerald-500/5 border-emerald-500/15 text-emerald-400' 
            : 'bg-red-500/5 border-red-500/15 text-red-400'
        )}>
          {changeDir === 'up' ? '↑' : '↓'} {change}
        </div>
      )}
    </div>
  );
}

// ─── Badge / Pill ─────────────────────────────────────────────
type BadgeVariant = 'ok' | 'warn' | 'err' | 'info' | 'purple' | 'gray';

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  ok: 'bg-[var(--badge-ok-bg)] border-[var(--border)] text-[var(--badge-ok-text)]',
  warn: 'bg-[var(--badge-warn-bg)] border-[var(--border)] text-[var(--badge-warn-text)]',
  err: 'bg-[var(--badge-err-bg)] border-[var(--border)] text-[var(--badge-err-text)]',
  info: 'bg-[var(--badge-info-bg)] border-[var(--border)] text-[var(--badge-info-text)]',
  purple: 'bg-[var(--badge-purple-bg)] border-[var(--border)] text-[var(--badge-purple-text)]',
  gray: 'bg-[var(--badge-gray-bg)] border-[var(--border)] text-[var(--badge-gray-text)]',
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  ok: 'bg-[var(--badge-ok-text)]',
  warn: 'bg-[var(--badge-warn-text)]',
  err: 'bg-[var(--badge-err-text)]',
  info: 'bg-[var(--badge-info-text)]',
  purple: 'bg-[var(--badge-purple-text)]',
  gray: 'bg-[var(--badge-gray-text)]',
};

export function Badge({ children, variant = 'info' }: { children: React.ReactNode; variant?: BadgeVariant }) {
  return (
    <span className={twMerge(
      'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-widest border shadow-sm',
      BADGE_CLASSES[variant]
    )}>
      <span className={twMerge('w-1 h-1 rounded-full', DOT_CLASSES[variant])} />
      {children}
    </span>
  );
}

// ─── Loan status → badge variant ─────────────────────────────
export function loanStatusBadge(status: string): BadgeVariant {
  const map: Record<string, BadgeVariant> = {
    ACTIVE: 'ok', PENDING: 'warn', APPROVED: 'info', ARREARS: 'err',
    WRITTEN_OFF: 'err', CLOSED: 'gray', DECLINED: 'err',
  };
  return map[status] || 'gray';
}

// ─── Card ─────────────────────────────────────────────────────
export function Card({ children, title, action, className, style }: { children: React.ReactNode; title?: string; action?: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div 
      className={twMerge(
        'bg-[var(--bg2)] border border-[var(--border)] rounded-xl p-6 shadow-sm relative',
        className
      )}
      style={style}
    >
      {(title || action) && (
        <div className="flex items-center justify-between mb-5">
          {title && (
            <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest">
              {title}
            </div>
          )}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

// ─── Button ───────────────────────────────────────────────────
type BtnVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const BTN_CLASSES: Record<BtnVariant, string> = {
  primary: 'bg-[var(--accent)] hover:opacity-90 text-[var(--bg)] font-bold shadow-sm active:scale-[0.98] transition-all',
  secondary: 'bg-[var(--bg)] border border-[var(--border-secondary)] hover:bg-[var(--bg3)] text-[var(--text2)] hover:text-[var(--text)] font-semibold active:scale-[0.98] transition-all',
  danger: 'bg-red-600 hover:bg-red-700 text-white font-bold active:scale-[0.98] transition-all',
  ghost: 'hover:bg-[var(--bg3)] text-[var(--text2)] hover:text-[var(--text)] font-semibold transition-all',
};

const BTN_SIZES = {
  sm: 'px-3 py-1.5 text-[10px] tracking-wider uppercase',
  md: 'px-4 py-2.5 text-xs font-bold uppercase tracking-wider',
};

export function Btn({ children, onClick, variant = 'secondary', size = 'md', disabled, type = 'button', className, style }: {
  children: React.ReactNode; onClick?: () => void; variant?: BtnVariant;
  size?: 'sm' | 'md'; disabled?: boolean; type?: 'button' | 'submit';
  className?: string; style?: React.CSSProperties;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={twMerge(
        'rounded-xl cursor-pointer font-sans transition-all duration-150 inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed select-none',
        BTN_CLASSES[variant],
        BTN_SIZES[size],
        className
      )}
      style={style}
    >
      {children}
    </button>
  );
}

// ─── Table ────────────────────────────────────────────────────
export function Table({ headers, rows, loading, emptyMsg = 'No records found' }: {
  headers: string[];
  rows: (React.ReactNode | string | number)[][];
  loading?: boolean;
  emptyMsg?: string;
}) {
  return (
    <div className="overflow-x-auto w-full">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[var(--border)]">
            {headers.map(h => (
              <th 
                key={h} 
                className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest p-4 whitespace-nowrap"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-muted)]">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <tr key={i} className="animate-pulse">
                {headers.map((_, j) => (
                  <td key={j} className="p-4">
                    <div className="h-3 bg-[var(--bg3)] rounded w-2/3" />
                  </td>
                ))}
              </tr>
            ))
          ) : rows.length === 0 ? (
            <tr>
              <td 
                colSpan={headers.length} 
                className="p-8 text-center text-slate-500 font-semibold text-xs leading-relaxed"
              >
                {emptyMsg}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr key={i} className="hover:bg-[var(--bg3)]/40 transition-colors duration-150">
                {row.map((cell, j) => (
                  <td 
                    key={j} 
                    className="p-4 text-xs font-semibold text-[var(--text2)] vertical-align-middle"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

// ─── Input / FormField ────────────────────────────────────────
export function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={twMerge('flex flex-col gap-1.5', className)}>
      <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest">
        {label}
      </label>
      {children}
    </div>
  );
}

export const inputStyle: React.CSSProperties = {
  width: '100%',
  backgroundColor: 'var(--bg2)',
  border: '1px solid var(--border-secondary)',
  borderRadius: '10px',
  padding: '10px 14px',
  color: 'var(--text)',
  fontSize: '12.5px',
  fontFamily: 'inherit',
  fontWeight: 600,
  outline: 'none',
  transition: 'all 0.2s',
};

// ─── Alert ────────────────────────────────────────────────────
const ALERT_CLASSES = {
  info: 'bg-[var(--alert-info-bg)] border-[var(--alert-info-border)] text-[var(--alert-info-text)]',
  warn: 'bg-[var(--alert-warn-bg)] border-[var(--alert-warn-border)] text-[var(--alert-warn-text)]',
  danger: 'bg-[var(--alert-danger-bg)] border-[var(--alert-danger-border)] text-[var(--alert-danger-text)]',
  success: 'bg-[var(--alert-success-bg)] border-[var(--alert-success-border)] text-[var(--alert-success-text)]',
};

export function Alert({ children, variant = 'info', className }: { children: React.ReactNode; variant?: 'info' | 'warn' | 'danger' | 'success'; className?: string }) {
  return (
    <div className={twMerge(
      'p-4 rounded-xl border text-xs font-semibold leading-relaxed flex items-start gap-3 shadow-sm',
      ALERT_CLASSES[variant],
      className
    )}>
      {children}
    </div>
  );
}

// ─── Mono value ───────────────────────────────────────────────
export function Mono({ children, color, className }: { children: React.ReactNode; color?: string; className?: string }) {
  return (
    <span 
      className={twMerge('font-sans font-semibold tabular-nums text-xs tracking-tight', className)} 
      style={{ color: color || 'inherit' }}
    >
      {children}
    </span>
  );
}
