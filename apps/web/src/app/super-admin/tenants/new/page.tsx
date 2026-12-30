'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Btn } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import { ArrowLeft, Building2, UserCheck, ShieldCheck, Layers } from 'lucide-react';
import Link from 'next/link';

const PLATFORM_DOMAIN = 'yourloanadmin.co.za';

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

export default function NewTenantPage() {
  const router = useRouter();
  const qc = useQueryClient();

  const [form, setForm] = useState({
    name: '',
    slug: '',
    domain: '',
    primaryColor: '#111111',
    ncrNumber: '',
    lifecycleStatus: 'ACTIVE',
    planCode: 'GROWTH',
    slaTier: '99.9%',
    apiCreditBal: '1000',
    calculatorMinAmount: '500',
    calculatorMaxAmount: '8000',
    calculatorDefaultAmount: '3000',
    calculatorMinTerm: '1',
    calculatorMaxTerm: '12',
    calculatorDefaultTerm: '3',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
    internalNotes: '',
    enabledModules: {
      clientPortal: true,
      customDomain: true,
      debicheckStitch: true,
      statementMeritScorer: true,
      ncaS129Collections: true,
      sacrraL700: true,
      fieldAgentApp: true,
    } as Record<string, boolean>,
    securityPolicy: {
      requireStaff2fa: false,
      dualApprovalDisbursement: true,
      sessionTimeoutMins: 30,
    },
  });

  const provisionMut = useMutation({
    mutationFn: (payload: any) => api.post('/tenants', payload),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['sa-tenants'] });
      qc.invalidateQueries({ queryKey: ['sa-stats'] });
      qc.invalidateQueries({ queryKey: ['sa-billing'] });
      qc.invalidateQueries({ queryKey: ['sa-analytics'] });
      toast.success(
        `Tenant "${res?.data?.name || form.name}" provisioned${res?.data?.ownerCreated ? ' with Primary Owner account' : ''}.`
      );
      router.push('/super-admin/tenants');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.error || 'Failed to provision tenant');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.slug.trim()) {
      toast.error('Legal company name and subdomain slug are required.');
      return;
    }
    provisionMut.mutate({
      ...form,
      apiCreditBal: Number(form.apiCreditBal) || 1000,
      calculatorMinAmount: Number(form.calculatorMinAmount) || 500,
      calculatorMaxAmount: Number(form.calculatorMaxAmount) || 8000,
      calculatorDefaultAmount: Number(form.calculatorDefaultAmount) || 3000,
      calculatorMinTerm: Number(form.calculatorMinTerm) || 1,
      calculatorMaxTerm: Number(form.calculatorMaxTerm) || 12,
      calculatorDefaultTerm: Number(form.calculatorDefaultTerm) || 3,
    });
  };

  return (
    <AppShell
      title="Provision New Credit Provider"
      subtitle="Enterprise SaaS onboarding: entity identity, primary owner credentials, subscription tier, SLA, modules, and security controls"
      actions={
        <Link href="/super-admin/tenants">
          <Btn variant="secondary" size="sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Tenants
          </Btn>
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="mx-auto max-w-4xl space-y-6">
        {/* 1. Legal Entity & Domain Identity */}
        <Card title="1. Business Identity & Regulatory Profile" subtitle="Core company registration and white-label routing">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Legal Company Name *</label>
              <input
                required
                type="text"
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  const autoSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                  setForm((f) => ({ ...f, name, slug: f.slug ? f.slug : autoSlug }));
                }}
                placeholder="e.g. Apex Microfinance (Pty) Ltd"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Platform Subdomain Slug *</label>
              <div className="flex items-center">
                <input
                  required
                  type="text"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
                  placeholder="apexfin"
                  className="w-full rounded-l-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-[var(--text)]"
                />
                <span className="rounded-r-lg border border-l-0 border-[var(--border)] bg-[var(--bg3)] px-3 py-2 font-mono text-[11px] text-[var(--text3)]">
                  .{PLATFORM_DOMAIN}
                </span>
              </div>
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Custom White-Label Domain</label>
              <input
                type="text"
                value={form.domain}
                onChange={(e) => setForm({ ...form, domain: e.target.value })}
                placeholder="e.g. apexfin.co.za"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">NCR Registration Number</label>
              <input
                type="text"
                value={form.ncrNumber}
                onChange={(e) => setForm({ ...form, ncrNumber: e.target.value })}
                placeholder="e.g. NCRCP21099"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
          </div>
        </Card>

        {/* 2. Primary Tenant Owner Account */}
        <Card title="2. Primary Account Holder (Tenant Owner)" subtitle="Creates the initial OWNER login so the business can access their workspace immediately">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Owner Full Name</label>
              <input
                type="text"
                value={form.ownerName}
                onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                placeholder="e.g. Thabo Mokoena"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Owner Login Email</label>
              <input
                type="email"
                value={form.ownerEmail}
                onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                placeholder="owner@apexfin.co.za"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Initial Password</label>
              <input
                type="password"
                value={form.ownerPassword}
                onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })}
                placeholder="Min 8 characters"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
          </div>
        </Card>

        {/* 3. Subscription Plan, Lifecycle & SLA */}
        <Card title="3. Subscription Tier, Lifecycle & SLA Terms" subtitle="Commercial plan, uptime guarantee, and initial bureau API credit allocation">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 text-xs">
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Subscription Plan</label>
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
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Initial Lifecycle</label>
              <select
                value={form.lifecycleStatus}
                onChange={(e) => setForm({ ...form, lifecycleStatus: e.target.value })}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              >
                <option value="ACTIVE">ACTIVE (Production)</option>
                <option value="TRIALING">TRIALING (14-Day Trial)</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">SLA Tier</label>
              <input
                type="text"
                value={form.slaTier}
                onChange={(e) => setForm({ ...form, slaTier: e.target.value })}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">API Credits (DHA/Bureau)</label>
              <input
                type="number"
                value={form.apiCreditBal}
                onChange={(e) => setForm({ ...form, apiCreditBal: e.target.value })}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
          </div>
        </Card>

        {/* 4. Module Entitlements & Security Policy */}
        <Card title="4. Module Entitlements & Security Policy" subtitle="Select exact platform capabilities and institutional guardrails for this tenant">
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {MODULE_DEFS.map((m) => (
                <label key={m.key} className="flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.enabledModules[m.key])}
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

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 border-t border-[var(--border)] pt-4">
              <label className="flex items-center gap-2.5 text-[var(--text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.securityPolicy.requireStaff2fa}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      securityPolicy: { ...form.securityPolicy, requireStaff2fa: e.target.checked },
                    })
                  }
                />
                <span>Enforce Staff 2FA / OTP Login</span>
              </label>
              <label className="flex items-center gap-2.5 text-[var(--text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.securityPolicy.dualApprovalDisbursement}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      securityPolicy: { ...form.securityPolicy, dualApprovalDisbursement: e.target.checked },
                    })
                  }
                />
                <span>Dual-Approval Required for Disbursements</span>
              </label>
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-[var(--text2)]">Internal Migration / SLA Notes</label>
              <textarea
                rows={2}
                value={form.internalNotes}
                onChange={(e) => setForm({ ...form, internalNotes: e.target.value })}
                placeholder="Onboarding notes, legacy portfolio migration context, custom SLA commitments..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
              />
            </div>
          </div>
        </Card>

        <div className="flex justify-end gap-3">
          <Link href="/super-admin/tenants">
            <Btn type="button" variant="secondary">Cancel</Btn>
          </Link>
          <Btn type="submit" variant="primary" disabled={provisionMut.isPending}>
            <Building2 className="h-3.5 w-3.5" />
            {provisionMut.isPending ? 'Provisioning Tenant...' : 'Provision Tenant Workspace'}
          </Btn>
        </div>
      </form>
    </AppShell>
  );
}
