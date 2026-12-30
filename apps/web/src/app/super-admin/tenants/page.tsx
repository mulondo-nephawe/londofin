'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Table, Btn, Mono, Badge, StatCard } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import { Plus, Search, Globe, SlidersHorizontal, X, ShieldCheck, Layers } from 'lucide-react';
import Link from 'next/link';

const MODULE_DEFS = [
  { key: 'clientPortal', label: 'Public Client Portal & Online Apply' },
  { key: 'customDomain', label: 'Custom White-Label Domain' },
  { key: 'debicheckStitch', label: 'DebiCheck TT1 & Stitch Bank Rails' },
  { key: 'statementMeritScorer', label: 'Automated Bank Statement Merit Scorer' },
  { key: 'ncaS129Collections', label: 'NCA S129 Collections & Arrears Queue' },
  { key: 'sacrraL700', label: 'SACRRA L700v2 Credit Bureau Exports' },
  { key: 'fieldAgentApp', label: 'Field Agent Mobile Capture' },
  { key: 'creditLifeInsurance', label: 'Credit Life Insurance Add-On (NCA S106)' },
];

export default function MasterAdminTenantsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [editingTenant, setEditingTenant] = useState<any | null>(null);
  const [form, setForm] = useState<any>(null);

  const { data: tenants, isLoading } = useQuery({
    queryKey: ['sa-tenants'],
    queryFn: () => api.get('/tenants').then((r) => r.data),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, any> }) =>
      api.put(`/tenants/${id}`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sa-tenants'] });
      queryClient.invalidateQueries({ queryKey: ['sa-billing'] });
      queryClient.invalidateQueries({ queryKey: ['sa-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['sa-stats'] });
      toast.success('Tenant governance & entitlements saved.');
      setEditingTenant(null);
      setForm(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to update tenant'),
  });

  const openManage = (t: any) => {
    setEditingTenant(t);
    setForm({
      name: t.name || '',
      domain: t.domain || '',
      ncrNumber: t.ncr_number || '',
      apiCreditBal: String(t.api_credit_bal ?? 1000),
      lifecycleStatus: t.lifecycle_status || (t.is_active ? 'ACTIVE' : 'SUSPENDED'),
      planCode: t.plan_code || 'GROWTH',
      slaTier: t.sla_tier || '99.9%',
      customDomainVerified: Boolean(t.custom_domain_verified),
      internalNotes: t.internal_notes || '',
      enabledModules: {
        clientPortal: true,
        customDomain: true,
        debicheckStitch: true,
        statementMeritScorer: true,
        ncaS129Collections: true,
        sacrraL700: true,
        fieldAgentApp: true,
        ...(t.enabled_modules || {}),
      },
      securityPolicy: {
        requireStaff2fa: false,
        dualApprovalDisbursement: true,
        sessionTimeoutMins: 30,
        ...(t.security_policy || {}),
      },
    });
  };

  const list: any[] = Array.isArray(tenants) ? tenants : [];
  const filtered = list.filter((t: any) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(t.name || '').toLowerCase().includes(q) ||
      String(t.slug || '').toLowerCase().includes(q) ||
      String(t.domain || '').toLowerCase().includes(q)
    );
  });

  const activeCount = list.filter((t) => t.is_active).length;
  const totalBook = list.reduce((s, t) => s + Number(t.portfolio_size || 0), 0);
  const totalPending = list.reduce((s, t) => s + Number(t.pending_loans_count || 0), 0);

  const statusVariant = (status: string) => {
    if (status === 'ACTIVE') return 'ok';
    if (status === 'TRIALING') return 'warn';
    return 'err';
  };

  const rows = filtered.map((t: any) => {
    const lifecycle = String(t.lifecycle_status || (t.is_active ? 'ACTIVE' : 'SUSPENDED'));
    return [
      <div key={t.id}>
        <div className="font-semibold text-[var(--text)]">{t.name}</div>
        <div className="text-[11px] text-[var(--text3)]">
          {t.ncr_number || 'NCR Pending'} {t.primary_owner_email ? `· ${t.primary_owner_email}` : ''}
        </div>
      </div>,
      <div key="dom" className="space-y-0.5">
        <Mono>{t.slug}.yourloanadmin.co.za</Mono>
        {t.domain && (
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text2)]">
            <Globe className="h-3 w-3 text-[var(--text3)]" />
            <span>{t.domain}</span>
            <Badge variant={t.custom_domain_verified ? 'ok' : 'warn'}>
              {t.custom_domain_verified ? 'DNS Verified' : 'DNS Pending'}
            </Badge>
          </div>
        )}
      </div>,
      <div key="plan" className="space-y-0.5">
        <Badge variant="gray">{t.plan_code || 'GROWTH'}</Badge>
        <div className="text-[10px] text-[var(--text3)]">SLA {t.sla_tier || '99.9%'}</div>
      </div>,
      <div key="perf" className="text-xs">
        <div className="font-mono font-semibold text-[var(--text)]">
          {t.borrower_count || 0} clients · {t.active_loans_count || 0} active
        </div>
        <div className="text-[11px] text-[var(--text3)]">
          {t.pending_loans_count || 0} pending · R {Number(t.portfolio_size || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
        </div>
      </div>,
      <Badge key="st" variant={statusVariant(lifecycle)}>
        {lifecycle}
      </Badge>,
      <div key="act" className="flex items-center gap-2">
        <Btn size="sm" variant="primary" onClick={() => openManage(t)}>
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Manage Tenant
        </Btn>
      </div>,
    ];
  });

  return (
    <AppShell
      title="Tenant Control Plane"
      subtitle="Govern credit providers, lifecycle status, subscription tiers, per-tenant modules, and security policies"
      actions={
        <Link href="/super-admin/tenants/new">
          <Btn variant="primary">
            <Plus className="h-3.5 w-3.5" />
            Provision New Tenant
          </Btn>
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-6">
        <StatCard label="Active Tenants" value={`${activeCount} / ${list.length}`} sub="Isolated lending businesses" loading={isLoading} />
        <StatCard label="Total Active Book" value={`R ${totalBook.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`} sub="Across all hosted tenants" loading={isLoading} />
        <StatCard label="Pending Intake Queue" value={totalPending} sub="Unapproved applications platform-wide" loading={isLoading} />
      </div>

      <Card
        title="Hosted Credit Providers"
        subtitle="Select Manage Tenant on any business (including LondoFin) to control capabilities, modules, security, and SLA"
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
          headers={['Tenant & Owner', 'Subdomain & Custom Domain', 'Plan & SLA', 'Live Performance', 'Lifecycle', 'Governance']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No tenants match your search."
        />
      </Card>

      {/* Per-Tenant Governance & Module Entitlements Modal */}
      {editingTenant && form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">
                  Manage Tenant: {editingTenant.name}
                </h2>
                <p className="mt-1 text-xs text-[var(--text3)]">
                  Per-tenant lifecycle, subscription tier, feature modules, and security controls ({editingTenant.slug}.yourloanadmin.co.za)
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setEditingTenant(null); setForm(null); }}
                className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateMutation.mutate({
                  id: editingTenant.id,
                  payload: {
                    name: form.name,
                    domain: form.domain,
                    ncrNumber: form.ncrNumber,
                    apiCreditBal: Number(form.apiCreditBal),
                    lifecycleStatus: form.lifecycleStatus,
                    planCode: form.planCode,
                    slaTier: form.slaTier,
                    customDomainVerified: form.customDomainVerified,
                    enabledModules: form.enabledModules,
                    securityPolicy: form.securityPolicy,
                    internalNotes: form.internalNotes,
                  },
                });
              }}
              className="mt-5 space-y-5 text-xs"
            >
              {/* Lifecycle, Plan & SLA */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Lifecycle Status</label>
                  <select
                    value={form.lifecycleStatus}
                    onChange={(e) => setForm({ ...form, lifecycleStatus: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  >
                    <option value="ACTIVE">ACTIVE (Live)</option>
                    <option value="TRIALING">TRIALING (Sandbox/Trial)</option>
                    <option value="SUSPENDED">SUSPENDED (Access Blocked)</option>
                    <option value="CANCELLED">CANCELLED (Offboarded)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Subscription Plan</label>
                  <select
                    value={form.planCode}
                    onChange={(e) => {
                      const plan = e.target.value;
                      const sla = plan === 'ENTERPRISE' ? '99.99%' : plan === 'GROWTH' ? '99.9%' : '99.5%';
                      setForm({ ...form, planCode: plan, slaTier: sla });
                    }}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  >
                    <option value="STARTER">STARTER (R2,499/mo)</option>
                    <option value="GROWTH">GROWTH (R6,999/mo)</option>
                    <option value="ENTERPRISE">ENTERPRISE (R19,999/mo)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">SLA Uptime Tier</label>
                  <input
                    type="text"
                    value={form.slaTier}
                    onChange={(e) => setForm({ ...form, slaTier: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
              </div>

              {/* Identity & Domain */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Legal Entity Name</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">NCR Registration</label>
                  <input
                    type="text"
                    value={form.ncrNumber}
                    onChange={(e) => setForm({ ...form, ncrNumber: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Custom Domain</label>
                  <input
                    type="text"
                    value={form.domain}
                    onChange={(e) => setForm({ ...form, domain: e.target.value })}
                    placeholder="e.g. londofin.co.za"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">API Credit Balance (DHA/Bureau)</label>
                  <input
                    type="number"
                    value={form.apiCreditBal}
                    onChange={(e) => setForm({ ...form, apiCreditBal: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={form.customDomainVerified}
                  onChange={(e) => setForm({ ...form, customDomainVerified: e.target.checked })}
                />
                <span>Custom Domain DNS Verified &amp; SSL Active</span>
              </label>

              {/* Per-Tenant Module Switches */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
                  <Layers className="h-3.5 w-3.5" />
                  <span>Per-Tenant Module Entitlements</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {MODULE_DEFS.map((m) => (
                    <label key={m.key} className="flex items-center gap-2 text-[var(--text2)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.enabledModules?.[m.key])}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            enabledModules: { ...form.enabledModules, [m.key]: e.target.checked },
                          })
                        }
                      />
                      <span>{m.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Per-Tenant Security Controls */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Per-Tenant Security Policy</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-[var(--text2)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.securityPolicy?.requireStaff2fa)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          securityPolicy: { ...form.securityPolicy, requireStaff2fa: e.target.checked },
                        })
                      }
                    />
                    <span>Enforce Staff 2FA / OTP Login</span>
                  </label>
                  <label className="flex items-center gap-2 text-[var(--text2)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.securityPolicy?.dualApprovalDisbursement)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          securityPolicy: { ...form.securityPolicy, dualApprovalDisbursement: e.target.checked },
                        })
                      }
                    />
                    <span>Dual-Approval for Disbursements</span>
                  </label>
                </div>
              </div>

              {/* Internal SLA & Migration Notes */}
              <div>
                <label className="mb-1 block font-medium text-[var(--text2)]">Internal SLA &amp; Migration Notes (Super Admin only)</label>
                <textarea
                  rows={2}
                  value={form.internalNotes}
                  onChange={(e) => setForm({ ...form, internalNotes: e.target.value })}
                  placeholder="Contract terms, migration notes, custom SLA obligations..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" onClick={() => { setEditingTenant(null); setForm(null); }}>
                  Cancel
                </Btn>
                <Btn type="submit" variant="primary" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? 'Saving...' : 'Save Tenant Configuration'}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
