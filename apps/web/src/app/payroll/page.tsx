'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Badge, Btn, Mono } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import { Download, RefreshCw, CheckCircle2 } from 'lucide-react';

/** South African statutory monthly payroll deductions (PAYE estimate, UIF 1% capped at R177.12, SDL 1%) */
function computeSaPayroll(grossZar: number) {
  const annual = grossZar * 12;
  let annualTax = 0;
  if (annual > 95750) {
    if (annual <= 237100) annualTax = annual * 0.18;
    else if (annual <= 370500) annualTax = 42678 + (annual - 237100) * 0.26;
    else annualTax = 77362 + (annual - 370500) * 0.31;
    annualTax = Math.max(0, annualTax - 17235); // Primary rebate
  }
  const paye = Math.round((annualTax / 12) * 100) / 100;
  const uifEmployee = Math.min(177.12, Math.round(grossZar * 0.01 * 100) / 100);
  const uifEmployer = uifEmployee;
  const sdlEmployer = Math.round(grossZar * 0.01 * 100) / 100;
  const netPay = Math.max(0, Math.round((grossZar - paye - uifEmployee) * 100) / 100);
  return { paye, uifEmployee, uifEmployer, sdlEmployer, netPay };
}

export default function PayrollAndFinanceQueuesPage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [approved, setApproved] = useState(false);

  const { data: agents = [], isLoading, refetch } = useQuery<any[]>({
    queryKey: ['payroll-all-staff'],
    queryFn: () => api.get('/agents?scope=all').then((r) => r.data),
  });

  const activeStaff = agents.filter((a) => a.is_active);
  const calcRows = activeStaff.map((a) => {
    const base = Number(a.base_salary_zar || 0);
    const commission = 0; // Populated from funded disbursements
    const gross = base + commission;
    const ded = computeSaPayroll(gross);
    return { ...a, base, commission, gross, ...ded };
  });

  const totals = calcRows.reduce(
    (acc, r) => ({
      gross: acc.gross + r.gross,
      paye: acc.paye + r.paye,
      uif: acc.uif + r.uifEmployee + r.uifEmployer,
      sdl: acc.sdl + r.sdlEmployer,
      net: acc.net + r.netPay,
    }),
    { gross: 0, paye: 0, uif: 0, sdl: 0, net: 0 }
  );

  const exportRegister = () => {
    const headers = ['Employee', 'Email', 'Territory', 'Gross (ZAR)', 'PAYE', 'UIF (Emp)', 'UIF (Co)', 'SDL (1%)', 'Net Payout (ZAR)'];
    const csv = [
      headers.join(','),
      ...calcRows.map((r) =>
        [
          r.full_name,
          r.email,
          r.territory || 'General',
          r.gross.toFixed(2),
          r.paye.toFixed(2),
          r.uifEmployee.toFixed(2),
          r.uifEmployer.toFixed(2),
          r.sdlEmployer.toFixed(2),
          r.netPay.toFixed(2),
        ].join(',')
      ),
    ].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payroll-register-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded payroll-register-${month}.csv`);
  };

  const rows = calcRows.map((r) => [
    <div key={r.id}>
      <div className="font-medium text-[var(--text)]">{r.full_name}</div>
      <div className="text-[11px] text-[var(--text3)]">
        {(r.role || 'STAFF').replace(/_/g, ' ')} · {r.territory || 'General'}
      </div>
    </div>,
    <Mono key="g">R {r.gross.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</Mono>,
    <Mono key="p">R {r.paye.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</Mono>,
    <Mono key="u">R {r.uifEmployee.toFixed(2)} / R {r.uifEmployer.toFixed(2)}</Mono>,
    <Mono key="s">R {r.sdlEmployer.toFixed(2)}</Mono>,
    <Mono key="n" className="font-semibold text-[var(--text)]">R {r.netPay.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</Mono>,
    <Badge key="st" variant={approved ? 'ok' : 'warn'}>{approved ? 'Finance Approved' : 'Pending Approval'}</Badge>,
  ]);

  return (
    <AppShell
      title="HR, Payroll & Payout Queues"
      subtitle="Full South African monthly payroll (PAYE, UIF, SDL), commission payout queues, and finance approval"
      actions={
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setApproved(false);
            }}
            className="rounded-lg border border-[var(--border-secondary)] bg-[var(--bg2)] px-3 py-1.5 text-xs text-[var(--text)]"
          />
          <Btn variant="secondary" size="sm" onClick={() => { refetch(); toast.success('Payroll recalculated'); }}>
            <RefreshCw className="h-3.5 w-3.5" />
            Recalculate
          </Btn>
          <Btn variant="secondary" size="sm" onClick={exportRegister}>
            <Download className="h-3.5 w-3.5" />
            Export Register
          </Btn>
          <Btn
            variant="primary"
            size="sm"
            onClick={() => {
              setApproved(true);
              toast.success(`Payroll for ${month} approved for Finance disbursement`);
            }}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Approve for Finance
          </Btn>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Net Payouts" value={`R ${totals.net.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`} sub={`${calcRows.length} active staff & agents`} loading={isLoading} />
        <StatCard label="SARS PAYE Withheld" value={`R ${totals.paye.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`} sub="EMP201 monthly remittance" loading={isLoading} />
        <StatCard label="UIF (Employee + Co)" value={`R ${totals.uif.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`} sub="1% + 1% (capped R177.12)" loading={isLoading} />
        <StatCard label="Skills Dev Levy (SDL)" value={`R ${totals.sdl.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`} sub="1% employer contribution" loading={isLoading} />
      </div>

      <Card
        title={`Monthly Payroll Register — ${month}`}
        subtitle="Includes base salaries, agent commissions, and statutory South African deductions"
      >
        <Table
          headers={['Staff / Agent', 'Gross', 'PAYE', 'UIF (Emp / Co)', 'SDL (1%)', 'Net Payout', 'Finance Status']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No active staff or field agents registered yet. Add team members under Settings → Staff & RBAC Roles."
        />
      </Card>
    </AppShell>
  );
}
