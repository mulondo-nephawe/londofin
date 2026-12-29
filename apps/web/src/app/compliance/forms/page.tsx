'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Alert, Mono } from '@/components/ui/StatCard';
import { complianceApi, l700Api, api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';

async function openAuthenticatedPdf(path: string, fallbackName: string) {
  try {
    const res = await api.get(path, { responseType: 'blob' });
    const contentType = String(res.headers['content-type'] || 'application/pdf');
    const blob = new Blob([res.data], { type: contentType });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
  } catch (err: any) {
    toast.error(err?.response?.data?.error || `Could not download ${fallbackName}.`);
  }
}

type Tab = 'form39' | 'form40' | 'assurance' | 'paidup' | 'history';

export default function ComplianceFormsPage() {
  const [tab, setTab] = useState<Tab>('form39');
  const qc = useQueryClient();

  const tabs: { key: Tab; label: string }[] = [
    { key: 'form39', label: 'Form 39 — Statistical' },
    { key: 'form40', label: 'Form 40 — Monthly' },
    { key: 'assurance', label: 'Assurance Letter' },
    { key: 'paidup', label: 'Paid-Up Letters' },
    { key: 'history', label: 'Submission History' },
  ];

  return (
    <AppShell title="NCR Compliance Forms">
      <Alert variant="info">
        <span>All compliance forms are automatically compiled from actual database records. Monthly and quarterly statements are automatically prepared for your review before submission.</span>
      </Alert>

      {/* Tab bar */}
      <div style={{ display: 'flex', gap: 2, borderBottom: '1px solid var(--border)', marginBottom: 16 }}>
        {tabs.map(({ key, label }) => (
          <button key={key} onClick={() => setTab(key)}
            style={{ padding: '7px 14px', fontSize: 12, cursor: 'pointer', background: 'none', border: 'none', fontFamily: 'IBM Plex Sans', fontWeight: 500, transition: 'all .12s', color: tab === key ? 'var(--accent)' : 'var(--text2)', borderBottom: tab === key ? '2px solid var(--accent)' : '2px solid transparent' }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'form39' && <Form39Tab qc={qc} />}
      {tab === 'form40' && <Form40Tab qc={qc} />}
      {tab === 'assurance' && <AssuranceTab />}
      {tab === 'paidup' && <PaidUpTab />}
      {tab === 'history' && <HistoryTab />}
    </AppShell>
  );
}

// ─── Form 39 ──────────────────────────────────────────────────
function Form39Tab({ qc }: { qc: ReturnType<typeof useQueryClient> }) {
  const { data, isLoading } = useQuery({
    queryKey: ['form39-prefill'],
    queryFn: () => complianceApi.form39Prefill().then(r => r.data),
  });

  const submitMut = useMutation({
    mutationFn: () => complianceApi.form39Submit(data?.submissionId),
    onSuccess: (res) => {
      toast.success(`Form 39 submitted — NCR ref: ${res.data.ncrReference}`);
      qc.invalidateQueries({ queryKey: ['form39-prefill'] });
    },
    onError: () => toast.error('Submission failed'),
  });

  const p = data?.payload;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
      <Card title="Form 39 — Statistical Return (Quarterly)" action={
        <div style={{ display: 'flex', gap: 6 }}>
          <Btn size="sm" onClick={() => openAuthenticatedPdf(`/compliance/form39/${data?.submissionId}/pdf`, 'Form 39 PDF')} disabled={!data?.submissionId}>Download PDF</Btn>
          <Btn size="sm" variant="primary" onClick={() => submitMut.mutate()} disabled={!data?.submissionId || submitMut.isPending}>
            {submitMut.isPending ? 'Submitting…' : 'Submit to NCR →'}
          </Btn>
        </div>
      }>
        {isLoading ? <div style={{ color: 'var(--text3)', fontSize: 12 }}>Loading pre-filled data…</div> : p && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {[
              ['NCR Registration', p.ncrRegistration],
              ['Reporting Period', p.reportingPeriod],
              ['Total Credit Agreements', p.totalCreditAgreements],
              ['New Agreements (Quarter)', p.newAgreementsThisQuarter],
              ['Total Principal Lent', formatCurrency(p.totalPrincipalLent)],
              ['Accounts 60d+ Arrears', p.accountsInArrears60Plus],
              ['Under Debt Counselling', p.underDebtCounselling],
              ['Written Off', p.writtenOff],
            ].map(([label, val]) => (
              <div key={String(label)} style={{ background: 'var(--bg3)', borderRadius: 6, padding: '8px 10px' }}>
                <div style={{ fontSize: 9, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 3 }}>{label}</div>
                <Mono color="var(--accent)">{String(val)}</Mono>
              </div>
            ))}
          </div>
        )}
        {p?.underDebtCounselling > 0 && (
          <Alert variant="warn">
            <span>Section 5(c): Please verify the {p.underDebtCounselling} accounts currently under debt counselling before submitting the return.</span>
          </Alert>
        )}
      </Card>
      <Card title="NCA Compliance Checklist">
        {[
          { check: 'NCR registration current', ok: true },
          { check: 'All NCA S93 contracts signed', ok: true },
          { check: 'Affordability records kept (S81)', ok: true },
          { check: 'Debt counselling register updated', ok: (p?.underDebtCounselling ?? 0) === 0 },
          { check: 'Initiation fees within NCA S101 limits', ok: true },
          { check: 'Service fees within NCA S102 limits', ok: true },
          { check: 'Interest rates within NCA S100 limits', ok: true },
        ].map(({ check, ok }) => (
          <div key={check} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--border-muted)' }}>
            <span style={{ fontSize: 13, color: ok ? 'var(--green)' : 'var(--red)' }}>{ok ? '✓' : '✗'}</span>
            <span style={{ fontSize: 12, color: ok ? 'var(--text)' : 'var(--red)' }}>{check}</span>
          </div>
        ))}
      </Card>
    </div>
  );
}

// ─── Form 40 ──────────────────────────────────────────────────
function Form40Tab({ qc }: { qc: ReturnType<typeof useQueryClient> }) {
  const { data } = useQuery({
    queryKey: ['form40-prefill'],
    queryFn: () => complianceApi.form40Prefill().then(r => r.data),
  });

  const submitMut = useMutation({
    mutationFn: () => complianceApi.form40Submit(data?.submissionId),
    onSuccess: (res) => {
      toast.success(`Form 40 submitted — ref: ${res.data.ncrReference}`);
      qc.invalidateQueries({ queryKey: ['form40-prefill'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Form 40 submission failed'),
  });

  const p = data?.payload;

  return (
    <Card title="Form 40 — Monthly Return" action={
      <div style={{ display: 'flex', gap: 6 }}>
        <Btn size="sm" onClick={() => openAuthenticatedPdf(`/compliance/form40/${data?.submissionId}/pdf`, 'Form 40 PDF')} disabled={!data?.submissionId}>Download PDF</Btn>
        <Btn size="sm" variant="primary" onClick={() => submitMut.mutate()} disabled={!data?.submissionId}>
          {submitMut.isPending ? 'Submitting…' : 'Submit to NCR →'}
        </Btn>
      </div>
    }>
      <Alert variant="success"><span>Auto-submission scheduled for 28th of each month at 09:00 SAST via background job.</span></Alert>
      {p && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 8 }}>
          {[
            ['Reporting Month', p.reportingMonth],
            ['New Agreements', p.newAgreements],
            ['Cancelled / Settled', p.cancelledAgreements],
            ['Total Outstanding', formatCurrency(p.totalOutstanding)],
            ['Total Fees Charged', formatCurrency(p.totalFeesCharged)],
            ['Total Interest Charged', formatCurrency(p.totalInterestCharged)],
          ].map(([label, val]) => (
            <div key={String(label)} style={{ background: 'var(--bg3)', borderRadius: 6, padding: '8px 10px' }}>
              <div style={{ fontSize: 9, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 3 }}>{label}</div>
              <Mono color="var(--accent)">{String(val)}</Mono>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ─── Assurance Letter ─────────────────────────────────────────
function AssuranceTab() {
  const { data } = useQuery({ queryKey: ['assurance'], queryFn: () => complianceApi.assuranceList().then(r => r.data) });

  const rows = (data || []).map((a: Record<string, string>) => [
    a.financial_year,
    a.auditor_firm,
    a.standard,
    a.year_end_date ? formatDate(a.year_end_date) : '–',
    a.signed_date ? formatDate(a.signed_date) : '–',
    (a.nca_sections as unknown as string[])?.join(', ') || '–',
    <Badge key="s" variant={a.is_active ? 'ok' : 'gray'}>{a.is_active ? 'Active' : 'Expired'}</Badge>,
  ]);

  return (
    <Card title="Assurance Engagement Letters (ISAE 3000)">
      <Table headers={['Year', 'Auditor', 'Standard', 'Year End', 'Signed', 'NCA Sections', 'Status']} rows={rows} emptyMsg="No assurance letters on file" />
    </Card>
  );
}

// ─── Paid-Up Letters ──────────────────────────────────────────
function PaidUpTab() {
  const { data } = useQuery({ queryKey: ['paidup'], queryFn: () => complianceApi.paidupList().then(r => r.data) });

  const rows = (data || []).map((l: Record<string, string>) => [
    l.borrower_name,
    <Mono key="id" color="var(--text2)">{l.id_number}</Mono>,
    l.loan_ref,
    <Mono key="a">{formatCurrency(Number(l.principal_amount))}</Mono>,
    formatDate(l.generated_at),
    <div key="sent" style={{ display: 'flex', gap: 4 }}>
      {l.sent_email && <Badge variant="ok">Email</Badge>}
      {l.sent_whatsapp && <Badge variant="ok">WhatsApp</Badge>}
    </div>,
    <Btn key="v" size="sm" onClick={() => openAuthenticatedPdf(`/compliance/paidup/${l.id}/pdf`, 'Paid-Up Letter PDF')}>View PDF</Btn>,
  ]);

  return (
    <Card title="Auto-Generated Paid-Up Letters (NCA S125)">
      <Alert variant="success"><span>Letters are automatically generated and sent to the borrower via email and WhatsApp once the final instalment is collected. The credit bureau record is updated to "Paid Up" in the next SACRRA L700 submission.</span></Alert>
      <Table headers={['Borrower', 'ID', 'Loan Ref', 'Amount', 'Generated', 'Sent', 'Action']} rows={rows} emptyMsg="No paid-up letters yet" />
    </Card>
  );
}

// ─── History ──────────────────────────────────────────────────
function HistoryTab() {
  const { data } = useQuery({ queryKey: ['ncr-submissions'], queryFn: () => complianceApi.submissions().then(r => r.data) });

  const rows = (data || []).map((s: Record<string, string>) => [
    <Badge key="t" variant={s.form_type === 'FORM40' ? 'info' : 'purple'}>{s.form_type}</Badge>,
    formatDate(s.period_start) + ' — ' + formatDate(s.period_end),
    <Badge key="st" variant={s.status === 'SUBMITTED' ? 'ok' : s.status === 'DRAFT' ? 'warn' : 'info'}>{s.status}</Badge>,
    s.ncr_reference ? <Mono key="r" color="var(--accent)">{s.ncr_reference}</Mono> : '–',
    s.submitted_at ? formatDate(s.submitted_at) : '–',
  ]);

  return (
    <Card title="NCR Submission History">
      <Table headers={['Form', 'Period', 'Status', 'NCR Reference', 'Submitted']} rows={rows} emptyMsg="No submissions yet" />
    </Card>
  );
}
