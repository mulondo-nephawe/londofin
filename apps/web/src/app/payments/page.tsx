'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { paymentsApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';

export default function PaymentsPage() {
  const qc = useQueryClient();

  const { data: payments, isLoading } = useQuery({
    queryKey: ['payments-list'],
    queryFn: () => paymentsApi.list().then(r => r.data),
  });

  const rows = (payments || []).map((p: any) => [
    <Mono key="d" color="var(--text2)">{formatDate(p.payment_date)}</Mono>,
    p.borrower_name,
    <Link key={p.loan_id} href={`/loans/${p.loan_id}`} style={{ color: 'var(--text)', textDecoration: 'none', }}>{p.loan_ref}</Link>,
    <Mono key="a" color="#E2EAF4">{formatCurrency(p.amount)}</Mono>,
    p.netcash_ref ? <Mono key="n" color="var(--text3)">{p.netcash_ref}</Mono> : <span style={{ color: 'var(--text3)' }}>Manual</span>,
    <Badge key="s" variant={p.status === 'COLLECTED' ? 'ok' : p.status === 'PENDING' ? 'warn' : 'err'}>{p.status}</Badge>,
    p.failure_reason || '–'
  ]);

  const totalCollected = payments
    ?.filter((p: any) => p.status === 'COLLECTED')
    .reduce((sum: number, p: any) => sum + Number(p.amount), 0) || 0;

  const failureRate = payments?.length 
    ? ((payments.filter((p: any) => p.status === 'FAILED' || p.status === 'NSF').length / payments.length) * 100).toFixed(1)
    : '0.0';

  return (
    <AppShell title="Collections & Receipts">
      <Alert variant="info">
        <span></span>
        <span>Payments are synchronized automatically with Netcash. Direct Debit receipts, DebiCheck authentication results, and unpaid notifications (NSF) populate in real-time.</span>
      </Alert>

      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="Total Receipts (LTM)" value={formatCurrency(totalCollected)} sub="EFT + Debit Orders" color="green" />
        <StatCard label="Total Transactions" value={payments?.length ?? '–'} sub="Processed logs" color="cyan" />
        <StatCard label="Failed/NSF Rate" value={`${failureRate}%`} sub="Unpaid debit order return" color="amber" />
        <StatCard label="Disbursement Service" value="Online" sub="Netcash EFT API" color="purple" />
      </div>

      <Card title="Payment Receipts Log">
        <Table
          headers={['Payment Date', 'Borrower', 'Loan Ref', 'Amount', 'Reference', 'Status', 'Notes/Failure Reason']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No payments recorded yet."
        />
      </Card>
    </AppShell>
  );
}
