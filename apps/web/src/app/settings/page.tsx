'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Field, Btn, Table, Badge, inputStyle } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import { ROLE_PERMISSIONS } from '@/lib/rbac';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import Link from 'next/link';

type TenantSettingsTab = 'company' | 'roles' | 'operations' | 'hr';

export default function TenantSettingsHubPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<TenantSettingsTab>('company');
  const [company, setCompany] = useState({
    companyName: 'LondoFin (Pty) Ltd',
    cipcRegNo: '2020/123456/07',
    ncrNumber: 'NCRCP21001',
    vatNumber: '',
    physicalAddress: 'Johannesburg, South Africa',
    bankName: 'First National Bank',
    bankAccount: '',
    branchCode: '250655',
    coolingOffDays: '5',
    s129WaitDays: '10',
    paymentGateway: 'Stitch / DebiCheck TT1',
    emailProvider: 'Resend / SendGrid',
    payDay: '25',
    defaultCommissionPct: '3.5',
  });

  const { data: tenant } = useQuery({
    queryKey: ['tenant-settings'],
    queryFn: () => api.get('/tenant-settings').then((r) => r.data),
  });

  useEffect(() => {
    if (tenant) {
      const cfg = tenant.landing_page_config || {};
      setCompany((prev) => ({
        ...prev,
        companyName: tenant.name || prev.companyName,
        ncrNumber: tenant.ncr_number || prev.ncrNumber,
        physicalAddress: cfg?.contact?.address || prev.physicalAddress,
        ...(cfg?.operations || {}),
      }));
    }
  }, [tenant]);

  const saveMut = useMutation({
    mutationFn: () =>
      api.put('/tenant-settings', {
        landingPageConfig: {
          ...(tenant?.landing_page_config || {}),
          operations: company,
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tenant-settings'] });
      toast.success('Tenant settings saved');
    },
    onError: () => toast.error('Failed to save tenant settings'),
  });

  const roleRows = Object.entries(ROLE_PERMISSIONS)
    .filter(([r]) => r !== 'superadmin' && r !== 'borrower')
    .map(([role, perms]) => [
      <span key="r" className="font-mono text-xs font-semibold uppercase text-[var(--text)]">{role}</span>,
      <span key="c" className="text-xs text-[var(--text2)]">{perms.length} permissions</span>,
      <div key="p" className="flex flex-wrap gap-1">
        {perms.slice(0, 4).map((p) => (
          <Badge key={p} variant="info">{p}</Badge>
        ))}
        {perms.length > 4 && <Badge variant="gray">+{perms.length - 4} more</Badge>}
      </div>,
    ]);

  return (
    <AppShell
      title="Tenant Settings"
      subtitle="Company profile, RBAC role matrix, operational & gateway rules, and HR / payroll policy"
      actions={
        <div className="flex items-center gap-2">
          <Link href="/settings/website">
            <Btn variant="secondary" size="sm">Website Customizer</Btn>
          </Link>
          <Btn variant="primary" size="sm" disabled={saveMut.isPending} onClick={() => saveMut.mutate()}>
            <Save className="h-3.5 w-3.5" />
            {saveMut.isPending ? 'Saving...' : 'Save Settings'}
          </Btn>
        </div>
      }
    >
      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
        {([
          { id: 'company', label: 'Company Profile & Banking' },
          { id: 'roles', label: 'Roles & Permissions (RBAC)' },
          { id: 'operations', label: 'Operational Rules & Gateways' },
          { id: 'hr', label: 'HR & Payroll Rules' },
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

      {tab === 'company' && (
        <Card title="Company Profile & Settlement Banking" subtitle="Used across NCA credit agreements, Form 39/40, and paid-up letters">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="Registered Legal Name">
              <input style={inputStyle} value={company.companyName} onChange={(e) => setCompany({ ...company, companyName: e.target.value })} />
            </Field>
            <Field label="CIPC Registration Number">
              <input style={inputStyle} value={company.cipcRegNo} onChange={(e) => setCompany({ ...company, cipcRegNo: e.target.value })} />
            </Field>
            <Field label="NCR Registration Number (NCRCP)">
              <input style={inputStyle} value={company.ncrNumber} onChange={(e) => setCompany({ ...company, ncrNumber: e.target.value })} />
            </Field>
            <Field label="SARS VAT Number (Optional)">
              <input style={inputStyle} value={company.vatNumber} onChange={(e) => setCompany({ ...company, vatNumber: e.target.value })} />
            </Field>
            <Field label="Settlement Bank">
              <input style={inputStyle} value={company.bankName} onChange={(e) => setCompany({ ...company, bankName: e.target.value })} />
            </Field>
            <Field label="Settlement Account & Branch Code">
              <div className="grid grid-cols-2 gap-2">
                <input style={inputStyle} placeholder="Account No" value={company.bankAccount} onChange={(e) => setCompany({ ...company, bankAccount: e.target.value })} />
                <input style={inputStyle} placeholder="Branch Code" value={company.branchCode} onChange={(e) => setCompany({ ...company, branchCode: e.target.value })} />
              </div>
            </Field>
            <Field label="Head Office / Branch Physical Address" className="md:col-span-2">
              <input style={inputStyle} value={company.physicalAddress} onChange={(e) => setCompany({ ...company, physicalAddress: e.target.value })} />
            </Field>
          </div>
        </Card>
      )}

      {tab === 'roles' && (
        <Card
          title="Enterprise RBAC Role Matrix"
          subtitle="Enforced across navigation, middleware, and API endpoints"
          action={
            <Link href="/agents">
              <Btn variant="primary" size="sm">Manage Staff &amp; Field Agents</Btn>
            </Link>
          }
        >
          <Table headers={['Role', 'Scope', 'Assigned Permissions']} rows={roleRows} />
        </Card>
      )}

      {tab === 'operations' && (
        <Card title="Statutory Rules & Payment Gateways" subtitle="NCA statutory timelines and active collection rails">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="NCA S121 Cooling-Off Window (Business Days)">
              <input style={inputStyle} value={company.coolingOffDays} onChange={(e) => setCompany({ ...company, coolingOffDays: e.target.value })} />
            </Field>
            <Field label="NCA S129 Notice Wait Period (Business Days)">
              <input style={inputStyle} value={company.s129WaitDays} onChange={(e) => setCompany({ ...company, s129WaitDays: e.target.value })} />
            </Field>
            <Field label="Primary Collection Rail">
              <input style={inputStyle} value={company.paymentGateway} onChange={(e) => setCompany({ ...company, paymentGateway: e.target.value })} />
            </Field>
            <Field label="Transactional Email & OTP Provider">
              <input style={inputStyle} value={company.emailProvider} onChange={(e) => setCompany({ ...company, emailProvider: e.target.value })} />
            </Field>
          </div>
        </Card>
      )}

      {tab === 'hr' && (
        <Card
          title="HR & South African Payroll Policy"
          subtitle="Statutory PAYE, UIF (1% + 1% capped at R177.12), and SDL (1%) defaults"
          action={
            <Link href="/payroll">
              <Btn variant="primary" size="sm">Open Monthly Payroll</Btn>
            </Link>
          }
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="Monthly Salary Payday (Day of Month)">
              <input style={inputStyle} value={company.payDay} onChange={(e) => setCompany({ ...company, payDay: e.target.value })} />
            </Field>
            <Field label="Default Field Agent Commission (%)">
              <input style={inputStyle} value={company.defaultCommissionPct} onChange={(e) => setCompany({ ...company, defaultCommissionPct: e.target.value })} />
            </Field>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
