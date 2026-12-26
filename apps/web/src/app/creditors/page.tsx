'use client';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { creditorsApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';

export default function CreditorsPage() {
  const { data: creditors, isLoading } = useQuery({
    queryKey: ['creditors-list'],
    queryFn: () => creditorsApi.list().then(r => r.data),
  });

  const rows = (creditors || []).map((c: any) => [
    c.name,
    <Badge key="t" variant="purple">{c.capital_source}</Badge>,
    <Mono key="tc">{formatCurrency(c.total_capital)}</Mono>,
    <Mono key="dc">{formatCurrency(c.deployed_balance || 0)}</Mono>,
    c.agreed_return_pct ? `${c.agreed_return_pct}%` : '–',
    c.contact_email || '–',
    c.bank_name ? `${c.bank_name} (${c.bank_account_no})` : '–',
    <Badge key="a" variant={c.is_active ? 'ok' : 'gray'}>{c.is_active ? 'Active' : 'Inactive'}</Badge>
  ]);

  const totalCapital = creditors?.reduce((sum: number, c: any) => sum + Number(c.total_capital), 0) || 0;
  const deployedCapital = creditors?.reduce((sum: number, c: any) => sum + Number(c.deployed_balance || 0), 0) || 0;

  return (
    <AppShell title="Creditors & Capital Providers">
      <Alert variant="info">
        <span>🏢</span>
        <span>Creditor portals allow equity partners and external capital providers to log in, deploy capital pools, view metrics of their active loan books, and audit monthly repayments.</span>
      </Alert>

      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="Total Capital Pool" value={formatCurrency(totalCapital)} sub="All registered creditors" color="cyan" />
        <StatCard label="Deployed Capital" value={formatCurrency(deployedCapital)} sub="Active loan book principal" color="green" />
        <StatCard label="Unallocated Capital" value={formatCurrency(totalCapital - deployedCapital)} sub="Ready for disbursement" color="purple" />
        <StatCard label="Capital Providers" value={creditors?.length ?? '–'} sub="Registered investors" color="purple" />
      </div>

      <Card title="Capital Source Accounts">
        <Table
          headers={['Creditor / Investor Name', 'Capital Source', 'Total Capital', 'Deployed Balance', 'Agreed Return (p.a.)', 'Email', 'Bank Account', 'Status']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No capital providers registered."
        />
      </Card>
    </AppShell>
  );
}
