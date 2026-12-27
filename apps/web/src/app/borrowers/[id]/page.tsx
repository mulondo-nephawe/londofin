'use client';

import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { borrowersApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ChevronLeft, ShieldCheck, FileText, FolderLock, AlertTriangle, Plus } from 'lucide-react';

interface RiskGrade {
  grade: 'A+' | 'A' | 'B' | 'C' | 'D';
  label: string;
  action: string;
  score: number;
}

function computeClientGrade(borrower: any, loans: any[], disposable: number): RiskGrade {
  const tu = Number(borrower.transunion_score) || 600;
  const underDc = borrower.dc_status && borrower.dc_status !== 'NONE';
  const arrearsCount = loans.filter((l) => ['ARREARS', 'WRITTEN_OFF', 'DEFAULT'].includes(String(l.loan_status))).length;
  const closedCount = loans.filter((l) => ['CLOSED', 'PAID_UP'].includes(String(l.loan_status))).length;

  let score = 50;
  if (tu >= 680) score += 25;
  else if (tu >= 620) score += 15;
  else if (tu >= 560) score += 5;
  else score -= 15;

  if (borrower.dha_verified) score += 10;
  if (disposable > 2000) score += 10;
  else if (disposable <= 0) score -= 25;

  score += Math.min(15, closedCount * 5);
  score -= arrearsCount * 25;
  if (underDc) score = Math.min(score, 20);

  score = Math.max(0, Math.min(100, score));

  if (underDc || arrearsCount >= 2 || score < 35) {
    return {
      grade: 'D',
      label: 'High Risk / Restricted',
      action: 'Decline new credit; enforce NCA S129 / collections workflow',
      score,
    };
  }
  if (arrearsCount === 1 || score < 55) {
    return {
      grade: 'C',
      label: 'Sub-Prime / Watchlist',
      action: 'Manual senior underwriting & verified DebiCheck TT1 required',
      score,
    };
  }
  if (score < 75) {
    return {
      grade: 'B',
      label: 'Standard Institutional',
      action: 'Eligible for standard NCA S81 limit with DebiCheck mandate',
      score,
    };
  }
  if (score < 90) {
    return {
      grade: 'A',
      label: 'Prime Borrower',
      action: 'Pre-qualified for repeat lending & preferred pricing tier',
      score,
    };
  }
  return {
    grade: 'A+',
    label: 'Institutional Tier-1',
    action: 'Fast-track origination & maximum NCA affordability limit',
    score,
  };
}

