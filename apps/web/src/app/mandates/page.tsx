'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { mandatesApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';

export default function MandatesPage() {
  const qc = useQueryClient();

  const { data: mandates, isLoading } = useQuery({
    queryKey: ['mandates-list'],
    queryFn: () => mandatesApi.list().then(r => r.data),
  });

  const verifyMut = useMutation({
    mutationFn: (id: string) => mandatesApi.verify(id),
    onSuccess: (res) => {
      if (res.data.tampered) {
        toast.error(`Tampering alert! Hash mismatch detected!`);
      } else {
        toast.success(`Mandate verified. Integrity check passed.`);
      }
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
    },
    onError: () => toast.error('Verification failed'),
  });

  const authMut = useMutation({
    mutationFn: (netcashRef: string) => mandatesApi.authenticateMock(netcashRef),
    onSuccess: () => {
      toast.success('Mock DebiCheck authentication triggered');
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
    },
    onError: () => toast.error('Mock authentication failed'),
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => mandatesApi.cancel(id),
    onSuccess: () => {
      toast.success('Mandate cancelled');
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
    },
    onError: () => toast.error('Cancellation failed'),
  });

  const rows = (mandates || []).map((m: any) => [
    <Mono key="ref" color="var(--accent)">{m.netcash_ref || '–'}</Mono>,
    m.borrower_name,
    <Link key={m.loan_id} href={`/loans/${m.loan_id}`} style={{ color: 'var(--purple)', textDecoration: 'none', }}>{m.loan_ref}</Link>,
    <Mono key="a">{formatCurrency(m.amount)}</Mono>,
    `${m.debit_day}th`,
    m.bank_name,
    m.sarb_token ? <Mono key="t" color="var(--text3)">{m.sarb_token.substring(0, 16)}…</Mono> : '–',
    <Badge key="s" variant={m.status === 'AUTHENTICATED' ? 'ok' : m.status === 'PENDING' ? 'warn' : 'err'}>{m.status}</Badge>,
    <div key="actions" style={{ display: 'flex', gap: 6 }}>
      {m.status === 'PENDING' && (
        <Btn size="sm" variant="primary" onClick={() => authMut.mutate(m.netcash_ref)} disabled={authMut.isPending}>
          Authorize (Mock)
        </Btn>
      )}
      {m.status === 'AUTHENTICATED' && (
        <Btn size="sm" onClick={() => verifyMut.mutate(m.id)} disabled={verifyMut.isPending}>
          Verify Integrity
        </Btn>
      )}
      {m.status !== 'CANCELLED' && (
        <Btn size="sm" variant="danger" onClick={() => cancelMut.mutate(m.id)} disabled={cancelMut.isPending}>
          Cancel
        </Btn>
      )}
    </div>
  ]);

  const activeCount = mandates?.filter((m: any) => m.status === 'AUTHENTICATED').length || 0;
  const pendingCount = mandates?.filter((m: any) => m.status === 'PENDING').length || 0;

  return (
    <AppShell title="DebiCheck TT1 Mandates">
      <Alert variant="success">
        <span>DebiCheck TT1 mandates are pre-authorised, real-time debit orders processed directly through Netcash and verified by the SARB. Once authenticated via SMS/ATM by the borrower, they cannot be disputed without proof, dramatically reducing default risk.</span>
      </Alert>

      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="Total Mandates" value={mandates?.length ?? '–'} sub="All registered mandates" color="cyan" />
        <StatCard label="Active DebiCheck" value={activeCount} sub="Collections secured" color="green" />
        <StatCard label="Pending Auth" value={pendingCount} sub="SMS tokens sent" color="amber" />
        <StatCard label="Integrity Guard" value="Active" sub="Tamper checks running" color="purple" />
      </div>

      <Card title="Active DebiCheck Registrations">
        <Table
          headers={['Netcash Ref', 'Borrower', 'Loan Ref', 'Amount', 'Debit Day', 'Bank', 'SARB Token', 'Status', 'Actions']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No DebiCheck mandates registered yet."
        />
      </Card>
    </AppShell>
  );
}
