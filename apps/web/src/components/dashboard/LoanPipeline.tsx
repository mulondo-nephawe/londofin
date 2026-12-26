'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { complianceApi } from '@/lib/api';
import { Card, Badge, Table, Mono, loanStatusBadge } from '@/components/ui/StatCard';
import { formatCurrency, formatDate } from '@/lib/utils';

// ─── Loan Pipeline ────────────────────────────────────────────
interface PipelineStage { loan_status: string; count: string; total: string; }

export function LoanPipeline({ pipeline, loading }: { pipeline?: PipelineStage[]; loading?: boolean }) {
  const stages = [
    { key: 'PENDING', label: 'Applications', color: '#7A92B0' },
    { key: 'APPROVED', label: 'Approved', color: '#00D4FF' },
    { key: 'ACTIVE', label: 'Active', color: '#00E676' },
    { key: 'ARREARS', label: 'Arrears', color: '#FFB300' },
    { key: 'CLOSED', label: 'Closed', color: '#3D5068' },
  ];

  const getStage = (key: string) => pipeline?.find(p => p.loan_status === key);

  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 10 }}>Loan Pipeline</div>
      <div style={{ display: 'flex', gap: 10 }}>
        {stages.map(({ key, label, color }) => {
          const s = getStage(key);
          return (
            <Link key={key} href={`/loans?status=${key}`} style={{ flex: 1, background: 'var(--bg2)', border: `1px solid rgba(255,255,255,.07)`, borderRadius: 10, padding: '11px 13px', textDecoration: 'none', transition: 'border .12s' }}>
              <div style={{ fontSize: 20, fontWeight: 700,  color, lineHeight: 1 }}>
                {loading ? '–' : s?.count || '0'}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text2)', marginTop: 3 }}>{label}</div>
              <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 3, }}>
                {s ? formatCurrency(Number(s.total)) : 'R 0'}
              </div>
              <div style={{ height: 3, background: 'var(--bg4)', borderRadius: 2, marginTop: 8, overflow: 'hidden' }}>
                <div style={{ height: '100%', background: color, width: s ? `${Math.min(100, Number(s.count) * 10)}%` : '0%', borderRadius: 2, transition: 'width .5s' }} />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ─── Recent Loans ─────────────────────────────────────────────
interface RecentLoan { id: string; loan_ref: string; borrower_name: string; principal_amount: number; loan_status: string; created_at: string; }

export function RecentLoans({ loans, loading }: { loans?: RecentLoan[]; loading?: boolean }) {
  const rows = (loans || []).map(l => [
    <Link key={l.id} href={`/loans/${l.id}`} style={{ color: '#00D4FF', textDecoration: 'none',  fontSize: 11 }}>{l.loan_ref}</Link>,
    l.borrower_name,
    <Mono key="amt" color="#E2EAF4">{formatCurrency(l.principal_amount)}</Mono>,
    <Badge key="s" variant={loanStatusBadge(l.loan_status)}>{l.loan_status}</Badge>,
    <span key="d" style={{ color: 'var(--text3)', fontSize: 11 }}>{formatDate(l.created_at)}</span>,
  ]);

  return (
    <Card title="Recent Applications">
      <Table headers={['Ref', 'Borrower', 'Amount', 'Status', 'Date']} rows={rows} loading={loading} emptyMsg="No applications yet" />
    </Card>
  );
}

// ─── Compliance Widget ────────────────────────────────────────
export function ComplianceWidget() {
  const { data } = useQuery({
    queryKey: ['compliance-summary'],
    queryFn: () => complianceApi.summary().then(r => r.data),
    refetchInterval: 120_000,
  });

  const items = [
    { label: 'Form 40 — Monthly Return', detail: data?.lastForm40 ? `Submitted ${formatDate(data.lastForm40.submitted_at)}` : 'Not yet submitted', status: data?.lastForm40 ? 'ok' as const : 'warn' as const },
    { label: 'Form 39 — Statistical Return', detail: data?.pendingForm39 ? `Due — review required` : 'No pending submission', status: data?.pendingForm39 ? 'warn' as const : 'ok' as const },
    { label: 'SACRRA L700v2', detail: 'Auto-export scheduled end of month', status: 'ok' as const },
    { label: 'Debt Counselling Register', detail: `${data?.stats?.debtCounsellingCount ?? 0} accounts under DC`, status: (data?.stats?.debtCounsellingCount ?? 0) > 0 ? 'warn' as const : 'ok' as const },
  ];

  return (
    <Card title="NCR Compliance" action={<Link href="/compliance" style={{ fontSize: 11, color: '#00D4FF', textDecoration: 'none' }}>View all →</Link>}>
      {items.map(({ label, detail, status }) => (
        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: '1px solid rgba(0,212,255,.06)' }}>
          <div style={{ width: 28, height: 28, borderRadius: 7, background: status === 'ok' ? 'rgba(0,230,118,.1)' : 'rgba(255,179,0,.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: status === 'ok' ? '#00E676' : '#FFB300', flexShrink: 0 }}>
            {status === 'ok' ? '✓' : '!'}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, fontWeight: 500 }}>{label}</div>
            <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 1 }}>{detail}</div>
          </div>
          <Badge variant={status}>{status === 'ok' ? 'On Track' : 'Review'}</Badge>
        </div>
      ))}
    </Card>
  );
}
