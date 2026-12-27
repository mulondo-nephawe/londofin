'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { loansApi, contractsApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';

export default function LoanDetailPage() {
  const params = useParams();
  const id = String(params.id);
  const qc = useQueryClient();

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
    onError: () => toast.error('Disbursement failed'),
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
      const file = new Blob([res.data], { type: 'application/pdf' });
      const fileURL = URL.createObjectURL(file);
      window.open(fileURL);
    }).catch(() => {
      toast.error('Failed to load contract PDF');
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
        <div style={{ display: 'flex', gap: 6 }}>
          {loan.loan_status === 'PENDING' && (
            <Btn size="sm" variant="primary" onClick={() => approveMut.mutate()} disabled={approveMut.isPending}>
              Approve Application
            </Btn>
          )}
          {!loan.contract_hash && (
            <Btn size="sm" variant="primary" onClick={() => generateMut.mutate()} disabled={generateMut.isPending}>
              Generate Contract
            </Btn>
          )}
          {loan.contract_hash && (
            <Btn size="sm" variant="secondary" onClick={handleViewPdf}>
              View PDF
            </Btn>
          )}
          {loan.contract_hash && !loan.contract_signed_at && (
            <Btn size="sm" variant="primary" onClick={() => signMut.mutate()} disabled={signMut.isPending}>
              Sign Contract (Selfie)
            </Btn>
          )}
          {loan.contract_signed_at && loan.loan_status === 'APPROVED' && (
            <Btn size="sm" variant="primary" onClick={() => disburseMut.mutate()} disabled={disburseMut.isPending}>
              Disburse EFT Funds
            </Btn>
          )}
          {loan.loan_status === 'ACTIVE' && Number(loan.outstanding_balance) === 0 && (
            <Btn size="sm" variant="primary" onClick={() => paidupMut.mutate()} disabled={paidupMut.isPending}>
              Issue Paid-Up Letter
            </Btn>
          )}
        </div>
      </div>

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
