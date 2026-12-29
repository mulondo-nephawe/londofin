'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { fraudApi } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Eye } from 'lucide-react';

export default function FraudGuardPage() {
  const { data: checks = [], isLoading } = useQuery({
    queryKey: ['fraud-checks-list'],
    queryFn: () => fraudApi.checks().then((r) => r.data),
  });

  const list: any[] = Array.isArray(checks) ? checks : [];
  const rows = list.map((c: any) => [
    c.borrower_id ? (
      <Link key="b" href={`/borrowers/${c.borrower_id}`} className="font-medium text-[var(--text)] hover:underline">
        {c.borrower_name || 'View Client'}
      </Link>
    ) : (
      c.borrower_name || '—'
    ),
    <Badge key="t" variant="gray">{c.check_type}</Badge>,
    <Mono key="s">{c.score !== null && c.score !== undefined ? `${c.score}%` : '—'}</Mono>,
    <Badge key="r" variant={c.result === 'PASS' ? 'ok' : c.result === 'REVIEW' || c.result === 'WARN' ? 'warn' : 'err'}>
      {c.result}
    </Badge>,
    <Mono key="d">{formatDate(c.checked_at)}</Mono>,
    <div key="det" className="max-w-[260px] truncate text-[11px] text-[var(--text3)]">
      {typeof c.details === 'string' ? c.details : JSON.stringify(c.details)}
    </div>,
    c.borrower_id ? (
      <Link key="act" href={`/borrowers/${c.borrower_id}`}>
        <Btn size="sm" variant="secondary">
          <Eye className="h-3 w-3" />
          Inspect
        </Btn>
      </Link>
    ) : (
      '—'
    ),
  ]);

  const failChecks = list.filter((c: any) => ['FAIL', 'REVIEW', 'WARN', 'FLAGGED'].includes(String(c.result).toUpperCase()));

  return (
    <AppShell
      title="Fraud Guard Monitoring"
      subtitle="Automated bank statement behavioural scoring, gambling/NSF detection, abandoned-offer locks, and DHA identity screening"
    >
      <Alert variant="danger">
        <span>
          Fraud Guard intercepts identity theft, statement tampering, high-risk gambling patterns, and abandoned approved credit offers (triggering mandatory 30-day cooling-off locks).
        </span>
      </Alert>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Risk Flags / Intercepts" value={failChecks.length} sub="Requires underwriter review" loading={isLoading} />
        <StatCard label="Total Screenings" value={list.length} sub="Identity + Statement checks" loading={isLoading} />
        <StatCard label="Anti-Fraud Lock Policy" value="30 Days" sub="On abandoned approved offers" />
        <StatCard label="Statement Scanner" value="Active" sub="Gambling, NSF & debt flags" />
      </div>

      <Card title="Security Screening Logs">
        <Table
          headers={['Client', 'Check Type', 'Risk Score', 'Result', 'Screened Date', 'Signals', 'Action']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No fraud checks recorded yet."
        />
      </Card>
    </AppShell>
  );
}
