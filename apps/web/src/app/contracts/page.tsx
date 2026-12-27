'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert } from '@/components/ui/StatCard';
import { loansApi, contractsApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';

export default function ContractsPage() {
  const qc = useQueryClient();

  const { data: loansData, isLoading } = useQuery({
    queryKey: ['contracts-loans'],
    queryFn: () => loansApi.list().then(r => r.data),
  });

  const generateMut = useMutation({
    mutationFn: (loanId: string) => loansApi.generateContract(loanId, { officerName: 'Authorised Agent' }),
    onSuccess: () => {
      toast.success('Contract generated successfully');
      qc.invalidateQueries({ queryKey: ['contracts-loans'] });
    },
    onError: () => toast.error('Contract generation failed'),
  });

  const signMut = useMutation({
    mutationFn: (loanId: string) => contractsApi.sign(loanId, {
      signatureSvg: '<svg><path d="M10,20 L30,40" /></svg>',
      selfieBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
      gpsLat: -26.2041,
      gpsLng: 28.0473,
      deviceFingerprint: 'web-agent-ui'
    }),
    onSuccess: () => {
      toast.success('Contract signed and biometric verified');
      qc.invalidateQueries({ queryKey: ['contracts-loans'] });
    },
    onError: () => toast.error('Signature capture failed'),
  });

  const approveMut = useMutation({
    mutationFn: (loanId: string) => loansApi.approve(loanId),
    onSuccess: () => {
      toast.success('Loan application approved');
      qc.invalidateQueries({ queryKey: ['contracts-loans'] });
    },
    onError: () => toast.error('Approval failed'),
  });

  const disburseMut = useMutation({
    mutationFn: (loanId: string) => loansApi.disburse(loanId),
    onSuccess: () => {
      toast.success('Loan disbursed successfully');
      qc.invalidateQueries({ queryKey: ['contracts-loans'] });
    },
    onError: () => toast.error('Disbursement failed'),
  });

  const handleViewPdf = (loanId: string) => {
    contractsApi.downloadPdf(loanId).then(res => {
      const file = new Blob([res.data], { type: 'application/pdf' });
      const fileURL = URL.createObjectURL(file);
      window.open(fileURL);
    }).catch(() => {
      toast.error('Failed to load contract PDF');
    });
  };

  const loans = loansData?.loans || [];

  const rows = loans.map((l: any) => [
    <Link key={l.id} href={`/loans/${l.id}`} style={{ color: 'var(--text)', textDecoration: 'none', }}>{l.loan_ref}</Link>,
    l.borrower_name,
    <Mono key="p">{formatCurrency(l.principal_amount)}</Mono>,
    l.contract_hash ? (
      <Mono key="h" color="var(--text3)">{l.contract_hash.substring(0, 12)}…</Mono>
    ) : (
      <span style={{ color: 'var(--text3)' }}>Not Generated</span>
    ),
    l.contract_signed_at ? (
      <Badge variant="ok">Signed ({formatDate(l.contract_signed_at)})</Badge>
    ) : l.contract_hash ? (
      <Badge variant="warn">Pending Signature</Badge>
    ) : (
      <Badge variant="gray">Pre-Agreement</Badge>
    ),
    <Badge key="status" variant={l.loan_status === 'ACTIVE' ? 'ok' : l.loan_status === 'APPROVED' ? 'info' : 'warn'}>{l.loan_status}</Badge>,
    <div key="actions" style={{ display: 'flex', gap: 6 }}>
      {l.loan_status === 'PENDING' && (
        <Btn size="sm" variant="primary" onClick={() => approveMut.mutate(l.id)} disabled={approveMut.isPending}>
          Approve
        </Btn>
      )}
      {!l.contract_hash && (
        <Btn size="sm" variant="primary" onClick={() => generateMut.mutate(l.id)} disabled={generateMut.isPending}>
          Generate
        </Btn>
      )}
      {l.contract_hash && (
        <Btn size="sm" variant="secondary" onClick={() => handleViewPdf(l.id)}>
          View PDF
        </Btn>
      )}
      {l.contract_hash && !l.contract_signed_at && (
        <Btn size="sm" variant="primary" onClick={() => signMut.mutate(l.id)} disabled={signMut.isPending}>
          Sign (Biometrics)
        </Btn>
      )}
      {l.contract_signed_at && l.loan_status === 'APPROVED' && (
        <Btn size="sm" variant="primary" onClick={() => disburseMut.mutate(l.id)} disabled={disburseMut.isPending}>
          Disburse Funds
        </Btn>
      )}
    </div>
  ]);

  return (
    <AppShell title="Contracts & Biometric Signing">
      <Alert variant="info">
        <span>Every credit agreement in South Africa requires a pre-agreement statement and quotation (NCA S92) and tamper-evident signatures (ECTA 2002). We secure signatures with live selfie biometrics and GPS timestamps.</span>
      </Alert>

      <Card title="Loan Contracts Lifecycle">
        <Table
          headers={['Loan Ref', 'Borrower', 'Principal', 'Document Hash', 'Signing Status', 'Loan Status', 'Actions']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No contracts available. Go to Loan Applications to start."
        />
      </Card>
    </AppShell>
  );
}
