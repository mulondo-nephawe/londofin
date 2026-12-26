'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Table, Btn, Mono, Badge } from '@/components/ui/StatCard';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Plus, Search, Globe } from 'lucide-react';
import Link from 'next/link';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function MasterAdminTenantsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');

  const getHeaders = () => ({
    Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('lm_token') : ''}`,
  });

  const { data: tenants, isLoading } = useQuery({
    queryKey: ['sa-tenants'],
    queryFn: () => axios.get(`${API_URL}/api/tenants`, { headers: getHeaders() }).then((r) => r.data),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, any> }) =>
      axios.put(`${API_URL}/api/tenants/${id}`, payload, { headers: getHeaders() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sa-tenants'] });
      toast.success('Tenant configuration updated');
    },
    onError: () => toast.error('Update failed'),
  });

  const filtered = (tenants || []).filter((t: any) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(t.name || '').toLowerCase().includes(q) ||
      String(t.slug || '').toLowerCase().includes(q) ||
      String(t.domain || '').toLowerCase().includes(q)
    );
  });

  const rows = filtered.map((t: any) => [
    <div key={t.id}>
      <div className="font-medium text-[var(--text)]">{t.name}</div>
      <div className="text-[11px] text-[var(--text3)]">{t.ncr_number || 'NCR Pending'}</div>
    </div>,
    <Mono key="slug">{t.slug}.yourloanadmin.co.za</Mono>,
    <div key="dom" className="flex items-center gap-2">
      {t.domain ? (
        <>
          <Globe className="h-3.5 w-3.5 text-[var(--text3)]" />
          <span className="font-mono text-xs text-[var(--text)]">{t.domain}</span>
          <Badge variant={t.custom_domain_verified ? 'ok' : 'warn'}>
            {t.custom_domain_verified ? 'Verified' : 'Unverified'}
          </Badge>
        </>
      ) : (
        <span className="text-xs text-[var(--text3)]">—</span>
      )}
    </div>,
    <Mono key="loans">{t.active_loans_count || 0}</Mono>,
    <Mono key="book">R {Number(t.portfolio_size || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</Mono>,
    <Badge key="st" variant={t.is_active ? 'ok' : 'err'}>
      {t.is_active ? 'Active' : 'Suspended'}
    </Badge>,
    <div key="act" className="flex items-center gap-2">
      {t.domain && !t.custom_domain_verified && (
        <Btn
          size="sm"
          variant="primary"
          onClick={() => updateMutation.mutate({ id: t.id, payload: { customDomainVerified: true } })}
        >
          Verify DNS
        </Btn>
      )}
      <Btn
        size="sm"
        variant="secondary"
        onClick={() => updateMutation.mutate({ id: t.id, payload: { isActive: !t.is_active } })}
      >
        {t.is_active ? 'Suspend' : 'Activate'}
      </Btn>
    </div>,
  ]);

  return (
    <AppShell
      title="Tenant Management"
      subtitle="Provision, verify custom domains, and govern isolated credit provider workspaces"
      actions={
        <Link href="/super-admin/tenants/new">
          <Btn variant="primary">
            <Plus className="h-3.5 w-3.5" />
            Provision New Tenant
          </Btn>
        </Link>
      }
    >
      <Card
        title="All Credit Providers"
        subtitle={`${filtered.length} tenant${filtered.length === 1 ? '' : 's'} registered`}
        action={
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text3)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, slug, or domain..."
              className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] pl-9 pr-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
            />
          </div>
        }
      >
        <Table
          headers={['Provider', 'Platform Subdomain', 'Custom Domain', 'Loans', 'Portfolio Book', 'Status', 'Controls']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No tenants match your search."
        />
      </Card>
    </AppShell>
  );
}
