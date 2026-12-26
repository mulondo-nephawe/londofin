'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Field, Btn, Table, Badge, Mono, inputStyle } from '@/components/ui/StatCard';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Save, Check } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function MasterAdminSettingsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Record<string, string>>({
    brand_name: 'YourLoanAdmin',
    base_domain: 'yourloanadmin.co.za',
    contact_email: 'support@yourloanadmin.co.za',
    sales_email: 'sales@yourloanadmin.co.za',
    contact_phone: '+27 10 000 0000',
    social_linkedin: '',
    social_twitter: '',
    social_instagram: '',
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
      toast.success('Global platform settings saved');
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
        1-Click Verify
      </Btn>
    ) : (
      <span key="done" className="text-xs text-[var(--text3)]">Verified</span>
    ),
  ]);

  return (
    <AppShell
      title="Global Settings & Pipeline"
      subtitle="Live platform settings synchronized to yourloanadmin.co.za, plus partner verification and demo inquiries"
    >
      <Card
        title="Platform Identity & Contact Configuration"
        subtitle="Changes hydrate live on the public marketing site and footer"
        action={
          <Btn variant="primary" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
            <Save className="h-3.5 w-3.5" />
            {saveMutation.isPending ? 'Saving...' : 'Save Changes'}
          </Btn>
        }
      >
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Field label="SaaS Brand Name">
            <input
              style={inputStyle}
              value={form.brand_name || ''}
              onChange={(e) => setForm({ ...form, brand_name: e.target.value })}
            />
          </Field>
          <Field label="Base Platform Domain">
            <input
              style={inputStyle}
              value={form.base_domain || ''}
              onChange={(e) => setForm({ ...form, base_domain: e.target.value })}
            />
          </Field>
          <Field label="Support Contact Email">
            <input
              style={inputStyle}
              value={form.contact_email || ''}
              onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
            />
          </Field>
          <Field label="Enterprise Sales Email">
            <input
              style={inputStyle}
              value={form.sales_email || ''}
              onChange={(e) => setForm({ ...form, sales_email: e.target.value })}
            />
          </Field>
          <Field label="Contact Phone">
            <input
              style={inputStyle}
              value={form.contact_phone || ''}
              onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
            />
          </Field>
          <Field label="LinkedIn URL">
            <input
              style={inputStyle}
              value={form.social_linkedin || ''}
              onChange={(e) => setForm({ ...form, social_linkedin: e.target.value })}
            />
          </Field>
        </div>
      </Card>

      <Card title="Partner Verification Queue" subtitle="Approve credit, bureau, and collection partners in one click">
        <Table
          headers={['Organization', 'Category', 'Status', 'Action']}
          rows={partnerRows}
          loading={partnersLoading}
          emptyMsg="No partner applications yet."
        />
      </Card>

      <Card title="Demo & Enterprise Inquiries" subtitle="Unified lead pipeline from yourloanadmin.co.za">
        <Table
          headers={['Type', 'Contact', 'Email', 'NCR Number', 'Submitted']}
          rows={inquiryRows}
          loading={inqLoading}
          emptyMsg="No demo inquiries received yet."
        />
      </Card>
    </AppShell>
  );
}
