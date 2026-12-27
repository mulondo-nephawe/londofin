'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { complianceApi } from '@/lib/api';
import { Card, Badge, Table, Mono, loanStatusBadge } from '@/components/ui/StatCard';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Check, AlertCircle, ArrowUpRight } from 'lucide-react';

// ─── Loan Pipeline ────────────────────────────────────────────
interface PipelineStage {
  loan_status: string;
  count: string;
  total: string;
}

export function LoanPipeline({ pipeline, loading }: { pipeline?: PipelineStage[]; loading?: boolean }) {
  const stages = [
    { key: 'PENDING', label: 'Applications' },
    { key: 'APPROVED', label: 'Approved' },
    { key: 'ACTIVE', label: 'Active' },
    { key: 'ARREARS', label: 'Arrears' },
    { key: 'CLOSED', label: 'Closed' },
  ];

  const getStage = (key: string) => pipeline?.find((p) => p.loan_status === key);

  return (
    <Card title="Loan Pipeline" subtitle="Live volume distribution across origination and repayment stages">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {stages.map(({ key, label }) => {
          const s = getStage(key);
          const count = Number(s?.count || 0);
          return (
            <Link
              key={key}
              href={`/loans?status=${key}`}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 transition hover:border-[var(--border-secondary)]"
            >
              <div className="text-2xl font-semibold tabular-nums leading-none text-[var(--text)]">
                {loading ? '—' : count}
              </div>
              <div className="mt-2 text-xs font-medium text-[var(--text2)]">{label}</div>
              <div className="mt-1 font-mono text-xs tabular-nums text-[var(--text3)]">
                {s ? formatCurrency(Number(s.total)) : 'R 0.00'}
              </div>
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-[var(--bg4)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                  style={{ width: `${Math.min(100, count * 10)}%` }}
                />
              </div>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

// ─── Recent Loans ─────────────────────────────────────────────
interface RecentLoan {
  id: string;
  loan_ref: string;
  borrower_name: string;
  principal_amount: number;
  loan_status: string;
  created_at: string;
}

export function RecentLoans({ loans, loading }: { loans?: RecentLoan[]; loading?: boolean }) {
  const rows = (loans || []).map((l) => [
    <Link
      key={l.id}
      href={`/loans/${l.id}`}
      className="font-mono text-xs font-semibold text-[var(--text)] underline-offset-4 hover:underline"
    >
      {l.loan_ref}
    </Link>,
    <span key="name" className="font-medium text-[var(--text)]">
      {l.borrower_name}
    </span>,
    <Mono key="amt" className="text-[var(--text)]">
      {formatCurrency(l.principal_amount)}
    </Mono>,
    <Badge key="s" variant={loanStatusBadge(l.loan_status)}>
      {l.loan_status}
    </Badge>,
    <span key="d" className="text-xs text-[var(--text3)]">
      {formatDate(l.created_at)}
    </span>,
  ]);

  return (
    <Card
      title="Recent Applications"
      subtitle="Latest credit agreements entering underwriting"
      action={
        <Link href="/loans" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text)] hover:underline">
          View all
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <Table
        headers={['Ref', 'Borrower', 'Amount', 'Status', 'Date']}
        rows={rows}
        loading={loading}
        emptyMsg="No loan applications recorded yet."
      />
    </Card>
  );
}

// ─── Compliance Widget ────────────────────────────────────────
export function ComplianceWidget() {
  const { data } = useQuery({
    queryKey: ['compliance-summary'],
    queryFn: () => complianceApi.summary().then((r) => r.data),
    refetchInterval: 120_000,
  });

  const items = [
    {
      label: 'Form 39 — Statistical Return (Reg 64)',
      detail: data?.pendingForm39 ? 'Pending review (Annual 15 Feb / Quarterly > R15M)' : 'Up to date',
      status: data?.pendingForm39 ? ('warn' as const) : ('ok' as const),
    },
    {
      label: 'Form 40 — Annual Financial Return (Reg 65)',
      detail: data?.lastForm40 ? `Submitted ${formatDate(data.lastForm40.submitted_at)}` : 'Due within 6 months of financial year-end',
      status: data?.lastForm40 ? ('ok' as const) : ('warn' as const),
    },
    {
      label: 'NCR Annual Registration Renewal',
      detail: 'Statutory renewal fee due by 31 July annually',
      status: 'ok' as const,
    },
    {
      label: 'SACRRA L700v2 Bureau Reporting',
      detail: 'Monthly credit bureau submission scheduled',
      status: 'ok' as const,
    },
    {
      label: 'Debt Counselling Register (NCA S86)',
      detail: `${data?.stats?.debtCounsellingCount ?? 0} accounts currently under debt review`,
      status: (data?.stats?.debtCounsellingCount ?? 0) > 0 ? ('warn' as const) : ('ok' as const),
    },
  ];

  return (
    <Card
      title="NCR Statutory Compliance"
      subtitle="South African National Credit Regulator filing calendar"
      action={
        <Link href="/compliance" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text)] hover:underline">
          Open Centre
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <div className="divide-y divide-[var(--border-muted)]">
        {items.map(({ label, detail, status }) => (
          <div key={label} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-[var(--text)]">
              {status === 'ok' ? <Check className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium text-[var(--text)]">{label}</div>
              <div className="truncate text-xs text-[var(--text3)]">{detail}</div>
            </div>
            <Badge variant={status}>{status === 'ok' ? 'On Track' : 'Review'}</Badge>
          </div>
        ))}
      </div>
    </Card>
  );
}
