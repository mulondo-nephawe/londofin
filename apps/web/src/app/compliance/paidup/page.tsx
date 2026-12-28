'use client';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Table, Mono, Alert, Btn } from '@/components/ui/StatCard';
import { complianceApi, api } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { FileText } from 'lucide-react';

export default function PaidUpLettersPage() {
  const { data: letters, isLoading } = useQuery({
    queryKey: ['paidup-letters-list'],
    queryFn: () => complianceApi.paidupList().then(r => r.data),
  });

  const handleOpenLetter = async (id: string) => {
    try {
      const res = await api.get(`/compliance/paidup/${id}/document`, { responseType: 'text' });
      const win = window.open('', '_blank');
      if (win) {
        win.document.open();
        win.document.write(res.data);
        win.document.close();
      } else {
        toast.error('Allow pop-ups to print or save the Paid-Up Letter');
      }
    } catch {
      toast.error('Failed to load Paid-Up Letter document');
    }
  };

  const rows = (letters || []).map((l: any) => [
    <Mono key="ref" color="var(--text)">{l.final_receipt || '–'}</Mono>,
    l.borrower_name,
    <Mono key="id">{l.id_number}</Mono>,
    <Link key={l.loan_id} href={`/loans/${l.loan_id}`} className="font-mono text-xs font-semibold text-[var(--text)] underline">
      {l.loan_ref}
    </Link>,
    <Mono key="p">{formatCurrency(l.principal_amount)}</Mono>,
    <Mono key="g">{formatDate(l.generated_at)}</Mono>,
    <Badge key="portal" variant="ok">DELIVERED TO PORTAL</Badge>,
    <Btn key="doc" size="sm" variant="secondary" onClick={() => handleOpenLetter(l.id)}>
      <FileText className="h-3 w-3" />
      View / Print
    </Btn>,
  ]);

  return (
    <AppShell
      title="Paid-Up Letters (NCA S125)"
      subtitle="Automatically generated upon full settlement and synced immediately to the client's personal account"
    >
      <Alert variant="success">
        <span>
          Under NCA Section 125, when a credit agreement is paid in full, a Paid-Up Letter is generated automatically and
          delivered directly to the client&apos;s personal dashboard so they can view or download it at any time.
        </span>
      </Alert>

      <Card title="Dispatched Paid-Up Letters Log">
        <Table
          headers={['Receipt Reference', 'Borrower Name', 'ID Number', 'Loan Ref', 'Principal Amount', 'Generated Date', 'Client Dashboard', 'Document']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No paid-up letters generated yet. Settling a loan in full generates and delivers one automatically."
        />
      </Card>
    </AppShell>
  );
}
