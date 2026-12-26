'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Field, inputStyle, Btn, Alert } from '@/components/ui/StatCard';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ChevronLeft, Globe, Palette, Shield, Calculator } from 'lucide-react';
import Link from 'next/link';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const PLATFORM_DOMAIN = 'yourloanadmin.co.za';

export default function NewTenantPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: '',
    slug: '',
    domain: '',
    logoUrl: '',
    primaryColor: '#00D4FF',
    ncrNumber: '',
    apiCreditBal: '1000',
    calculatorMinAmount: '500',
    calculatorMaxAmount: '8000',
    calculatorDefaultAmount: '3000',
    calculatorMinTerm: '1',
    calculatorMaxTerm: '12',
    calculatorDefaultTerm: '3',
  });

  const getHeaders = () => {
    const token = localStorage.getItem('lm_token');
    return { Authorization: `Bearer ${token}` };
  };

  const createMut = useMutation({
    mutationFn: () => axios.post(`${API_URL}/api/tenants`, {
      ...form,
      apiCreditBal: Number(form.apiCreditBal),
      calculatorMinAmount: Number(form.calculatorMinAmount),
      calculatorMaxAmount: Number(form.calculatorMaxAmount),
      calculatorDefaultAmount: Number(form.calculatorDefaultAmount),
      calculatorMinTerm: Number(form.calculatorMinTerm),
      calculatorMaxTerm: Number(form.calculatorMaxTerm),
      calculatorDefaultTerm: Number(form.calculatorDefaultTerm),
    }, { headers: getHeaders() }),
    onSuccess: () => {
      toast.success(`Tenant ${form.name} provisioned successfully ✓`);
      router.push('/super-admin');
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error || 'Failed to provision tenant';
      toast.error(msg);
    },
  });

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  return (
    <AppShell title="Provision New SaaS Tenant">
      <div style={{ marginBottom: 14 }}>
        <Link href="/super-admin">
          <Btn size="sm"><ChevronLeft size={13} style={{ marginRight: 4 }} />Back to Directory</Btn>
        </Link>
      </div>

      <div style={{ maxWidth: 640 }}>
        {/* Branding & Compliance */}
        <Card title="Brand & Compliance Setup">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, fontSize: 11, color: 'var(--text3)' }}>
            <Palette size={13} /> Branding and NCR regulatory configuration
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Brand / Company Name *">
              <input style={inputStyle} value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. LendGo" />
            </Field>
            <Field label="URL Slug (subdomain) *">
              <input style={inputStyle} value={form.slug} onChange={e => set('slug', e.target.value)} placeholder="e.g. lendgo" />
            </Field>
            <Field label="NCR Registration Number">
              <input style={inputStyle} value={form.ncrNumber} onChange={e => set('ncrNumber', e.target.value)} placeholder="e.g. NCRCP12345" />
            </Field>
            <Field label="Branding Primary Color">
              <input type="color" value={form.primaryColor} onChange={e => set('primaryColor', e.target.value)} style={{ ...inputStyle, padding: '3px 6px', height: 38 }} />
            </Field>
          </div>

          {form.slug && (
            <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--bg3)', borderRadius: 8, border: '1px solid var(--border-muted)' }}>
              <div style={{ fontSize: 10, color: 'var(--text3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 6 }}>
                <Globe size={11} style={{ marginRight: 4, verticalAlign: 'middle' }} /> Auto-Provisioned URLs
              </div>
              <div style={{ fontSize: 11, color: 'var(--text2)',  lineHeight: 1.8 }}>
                <div>Borrower Portal: <span style={{ color: '#00D4FF' }}>{form.slug}.{PLATFORM_DOMAIN}</span></div>
                <div>Staff Dashboard: <span style={{ color: '#A78BFA' }}>app.{PLATFORM_DOMAIN}</span> (login with tenant creds)</div>
              </div>
            </div>
          )}
        </Card>

        {/* Domain Handover */}
        <div style={{ marginTop: 14 }}>
          <Card title="Custom Domain (Optional)">
            <Alert variant="info">
              <span>If the client has their own domain, they add a CNAME record pointing to <strong>{form.slug || '{slug}'}.{PLATFORM_DOMAIN}</strong>. SSL is auto-provisioned via Let's Encrypt.</span>
            </Alert>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
              <Field label="Custom Domain Name">
                <input style={inputStyle} value={form.domain} onChange={e => set('domain', e.target.value)} placeholder="e.g. lendgo.africa" />
              </Field>
              <Field label="DHA & Credit Bureau API Credits">
                <input style={inputStyle} type="number" value={form.apiCreditBal} onChange={e => set('apiCreditBal', e.target.value)} />
              </Field>
            </div>

            {form.domain && (
              <div style={{ marginTop: 10, padding: '10px 12px', background: 'rgba(0,230,118,.06)', borderRadius: 8, border: '1px solid rgba(0,230,118,.15)' }}>
                <div style={{ fontSize: 10, color: '#00E676', fontWeight: 700, marginBottom: 4 }}>DNS Instructions for Client:</div>
                <div style={{ fontSize: 11, color: 'var(--text2)',  lineHeight: 1.8 }}>
                  <div>Type: <strong>CNAME</strong></div>
                  <div>Host: <strong>{form.domain}</strong></div>
                  <div>Points to: <strong>{form.slug}.{PLATFORM_DOMAIN}</strong></div>
                  <div>TTL: <strong>3600</strong></div>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Calculator Limits */}
        <div style={{ marginTop: 14 }}>
          <Card title="Loan Calculator Limits">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, fontSize: 11, color: 'var(--text3)' }}>
              <Calculator size={13} /> Configure the borrower portal loan calculator ranges
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <Field label="Min Amount (R)">
                <input style={inputStyle} type="number" value={form.calculatorMinAmount} onChange={e => set('calculatorMinAmount', e.target.value)} />
              </Field>
              <Field label="Max Amount (R)">
                <input style={inputStyle} type="number" value={form.calculatorMaxAmount} onChange={e => set('calculatorMaxAmount', e.target.value)} />
              </Field>
              <Field label="Default Amount (R)">
                <input style={inputStyle} type="number" value={form.calculatorDefaultAmount} onChange={e => set('calculatorDefaultAmount', e.target.value)} />
              </Field>
              <Field label="Min Term (Months)">
                <input style={inputStyle} type="number" value={form.calculatorMinTerm} onChange={e => set('calculatorMinTerm', e.target.value)} />
              </Field>
              <Field label="Max Term (Months)">
                <input style={inputStyle} type="number" value={form.calculatorMaxTerm} onChange={e => set('calculatorMaxTerm', e.target.value)} />
              </Field>
              <Field label="Default Term (Months)">
                <input style={inputStyle} type="number" value={form.calculatorDefaultTerm} onChange={e => set('calculatorDefaultTerm', e.target.value)} />
              </Field>
            </div>
          </Card>
        </div>

        {/* Submit */}
        <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end' }}>
          <Btn
            variant="primary"
            onClick={() => createMut.mutate()}
            disabled={!form.name || !form.slug || createMut.isPending}
            style={{ padding: '10px 24px' }}
          >
            {createMut.isPending ? 'Provisioning Platform...' : 'Deploy Tenant Brand →'}
          </Btn>
        </div>
      </div>
    </AppShell>
  );
}
