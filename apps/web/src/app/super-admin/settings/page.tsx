'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Field, Btn, Table, Badge, Mono, inputStyle } from '@/components/ui/StatCard';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Save, Check } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
type AdminSettingsTab = 'global' | 'flags' | 'billing' | 'pipeline';

export default function MasterAdminSettingsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AdminSettingsTab>('global');
  const [form, setForm] = useState<Record<string, string>>({
    brand_name: 'YourLoanAdmin',
    base_domain: 'yourloanadmin.co.za',
    contact_email: 'support@yourloanadmin.co.za',
    sales_email: 'sales@yourloanadmin.co.za',
    contact_phone: '+27 10 000 0000',
    social_linkedin: '',
    global_announcement: '',
    maintenance_mode: 'false',
    flag_partner_marketplace: 'true',
    flag_custom_domains: 'true',
    flag_dual_approval: 'true',
    security_session_hours: '8',
    security_mfa_required: 'false',
    billing_gateway: 'Stripe + Stitch',
    platform_bank_name: 'First National Bank (FNB)',
    platform_bank_account: '',
    platform_vat_number: '',
    platform_vat_rate: '15',
  });

  const getHeaders = () => ({
    Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('lm_token') : ''}`,
  });

  const { data: settings } = useQuery({
    queryKey: ['sa-settings'],
    queryFn: () => axios.get(`${API_URL}/api/tenants/settings`, { headers: getHeaders() }).then((r) => r.data),
  });

  const { data: inquiries, isLoading: inqLoading } = useQuery({
    queryKey: ['sa-inquiries'],
    queryFn: () => axios.get(`${API_URL}/api/public/inquiries`, { headers: getHeaders() }).then((r) => r.data),
  });

  const { data: partners, isLoading: partnersLoading } = useQuery({
    queryKey: ['sa-partners'],
    queryFn: () => axios.get(`${API_URL}/api/public/partners`, { headers: getHeaders() }).then((r) => r.data),
  });

  useEffect(() => {
    if (settings) setForm((prev) => ({ ...prev, ...settings }));
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: () => axios.put(`${API_URL}/api/tenants/settings`, form, { headers: getHeaders() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sa-settings'] });
      toast.success('Master Admin settings saved');
    },
    onError: () => toast.error('Failed to save settings'),
  });

  const verifyPartnerMutation = useMutation({
    mutationFn: (id: string) => axios.post(`${API_URL}/api/public/partners/${id}/verify`, {}, { headers: getHeaders() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sa-partners'] });
      toast.success('Partner verified');
    },
    onError: () => toast.error('Verification failed'),
  });

  const inquiryRows = (inquiries || []).map((q: any) => [
    <Badge key="t" variant="info">{q.submission_type}</Badge>,
    <div key="n">
      <div className="font-medium text-[var(--text)]">{q.full_name}</div>
      <div className="text-[11px] text-[var(--text3)]">{q.company_name || '—'}</div>
    </div>,
    <span key="e" className="text-xs">{q.email}</span>,
    <Mono key="ncr">{q.ncr_number || '—'}</Mono>,
    <Mono key="dt">{q.created_at ? new Date(q.created_at).toLocaleDateString('en-ZA') : '—'}</Mono>,
  ]);

  const partnerRows = (partners || []).map((p: any) => [
    <div key={p.id}>
      <div className="font-medium text-[var(--text)]">{p.company_name}</div>
      <div className="text-[11px] text-[var(--text3)]">{p.contact_name} · {p.email}</div>
    </div>,
    <Mono key="cat">{p.category}</Mono>,
    <Badge key="st" variant={p.verification_status === 'VERIFIED' ? 'ok' : 'warn'}>
      {p.verification_status}
    </Badge>,
    p.verification_status !== 'VERIFIED' ? (
      <Btn key="v" size="sm" variant="primary" onClick={() => verifyPartnerMutation.mutate(p.id)}>
        <Check className="h-3.5 w-3.5" />
        Verify Partner
      </Btn>
    ) : (
      <span key="done" className="text-xs text-[var(--text3)]">Verified</span>
    ),
  ]);

  const toggleFlag = (key: string) => {
    setForm((prev) => ({ ...prev, [key]: prev[key] === 'true' ? 'false' : 'true' }));
  };

  return (
    <AppShell
      title="Global Settings & Governance"
      subtitle="Master Admin configuration: global identity, feature flags, maintenance, security policies, billing & VAT"
      actions={
        <Btn variant="primary" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
          <Save className="h-3.5 w-3.5" />
          {saveMutation.isPending ? 'Saving...' : 'Save Configuration'}
        </Btn>
      }
    >
      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
        {([
          { id: 'global', label: 'Global Config & Announcements' },
          { id: 'flags', label: 'Feature Flags & Security' },
          { id: 'billing', label: 'Billing Gateways, Banking & VAT' },
          { id: 'pipeline', label: 'Partners & Demo Leads' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
              tab === t.id
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]'
                : 'border-[var(--border)] bg-[var(--bg2)] text-[var(--text2)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'global' && (
        <Card title="Global Identity & System Announcements" subtitle="Hydrates live across yourloanadmin.co.za and tenant banners">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="SaaS Brand Name">
              <input style={inputStyle} value={form.brand_name || ''} onChange={(e) => setForm({ ...form, brand_name: e.target.value })} />
            </Field>
            <Field label="Base Platform Domain">
              <input style={inputStyle} value={form.base_domain || ''} onChange={(e) => setForm({ ...form, base_domain: e.target.value })} />
            </Field>
            <Field label="Support Email">
              <input style={inputStyle} value={form.contact_email || ''} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} />
            </Field>
            <Field label="Enterprise Sales Email">
              <input style={inputStyle} value={form.sales_email || ''} onChange={(e) => setForm({ ...form, sales_email: e.target.value })} />
            </Field>
            <Field label="Contact Phone">
              <input style={inputStyle} value={form.contact_phone || ''} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} />
            </Field>
            <Field label="LinkedIn URL">
              <input style={inputStyle} value={form.social_linkedin || ''} onChange={(e) => setForm({ ...form, social_linkedin: e.target.value })} />
            </Field>
            <Field label="Global System Announcement Banner" className="md:col-span-2">
              <input
                style={inputStyle}
                placeholder="Optional platform-wide notice shown to all tenant workspaces..."
                value={form.global_announcement || ''}
                onChange={(e) => setForm({ ...form, global_announcement: e.target.value })}
              />
            </Field>
          </div>
        </Card>
      )}

      {tab === 'flags' && (
        <Card title="Feature Flags, Maintenance & Security Policies" subtitle="Platform-wide operational controls">
          <div className="divide-y divide-[var(--border-muted)]">
            {[
              { key: 'maintenance_mode', title: 'Global Maintenance Mode', desc: 'Temporarily pause non-admin write operations across tenant portals.' },
              { key: 'flag_custom_domains', title: 'Enterprise Custom Domains', desc: 'Allow Growth & Enterprise tenants to map custom domains via CNAME.' },
              { key: 'flag_partner_marketplace', title: 'Wholesale Creditor & Partner Portal', desc: 'Enable verified institutional funders on partners.yourloanadmin.co.za.' },
              { key: 'flag_dual_approval', title: 'Dual-Approval Disbursement Gate', desc: 'Require two authorized officers before high-value loan payouts release.' },
              { key: 'security_mfa_required', title: 'Enforce Multi-Factor Authentication', desc: 'Require 2FA on all Master Admin and Finance Officer logins.' },
            ].map((item) => {
              const enabled = form[item.key] === 'true';
              return (
                <div key={item.key} className="flex items-center justify-between py-4 first:pt-0 last:pb-0">
                  <div>
                    <div className="text-xs font-semibold text-[var(--text)]">{item.title}</div>
                    <div className="text-xs text-[var(--text3)]">{item.desc}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleFlag(item.key)}
                    className={`rounded-full border px-3.5 py-1 text-xs font-medium transition ${
                      enabled
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]'
                        : 'border-[var(--border-secondary)] bg-[var(--bg)] text-[var(--text2)]'
                    }`}
                  >
                    {enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[var(--border)] pt-5 md:grid-cols-2">
            <Field label="JWT Session Expiry (Hours)">
              <input style={inputStyle} value={form.security_session_hours || '8'} onChange={(e) => setForm({ ...form, security_session_hours: e.target.value })} />
            </Field>
          </div>
        </Card>
      )}

      {tab === 'billing' && (
        <Card title="Billing Gateways, Company Banking & VAT" subtitle="Platform subscription billing and South African SARS VAT configuration">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="Primary Subscription Billing Gateway">
              <input style={inputStyle} value={form.billing_gateway || ''} onChange={(e) => setForm({ ...form, billing_gateway: e.target.value })} />
            </Field>
            <Field label="Standard SA VAT Rate (%)">
              <input style={inputStyle} value={form.platform_vat_rate || '15'} onChange={(e) => setForm({ ...form, platform_vat_rate: e.target.value })} />
            </Field>
            <Field label="Platform Settlement Bank">
              <input style={inputStyle} value={form.platform_bank_name || ''} onChange={(e) => setForm({ ...form, platform_bank_name: e.target.value })} />
            </Field>
            <Field label="Platform Settlement Account Number">
              <input style={inputStyle} placeholder="62XXXXXXXXX" value={form.platform_bank_account || ''} onChange={(e) => setForm({ ...form, platform_bank_account: e.target.value })} />
            </Field>
            <Field label="SARS VAT Registration Number">
              <input style={inputStyle} placeholder="4XXXXXXXXX" value={form.platform_vat_number || ''} onChange={(e) => setForm({ ...form, platform_vat_number: e.target.value })} />
            </Field>
          </div>
        </Card>
      )}

      {tab === 'pipeline' && (
        <div className="space-y-6">
          <Card title="Partner Verification Queue" subtitle="Approve credit, bureau, and wholesale capital partners">
            <Table headers={['Organization', 'Category', 'Status', 'Action']} rows={partnerRows} loading={partnersLoading} emptyMsg="No partner applications yet." />
          </Card>
          <Card title="Demo & Enterprise Inquiries" subtitle="Unified lead pipeline from yourloanadmin.co.za">
            <Table headers={['Type', 'Contact', 'Email', 'NCR Number', 'Submitted']} rows={inquiryRows} loading={inqLoading} emptyMsg="No demo inquiries received yet." />
          </Card>
        </div>
      )}
    </AppShell>
  );
}
