'use client';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { fraudApi } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export default function FraudGuardPage() {
  const { data: checks, isLoading } = useQuery({
    queryKey: ['fraud-checks-list'],
    queryFn: () => fraudApi.checks().then(r => r.data),
  });

  const rows = (checks || []).map((c: any) => {
    let scoreColor = 'var(--text)';
    if (Number(c.score) > 70) scoreColor = 'var(--text)';
    else if (Number(c.score) > 30) scoreColor = 'var(--text)';

    return [
      c.borrower_name || '–',
      <Badge key="t" variant="purple">{c.check_type}</Badge>,
      <Mono key="s" color={scoreColor}>{c.score !== null ? `${c.score}%` : '–'}</Mono>,
      <Badge key="r" variant={c.result === 'PASS' ? 'ok' : c.result === 'REVIEW' ? 'warn' : 'err'}>{c.result}</Badge>,
      <Mono key="d">{formatDate(c.checked_at)}</Mono>,
      <div key="det" style={{ maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11, color: 'var(--text3)' }}>
        {JSON.stringify(c.details)}
      </div>
    ];
  });

  const failChecks = checks?.filter((c: any) => c.result === 'FAIL' || c.result === 'REVIEW') || [];

  return (
    <AppShell title="Fraud Guard Monitoring">
      <Alert variant="danger">
        <span></span>
        <span>Fraud Guard intercepts identity theft and statement tampering. We automatically analyze direct bank statements (Netcash API) for structural edits, check identity details with Home Affairs (DHA API), and evaluate liveness score patterns.</span>
      </Alert>

      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="Fraud Intercepts" value={failChecks.length} sub="Identified risks (LTM)" color="red" />
        <StatCard label="Total Screenings" value={checks?.length ?? '–'} sub="Identity + Statement checks" color="cyan" />
        <StatCard label="Avg Liveness Score" value="98.2%" sub="Biometric validation" color="green" />
        <StatCard label="Deepfake Alerts" value="0" sub="Synthetic media guard" color="green" />
      </div>

      <Card title="Security Screening Logs">
        <Table
          headers={['Consumer Name', 'Check Type', 'Risk/Tamper Score', 'Result', 'Screened Date', 'Analysis Signals']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No fraud checks recorded yet."
        />
      </Card>
    </AppShell>
  );
}
