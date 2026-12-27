'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Badge, Btn, Field, Mono, inputStyle } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import { UserPlus, Download, Smartphone } from 'lucide-react';
import Link from 'next/link';

export default function FieldAgentsDirectoryPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    territory: 'Johannesburg Central',
    baseSalaryZar: '6500',
    commissionRatePct: '3.5',
    password: '',
  });

  const { data: agents = [], isLoading } = useQuery<any[]>({
    queryKey: ['field-agents'],
    queryFn: () => api.get('/agents').then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/agents', {
        fullName: form.fullName,
        email: form.email,
        mobile: form.mobile,
        territory: form.territory,
        baseSalaryZar: Number(form.baseSalaryZar) || 0,
        commissionRatePct: Number(form.commissionRatePct) || 3.5,
        password: form.password,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['field-agents'] });
      toast.success('Field agent registered and login activated');
      setShowForm(false);
      setForm({
        fullName: '',
        email: '',
        mobile: '',
        territory: 'Johannesburg Central',
        baseSalaryZar: '6500',
        commissionRatePct: '3.5',
        password: '',
      });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to register agent'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/agents/${id}/status`, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['field-agents'] });
      toast.success('Agent status updated');
    },
    onError: () => toast.error('Could not update agent status'),
  });

  const totalBasePayroll = agents
    .filter((a) => a.is_active)
    .reduce((sum, a) => sum + Number(a.base_salary_zar || 0), 0);

  const exportPayrollCsv = () => {
    const header = ['Agent Name', 'Email', 'Mobile', 'Territory', 'Base Salary (ZAR)', 'Commission %', 'Status'];
    const lines = [
      header.join(','),
      ...agents.map((a) =>
        [
          a.full_name,
          a.email,
          a.mobile || '',
          a.territory || '',
          Number(a.base_salary_zar || 0).toFixed(2),
          Number(a.commission_rate_pct || 0).toFixed(2),
          a.is_active ? 'ACTIVE' : 'SUSPENDED',
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `agent-payroll-commissions-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Exported agent payroll & commission schedule');
  };

  const rows = agents.map((a) => [
    <div key={a.id}>
      <div className="font-medium text-[var(--text)]">{a.full_name}</div>
      <div className="text-[11px] text-[var(--text3)]">{a.email}</div>
    </div>,
    <span key="mob" className="text-xs text-[var(--text2)]">{a.mobile || '—'}</span>,
    <span key="ter" className="text-xs text-[var(--text2)]">{a.territory || 'General'}</span>,
    <Mono key="sal">R {Number(a.base_salary_zar || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</Mono>,
    <Mono key="com">{Number(a.commission_rate_pct || 0).toFixed(1)}%</Mono>,
    <Badge key="st" variant={a.is_active ? 'ok' : 'err'}>{a.is_active ? 'Active' : 'Suspended'}</Badge>,
    <Btn
      key="act"
      size="sm"
      variant="secondary"
      onClick={() => toggleMutation.mutate({ id: a.id, isActive: !a.is_active })}
    >
      {a.is_active ? 'Suspend' : 'Activate'}
    </Btn>,
  ]);

  return (
    <AppShell
      title="Field Agents & Commissions"
      subtitle="Register street loan officers, configure base salaries & commission tiers, and export payroll"
      actions={
        <div className="flex items-center gap-2">
          <Link href="/agent">
            <Btn variant="secondary" size="sm">
              <Smartphone className="h-3.5 w-3.5" />
              Open Field App
            </Btn>
          </Link>
          <Btn variant="secondary" size="sm" onClick={exportPayrollCsv}>
            <Download className="h-3.5 w-3.5" />
            Payroll CSV
          </Btn>
          <Btn variant="primary" size="sm" onClick={() => setShowForm((v) => !v)}>
            <UserPlus className="h-3.5 w-3.5" />
            Register Agent
          </Btn>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <StatCard label="Registered Agents" value={agents.length} sub="Provisioned field consultants" loading={isLoading} />
        <StatCard
          label="Active Agents"
          value={agents.filter((a) => a.is_active).length}
          sub="Authorized for /agent sign-in"
          loading={isLoading}
        />
        <StatCard
          label="Monthly Base Payroll"
          value={`R ${totalBasePayroll.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`}
          sub="Excludes variable disbursement commissions"
          loading={isLoading}
        />
      </div>

      {showForm && (
        <Card
          title="Register New Field Agent"
          subtitle="Creates an immediate login account scoped to Field Onboarding (/agent)"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="grid grid-cols-1 gap-4 md:grid-cols-3"
          >
            <Field label="Full Name">
              <input
                required
                style={inputStyle}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Thabo Mokoena"
              />
            </Field>
            <Field label="Work Email (Login)">
              <input
                required
                type="email"
                style={inputStyle}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="thabo@londofin.co.za"
              />
            </Field>
            <Field label="Initial Password">
              <input
                required
                type="password"
                style={inputStyle}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Min 8 characters"
              />
            </Field>
            <Field label="Mobile Number">
              <input
                style={inputStyle}
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                placeholder="082 000 0000"
              />
            </Field>
            <Field label="Territory / Branch">
              <input
                style={inputStyle}
                value={form.territory}
                onChange={(e) => setForm({ ...form, territory: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Base Salary (R)">
                <input
                  type="number"
                  min="0"
                  style={inputStyle}
                  value={form.baseSalaryZar}
                  onChange={(e) => setForm({ ...form, baseSalaryZar: e.target.value })}
                />
              </Field>
              <Field label="Commission (%)">
                <input
                  type="number"
                  min="0"
                  max="25"
                  step="0.5"
                  style={inputStyle}
                  value={form.commissionRatePct}
                  onChange={(e) => setForm({ ...form, commissionRatePct: e.target.value })}
                />
              </Field>
            </div>
            <div className="md:col-span-3 flex justify-end gap-2 pt-2">
              <Btn variant="secondary" onClick={() => setShowForm(false)}>Cancel</Btn>
              <Btn type="submit" variant="primary" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Registering...' : 'Create Agent Account'}
              </Btn>
            </div>
          </form>
        </Card>
      )}

      <Card title="Registered Field Agents" subtitle="Active loan officers, territories, base salaries, and commission rates">
        <Table
          headers={['Agent', 'Mobile', 'Territory', 'Base Salary', 'Commission', 'Status', 'Action']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No field agents registered yet. Click Register Agent to onboard your first consultant."
        />
      </Card>
    </AppShell>
  );
}