export default function BorrowerDetailPage() {
  const params = useParams();
  const id = String(params.id);

  const { data: borrower, isLoading, error } = useQuery({
    queryKey: ['borrower-detail', id],
    queryFn: () => borrowersApi.get(id).then((r) => r.data),
  });

  if (isLoading) {
    return (
      <AppShell title="Client Profile">
        <Card title="Retrieving Consumer Profile">
          <div className="flex h-48 items-center justify-center text-xs text-[var(--text3)]">
            Loading client ledger, risk grade, and FICA archive...
          </div>
        </Card>
      </AppShell>
    );
  }

  if (error || !borrower) {
    return (
      <AppShell title="Client Profile">
        <Alert variant="danger">
          <span>Client profile could not be loaded. Verify the borrower identifier.</span>
        </Alert>
        <Link href="/borrowers">
          <Btn variant="secondary">
            <ChevronLeft className="h-3.5 w-3.5" />
            Back to Borrowers
          </Btn>
        </Link>
      </AppShell>
    );
  }

  const loans: any[] = borrower.loans || [];
  const totalOriginated = loans.reduce((s, l) => s + Number(l.principal_amount || 0), 0);
  const totalOwing = loans.reduce((s, l) => s + Number(l.outstanding_balance || 0), 0);
  const paidLoans = loans.filter((l) => ['CLOSED', 'PAID_UP'].includes(String(l.loan_status))).length;
  const arrearsLoans = loans.filter((l) => ['ARREARS', 'WRITTEN_OFF', 'DEFAULT'].includes(String(l.loan_status))).length;

  const netIncome = Number(borrower.monthly_net) || 0;
  const grossIncome = Number(borrower.monthly_gross) || 0;
  const expenses = Number(borrower.monthly_expenses) || 0;
  const existingDebt = Number(borrower.existing_debt_pm) || 0;
  const disposable = netIncome - existingDebt - expenses;
  const dtiRatio = grossIncome > 0 ? Math.round((existingDebt / grossIncome) * 100) : 0;

  const risk = computeClientGrade(borrower, loans, disposable);
  const initials = `${borrower.first_names?.[0] || ''}${borrower.surname?.[0] || ''}`.toUpperCase() || 'CL';

  const latestLoan = loans[0];
  const ficaDocs = [
    {
      name: 'SA Identity Document (Smart ID / Green Book)',
      status: latestLoan?.id_document_s3 || borrower.dha_verified ? 'Verified on File' : 'Pending Upload',
      ready: Boolean(latestLoan?.id_document_s3 || borrower.dha_verified),
    },
    {
      name: 'Proof of Residential Address (FICA <= 3 Months)',
      status: borrower.address_line1 ? 'Address Recorded' : 'Pending Upload',
      ready: Boolean(borrower.address_line1),
    },
    {
      name: 'Latest Payslip & Employer Verification',
      status: latestLoan?.payslip_s3 ? 'Archived in Vault' : 'Pending Upload',
      ready: Boolean(latestLoan?.payslip_s3),
    },
    {
      name: '3-Month Bank Statements (NCA S81)',
      status: latestLoan?.bank_statement_s3 ? 'Archived in Vault' : 'Pending Upload',
      ready: Boolean(latestLoan?.bank_statement_s3),
    },
    {
      name: 'Signed NCA Credit Agreements & ECTA Hash',
      status: loans.length > 0 ? `${loans.length} Agreement(s)` : 'No Agreements Yet',
      ready: loans.length > 0,
    },
  ];
  const ficaReadyCount = ficaDocs.filter((d) => d.ready).length;

  const loanRows = loans.map((l: any) => [
    <Link key={l.id} href={`/loans/${l.id}`} className="font-mono text-xs font-semibold text-[var(--text)] underline-offset-4 hover:underline">
      {l.loan_ref}
    </Link>,
    <Mono key="p">{formatCurrency(Number(l.principal_amount))}</Mono>,
    <Mono key="o">{formatCurrency(Number(l.outstanding_balance))}</Mono>,
    <Badge key="s" variant={l.loan_status === 'ACTIVE' ? 'ok' : l.loan_status === 'CLOSED' ? 'gray' : l.loan_status === 'ARREARS' ? 'err' : 'warn'}>
      {l.loan_status}
    </Badge>,
    <span key="d" className="text-xs text-[var(--text3)]">{formatDate(l.open_date)}</span>,
  ]);

  return (
    <AppShell
      title={`${borrower.first_names} ${borrower.surname}`}
      subtitle={`SA ID: ${borrower.id_number} · Institutional Client 360° Profile & FICA Inspection Archive`}
      actions={
        <div className="flex items-center gap-2">
          <Link href="/borrowers">
            <Btn variant="secondary" size="sm">
              <ChevronLeft className="h-3.5 w-3.5" />
              All Clients
            </Btn>
          </Link>
          <Link href="/loans/new">
            <Btn variant="primary" size="sm">
              <Plus className="h-3.5 w-3.5" />
              Originate Loan
            </Btn>
          </Link>
        </div>
      }
    >
      {/* Top Client Identity & Behavioral Grade Banner */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg3)] text-lg font-semibold text-[var(--text)]">
            {initials}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-semibold tracking-tight text-[var(--text)]">
                {borrower.first_names} {borrower.surname}
              </h2>
              <Badge variant={risk.grade === 'D' ? 'err' : 'ok'}>Grade {risk.grade}</Badge>
              <Badge variant={ficaReadyCount >= 4 ? 'ok' : 'warn'}>
                FICA {ficaReadyCount}/{ficaDocs.length}
              </Badge>
            </div>
            <div className="text-xs text-[var(--text2)]">
              {risk.label} · Behavioral Index {risk.score}/100 · {borrower.mobile || 'No mobile'} · {borrower.email || 'No email'}
            </div>
            <div className="text-xs text-[var(--text3)]">
              Underwriting Guidance: <span className="font-medium text-[var(--text)]">{risk.action}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6 border-t border-[var(--border)] pt-4 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--text3)]">Total Owing</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text)]">
              {formatCurrency(totalOwing)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--text3)]">Total Originated</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text)]">
              {formatCurrency(totalOriginated)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--text3)]">Repayment Record</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text)]">
              {paidLoans} Paid · {arrearsLoans} Arrears
            </div>
          </div>
        </div>
      </div>

      {/* Institutional Metrics Row */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="DHA Identity Status"
          value={borrower.dha_verified ? 'VERIFIED' : 'PENDING'}
          sub={borrower.dha_reference ? `Ref: ${borrower.dha_reference}` : 'Home Affairs HANIS check'}
        />
        <StatCard
          label="Bureau Credit Score"
          value={borrower.transunion_score ?? '—'}
          sub={`SACRRA / TransUnion · DTI ${dtiRatio}%`}
        />
        <StatCard
          label="Debt Counselling (S86)"
          value={borrower.dc_status && borrower.dc_status !== 'NONE' ? 'FLAGGED' : 'CLEAR'}
          sub={borrower.dc_status && borrower.dc_status !== 'NONE' ? 'Active NCA S86 flag' : 'No debt review flags'}
        />
        <StatCard
          label="NCA S81 Disposable Surplus"
          value={formatCurrency(disposable)}
          sub="Net income minus expenses & debt"
        />
      </div>

      {/* Main 360° Split: Left (Details + Loans) | Right (FICA Inspection Document Archive) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Loan History & Credit Agreements" subtitle="All active, paid-up, and arrears facilities tied to this consumer">
            <Table
              headers={['Loan Ref', 'Principal', 'Outstanding', 'Status', 'Opened']}
              rows={loanRows}
              emptyMsg="No loan agreements recorded for this client yet."
            />
          </Card>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card title="Consumer Identity & Address" subtitle="Statutory KYC & FICA record">
              <dl className="space-y-3 text-xs">
                <div className="flex justify-between border-b border-[var(--border-muted)] pb-2">
                  <dt className="text-[var(--text3)]">SA ID Number</dt>
                  <dd className="font-mono font-medium text-[var(--text)]">{borrower.id_number}</dd>
                </div>
                <div className="flex justify-between border-b border-[var(--border-muted)] pb-2">
                  <dt className="text-[var(--text3)]">Gender / DOB</dt>
                  <dd className="font-medium text-[var(--text)]">
                    {borrower.gender === 'M' ? 'Male' : borrower.gender === 'F' ? 'Female' : '—'} (
                    {borrower.date_of_birth ? formatDate(borrower.date_of_birth) : '—'})
                  </dd>
                </div>
                <div className="flex justify-between border-b border-[var(--border-muted)] pb-2">
                  <dt className="text-[var(--text3)]">Employer</dt>
                  <dd className="font-medium text-[var(--text)]">{borrower.employer_name || 'Unspecified'}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text3)] mb-1">Residential Address</dt>
                  <dd className="text-[var(--text2)] leading-relaxed">
                    {borrower.address_line1
                      ? `${borrower.address_line1}, ${borrower.suburb || ''} ${borrower.city || ''} ${borrower.postal_code || ''}`
                      : 'No residential address recorded'}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card title="NCA S81 Affordability Breakdown" subtitle="Monthly income vs. obligations">
              <dl className="space-y-3 text-xs">
                <div className="flex justify-between border-b border-[var(--border-muted)] pb-2">
                  <dt className="text-[var(--text3)]">Gross Monthly Income</dt>
                  <dd className="font-mono font-medium text-[var(--text)]">{formatCurrency(grossIncome)}</dd>
                </div>
                <div className="flex justify-between border-b border-[var(--border-muted)] pb-2">
                  <dt className="text-[var(--text3)]">Net Monthly Income</dt>
                  <dd className="font-mono font-medium text-[var(--text)]">{formatCurrency(netIncome)}</dd>
                </div>
                <div className="flex justify-between border-b border-[var(--border-muted)] pb-2">
                  <dt className="text-[var(--text3)]">Declared Living Expenses</dt>
                  <dd className="font-mono text-[var(--text2)]">- {formatCurrency(expenses)}</dd>
                </div>
                <div className="flex justify-between border-b border-[var(--border-muted)] pb-2">
                  <dt className="text-[var(--text3)]">Existing Bureau Debt</dt>
                  <dd className="font-mono text-[var(--text2)]">- {formatCurrency(existingDebt)}</dd>
                </div>
                <div className="flex justify-between pt-1">
                  <dt className="font-semibold text-[var(--text)]">Net Disposable Surplus</dt>
                  <dd className="font-mono font-semibold text-[var(--text)]">{formatCurrency(disposable)}</dd>
                </div>
              </dl>
            </Card>
          </div>
        </div>

        {/* Right Column: FICA & NCR Inspection Document Vault */}
        <div className="space-y-6">
          <Card
            title="FICA & NCR Inspection Vault"
            subtitle="Centralized documents ready for regulatory inspection"
          >
            <div className="divide-y divide-[var(--border-muted)]">
              {ficaDocs.map((doc) => (
                <div key={doc.name} className="flex items-start justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-start gap-2.5">
                    {doc.ready ? (
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text)]" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text3)]" />
                    )}
                    <div>
                      <div className="text-xs font-medium text-[var(--text)]">{doc.name}</div>
                      <div className="text-[11px] text-[var(--text3)]">{doc.status}</div>
                    </div>
                  </div>
                  <Badge variant={doc.ready ? 'ok' : 'warn'}>{doc.ready ? 'Ready' : 'Missing'}</Badge>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Statutory Protections" subtitle="NCA compliance checkpoints">
            <div className="space-y-3 text-xs text-[var(--text2)]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text)]" />
                <span>NCA S121 5-business-day direct-marketing cooling-off window enforced.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <FolderLock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text)]" />
                <span>NCA S129 Notice of Default required (10 business days) before legal acceleration.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text)]" />
                <span>NCA S125 Paid-Up Letters and SACRRA L700v2 updates queued automatically on settlement.</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
