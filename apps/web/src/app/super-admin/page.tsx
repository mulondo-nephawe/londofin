'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Btn, Mono, Badge } from '@/components/ui/StatCard';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Building2, Plus, RefreshCw } from 'lucide-react';
import Link from 'next/link';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function SuperAdminDashboard() {
  const queryClient = useQueryClient();

  const getHeaders = () => {
    const token = localStorage.getItem('lm_token');
    return { Authorization: `Bearer ${token}` };
  };

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['sa-stats'],
    queryFn: () => axios.get(`${API_URL}/api/tenants/stats`, { headers: getHeaders() }).then(r => r.data),
  });

  const { data: tenants, isLoading: tenantsLoading } = useQuery({
    queryKey: ['sa-tenants'],
    queryFn: () => axios.get(`${API_URL}/api/tenants`, { headers: getHeaders() }).then(r => r.data),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      axios.put(`${API_URL}/api/tenants/${id}`, { isActive }, { headers: getHeaders() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sa-tenants'] });
      queryClient.invalidateQueries({ queryKey: ['sa-stats'] });
      toast.success('Tenant status updated');
    },
    onError: () => {
      toast.error('Failed to update tenant status');
    },
  });

  if (statsLoading || tenantsLoading) {
    return (
      <AppShell title="SaaS Super Admin Console">
        <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text3)' }}>
          Retrieving SaaS Platforms State...
        </div>
      </AppShell>
    );
  }

  const tenantRows = (tenants || []).map((t: any) => [
    <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ width: 24, height: 24, background: 'var(--bg3)', borderRadius: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: t.primary_color }}>
        {t.name[0]}
      </div>
      <strong>{t.name}</strong>
    </div>,
    <Mono key="s">{t.slug}</Mono>,
    <div key="d" style={{ fontSize: 11 }}>
      <div style={{ color: '#00D4FF',  fontSize: 10 }}>{t.slug}.yourloanadmin.co.za</div>
      {t.domain ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
          <span style={{ color: t.custom_domain_verified ? '#00E676' : '#FFB300', fontSize: 10 }}>
            {t.custom_domain_verified ? '✓' : '⏳'}
          </span>
          <span style={{ color: 'var(--text2)',  fontSize: 10 }}>{t.domain}</span>
        </div>
      ) : (
        <div style={{ color: 'var(--text3)', fontSize: 10, marginTop: 2 }}>No custom domain</div>
      )}
    </div>,
    <Mono key="l">{t.active_loans_count}</Mono>,
    <Mono key="p">R {Number(t.portfolio_size).toFixed(2)}</Mono>,
    <Badge key="status" variant={t.is_active ? 'ok' : 'err'}>{t.is_active ? 'ACTIVE' : 'SUSPENDED'}</Badge>,
    <Btn
      key="action"
      size="sm"
      variant={t.is_active ? 'ghost' : 'primary'}
      onClick={() => toggleMutation.mutate({ id: t.id, isActive: !t.is_active })}
      style={{ fontSize: 10, padding: '4px 8px' }}
    >
      {t.is_active ? 'Suspend' : 'Activate'}
    </Btn>
  ]);

  return (
    <AppShell title="SaaS Super Admin Console">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>Provision and manage white-labeled digital lenders.</div>
        <Link href="/super-admin/tenants/new">
          <Btn variant="primary" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Plus size={14} /> Provision Tenant
          </Btn>
        </Link>
      </div>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginBottom: 20 }}>
        <StatCard label="Total Active Tenants" value={stats?.summary?.totalTenants || '0'} sub="Registered SaaS Instances" color="purple" />
        <StatCard label="Platform Portfolio Size" value={`R ${Number(stats?.summary?.totalPortfolioSize || 0).toLocaleString()}`} sub="Aggregate Book Value" color="cyan" />
        <StatCard label="Total Disbursed Loans" value={stats?.summary?.totalLoans || '0'} sub="Across all brands" color="green" />
        <StatCard label="Bureau Credit Pools" value="Active" sub="DHA & TransUnion gateway online" color="amber" />
      </div>

      {/* Tenant details */}
      <Card title="White-Labeled Tenants Directory">
        <Table
          headers={['Brand Name', 'Slug', 'Domains', 'Active Loans', 'Book Size', 'Status', 'Actions']}
          rows={tenantRows}
          emptyMsg="No white-labeled tenant brands provisioned yet."
        />
      </Card>
    </AppShell>
  );
}
