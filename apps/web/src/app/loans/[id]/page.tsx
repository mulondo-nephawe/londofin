'use client';
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { loansApi, contractsApi, api } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import { normalizeRole } from '@/lib/rbac';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ChevronLeft, XCircle, ShieldAlert, Trash2 } from 'lucide-react';

export default function LoanDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id);
  const qc = useQueryClient();
  const [isSystemOwner, setIsSystemOwner] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('lm_user');
      if (raw) {
        const role = normalizeRole(JSON.parse(raw)?.role);
        setIsSystemOwner(role === 'owner' || role === 'superadmin');
      }
    } catch {
      setIsSystemOwner(false);
    }
  }, []);

  const { data: loan, isLoading, error } = useQuery({
    queryKey: ['loan-detail', id],
    queryFn: () => loansApi.get(id).then(r => r.data),
  });

  const generateMut = useMutation({
    mutationFn: () => loansApi.generateContract(id, { officerName: 'Authorised Agent' }),
    onSuccess: () => {
      toast.success('Contract generated successfully');
      qc.invalidateQueries({ queryKey: ['loan-detail', id] });
    },
    onError: () => toast.error('Contract generation failed'),
  });

  const approveMut = useMutation({
    mutationFn: () => loansApi.approve(id),
    onSuccess: () => {
      toast.success('Loan application approved');
      qc.invalidateQueries({ queryKey: ['loan-detail', id] });
    },
    onError: () => toast.error('Approval failed'),
  });

  const signMut = useMutation({
    mutationFn: () => contractsApi.sign(id, {
      signatureSvg: '<svg><path d="M10,20 L30,40" /></svg>',
      selfieBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
      gpsLat: -26.2041,
      gpsLng: 28.0473,
      deviceFingerprint: 'web-detail-ui'
    }),
    onSuccess: () => {
      toast.success('Contract signed and biometric verified');
      qc.invalidateQueries({ queryKey: ['loan-detail', id] });
    },
    onError: () => toast.error('Signature capture failed'),
  });

  const disburseMut = useMutation({
    mutationFn: () => loansApi.disburse(id),
    onSuccess: () => {
      toast.success('Loan disbursed successfully');
      qc.invalidateQueries({ queryKey: ['loan-detail', id] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Disbursement failed'),
  });

  const rejectMut = useMutation({
    mutationFn: (reason: string) => api.post(`/loans/${id}/reject`, { reason }),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan rejected and closed.');
      qc.invalidateQueries({ queryKey: ['loan-detail', id] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Rejection failed'),
  });

  const ntuMut = useMutation({
    mutationFn: () => api.post(`/loans/${id}/not-taken-up`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Marked Not Taken Up — 30-day anti-fraud cooling-off applied.');
      qc.invalidateQueries({ queryKey: ['loan-detail', id] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Could not mark Not Taken Up'),
  });

  const deleteMut = useMutation({
    mutationFn: (force?: boolean) => api.delete(`/loans/${id}${force ? '?force=true' : ''}`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan permanently deleted.');
      router.push('/loans');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to delete loan'),
  });

  const paidupMut = useMutation({
    mutationFn: () => contractsApi.paidup(id),
    onSuccess: () => {
      toast.success('Paid-up letter generated, loan closed.');
      qc.invalidateQueries({ queryKey: ['loan-detail', id] });
    },
    onError: () => toast.error('Paid-up letter generation failed'),
  });

  if (isLoading) {
    return (
      <AppShell title="Loan Agreement Detail">
        <Card title="Loading Agreement...">
          <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text3)' }}>
            Retrieving Credit Agreement from Ledger...
          </div>
        </Card>
      </AppShell>
    );
  }

  if (error || !loan) {
    return (
      <AppShell title="Loan Agreement Detail">
        <Alert variant="danger">
          <span>Loan not found or failed to load. Please verify the ID.</span>
        </Alert>
        <Link href="/loans">
          <Btn variant="secondary"><ChevronLeft size={14} /> Back to Loans</Btn>
        </Link>
      </AppShell>
    );
  }

  const handleViewPdf = () => {
    contractsApi.downloadPdf(id).then(res => {
      const contentType = String(res.headers?.['content-type'] || 'text/html');
      const isHtml = contentType.includes('text/html');
      const file = new Blob([res.data], { type: isHtml ? 'text/html;charset=utf-8' : 'application/pdf' });
      const fileURL = URL.createObjectURL(file);
      window.open(fileURL, '_blank');
    }).catch(() => {
      toast.error('Failed to load contract document');
    });
  };

  const handleViewDocument = (docType: string) => {
    loansApi.downloadDocument(id, docType).then(res => {
      const contentType = String(res.headers['content-type'] || 'application/pdf');
      const file = new Blob([res.data], { type: contentType });
      const fileURL = URL.createObjectURL(file);
      window.open(fileURL);
    }).catch(() => {
      toast.error('Failed to load document. Make sure it has been uploaded.');
    });
  };

  const paymentRows = (loan.payments || []).map((p: any) => [
    <Mono key="d" color="var(--text2)">{formatDate(p.payment_date)}</Mono>,
    <Mono key="a">{formatCurrency(p.amount)}</Mono>,
    p.netcash_ref ? <Mono key="n" color="var(--text3)">{p.netcash_ref}</Mono> : <span style={{ color: 'var(--text3)' }}>Manual</span>,
    <Badge key="s" variant={p.status === 'COLLECTED' ? 'ok' : p.status === 'PENDING' ? 'warn' : 'err'}>{p.status}</Badge>,
    p.failure_reason || '–'
  ]);

  return (
    <AppShell title={`Loan Reference: ${loan.loan_ref}`}>
      <div style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Link href="/loans">
          <Btn size="sm"><ChevronLeft size={13} style={{ marginRight: 4 }} />Back to list</Btn>
        </Link>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {loan.loan_status === 'PENDING' && (
            <Btn size="sm" variant="primary" onClick={() => approveMut.mutate()} disabled={approveMut.isPending}>
              {approveMut.isPending ? 'Approving...' : 'Approve & Send Contract to Client'}
            </Btn>
          )}
          {loan.loan_status === 'APPROVED' && !loan.contract_hash && (
            <Btn size="sm" variant="secondary" onClick={() => generateMut.mutate()} disabled={generateMut.isPending}>
              {generateMut.isPending ? 'Generating...' : 'Re-Generate Contract'}
            </Btn>
          )}
          {(loan.contract_hash || loan.contract_signed_at) && (
            <Btn size="sm" variant="secondary" onClick={handleViewPdf}>
              {loan.contract_signed_at ? 'View Signed Contract' : 'Preview Draft Contract'}
            </Btn>
          )}
          {loan.loan_status === 'APPROVED' &&
            loan.contract_signed_at &&
            !['AUTHENTICATED', 'ACTIVE'].includes(String(loan.mandate?.status || '').toUpperCase()) && (
              <Link href="/mandates">
                <Btn size="sm" variant="primary">
                  Initiate DebiCheck Mandate →
                </Btn>
              </Link>
            )}
          {loan.loan_status === 'APPROVED' &&
            loan.contract_signed_at &&
            ['AUTHENTICATED', 'ACTIVE'].includes(String(loan.mandate?.status || '').toUpperCase()) && (
              <Btn size="sm" variant="primary" onClick={() => disburseMut.mutate()} disabled={disburseMut.isPending}>
                {disburseMut.isPending ? 'Disbursing...' : 'Disburse EFT Funds'}
              </Btn>
            )}
          {loan.loan_status === 'ACTIVE' && Number(loan.outstanding_balance) === 0 && (
            <Btn size="sm" variant="primary" onClick={() => paidupMut.mutate()} disabled={paidupMut.isPending}>
              Issue Paid-Up Letter
            </Btn>
          )}
          <ActionMenu
            label="More Loan Controls"
            items={[
              ...(['PENDING', 'APPROVED'].includes(String(loan.loan_status))
                ? [
                    {
                      label: 'Reject / Decline Loan',
                      icon: <XCircle className="h-3.5 w-3.5" />,
                      onClick: () => {
                        const reason = window.prompt(`Reason for rejecting ${loan.loan_ref}:`, 'Declined during underwriting');
                        if (reason !== null) rejectMut.mutate(reason);
                      },
                    } as ActionMenuItem,
                  ]
                : []),
              ...(loan.loan_status === 'APPROVED'
                ? [
                    {
                      label: 'Mark Not Taken Up (30d Lock)',
                      icon: <ShieldAlert className="h-3.5 w-3.5" />,
                      onClick: () => {
                        if (window.confirm(`Mark ${loan.loan_ref} as Not Taken Up and apply 30-day anti-fraud cooling-off?`)) {
                          ntuMut.mutate();
                        }
                      },
                    } as ActionMenuItem,
                  ]
                : []),
              ...(isSystemOwner
                ? [
                    {
                      label: 'Delete Loan Record (Owner)',
                      icon: <Trash2 className="h-3.5 w-3.5" />,
                      danger: true,
                      dividerBefore: true,
                      onClick: () => {
                        const isActive = ['ACTIVE', 'DISBURSED'].includes(String(loan.loan_status));
                        const msg = isActive
                          ? `System Owner Override: ${loan.loan_ref} is ACTIVE. Permanently delete this record?`
                          : `Permanently delete ${loan.loan_ref}? This cannot be undone.`;
                        if (window.confirm(msg)) deleteMut.mutate(isActive);
                      },
                    } as ActionMenuItem,
                  ]
                : []),
            ]}
          />
        </div>
      </div>

      {/* 4-Gate Institutional Origination & Legal Recovery Pipeline */}
      {(() => {
        const st = String(loan.loan_status || '').toUpperCase();
        const closeReason = String(loan.close_reason || '').toUpperCase();
        const isWithdrawn = st === 'CLOSED' && closeReason === 'WD';
        const isDeclined = st === 'DECLINED' || (st === 'CLOSED' && ['RJ', 'NT'].includes(closeReason));
        const isPaidUp = st === 'CLOSED' && closeReason === 'PU';

        if (isWithdrawn || isDeclined) {
          return (
            <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text)]">
                  {isWithdrawn ? 'Application Withdrawn / Cancelled by Client' : 'Application Declined / Closed'}
                </span>
                <Badge variant="err">{isWithdrawn ? 'WITHDRAWN' : 'DECLINED'}</Badge>
              </div>
              <div className="mt-1 text-[11px] text-[var(--text2)]">
                This application was terminated prior to disbursement. No contract is active, no DebiCheck mandate is pending, and no EFT funds were disbursed.
              </div>
            </div>
          );
        }

        const isDisbursed = ['ACTIVE', 'ARREARS'].includes(st) || isPaidUp;
        const isApprovedOrBeyond = st === 'APPROVED' || isDisbursed;
        const mandateAuth = ['AUTHENTICATED', 'ACTIVE'].includes(String(loan.mandate?.status || '').toUpperCase());

        return (
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: 'Gate 1 · Due Diligence',
                done: isApprovedOrBeyond,
                detail:
                  st === 'PENDING'
                    ? 'Verify FICA/affordability then Approve'
                    : 'Approved & contract dispatched',
              },
              {
                step: 'Gate 2 · Client ECTA Signature',
                done: Boolean(loan.contract_signed_at),
                detail: loan.contract_signed_at
                  ? `Signed by client on ${formatDate(loan.contract_signed_at)}`
                  : 'Awaiting client OTP signature on portal',
              },
              {
                step: 'Gate 3 · DebiCheck Mandate',
                done: mandateAuth,
                detail: mandateAuth
                  ? `Authenticated (${loan.mandate?.netcash_ref || 'Verified'})`
                  : loan.contract_signed_at
                  ? 'Awaiting client mandate auth on portal'
                  : 'Locked until client signs contract',
              },
              {
                step: 'Gate 4 · EFT Disbursement',
                done: isDisbursed,
                detail: isPaidUp
                  ? 'Disbursed & Paid Up in Full (PU)'
                  : isDisbursed
                  ? `Disbursed (${loan.disbursement_ref || 'Active'})`
                  : loan.contract_signed_at && mandateAuth
                  ? 'All gates passed — Ready to disburse'
                  : 'Locked until Gates 1–3 complete',
              },
            ].map((g) => (
              <div
                key={g.step}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text)]">{g.step}</span>
                  <Badge variant={g.done ? 'ok' : 'warn'}>{g.done ? 'Complete' : 'Pending'}</Badge>
                </div>
                <div className="mt-1.5 text-[11px] text-[var(--text3)]">{g.detail}</div>
              </div>
            ))}
          </div>
        );
      })()}

      <div className="grid grid-cols-5 gap-3 mb-5">
        <StatCard label="Principal Amount" value={formatCurrency(loan.principal_amount)} sub="Approved credit limit" color="cyan" />
        <StatCard label="Outstanding Balance" value={formatCurrency(loan.outstanding_balance)} sub="Capital remaining" color="green" />
        <StatCard label="Monthly Instalment" value={formatCurrency(loan.instalment_amount)} sub="Capital + Service Fee" color="green" />
        <StatCard label="Interest Rate" value={`${loan.interest_rate_pa}%`} sub="Per annum rate" color="cyan" />
        <StatCard label="Arrears Status" value={loan.payment_status_code === '000' ? 'Current' : `${loan.days_in_arrears}d`} sub={loan.payment_status_code === '000' ? 'On track' : `Arrears: R ${loan.arrears_amount}`} color={loan.payment_status_code === '000' ? 'green' : 'red'} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Credit Agreement details */}
          <Card title="Credit Agreement Parameters (NCA S93)">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Borrower / Consumer</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>
                  <Link href={`/borrowers/${loan.borrower_id}`} style={{ color: 'var(--text)', textDecoration: 'none' }}>
                    {loan.first_names} {loan.surname}
                  </Link>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>ID Number</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: 'var(--text)', marginTop: 2 }}>{loan.id_number}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Initiation Fee (S101)</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: 'var(--text)', marginTop: 2 }}>{formatCurrency(loan.initiation_fee || 0)}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Service Fee (S102)</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: 'var(--text)', marginTop: 2 }}>{formatCurrency(loan.service_fee_pm || 0)} /mo</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Term Length</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>{loan.term_months} months</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Loan Status</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>
                  <Badge variant={loan.loan_status === 'ACTIVE' ? 'ok' : loan.loan_status === 'CLOSED' ? 'gray' : 'warn'}>{loan.loan_status}</Badge>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Capital Provider</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>{loan.creditor_name || 'Own Capital Pool'}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Loan Purpose</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>{loan.loan_purpose}</div>
              </div>
            </div>
          </Card>

          {/* DebiCheck Collection details */}
          <Card title="DebiCheck TT1 mandate Details">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Mandate Reference</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: 'var(--text)', marginTop: 2 }}>{loan.debicheck_mandate || 'None'}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Debit Day</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>{loan.debit_day}th of month</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Bank Account Number</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: 'var(--text)', marginTop: 2 }}>{loan.bank_account_no || '–'}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Bank Name</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>{loan.bank_name || '–'} ({loan.bank_branch_code})</div>
              </div>
            </div>
          </Card>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Uploaded Verification Documents */}
          <Card title="Client Verification Documents">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {[
                { type: 'id_document', label: 'South African ID Copy', key: 'id_document_s3' },
                { type: 'payslip', label: 'Recent Payslip', key: 'payslip_s3' },
                { type: 'bank_statement', label: '3 Months Bank Statements', key: 'bank_statement_s3' },
              ].map((doc) => {
                const hasDoc = !!loan[doc.key];
                return (
                  <div key={doc.type} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 12 }}>{doc.label}</span>
                    {hasDoc ? (
                      <button
                        onClick={() => handleViewDocument(doc.type)}
                        style={{ background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', fontSize: 12, fontWeight: 'bold', padding: 0 }}
                      >
                        View Document
                      </button>
                    ) : (
                      <span style={{ color: 'var(--text3)', fontSize: 12 }}>Not Uploaded</span>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Document Verification status */}
          <Card title="Pre-Agreement & ECTA Integrity">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontSize: 12 }}>Contract Generated</span>
                <Badge variant={loan.contract_hash ? 'ok' : 'gray'}>{loan.contract_hash ? 'YES' : 'NO'}</Badge>
              </div>
              {loan.contract_hash && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ fontSize: 12 }}>SHA-256 PDF Hash</span>
                  <Mono color="var(--text3)">{loan.contract_hash.substring(0, 16)}…</Mono>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontSize: 12 }}>Contract E-Signed</span>
                <Badge variant={loan.contract_signed_at ? 'ok' : 'gray'}>{loan.contract_signed_at ? 'YES' : 'NO'}</Badge>
              </div>
              {loan.contract_signed_at && (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 12 }}>Signature Timestamp</span>
                    <Mono color="var(--text3)">{formatDate(loan.contract_signed_at)}</Mono>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0' }}>
                    <span style={{ fontSize: 12 }}>E-Signature File (S3)</span>
                    <Mono color="var(--text3)">{loan.borrower_sig_s3 ? 'signature.svg' : '–'}</Mono>
                  </div>
                </>
              )}
            </div>
          </Card>

          {/* Payment History */}
          <Card title="Repayment Receipts History">
            <Table
              headers={['Date', 'Amount', 'Reference', 'Status', 'Failure Notes']}
              rows={paymentRows}
              emptyMsg="No repayments received for this account yet."
            />
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
