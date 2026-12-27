'use client';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { creditorsApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';

export default function CapitalPage() {
  const { data: creditors, isLoading } = useQuery({
    queryKey: ['capital-tracking'],
    queryFn: () => creditorsApi.list().then(r => r.data),
  });

  const rows = (creditors || []).map((c: any) => [
    c.name,
    <Mono key="tc">{formatCurrency(c.total_capital)}</Mono>,
    <Mono key="tl">{formatCurrency(c.total_lent || 0)}</Mono>,
    <Mono key="db">{formatCurrency(c.deployed_balance || 0)}</Mono>,
    <Mono key="tr">{formatCurrency(c.total_repaid || 0)}</Mono>,
    c.agreed_return_pct ? <Mono key="r" color="var(--text)">{c.agreed_return_pct}%</Mono> : '–',
    <Badge key="s" variant={c.is_active ? 'ok' : 'gray'}>{c.is_active ? 'DEPLOYED' : 'PAUSED'}</Badge>
  ]);

  const totalPool = creditors?.reduce((sum: number, c: any) => sum + Number(c.total_capital), 0) || 0;
  const deployed = creditors?.reduce((sum: number, c: any) => sum + Number(c.deployed_balance || 0), 0) || 0;
  const totalLent = creditors?.reduce((sum: number, c: any) => sum + Number(c.total_lent || 0), 0) || 0;
  const totalRepaid = creditors?.reduce((sum: number, c: any) => sum + Number(c.total_repaid || 0), 0) || 0;

  return (
    <AppShell title="Capital Deployment & Tracking">
      <Alert variant="info">
        <span></span>
        <span>Track deployed capital vs remaining liquidity across all credit pools. Return rates are calculated on an annual basis according to the capital source agreements.</span>
      </Alert>

      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="Total Capital Pool" value={formatCurrency(totalPool)} sub="All liquidity accounts" color="cyan" />
        <StatCard label="Total Disbursed (LTM)" value={formatCurrency(totalLent)} sub="All-time capital lent" color="green" />
        <StatCard label="Active Loan Book Value" value={formatCurrency(deployed)} sub="Deployed capital" color="green" />
        <StatCard label="Total Capital Repaid" value={formatCurrency(totalRepaid)} sub="Recovered interest + principal" color="purple" />
      </div>

      <Card title="Capital Allocation Ledger">
        <Table
          headers={['Capital Provider / Pool', 'Total Liquidity Pool', 'Total Disbursed (LTM)', 'Active Book Value', 'Total Recovered Capital', 'Target Yield (p.a.)', 'Status']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No capital deployment data available."
        />
      </Card>
    </AppShell>
  );
}
