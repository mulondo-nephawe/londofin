'use client';

import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Btn, Badge } from '@/components/ui/StatCard';
import { borrowersApi, loansApi, mandatesApi, paymentsApi } from '@/lib/api';
import { Download, FileSpreadsheet, ShieldCheck, CreditCard, Users, Banknote } from 'lucide-react';
import toast from 'react-hot-toast';

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  toast.success(`Downloaded ${filename}`);
}

export default function TenantReportsPage() {
  const { data: borrowersData, isLoading: bLoad } = useQuery({
    queryKey: ['rep-borrowers'],
    queryFn: () => borrowersApi.list().then((r) => r.data),
  });
  const { data: loansData, isLoading: lLoad } = useQuery({
    queryKey: ['rep-loans'],
    queryFn: () => loansApi.list().then((r) => r.data),
  });
  const { data: mandatesData, isLoading: mLoad } = useQuery({
    queryKey: ['rep-mandates'],
    queryFn: () => mandatesApi.list().then((r) => r.data),
  });
  const { data: paymentsData, isLoading: pLoad } = useQuery({
    queryKey: ['rep-payments'],
    queryFn: () => paymentsApi.list().then((r) => r.data),
  });

  const borrowers: any[] = Array.isArray(borrowersData) ? borrowersData : borrowersData?.borrowers || borrowersData?.data || [];
  const loans: any[] = Array.isArray(loansData) ? loansData : loansData?.loans || loansData?.data || [];
  const mandates: any[] = Array.isArray(mandatesData) ? mandatesData : mandatesData?.data || [];
  const payments: any[] = Array.isArray(paymentsData) ? paymentsData : paymentsData?.data || [];

  const today = new Date().toISOString().slice(0, 10);

  const reportCards = [
    {
      title: 'Loan Book & Arrears Aging Report',
      desc: 'Full facility ledger with principal, outstanding balance, status, and arrears classification.',
      count: `${loans.length} facilities`,
      icon: FileSpreadsheet,
      onExport: () =>
        downloadCsv(
          `loan-book-${today}.csv`,
          ['Loan Ref', 'Borrower', 'Principal (ZAR)', 'Outstanding (ZAR)', 'Status', 'Open Date'],
          loans.map((l) => [
            l.loan_ref || l.id,
            l.borrower_name || '',
            Number(l.principal_amount || 0).toFixed(2),
            Number(l.outstanding_balance || 0).toFixed(2),
            l.loan_status || '',
            l.open_date || l.created_at || '',
          ])
        ),
    },
    {
      title: 'Client & FICA Inspection Register',
      desc: 'All registered borrowers with SA ID, DHA verification status, and affordability figures.',
      count: `${borrowers.length} clients`,
      icon: Users,
      onExport: () =>
        downloadCsv(
          `client-fica-register-${today}.csv`,
          ['First Names', 'Surname', 'SA ID', 'Mobile', 'Email', 'DHA Verified', 'Monthly Net (ZAR)'],
          borrowers.map((b) => [
            b.first_names || '',
            b.surname || '',
            b.id_number || '',
            b.mobile || '',
            b.email || '',
            b.dha_verified ? 'YES' : 'NO',
            Number(b.monthly_net || 0).toFixed(2),
          ])
        ),
    },
    {
      title: 'DebiCheck & Mandate Status Report',
      desc: 'Audit of authenticated, pending, disputed, and cancelled collection mandates (TT1 / Stripe).',
      count: `${mandates.length} mandates`,
      icon: CreditCard,
      onExport: () =>
        downloadCsv(
          `mandates-report-${today}.csv`,
          ['Mandate Ref', 'Method', 'Status', 'Collection Day', 'Created At'],
          mandates.map((m) => [
            m.netcash_ref || m.mandate_ref || m.id,
            m.payment_method || 'DEBICHECK',
            m.status || '',
            m.collection_day || '',
            m.created_at || '',
          ])
        ),
    },
    {
      title: 'Collections & Settlement Ledger',
      desc: 'Payment receipts, failed debits, and settlement reconciliation for accounting & auditors.',
      count: `${payments.length} transactions`,
      icon: Banknote,
      onExport: () =>
        downloadCsv(
          `collections-ledger-${today}.csv`,
          ['Date', 'Reference', 'Amount (ZAR)', 'Status'],
          payments.map((p) => [
            p.payment_date || p.created_at || '',
            p.netcash_ref || p.id,
            Number(p.amount || 0).toFixed(2),
            p.status || '',
          ])
        ),
    },
  ];

  const loading = bLoad || lLoad || mLoad || pLoad;

  return (
    <AppShell
      title="Reports & Exports"
      subtitle="Operational, financial, mandate, and FICA audit exports modeled on Altron / NuPay institutional standards"
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Loan Facilities" value={loans.length} sub="Available for ledger export" loading={loading} />
        <StatCard label="Client Profiles" value={borrowers.length} sub="FICA & KYC register" loading={loading} />
        <StatCard label="Active Mandates" value={mandates.length} sub="DebiCheck & direct debit" loading={loading} />
        <StatCard label="Collection Entries" value={payments.length} sub="Settlement reconciliation" loading={loading} />
      </div>

      <Card title="Downloadable Operational Reports" subtitle="RFC-4180 CSV exports ready for Excel, auditors, and NCR inspections">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {reportCards.map((rep) => {
            const Icon = rep.icon;
            return (
              <div
                key={rep.title}
                className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg2)] text-[var(--text)]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <Badge variant="info">{rep.count}</Badge>
                  </div>
                  <h3 className="pt-2 text-sm font-semibold text-[var(--text)]">{rep.title}</h3>
                  <p className="text-xs leading-relaxed text-[var(--text2)]">{rep.desc}</p>
                </div>
                <div className="mt-5 pt-4 border-t border-[var(--border)]">
                  <Btn variant="primary" size="sm" onClick={rep.onExport}>
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </Btn>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Statutory NCR & Bureau Reports" subtitle="Annual Form 39 (Reg 64), Form 40 (Reg 65), and Monthly SACRRA L700v2">
        <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--text2)]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[var(--text)]" />
            <span>Statutory filings, paid-up letters (S125), and bureau exports are managed inside the Compliance Centre and SACRRA L700v2 modules.</span>
          </div>
          <div className="flex gap-2">
            <a href="/compliance">
              <Btn variant="secondary" size="sm">Open Compliance Centre</Btn>
            </a>
            <a href="/l700">
              <Btn variant="secondary" size="sm">Open SACRRA L700v2</Btn>
            </a>
          </div>
        </div>
      </Card>
    </AppShell>
  );
}
