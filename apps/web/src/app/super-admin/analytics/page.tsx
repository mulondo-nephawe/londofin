'use client';

import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Mono, Badge } from '@/components/ui/StatCard';
import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function MasterAdminAnalyticsPage() {
  const getHeaders = () => ({
    Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('lm_token') : ''}`,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['sa-analytics'],
    queryFn: () => axios.get(`${API_URL}/api/tenants/analytics`, { headers: getHeaders() }).then((r) => r.data),
  });

  const totals = data?.totals || {};
  const arrearsRate =
    totals.totalLoans > 0 ? ((totals.arrearsLoans / totals.totalLoans) * 100).toFixed(1) : '0.0';

  const rows = (data?.byTenant || []).map((t: any) => [
    <div key={t.id}>
      <div className="font-medium text-[var(--text)]">{t.name}</div>
      <div className="text-[11px] text-[var(--text3)]">{t.ncr_number || 'NCR Pending'}</div>
    </div>,
    <Mono key="b">{t.borrower_count || 0}</Mono>,
    <Mono key="l">{t.loan_count || 0}</Mono>,
    <Mono key="bal">R {Number(t.outstanding_balance || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</Mono>,
    <Badge key="st" variant={t.is_active ? 'ok' : 'err'}>{t.is_active ? 'Active' : 'Suspended'}</Badge>,
  ]);

  return (
    <AppShell
      title="Platform Analytics"
      subtitle="Aggregate origination volume, borrower growth, and portfolio health across all tenants"
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Borrowers"
          value={Number(totals.totalBorrowers || 0).toLocaleString('en-ZA')}
          sub="Verified FICA profiles platform-wide"
          loading={isLoading}
        />
        <StatCard
          label="Total Disbursed"
          value={`R ${Number(totals.totalDisbursed || 0).toLocaleString('en-ZA')}`}
          sub={`${totals.totalLoans || 0} originated credit agreements`}
          loading={isLoading}
        />
        <StatCard
          label="Total Collected"
          value={`R ${Number(totals.totalCollected || 0).toLocaleString('en-ZA')}`}
          sub="Settled instalments across rails"
          loading={isLoading}
        />
        <StatCard
          label="Portfolio Arrears Ratio"
          value={`${arrearsRate}%`}
          sub={`${totals.arrearsLoans || 0} accounts currently in arrears`}
          loading={isLoading}
        />
      </div>

      <Card
        title="Portfolio Breakdown by Credit Provider"
        subtitle="Comparative book size, borrower base, and active facility counts"
      >
        <Table
          headers={['Credit Provider', 'Borrowers', 'Facilities', 'Outstanding Book', 'Status']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No portfolio telemetry recorded yet."
        />
      </Card>
    </AppShell>
  );
}
