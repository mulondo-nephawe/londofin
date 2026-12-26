'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Btn, Mono, Badge } from '@/components/ui/StatCard';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Plus, ArrowUpRight, ShieldCheck, Globe } from 'lucide-react';
import Link from 'next/link';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function MasterAdminOverviewPage() {
  const queryClient = useQueryClient();

  const getHeaders = () => ({
    Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('lm_token') : ''}`,
  });

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['sa-stats'],
    queryFn: () => axios.get(`${API_URL}/api/tenants/stats`, { headers: getHeaders() }).then((r) => r.data),
  });

  const { data: tenants, isLoading: tenantsLoading } = useQuery({
    queryKey: ['sa-tenants'],
    queryFn: () => axios.get(`${API_URL}/api/tenants`, { headers: getHeaders() }).then((r) => r.data),
  });

  const { data: billing } = useQuery({
    queryKey: ['sa-billing'],
    queryFn: () => axios.get(`${API_URL}/api/tenants/billing`, { headers: getHeaders() }).then((r) => r.data),
  });

  const { data: health } = useQuery({
    queryKey: ['sa-health'],
    queryFn: () => axios.get(`${API_URL}/api/tenants/health`, { headers: getHeaders() }).then((r) => r.data),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      axios.put(`${API_URL}/api/tenants/${id}`, { isActive }, { headers: getHeaders() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sa-tenants'] });
      queryClient.invalidateQueries({ queryKey: ['sa-stats'] });
      toast.success('Tenant status updated');
    },
    onError: () => toast.error('Failed to update tenant status'),
  });

  const tenantRows = (tenants || []).slice(0, 6).map((t: any) => [
    <div key={t.id} className="flex items-center gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-xs font-semibold text-[var(--text)]">
        {String(t.name || 'T').slice(0, 2).toUpperCase()}
      </div>
      <div>
        <div className="font-medium text-[var(--text)]">{t.name}</div>
        <div className="text-[11px] text-[var(--text3)]">{t.ncr_number || 'NCR Pending'}</div>
      </div>
    </div>,
    <div key="domain" className="space-y-0.5">
      <div className="font-mono text-xs text-[var(--text)]">{t.slug}.yourloanadmin.co.za</div>
      {t.domain ? (
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text3)]">
          <Globe className="h-3 w-3" />
          <span>{t.domain}</span>
          <span>· {t.custom_domain_verified ? 'Verified' : 'Pending DNS'}</span>
        </div>
      ) : (
        <div className="text-[11px] text-[var(--text3)]">Standard subdomain</div>
      )}
    </div>,
    <Mono key="loans">{t.active_loans_count || 0}</Mono>,
    <Mono key="book">R {Number(t.portfolio_size || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</Mono>,
    <Badge key="status" variant={t.is_active ? 'ok' : 'err'}>
      {t.is_active ? 'Active' : 'Suspended'}
    </Badge>,
    <Btn
      key="toggle"
      size="sm"
      variant="secondary"
      onClick={() => toggleMutation.mutate({ id: t.id, isActive: !t.is_active })}
    >
      {t.is_active ? 'Suspend' : 'Activate'}
    </Btn>,
  ]);

  return (
    <AppShell
      title="Platform Overview"
      subtitle="Executive oversight across all white-labeled credit providers on yourloanadmin.co.za"
      actions={
        <Link href="/super-admin/tenants/new">
          <Btn variant="primary">
            <Plus className="h-3.5 w-3.5" />
            Provision Tenant
          </Btn>
        </Link>
      }
    >
      {/* Executive KPI Grid */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Credit Providers"
          value={stats?.summary?.totalTenants ?? 0}
          sub="Provisioned white-label tenants"
          loading={statsLoading}
        />
        <StatCard
          label="Aggregate Loan Book"
          value={`R ${Number(stats?.summary?.totalPortfolioSize || 0).toLocaleString('en-ZA')}`}
          sub={`${stats?.summary?.totalLoans ?? 0} total originated facilities`}
          loading={statsLoading}
        />
        <StatCard
          label="Estimated Platform MRR"
          value={`R ${Number(billing?.summary?.mrrZar || 0).toLocaleString('en-ZA')}`}
          sub={`ARR: R ${Number(billing?.summary?.arrZar || 0).toLocaleString('en-ZA')}`}
          loading={statsLoading}
        />
        <StatCard
          label="Infrastructure Status"
          value={health?.status || 'HEALTHY'}
          sub={`${health?.services?.length || 5} subsystems monitored`}
          loading={statsLoading}
        />
      </div>

      {/* Tenant Directory Preview */}
      <Card
        title="Registered Credit Providers"
        subtitle="Active white-label tenants and custom domain mappings"
        action={
          <Link href="/super-admin/tenants">
            <Btn variant="ghost" size="sm">
              Manage All
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Btn>
          </Link>
        }
      >
        <Table
          headers={['Credit Provider', 'Domain Architecture', 'Loans', 'Portfolio Book', 'Status', 'Action']}
          rows={tenantRows}
          loading={tenantsLoading}
          emptyMsg="No tenants provisioned yet."
        />
      </Card>

      {/* Subsystem Health Strip */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card title="Core Subsystems" subtitle="Live platform telemetry" className="lg:col-span-2">
          <div className="divide-y divide-[var(--border-muted)]">
            {(health?.services || []).map((svc: any) => (
              <div key={svc.name} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                <div>
                  <div className="text-[13px] font-medium text-[var(--text)]">{svc.name}</div>
                  <div className="text-xs text-[var(--text3)]">{svc.detail}</div>
                </div>
                <Badge variant={svc.status === 'OPERATIONAL' ? 'ok' : 'warn'}>{svc.status}</Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Institutional Standards" subtitle="Regulatory framework readiness">
          <div className="space-y-3.5 text-xs text-[var(--text2)]">
            {[
              'NCA S80 / S81 Affordability & Reckless Lending',
              'FICA KYC & 13-Digit SA ID Luhn Validation',
              'SACRRA L700v2 Monthly Bureau Reporting',
              'NCR Form 39 & Form 40 Statutory Returns',
              'ECTA 2002 Electronic Contract Audit Trail',
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text)]" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
