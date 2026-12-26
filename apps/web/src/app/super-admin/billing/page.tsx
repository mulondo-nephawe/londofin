'use client';

import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Mono, Badge } from '@/components/ui/StatCard';
import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function MasterAdminBillingPage() {
  const getHeaders = () => ({
    Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('lm_token') : ''}`,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['sa-billing'],
    queryFn: () => axios.get(`${API_URL}/api/tenants/billing`, { headers: getHeaders() }).then((r) => r.data),
  });

  const tenantRows = (data?.tenants || []).map((t: any) => [
    <div key={t.id} className="font-medium text-[var(--text)]">{t.name}</div>,
    <Mono key="plan">{t.planCode}</Mono>,
    <span key="dom" className="text-xs text-[var(--text2)]">{t.domain || `${t.slug}.yourloanadmin.co.za`}</span>,
    <Mono key="loans">{t.active_loans || 0}</Mono>,
    <Mono key="fee">R {Number(t.monthlyFeeZar || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</Mono>,
    <Badge key="st" variant={t.is_active ? 'ok' : 'err'}>{t.is_active ? 'Billed Active' : 'Paused'}</Badge>,
  ]);

  return (
    <AppShell
      title="Billing & Revenue"
      subtitle="Live subscription plans, monthly recurring revenue (MRR), and tenant billing tiers"
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Monthly Recurring Revenue"
          value={`R ${Number(data?.summary?.mrrZar || 0).toLocaleString('en-ZA')}`}
          sub="Active tenant subscriptions"
          loading={isLoading}
        />
        <StatCard
          label="Annualized Run Rate (ARR)"
          value={`R ${Number(data?.summary?.arrZar || 0).toLocaleString('en-ZA')}`}
          sub="Projected 12-month platform revenue"
          loading={isLoading}
        />
        <StatCard
          label="Active Subscriptions"
          value={data?.summary?.activeSubscriptions ?? 0}
          sub="Billing-enabled workspaces"
          loading={isLoading}
        />
        <StatCard
          label="Enterprise Custom Domains"
          value={data?.summary?.enterpriseDomains ?? 0}
          sub="White-label CNAME deployments"
          loading={isLoading}
        />
      </div>

      {/* Live Subscription Plans Catalog */}
      <Card
        title="Published Subscription Plans"
        subtitle="Synchronized live with the public yourloanadmin.co.za pricing page"
      >
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {(data?.plans || []).map((plan: any) => (
            <div
              key={plan.code}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text3)]">{plan.code}</span>
                {plan.is_featured && <Badge variant="ok">Featured</Badge>}
              </div>
              <div className="text-lg font-semibold text-[var(--text)]">{plan.name}</div>
              <div className="text-2xl font-semibold tabular-nums text-[var(--text)]">
                R {Number(plan.monthly_price_zar).toLocaleString('en-ZA')}
                <span className="text-xs font-normal text-[var(--text3)]"> / month</span>
              </div>
              <p className="text-xs text-[var(--text2)]">{plan.tagline}</p>
              <div className="border-t border-[var(--border)] pt-3 text-xs text-[var(--text3)] space-y-1">
                <div>Max active loans: {Number(plan.max_active_loans).toLocaleString('en-ZA')}</div>
                <div>Max staff seats: {plan.max_users}</div>
                <div>Custom domain: {plan.custom_domain_enabled ? 'Included' : 'Subdomain only'}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Tenant Billing Ledger" subtitle="Current monthly subscription commitments">
        <Table
          headers={['Tenant', 'Tier', 'Domain', 'Active Loans', 'Monthly Fee', 'Status']}
          rows={tenantRows}
          loading={isLoading}
          emptyMsg="No active tenant billing records."
        />
      </Card>
    </AppShell>
  );
}
