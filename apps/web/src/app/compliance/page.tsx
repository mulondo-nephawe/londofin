'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { complianceApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';

export default function ComplianceCentrePage() {
  const qc = useQueryClient();

  const { data: summary, isLoading: isSummaryLoading } = useQuery({
    queryKey: ['compliance-summary-full'],
    queryFn: () => complianceApi.summary().then(r => r.data),
  });

  const { data: submissions, isLoading: isSubmissionsLoading } = useQuery({
    queryKey: ['compliance-submissions'],
    queryFn: () => complianceApi.submissions().then(r => r.data),
  });

  const { data: assurance, isLoading: isAssuranceLoading } = useQuery({
    queryKey: ['compliance-assurance'],
    queryFn: () => complianceApi.assuranceList().then(r => r.data),
  });

  const recordAssuranceMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => complianceApi.assuranceCreate(data),
    onSuccess: () => {
      toast.success('Assurance Engagement Letter recorded');
      qc.invalidateQueries({ queryKey: ['compliance-assurance'] });
    },
    onError: () => toast.error('Failed to record assurance letter'),
  });

  const handleRecordMockAssurance = () => {
    recordAssuranceMut.mutate({
      financialYear: `${new Date().getFullYear()}`,
      auditorFirm: 'PwC South Africa',
      standard: 'ISAE 3000',
      yearEndDate: new Date(new Date().getFullYear(), 2, 28).toISOString().split('T')[0],
      signedDate: new Date().toISOString().split('T')[0],
      ncaSections: ['S40', 'S60', 'S69', 'S81', 'S93']
    });
  };

  const subRows = (submissions || []).map((s: any) => [
    <Mono key="t">{s.form_type}</Mono>,
    `${formatDate(s.period_start)} to ${formatDate(s.period_end)}`,
    s.ncr_reference ? <Mono key="r" color="var(--accent)">{s.ncr_reference}</Mono> : '–',
    s.submitted_at ? formatDate(s.submitted_at) : '–',
    <Badge key="st" variant={s.status === 'SUBMITTED' ? 'ok' : s.status === 'DRAFT' ? 'warn' : 'gray'}>{s.status}</Badge>
  ]);

  const assRows = (assurance || []).map((a: any) => [
    a.financial_year,
    a.auditor_firm,
    a.standard,
    a.year_end_date ? formatDate(a.year_end_date) : '–',
    a.signed_date ? formatDate(a.signed_date) : '–',
    <div key="sec" style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {(a.nca_sections || []).map((sec: string) => (
        <span key={sec} style={{ fontSize: 9, background: 'rgba(255,255,255,.05)', padding: '2px 6px', borderRadius: 4, }}>{sec}</span>
      ))}
    </div>,
    <Badge key="stat" variant={a.is_active ? 'ok' : 'gray'}>{a.is_active ? 'COMPLIANT' : 'EXPIRED'}</Badge>
  ]);

  return (
    <AppShell title="NCR Compliance Centre">
      <Alert variant="info">
        <span>As a registered South African Credit Provider (NCR), you are audited annually for compliance under ISAE 3000 (limited assurance). Monthly Form 40 returns, quarterly Form 39 returns, and monthly SACRRA L700v2 reporting are required to maintain registration.</span>
      </Alert>

      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="Form 40 (Monthly)" value={summary?.lastForm40 ? 'Submitted' : 'Draft Ready'} sub={summary?.lastForm40 ? `Ref: ${summary.lastForm40.ncr_reference.substring(0, 15)}…` : 'Due by 28th'} color={summary?.lastForm40 ? 'green' : 'amber'} loading={isSummaryLoading} />
        <StatCard label="Form 39 (Quarterly)" value={summary?.pendingForm39 ? 'Action Needed' : 'Completed'} sub={summary?.pendingForm39 ? 'Draft statistical return ready' : 'Current quarter clear'} color={summary?.pendingForm39 ? 'amber' : 'green'} loading={isSummaryLoading} />
        <StatCard label="Assurance Audit" value={assurance?.length ? 'Compliant' : 'Auditor Required'} sub={assurance?.[0] ? `ISAE 3000: ${assurance[0].auditor_firm}` : 'No engagement recorded'} color={assurance?.length ? 'green' : 'red'} loading={isAssuranceLoading} />
        <StatCard label="Debt Counselling" value={`${summary?.stats?.debtCounsellingCount ?? 0} accounts`} sub="Flagged under NCA S86" color="purple" loading={isSummaryLoading} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
        <Card title="NCR Submissions History" action={<Link href="/compliance/forms" style={{ fontSize: 11, color: 'var(--accent)', textDecoration: 'none' }}>Submit Forms →</Link>}>
          <Table
            headers={['Form Type', 'Reporting Period', 'NCR Reference', 'Submitted At', 'Status']}
            rows={subRows}
            loading={isSubmissionsLoading}
            emptyMsg="No NCR submissions recorded yet."
          />
        </Card>

        <Card title="ISAE 3000 Assurance Engagement Audit" action={
          <Btn size="sm" variant="primary" onClick={handleRecordMockAssurance} disabled={recordAssuranceMut.isPending}>
            Record Audit Letter
          </Btn>
        }>
          <Table
            headers={['FY', 'Auditor Firm', 'Standard', 'Year End', 'Signed Date', 'Sections Checked', 'Status']}
            rows={assRows}
            loading={isAssuranceLoading}
            emptyMsg="No annual assurance letters registered yet."
          />
        </Card>
      </div>
    </AppShell>
  );
}
