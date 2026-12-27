'use client';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { complianceApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';

export default function PaidUpLettersPage() {
  const { data: letters, isLoading } = useQuery({
    queryKey: ['paidup-letters-list'],
    queryFn: () => complianceApi.paidupList().then(r => r.data),
  });

  const rows = (letters || []).map((l: any) => [
    <Mono key="ref" color="var(--text)">{l.final_receipt || '–'}</Mono>,
    l.borrower_name,
    <Mono key="id">{l.id_number}</Mono>,
    <Link key={l.loan_id} href={`/loans/${l.loan_id}`} style={{ color: '#A78BFA', textDecoration: 'none', }}>{l.loan_ref}</Link>,
    <Mono key="p">{formatCurrency(l.principal_amount)}</Mono>,
    <Mono key="g">{formatDate(l.generated_at)}</Mono>,
    <Badge key="e" variant={l.sent_email ? 'ok' : 'gray'}>{l.sent_email ? 'SENT' : 'PENDING'}</Badge>,
    <Badge key="w" variant={l.sent_whatsapp ? 'ok' : 'gray'}>{l.sent_whatsapp ? 'SENT' : 'PENDING'}</Badge>
  ]);

  return (
    <AppShell title="Paid-Up Letters (NCA S125)">
      <Alert variant="success">
        <span></span>
        <span>Under NCA S125, when a credit agreement is paid in full, the credit provider must generate and deliver a paid-up letter within 10 business days, and notify credit bureaus to close the account. This system does both automatically.</span>
      </Alert>

      <Card title="Dispatched Paid-Up Letters Log">
        <Table
          headers={['Receipt Reference', 'Borrower Name', 'ID Number', 'Loan Ref', 'Principal Amount', 'Generated Date', 'Email Status', 'WhatsApp Status']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No paid-up letters generated yet. Finish a loan to generate one."
        />
      </Card>
    </AppShell>
  );
}
