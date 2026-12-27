'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, StatCard } from '@/components/ui/StatCard';
import { complianceApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { FileText, Download, CheckCircle2, ShieldCheck, Calendar } from 'lucide-react';

type ComplianceTab = 'overview' | 'form39' | 'form40' | 'assurance';

export default function ComplianceCentrePage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<ComplianceTab>('overview');

  const { data: summary, isLoading: isSummaryLoading } = useQuery({
    queryKey: ['compliance-summary-full'],
    queryFn: () => complianceApi.summary().then((r) => r.data),
  });

  const { data: submissions, isLoading: isSubmissionsLoading } = useQuery({
    queryKey: ['compliance-submissions'],
    queryFn: () => complianceApi.submissions().then((r) => r.data),
  });

  const { data: assurance, isLoading: isAssuranceLoading } = useQuery({
    queryKey: ['compliance-assurance'],
    queryFn: () => complianceApi.assuranceList().then((r) => r.data),
  });

  const { data: form39Prefill } = useQuery({
    queryKey: ['compliance-form39-prefill'],
    queryFn: () => complianceApi.form39Prefill().then((r) => r.data),
  });

  const { data: form40Prefill } = useQuery({
    queryKey: ['compliance-form40-prefill'],
    queryFn: () => complianceApi.form40Prefill().then((r) => r.data),
  });

  const recordAssuranceMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => complianceApi.assuranceCreate(data),
    onSuccess: () => {
      toast.success('Assurance Engagement Letter recorded');
      qc.invalidateQueries({ queryKey: ['compliance-assurance'] });
    },
    onError: () => toast.error('Failed to record assurance letter'),
  });

  const handleRecordAssurance = () => {
    const year = new Date().getFullYear();
    recordAssuranceMut.mutate({
      financialYear: `${year}`,
      auditorFirm: 'Independent Registered Auditor / Accounting Officer',
      standard: 'ISAE 3000',
      yearEndDate: `${year}-02-28`,
      signedDate: new Date().toISOString().split('T')[0],
      ncaSections: ['S40', 'S60', 'S69', 'S81', 'S93', 'S125'],
    });
  };

  const subRows = (submissions || []).map((s: any) => [
    <Mono key="t">{s.form_type}</Mono>,
    `${formatDate(s.period_start)} to ${formatDate(s.period_end)}`,
    s.ncr_reference ? <Mono key="r">{s.ncr_reference}</Mono> : '—',
    s.submitted_at ? formatDate(s.submitted_at) : '—',
    <Badge key="st" variant={s.status === 'SUBMITTED' ? 'ok' : s.status === 'DRAFT' ? 'warn' : 'gray'}>
      {s.status}
    </Badge>,
  ]);

  const assRows = (assurance || []).map((a: any) => [
    <Mono key="fy">{a.financial_year}</Mono>,
    <span key="f" className="font-medium text-[var(--text)]">{a.auditor_firm}</span>,
    <Mono key="std">{a.standard}</Mono>,
    a.year_end_date ? formatDate(a.year_end_date) : '—',
    a.signed_date ? formatDate(a.signed_date) : '—',
    <Badge key="stat" variant={a.is_active ? 'ok' : 'gray'}>
      {a.is_active ? 'Compliant' : 'Expired'}
    </Badge>,
  ]);

  return (
    <AppShell
      title="NCR Compliance Centre"
      subtitle="Statutory South African returns (Reg 64 Form 39, Reg 65 Form 40, ISAE 3000 Assurance, and 31 July Annual Renewal)"
      actions={
        <div className="flex items-center gap-2">
          <Link href="/compliance/paidup">
            <Btn variant="secondary" size="sm">Paid-Up Letters (S125)</Btn>
          </Link>
          <Link href="/compliance/forms">
            <Btn variant="primary" size="sm">Submit Statutory Return</Btn>
          </Link>
        </div>
      }
    >
      {/* Clean Monochrome Tab Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-3">
        {([
          { id: 'overview', label: 'Compliance Overview' },
          { id: 'form39', label: 'Form 39 Preview (Reg 64)' },
          { id: 'form40', label: 'Form 40 Preview (Reg 65)' },
          { id: 'assurance', label: 'Assurance Letter Preview' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
              tab === t.id
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]'
                : 'border-[var(--border)] bg-[var(--bg2)] text-[var(--text2)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Form 39 (Reg 64)"
          value={summary?.pendingForm39 ? 'Review' : 'Current'}
          sub="Annual 15 Feb (or Quarterly > R15M)"
          loading={isSummaryLoading}
        />
        <StatCard
          label="Form 40 (Reg 65)"
          value={summary?.lastForm40 ? 'Submitted' : 'Annual Draft'}
          sub="Due within 6 months of financial year-end"
          loading={isSummaryLoading}
        />
        <StatCard
          label="NCR Annual Renewal"
          value="31 July"
          sub="30-day statutory grace before lapsing"
        />
        <StatCard
          label="ISAE 3000 Assurance"
          value={assurance?.length ? 'On File' : 'Required'}
          sub={assurance?.[0]?.auditor_firm || 'Independent accounting officer report'}
          loading={isAssuranceLoading}
        />
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="NCR Submissions Ledger" subtitle="Historical Form 39 and Form 40 statutory filings">
            <Table
              headers={['Form', 'Reporting Period', 'NCR Ref', 'Submitted', 'Status']}
              rows={subRows}
              loading={isSubmissionsLoading}
              emptyMsg="No statutory submissions recorded yet."
            />
          </Card>

          <Card
            title="ISAE 3000 Assurance & Annual Financials"
            subtitle="Independent auditor / accounting officer letters accompanying Form 40"
            action={
              <Btn size="sm" variant="primary" onClick={handleRecordAssurance} disabled={recordAssuranceMut.isPending}>
                Record Assurance Letter
              </Btn>
            }
          >
            <Table
              headers={['FY', 'Auditor / Firm', 'Standard', 'Year End', 'Signed', 'Status']}
              rows={assRows}
              loading={isAssuranceLoading}
              emptyMsg="No assurance engagement letters recorded yet."
            />
          </Card>
        </div>
      )}

      {tab === 'form39' && (
        <Card
          title="Form 39 — Statistical Return Preview (Regulation 64)"
          subtitle="Verify all credit disbursements, active book, and arrears figures prior to NCR submission"
          action={
            <Btn variant="secondary" size="sm" onClick={() => window.print()}>
              <Download className="h-3.5 w-3.5" />
              Print / Save PDF
            </Btn>
          }
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="text-[var(--text3)] uppercase tracking-wider text-[10px]">Total Credit Granted</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[var(--text)]">
                {formatCurrency(Number(form39Prefill?.totalDisbursed || 0))}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="text-[var(--text3)] uppercase tracking-wider text-[10px]">Agreements Concluded</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[var(--text)]">
                {form39Prefill?.totalLoans ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="text-[var(--text3)] uppercase tracking-wider text-[10px]">Filing Cadence</div>
              <div className="mt-1 text-sm font-semibold text-[var(--text)]">
                {Number(form39Prefill?.totalDisbursed || 0) > 15_000_000 ? 'Quarterly (> R15M)' : 'Annual (Due 15 Feb)'}
              </div>
            </div>
          </div>
          <div className="mt-6 flex items-center justify-between border-t border-[var(--border)] pt-4 text-xs text-[var(--text2)]">
            <span className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[var(--text)]" />
              Returns can be exported for NCR e-Services upload or emailed directly to statisticalreturns@ncr.org.za.
            </span>
            <Link href="/compliance/forms">
              <Btn variant="primary" size="sm">Approve &amp; Submit Form 39</Btn>
            </Link>
          </div>
        </Card>
      )}

      {tab === 'form40' && (
        <Card
          title="Form 40 — Annual Financial & Operational Return Preview (Regulation 65)"
          subtitle="Submitted annually within 6 months of financial year-end together with audited/reviewed financial statements"
          action={
            <Btn variant="secondary" size="sm" onClick={() => window.print()}>
              <Download className="h-3.5 w-3.5" />
              Print / Save PDF
            </Btn>
          }
        >
          <div className="space-y-3 text-xs text-[var(--text2)]">
            <div className="flex justify-between border-b border-[var(--border-muted)] pb-2.5">
              <span>Total Active Portfolio Balance</span>
              <Mono className="text-[var(--text)]">{formatCurrency(Number(form40Prefill?.totalBook || 0))}</Mono>
            </div>
            <div className="flex justify-between border-b border-[var(--border-muted)] pb-2.5">
              <span>Total Interest &amp; Fee Revenue Recorded</span>
              <Mono className="text-[var(--text)]">{formatCurrency(Number(form40Prefill?.totalRevenue || 0))}</Mono>
            </div>
            <div className="flex justify-between border-b border-[var(--border-muted)] pb-2.5">
              <span>Annual Financial Statements Attached</span>
              <Badge variant={assurance?.length ? 'ok' : 'warn'}>{assurance?.length ? 'Verified' : 'Pending Upload'}</Badge>
            </div>
          </div>
          <div className="mt-6 flex justify-end">
            <Link href="/compliance/forms">
              <Btn variant="primary" size="sm">Proceed to Form 40 Filing</Btn>
            </Link>
          </div>
        </Card>
      )}

      {tab === 'assurance' && (
        <Card
          title="ISAE 3000 Assurance Engagement Letter Preview"
          subtitle="Statutory compliance scope verified by your independent auditor or accounting officer"
          action={
            <Btn variant="primary" size="sm" onClick={handleRecordAssurance} disabled={recordAssuranceMut.isPending}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve &amp; Archive Letter
            </Btn>
          }
        >
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6 space-y-4 text-xs leading-relaxed text-[var(--text2)]">
            <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
              <ShieldCheck className="h-4 w-4" />
              <span>INDEPENDENT LIMITED ASSURANCE REPORT — NATIONAL CREDIT ACT 34 OF 2005</span>
            </div>
            <p>
              This engagement confirms compliance with NCA Sections 40 (Registration), 60–69 (Consumer Rights &amp; Bureau Reporting),
              80–81 (Reckless Lending &amp; Affordability Assessments), 93 (Credit Agreement Form), 100–102 (Maximum Rates &amp; Fees),
              and 125 (Early Settlement &amp; Paid-Up Letters) for the financial year ending 28 February {new Date().getFullYear()}.
            </p>
            <div className="flex items-center gap-2 pt-2 text-[11px] text-[var(--text3)]">
              <FileText className="h-3.5 w-3.5" />
              <span>Ready for signature by your registered tax/accounting firm prior to NCR submission.</span>
            </div>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
