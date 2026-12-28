'use client';

import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { borrowersApi, api } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import { normalizeRole } from '@/lib/rbac';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ChevronLeft, ShieldCheck, FileText, FolderLock, AlertTriangle, Plus, Eye, Pencil, X, Ban, PauseCircle, Trash2, CheckCircle2, XCircle } from 'lucide-react';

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
  const router = useRouter();
  const id = String(params.id);
  const qc = useQueryClient();

  const [isSystemOwner, setIsSystemOwner] = useState(false);
  const [showRectifyModal, setShowRectifyModal] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('lm_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        const role = normalizeRole(parsed?.role);
        setIsSystemOwner(role === 'owner' || role === 'superadmin');
      }
    } catch {
      setIsSystemOwner(false);
    }
  }, []);
  const [rectifyForm, setRectifyForm] = useState({
    firstNames: '',
    surname: '',
    idNumber: '',
    mobile: '',
    email: '',
    employerName: '',
    addressLine1: '',
    monthlyNet: '',
    monthlyExpenses: '',
    existingDebtPm: '',
  });

  const { data: borrower, isLoading, error } = useQuery({
    queryKey: ['borrower-detail', id],
    queryFn: () => borrowersApi.get(id).then((r) => r.data),
  });

  const rectifyMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.patch(`/borrowers/${id}/rectify`, payload),
    onSuccess: () => {
      toast.success('Client identity & affordability rectified and logged to audit trail');
      qc.invalidateQueries({ queryKey: ['borrower-detail', id] });
      setShowRectifyModal(false);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.error || 'Failed to rectify client details');
    },
  });

  const statusMut = useMutation({
    mutationFn: (payload: { status: 'ACTIVE' | 'SUSPENDED' | 'BANNED'; reason?: string }) =>
      api.patch(`/borrowers/${id}/status`, payload),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Account status updated');
      qc.invalidateQueries({ queryKey: ['borrower-detail', id] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to update status'),
  });

  const deleteMut = useMutation({
    mutationFn: (force?: boolean) => api.delete(`/borrowers/${id}${force ? '?force=true' : ''}`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Borrower account permanently deleted');
      router.push('/borrowers');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to delete account'),
  });

  const approveLoanMut = useMutation({
    mutationFn: (loanId: string) => api.post(`/loans/${loanId}/approve`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan application approved successfully.');
      qc.invalidateQueries({ queryKey: ['borrower-detail', id] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to approve loan application.'),
  });

  const rejectLoanMut = useMutation({
    mutationFn: ({ loanId, reason }: { loanId: string; reason: string }) =>
      api.post(`/loans/${loanId}/reject`, { reason }),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan application rejected and closed.');
      qc.invalidateQueries({ queryKey: ['borrower-detail', id] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to reject loan application.'),
  });

  const deleteLoanMut = useMutation({
    mutationFn: ({ loanId, force }: { loanId: string; force?: boolean }) =>
      api.delete(`/loans/${loanId}${force ? '?force=true' : ''}`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan record permanently removed.');
      qc.invalidateQueries({ queryKey: ['borrower-detail', id] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to delete loan record.'),
  });

  const openRectifyModal = () => {
    if (!borrower) return;
    setRectifyForm({
      firstNames: borrower.first_names || '',
      surname: borrower.surname || '',
      idNumber: borrower.id_number || '',
      mobile: borrower.mobile || '',
      email: borrower.email || '',
      employerName: borrower.employer_name || '',
      addressLine1: borrower.address_line1 || '',
      monthlyNet: borrower.monthly_net ? String(borrower.monthly_net) : '',
      monthlyExpenses: borrower.monthly_expenses ? String(borrower.monthly_expenses) : '',
      existingDebtPm: borrower.existing_debt_pm ? String(borrower.existing_debt_pm) : '',
    });
    setShowRectifyModal(true);
  };

  const handleViewDocument = async (docId: string, fileName: string) => {
    try {
      const res = await api.get(`/borrowers/${id}/documents/${docId}/view`, {
        responseType: 'blob',
      });
      const blobUrl = URL.createObjectURL(res.data);
      window.open(blobUrl, '_blank');
    } catch {
      toast.error(`Could not open ${fileName}`);
    }
  };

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
  const uploadedDocs: any[] = Array.isArray(borrower.documents) ? borrower.documents : [];
  const findDoc = (docType: string) => uploadedDocs.find((d) => d.doc_type === docType) || null;
  const idDocFile = findDoc('id_document');
  const porDocFile = findDoc('proof_of_residence');
  const payslipDocFile = findDoc('payslip');
  const bankDocFile = findDoc('bank_statement');
  const stmtAnalysis =
    borrower.bank_stmt_raw && typeof borrower.bank_stmt_raw === 'object' ? borrower.bank_stmt_raw : null;

  const ficaDocs = [
    {
      name: 'SA Identity Document (Smart ID / Green Book)',
      status: idDocFile
        ? `${idDocFile.file_name} (${formatDate(idDocFile.uploaded_at)})`
        : borrower.id_doc_s3 || latestLoan?.id_document_s3 || borrower.dha_verified
        ? 'Verified on File'
        : 'Pending Upload',
      ready: Boolean(idDocFile || borrower.id_doc_s3 || latestLoan?.id_document_s3 || borrower.dha_verified),
      docFile: idDocFile,
    },
    {
      name: 'Proof of Residential Address (FICA <= 3 Months)',
      status: porDocFile
        ? `${porDocFile.file_name} (${formatDate(porDocFile.uploaded_at)})`
        : borrower.proof_of_residence_s3 || borrower.address_line1
        ? 'Address Recorded'
        : 'Pending Upload',
      ready: Boolean(porDocFile || borrower.proof_of_residence_s3 || borrower.address_line1),
      docFile: porDocFile,
    },
    {
      name: 'Latest Payslip & Employer Verification',
      status: payslipDocFile
        ? `${payslipDocFile.file_name} (${formatDate(payslipDocFile.uploaded_at)})`
        : borrower.payslip_doc_s3 || latestLoan?.payslip_s3
        ? 'Archived in Vault'
        : 'Pending Upload',
      ready: Boolean(payslipDocFile || borrower.payslip_doc_s3 || latestLoan?.payslip_s3),
      docFile: payslipDocFile,
    },
    {
      name: '3-Month Bank Statements (NCA S81)',
      status: bankDocFile
        ? `${bankDocFile.file_name} (${formatDate(bankDocFile.uploaded_at)})`
        : borrower.bank_stmt_doc_s3 || latestLoan?.bank_statement_s3
        ? 'Archived in Vault'
        : 'Pending Upload',
      ready: Boolean(bankDocFile || borrower.bank_stmt_doc_s3 || latestLoan?.bank_statement_s3),
      docFile: bankDocFile,
    },
    {
      name: 'Signed NCA Credit Agreements & ECTA Hash',
      status: loans.length > 0 ? `${loans.length} Agreement(s)` : 'No Agreements Yet',
      ready: loans.length > 0,
      docFile: null,
    },
  ];
  const ficaReadyCount = ficaDocs.filter((d) => d.ready).length;

  const loanRows = loans.map((l: any) => {
    const menuItems: ActionMenuItem[] = [
      {
        label: 'Review Facility',
        icon: <Eye className="h-3.5 w-3.5" />,
        href: `/loans/${l.id}`,
      },
    ];
    if (l.loan_status === 'PENDING') {
      menuItems.push({
        label: 'Approve Loan',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        disabled: approveLoanMut.isPending,
        onClick: () => {
          if (window.confirm(`Approve loan ${l.loan_ref} (${formatCurrency(Number(l.principal_amount))})?`)) {
            approveLoanMut.mutate(l.id);
          }
        },
      });
    }
    if (['PENDING', 'APPROVED'].includes(String(l.loan_status))) {
      menuItems.push({
        label: 'Reject / Decline',
        icon: <XCircle className="h-3.5 w-3.5" />,
        disabled: rejectLoanMut.isPending,
        onClick: () => {
          const reason = window.prompt(`Reason for rejecting ${l.loan_ref}:`, 'Duplicate / Declined application');
          if (reason !== null) rejectLoanMut.mutate({ loanId: l.id, reason });
        },
      });
    }
    if (isSystemOwner) {
      menuItems.push({
        label: 'Delete Record (Owner)',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        dividerBefore: true,
        disabled: deleteLoanMut.isPending,
        onClick: () => {
          const isActive = ['ACTIVE', 'DISBURSED'].includes(String(l.loan_status));
          const promptMsg = isActive
            ? `System Owner Override: ${l.loan_ref} is ACTIVE. Permanently delete this loan record?`
            : `Permanently delete loan ${l.loan_ref} (${formatCurrency(Number(l.principal_amount))})? This cannot be undone.`;
          if (window.confirm(promptMsg)) {
            deleteLoanMut.mutate({ loanId: l.id, force: isActive });
          }
        },
      });
    }

    return [
      <Link key={l.id} href={`/loans/${l.id}`} className="font-mono text-xs font-semibold text-[var(--text)] underline-offset-4 hover:underline">
        {l.loan_ref}
      </Link>,
      <Mono key="p">{formatCurrency(Number(l.principal_amount))}</Mono>,
      <Mono key="o">{formatCurrency(Number(l.outstanding_balance))}</Mono>,
      <Badge key="s" variant={l.loan_status === 'ACTIVE' ? 'ok' : l.loan_status === 'CLOSED' || l.loan_status === 'DECLINED' ? 'gray' : l.loan_status === 'ARREARS' ? 'err' : 'warn'}>
        {l.loan_status}
      </Badge>,
      <span key="d" className="text-xs text-[var(--text3)]">{formatDate(l.open_date)}</span>,
      <ActionMenu key="a" items={menuItems} label={`Actions for ${l.loan_ref}`} />,
    ];
  });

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
          <Card title="Loan History & Credit Agreements" subtitle="Approve, review, reject, or remove facilities tied to this consumer">
            <Table
              headers={['Loan Ref', 'Principal', 'Outstanding', 'Status', 'Opened', 'Actions']}
              rows={loanRows}
              emptyMsg="No loan agreements recorded for this client yet."
            />
          </Card>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card
              title="Consumer Identity & Address"
              subtitle="Statutory KYC & FICA record — rectify against uploaded ID book if needed"
              action={
                <Btn size="sm" variant="secondary" onClick={openRectifyModal}>
                  <Pencil className="h-3 w-3" />
                  Rectify Details
                </Btn>
              }
            >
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
                  <div className="flex items-center gap-2 shrink-0">
                    {doc.docFile && (
                      <Btn
                        size="sm"
                        variant="secondary"
                        onClick={() => handleViewDocument(doc.docFile.id, doc.docFile.file_name)}
                      >
                        <Eye className="h-3 w-3" />
                        View
                      </Btn>
                    )}
                    <Badge variant={doc.ready ? 'ok' : 'warn'}>{doc.ready ? 'Ready' : 'Missing'}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {stmtAnalysis && (
            <Card
              title="Bank Statement Merit & Risk Flags"
              subtitle="Automated gambling, unpaid debit, and affordability scan"
            >
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-[var(--border-muted)] pb-2.5">
                  <span className="text-[var(--text3)]">Merit Score / Grade</span>
                  <Badge variant={stmtAnalysis.meritScore >= 70 ? 'ok' : stmtAnalysis.meritScore >= 45 ? 'warn' : 'err'}>
                    Grade {stmtAnalysis.meritGrade} · {stmtAnalysis.meritScore}/100 ({stmtAnalysis.recommendation})
                  </Badge>
                </div>
                <div className="flex items-center justify-between border-b border-[var(--border-muted)] pb-2.5">
                  <span className="text-[var(--text3)]">Max Recommended Loan</span>
                  <Mono>{formatCurrency(Number(stmtAnalysis.maxRecommendedLoanZar || 0))}</Mono>
                </div>
                {Array.isArray(stmtAnalysis.flags) && stmtAnalysis.flags.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    {stmtAnalysis.flags.map((f: any, idx: number) => (
                      <div key={idx} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-[11px]">
                        <div className="font-semibold text-[var(--text)]">{f.label}</div>
                        {f.matches?.length > 0 && (
                          <div className="text-[var(--text3)] mt-0.5">Matched: {f.matches.join(', ')}</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-[var(--text3)]">No gambling or unpaid debit flags detected.</div>
                )}
              </div>
            </Card>
          )}

          <Card
            title="Account Governance & Access Controls"
            subtitle="Institutional lifecycle controls — Suspend, Ban, or permanently delete non-active accounts"
          >
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[var(--border-muted)] pb-2.5">
                <span className="text-[var(--text3)]">Account Status</span>
                <Badge
                  variant={
                    borrower.account_status === 'BANNED'
                      ? 'err'
                      : borrower.account_status === 'SUSPENDED'
                      ? 'warn'
                      : 'ok'
                  }
                >
                  {borrower.account_status || 'ACTIVE'}
                </Badge>
              </div>
              {borrower.account_status_reason && (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-[11px] text-[var(--text2)]">
                  {borrower.account_status_reason}
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {borrower.account_status === 'SUSPENDED' || borrower.account_status === 'BANNED' ? (
                  <Btn
                    size="sm"
                    variant="primary"
                    disabled={statusMut.isPending}
                    onClick={() => statusMut.mutate({ status: 'ACTIVE', reason: 'Reactivated by Admin' })}
                  >
                    Reactivate Account
                  </Btn>
                ) : (
                  <Btn
                    size="sm"
                    variant="secondary"
                    disabled={statusMut.isPending}
                    onClick={() => {
                      const reason = window.prompt('Reason for suspending/pausing this account:', 'Pending verification review');
                      if (reason !== null) statusMut.mutate({ status: 'SUSPENDED', reason });
                    }}
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    Suspend / Pause
                  </Btn>
                )}

                {borrower.account_status !== 'BANNED' && (
                  <Btn
                    size="sm"
                    variant="secondary"
                    disabled={statusMut.isPending}
                    onClick={() => {
                      const reason = window.prompt('Reason for banning/blacklisting this account:', 'Behavioural / compliance risk');
                      if (reason !== null) statusMut.mutate({ status: 'BANNED', reason });
                    }}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Ban Account
                  </Btn>
                )}

                {isSystemOwner && (
                  <Btn
                    size="sm"
                    variant="danger"
                    disabled={deleteMut.isPending}
                    onClick={() => {
                      const hasActive = loans.some((l) => ['ACTIVE', 'DISBURSED'].includes(String(l.loan_status)));
                      const msg = hasActive
                        ? `System Owner Override: ${borrower.first_names} ${borrower.surname} has an ACTIVE loan. Permanently delete this account and all linked records? This cannot be undone.`
                        : `Permanently delete ${borrower.first_names} ${borrower.surname} and all applications/documents? This cannot be undone.`;
                      if (window.confirm(msg)) {
                        deleteMut.mutate(hasActive);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Account (Owner)
                  </Btn>
                )}
              </div>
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
      {/* Rectify Client Identity & Affordability Modal */}
      {showRectifyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Rectify Client Identity &amp; Budget</h2>
                <p className="mt-1 text-xs text-[var(--text3)]">
                  Correct legal names, SA ID number, or verified monthly income against the client&apos;s uploaded ID book and bank statements.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRectifyModal(false)}
                className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                rectifyMut.mutate(rectifyForm);
              }}
              className="mt-5 space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">Legal First Names *</label>
                  <input
                    type="text"
                    required
                    value={rectifyForm.firstNames}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, firstNames: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">Legal Surname *</label>
                  <input
                    type="text"
                    required
                    value={rectifyForm.surname}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, surname: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">13-Digit SA ID Number *</label>
                  <input
                    type="text"
                    required
                    maxLength={13}
                    value={rectifyForm.idNumber}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, idNumber: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">Mobile</label>
                  <input
                    type="text"
                    value={rectifyForm.mobile}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, mobile: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">Employer</label>
                  <input
                    type="text"
                    value={rectifyForm.employerName}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, employerName: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">Residential Address</label>
                  <input
                    type="text"
                    value={rectifyForm.addressLine1}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, addressLine1: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">Verified Net Income</label>
                  <input
                    type="number"
                    value={rectifyForm.monthlyNet}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, monthlyNet: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">Verified Expenses</label>
                  <input
                    type="number"
                    value={rectifyForm.monthlyExpenses}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, monthlyExpenses: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text2)]">Existing Debt</label>
                  <input
                    type="number"
                    value={rectifyForm.existingDebtPm}
                    onChange={(e) => setRectifyForm({ ...rectifyForm, existingDebtPm: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" size="sm" onClick={() => setShowRectifyModal(false)}>
                  Cancel
                </Btn>
                <Btn type="submit" variant="primary" size="sm" disabled={rectifyMut.isPending}>
                  {rectifyMut.isPending ? 'Saving...' : 'Save Rectification'}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
