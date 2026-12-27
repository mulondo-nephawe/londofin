'use client';

import React from 'react';
import clsx from 'clsx';
import { twMerge } from 'tailwind-merge';

interface StatCardProps {
  label: string;
  value: string | number | undefined;
  sub?: string;
  color?: string;
  change?: string;
  changeDir?: 'up' | 'down';
  loading?: boolean;
}

export function StatCard({ label, value, sub, change, changeDir, loading }: StatCardProps) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-6 transition-colors hover:border-[var(--border-secondary)]">
      <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text3)]">
        {label}
      </div>

      {loading ? (
        <div className="mt-3 h-8 w-2/3 animate-pulse rounded bg-[var(--bg3)]" />
      ) : (
        <div className="mt-3 text-[28px] font-semibold tracking-tight tabular-nums leading-none text-[var(--text)]">
          {value ?? '—'}
        </div>
      )}

      {sub && <div className="mt-2.5 text-xs text-[var(--text3)]">{sub}</div>}

      {change && (
        <div className="mt-3 inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg3)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text2)]">
          <span>{changeDir === 'down' ? '-' : '+'}</span>
          <span>{change}</span>
        </div>
      )}
    </div>
  );
}

// ─── Institutional Monochrome Badge ───────────────────────────
type BadgeVariant = 'ok' | 'warn' | 'err' | 'info' | 'purple' | 'gray';

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  ok: 'border-[var(--border-secondary)] bg-[var(--bg2)] text-[var(--text)]',
  warn: 'border-[var(--border-secondary)] bg-[var(--bg2)] text-[var(--text)]',
  err: 'border-[var(--border-secondary)] bg-[var(--bg2)] text-[var(--text)]',
  info: 'border-[var(--border)] bg-[var(--bg3)] text-[var(--text2)]',
  purple: 'border-[var(--border)] bg-[var(--bg3)] text-[var(--text2)]',
  gray: 'border-[var(--border)] bg-transparent text-[var(--text3)]',
};

const DOT_COLOR_CLASSES: Record<BadgeVariant, string> = {
  ok: 'bg-emerald-600',
  warn: 'bg-amber-500',
  err: 'bg-red-600',
  info: 'bg-neutral-500',
  purple: 'bg-neutral-500',
  gray: 'bg-neutral-400',
};

export function Badge({ children, variant = 'info' }: { children: React.ReactNode; variant?: BadgeVariant }) {
  return (
    <span
      className={twMerge(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em]',
        BADGE_CLASSES[variant]
      )}
    >
      <span className={clsx('h-2 w-2 rounded-full shrink-0', DOT_COLOR_CLASSES[variant])} />
      {children}
    </span>
  );
}

export function loanStatusBadge(status: string): BadgeVariant {
  const map: Record<string, BadgeVariant> = {
    ACTIVE: 'ok',
    PENDING: 'warn',
    APPROVED: 'info',
    ARREARS: 'err',
    WRITTEN_OFF: 'err',
    CLOSED: 'gray',
    DECLINED: 'err',
  };
  return map[status] || 'gray';
}

// ─── Card ─────────────────────────────────────────────────────
export function Card({
  children,
  title,
  subtitle,
  action,
  className,
  style,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={twMerge('rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-6', className)}
      style={style}
    >
      {(title || action) && (
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            {title && (
              <h2 className="text-sm font-semibold tracking-tight text-[var(--text)]">{title}</h2>
            )}
            {subtitle && <p className="mt-0.5 text-xs text-[var(--text3)]">{subtitle}</p>}
          </div>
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
  primary: 'bg-[var(--accent)] text-[var(--bg)] hover:opacity-90 font-medium',
  secondary:
    'bg-[var(--bg2)] border border-[var(--border-secondary)] text-[var(--text)] hover:bg-[var(--bg3)] font-medium',
  danger: 'bg-[var(--text)] text-[var(--bg)] hover:opacity-85 font-medium',
  ghost: 'bg-transparent text-[var(--text2)] hover:bg-[var(--bg3)] hover:text-[var(--text)] font-medium',
};

const BTN_SIZES = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-xs',
};

export function Btn({
  children,
  onClick,
  variant = 'secondary',
  size = 'md',
  disabled,
  type = 'button',
  className,
  style,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: BtnVariant;
  size?: 'sm' | 'md';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={twMerge(
        'inline-flex cursor-pointer select-none items-center justify-center gap-2 rounded-lg transition disabled:cursor-not-allowed disabled:opacity-40',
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
export function Table({
  headers,
  rows,
  loading,
  emptyMsg = 'No records found.',
}: {
  headers: string[];
  rows: (React.ReactNode | string | number)[][];
  loading?: boolean;
  emptyMsg?: string;
}) {
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[var(--border)]">
            {headers.map((h) => (
              <th
                key={h}
                className="whitespace-nowrap px-4 py-3.5 text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text3)] first:pl-0 last:pr-0"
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
                  <td key={j} className="px-4 py-4 first:pl-0 last:pr-0">
                    <div className="h-3.5 w-2/3 rounded bg-[var(--bg3)]" />
                  </td>
                ))}
              </tr>
            ))
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="py-12 text-center text-xs text-[var(--text3)]">
                {emptyMsg}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr key={i} className="transition-colors hover:bg-[var(--bg3)]/50">
                {row.map((cell, j) => (
                  <td
                    key={j}
                    className="px-4 py-4 align-middle text-[13px] text-[var(--text2)] first:pl-0 last:pr-0"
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
export function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={twMerge('flex flex-col gap-1.5', className)}>
      <label className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text3)]">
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
  borderRadius: '8px',
  padding: '10px 14px',
  color: 'var(--text)',
  fontSize: '13px',
  fontFamily: 'inherit',
  outline: 'none',
  transition: 'border-color 0.15s ease',
};

// ─── Alert ────────────────────────────────────────────────────
export function Alert({
  children,
  className,
}: {
  children: React.ReactNode;
  variant?: 'info' | 'warn' | 'danger' | 'success';
  className?: string;
}) {
  return (
    <div
      className={twMerge(
        'flex items-start gap-3 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg3)] p-4 text-xs leading-relaxed text-[var(--text)]',
        className
      )}
    >
      {children}
    </div>
  );
}

// ─── Mono / Tabular Numeral ───────────────────────────────────
export function Mono({
  children,
  color,
  className,
}: {
  children: React.ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span
      className={twMerge('font-mono text-xs font-medium tabular-nums tracking-tight', className)}
      style={{ color: color || 'inherit' }}
    >
      {children}
    </span>
  );
}
