'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, StatCard } from '@/components/ui/StatCard';
import { complianceApi, api } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { FileText, Download, CheckCircle2, ShieldCheck, Calendar, Upload, X, AlertTriangle } from 'lucide-react';

type ComplianceTab = 'overview' | 'form39' | 'form40' | 'assurance' | 'arrears';

const ALL_NCA_SECTIONS = ['S40', 'S60', 'S69', 'S81', 'S93', 'S100-102', 'S125'];

export default function ComplianceCentrePage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<ComplianceTab>('overview');
  const [showAssuranceModal, setShowAssuranceModal] = useState(false);

  const currentYear = new Date().getFullYear();
  const [assuranceForm, setAssuranceForm] = useState({
    financialYear: String(currentYear),
    auditorFirm: '',
    standard: 'ISAE 3000',
    yearEndDate: `${currentYear}-02-28`,
    signedDate: new Date().toISOString().split('T')[0],
    ncaSections: ['S40', 'S60', 'S69', 'S81', 'S93', 'S125'] as string[],
    fileName: '',
    fileDataUrl: '',
  });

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

  const { data: arrearsQueue = [], isLoading: isArrearsLoading } = useQuery<any[]>({
    queryKey: ['compliance-arrears-queue'],
    queryFn: () => api.get('/compliance/arrears').then((r) => r.data),
  });

  const issueS129Mut = useMutation({
    mutationFn: (loanId: string) => api.post(`/compliance/s129/issue/${loanId}`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'NCA Section 129(1)(a) Notice issued');
      qc.invalidateQueries({ queryKey: ['compliance-arrears-queue'] });
    },
    onError: () => toast.error('Failed to issue Section 129 notice'),
  });

  const handlePrintS129 = async (loanId: string) => {
    try {
      const res = await api.get(`/compliance/s129/${loanId}/document`, { responseType: 'text' });
      const win = window.open('', '_blank');
      if (win) {
        win.document.open();
        win.document.write(res.data);
        win.document.close();
      } else {
        toast.error('Allow pop-ups to print the Section 129 notice');
      }
    } catch {
      toast.error('Failed to load Section 129 notice');
    }
  };

  const recordAssuranceMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => complianceApi.assuranceCreate(data),
    onSuccess: () => {
      toast.success('External assurance letter and annual financials archived');
      qc.invalidateQueries({ queryKey: ['compliance-assurance'] });
      setShowAssuranceModal(false);
      setAssuranceForm((prev) => ({ ...prev, auditorFirm: '', fileName: '', fileDataUrl: '' }));
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.error || 'Failed to archive assurance letter');
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Please upload a PDF or image smaller than 5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAssuranceForm((prev) => ({
        ...prev,
        fileName: file.name,
        fileDataUrl: typeof reader.result === 'string' ? reader.result : '',
      }));
    };
    reader.readAsDataURL(file);
  };

  const toggleNcaSection = (sec: string) => {
    setAssuranceForm((prev) => ({
      ...prev,
      ncaSections: prev.ncaSections.includes(sec)
        ? prev.ncaSections.filter((s) => s !== sec)
        : [...prev.ncaSections, sec],
    }));
  };

  const handleSubmitAssurance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assuranceForm.auditorFirm.trim()) {
      toast.error('Enter the external auditor or registered accounting firm name');
      return;
    }
    recordAssuranceMut.mutate({
      financialYear: assuranceForm.financialYear,
      auditorFirm: assuranceForm.auditorFirm.trim(),
      standard: assuranceForm.standard,
      yearEndDate: assuranceForm.yearEndDate,
      signedDate: assuranceForm.signedDate,
      ncaSections: assuranceForm.ncaSections,
      fileName: assuranceForm.fileName || undefined,
      fileDataUrl: assuranceForm.fileDataUrl || undefined,
    });
  };

  const f39Payload = form39Prefill?.payload || form39Prefill || {};
  const f40Payload = form40Prefill?.payload || form40Prefill || {};
  const f39Disbursed = Number(f39Payload.totalPrincipalLent ?? f39Payload.totalDisbursed ?? 0);
  const f39Agreements = Number(f39Payload.totalCreditAgreements ?? f39Payload.totalLoans ?? 0);
  const f40Book = Number(f40Payload.totalOutstanding ?? f40Payload.totalBook ?? 0);
  const f40Revenue =
    Number(f40Payload.totalFeesCharged ?? 0) + Number(f40Payload.totalInterestCharged ?? 0);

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
    a.document_data ? (
      <a
        key="doc"
        href={a.document_data}
        download={a.document_name || `assurance-${a.financial_year}.pdf`}
        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text)] underline hover:opacity-75"
      >
        <Download className="h-3 w-3" />
        {a.document_name || 'Download PDF'}
      </a>
    ) : (
      <span key="doc" className="text-xs text-[var(--text3)]">Metadata only</span>
    ),
    <Badge key="stat" variant={a.is_active !== false ? 'ok' : 'gray'}>
      {a.is_active !== false ? 'On File' : 'Expired'}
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
          { id: 'assurance', label: 'Assurance Letter & AFS' },
          { id: 'arrears', label: `Arrears & S129 Notices (${arrearsQueue.length})` },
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
          sub={assurance?.[0]?.auditor_firm || 'Upload external auditor letter'}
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
            subtitle="Upload the signed assurance letter and AFS issued by your external accounting/audit firm"
            action={
              <Btn size="sm" variant="primary" onClick={() => setShowAssuranceModal(true)}>
                <Upload className="h-3.5 w-3.5" />
                Upload Assurance Letter
              </Btn>
            }
          >
            <Table
              headers={['FY', 'External Firm', 'Standard', 'Year End', 'Document', 'Status']}
              rows={assRows}
              loading={isAssuranceLoading}
              emptyMsg="No external assurance letters uploaded yet. Click Upload Assurance Letter to attach your firm's report."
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
                {formatCurrency(f39Disbursed)}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="text-[var(--text3)] uppercase tracking-wider text-[10px]">Agreements Concluded</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[var(--text)]">
                {f39Agreements}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="text-[var(--text3)] uppercase tracking-wider text-[10px]">Filing Cadence</div>
              <div className="mt-1 text-sm font-semibold text-[var(--text)]">
                {f39Disbursed > 15_000_000 ? 'Quarterly (> R15M)' : 'Annual (Due 15 Feb)'}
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
              <Mono className="text-[var(--text)]">{formatCurrency(f40Book)}</Mono>
            </div>
            <div className="flex justify-between border-b border-[var(--border-muted)] pb-2.5">
              <span>Total Interest &amp; Fee Revenue Recorded</span>
              <Mono className="text-[var(--text)]">{formatCurrency(f40Revenue)}</Mono>
            </div>
            <div className="flex justify-between border-b border-[var(--border-muted)] pb-2.5">
              <span>External Assurance Letter &amp; Annual Financials</span>
              <Badge variant={assurance?.length ? 'ok' : 'warn'}>{assurance?.length ? 'On File' : 'Pending Upload'}</Badge>
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            {!assurance?.length && (
              <Btn variant="secondary" size="sm" onClick={() => setShowAssuranceModal(true)}>
                <Upload className="h-3.5 w-3.5" />
                Upload Assurance Letter First
              </Btn>
            )}
            <Link href="/compliance/forms">
              <Btn variant="primary" size="sm">Proceed to Form 40 Filing</Btn>
            </Link>
          </div>
        </Card>
      )}

      {tab === 'assurance' && (
        <Card
          title="External Assurance Letters & Annual Financial Statements"
          subtitle="Archive signed ISAE 3000 / ISRE 2400 assurance reports issued by your external accounting or audit firm"
          action={
            <Btn variant="primary" size="sm" onClick={() => setShowAssuranceModal(true)}>
              <Upload className="h-3.5 w-3.5" />
              Upload Signed Letter &amp; AFS
            </Btn>
          }
        >
          <div className="mb-5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5 space-y-3 text-xs leading-relaxed text-[var(--text2)]">
            <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
              <ShieldCheck className="h-4 w-4" />
              <span>HOW EXTERNAL ASSURANCE WORKS (NCA REGULATION 65)</span>
            </div>
            <p>
              An independent registered auditor or accounting officer (SAICA / SAIPA / IRBA) reviews your annual financial
              statements and NCA compliance (Sections 40, 60–69, 80–81, 93, 100–102, and 125) and issues a signed
              assurance letter. Upload that signed letter here so it is permanently linked to your annual Form 40 filing.
            </p>
            <div className="flex items-center gap-2 pt-1 text-[11px] text-[var(--text3)]">
              <FileText className="h-3.5 w-3.5" />
              <span>Accepted formats: PDF, PNG, or JPG (up to 5 MB).</span>
            </div>
          </div>

          <Table
            headers={['FY', 'External Firm', 'Standard', 'Year End', 'Document', 'Status']}
            rows={assRows}
            loading={isAssuranceLoading}
            emptyMsg="No external assurance letters uploaded yet."
          />
        </Card>
      )}

      {tab === 'arrears' && (
        <Card
          title="Arrears Collections Queue & NCA Section 129(1)(a) Notices"
          subtitle="Automated arrears bucketing (Day 1–6, Day 7–19, Day 20+ S129 Eligible) with one-click 10-business-day statutory notice dispatch"
        >
          <Table
            headers={['Loan Ref', 'Borrower', 'Days Overdue', 'Arrears Due', 'Bucket', 'S129 Notice', 'Action']}
            rows={arrearsQueue.map((a: any) => {
              const days = Number(a.days_in_arrears || 0);
              const bucket =
                days >= 20 ? 'Day 20+ (S129 Eligible)' : days >= 7 ? 'Day 7–19 (Escalation)' : 'Day 1–6 (Early Reminder)';
              return [
                <Link key="ref" href={`/loans/${a.id}`} className="font-mono text-xs font-semibold text-[var(--text)] underline">
                  {a.loan_ref}
                </Link>,
                <span key="b" className="text-xs font-medium text-[var(--text)]">{a.borrower_name}</span>,
                <Mono key="d">{days} days</Mono>,
                <Mono key="amt">{formatCurrency(Number(a.arrears_amount || a.instalment_amount || 0))}</Mono>,
                <Badge key="bk" variant={days >= 20 ? 'err' : days >= 7 ? 'warn' : 'gray'}>{bucket}</Badge>,
                a.s129_ref ? (
                  <div key="sn" className="text-[11px]">
                    <Mono>{a.s129_ref}</Mono>
                    <div className="text-[var(--text3)]">Cure by {formatDate(a.s129_cure_deadline)}</div>
                  </div>
                ) : (
                  <span key="sn" className="text-xs text-[var(--text3)]">Not issued</span>
                ),
                <div key="act" className="flex items-center gap-1.5">
                  <Btn
                    size="sm"
                    variant="primary"
                    disabled={issueS129Mut.isPending}
                    onClick={() => issueS129Mut.mutate(a.id)}
                  >
                    <AlertTriangle className="h-3 w-3" />
                    {a.s129_ref ? 'Re-Issue S129' : 'Issue S129'}
                  </Btn>
                  <Btn size="sm" variant="secondary" onClick={() => handlePrintS129(a.id)}>
                    Print
                  </Btn>
                </div>,
              ];
            })}
            loading={isArrearsLoading}
            emptyMsg="No accounts currently in arrears. All active loans are up to date."
          />
        </Card>
      )}

      {/* Upload External Assurance Letter Modal */}
      {showAssuranceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Upload External Assurance Letter &amp; AFS</h2>
                <p className="mt-1 text-xs text-[var(--text3)]">
                  Record the external accounting or audit firm details and attach their signed report for NCR Form 40.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAssuranceModal(false)}
                className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAssurance} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text2)]">
                  External Auditor / Accounting Firm Name *
                </label>
                <input
                  type="text"
                  required
                  value={assuranceForm.auditorFirm}
                  onChange={(e) => setAssuranceForm({ ...assuranceForm, auditorFirm: e.target.value })}
                  placeholder="e.g. Mazars South Africa / SNG Grant Thornton / Registered Accounting Officer"
                  className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text2)]">Financial Year *</label>
                  <input
                    type="text"
                    required
                    value={assuranceForm.financialYear}
                    onChange={(e) => setAssuranceForm({ ...assuranceForm, financialYear: e.target.value })}
                    placeholder="2026"
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs font-mono text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text2)]">Assurance Standard</label>
                  <select
                    value={assuranceForm.standard}
                    onChange={(e) => setAssuranceForm({ ...assuranceForm, standard: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  >
                    <option value="ISAE 3000">ISAE 3000 — Limited Assurance</option>
                    <option value="ISRE 2400">ISRE 2400 — Independent Review</option>
                    <option value="ISA 700">ISA 700 — Full Statutory Audit</option>
                    <option value="Accounting Officer Report">SAIPA / Accounting Officer Report</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text2)]">Financial Year-End Date</label>
                  <input
                    type="date"
                    value={assuranceForm.yearEndDate}
                    onChange={(e) => setAssuranceForm({ ...assuranceForm, yearEndDate: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text2)]">Date Signed by Firm</label>
                  <input
                    type="date"
                    value={assuranceForm.signedDate}
                    onChange={(e) => setAssuranceForm({ ...assuranceForm, signedDate: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text2)]">
                  Attach Signed Assurance Letter / Annual Financial Statements (PDF)
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-[var(--border-secondary)] bg-[var(--bg)] px-4 py-3 text-xs text-[var(--text2)] hover:border-[var(--text)]">
                  <span className="flex items-center gap-2 truncate">
                    <Upload className="h-4 w-4 shrink-0 text-[var(--text3)]" />
                    {assuranceForm.fileName ? (
                      <span className="font-medium text-[var(--text)]">{assuranceForm.fileName}</span>
                    ) : (
                      <span>Choose signed PDF or image from your computer...</span>
                    )}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <span className="ml-2 rounded border border-[var(--border)] px-2 py-0.5 text-[11px] font-medium text-[var(--text)]">
                    Browse
                  </span>
                </label>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text2)]">NCA Sections Verified</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_NCA_SECTIONS.map((sec) => {
                    const active = assuranceForm.ncaSections.includes(sec);
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => toggleNcaSection(sec)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-mono transition ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text3)] hover:text-[var(--text)]'
                        }`}
                      >
                        {sec}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" size="sm" onClick={() => setShowAssuranceModal(false)}>
                  Cancel
                </Btn>
                <Btn type="submit" variant="primary" size="sm" disabled={recordAssuranceMut.isPending}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {recordAssuranceMut.isPending ? 'Archiving...' : 'Save & Archive Letter'}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
