'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { creditorsApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { Plus, X } from 'lucide-react';

export default function CreditorsPage() {
  const qc = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    name: '',
    entityType: 'PRIVATE_INVESTOR',
    totalCapital: '',
    agreedReturnPct: '14.5',
    contactEmail: '',
    bankName: '',
    bankAccountNo: '',
  });

  const { data: creditors = [], isLoading } = useQuery({
    queryKey: ['creditors-list'],
    queryFn: () => creditorsApi.list().then((r) => r.data),
  });

  const createMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => creditorsApi.create(payload),
    onSuccess: () => {
      toast.success('Capital provider registered successfully.');
      qc.invalidateQueries({ queryKey: ['creditors-list'] });
      setShowModal(false);
      setForm({
        name: '',
        entityType: 'PRIVATE_INVESTOR',
        totalCapital: '',
        agreedReturnPct: '14.5',
        contactEmail: '',
        bankName: '',
        bankAccountNo: '',
      });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to register capital provider'),
  });

  const list: any[] = Array.isArray(creditors) ? creditors : [];
  const rows = list.map((c: any) => [
    <span key="n" className="font-medium text-[var(--text)]">{c.name}</span>,
    <Badge key="t" variant="gray">{c.capital_source || c.entity_type || 'POOL'}</Badge>,
    <Mono key="tc">{formatCurrency(Number(c.total_capital || 0))}</Mono>,
    <Mono key="dc">{formatCurrency(Number(c.deployed_balance || 0))}</Mono>,
    c.agreed_return_pct ? `${c.agreed_return_pct}%` : '—',
    c.contact_email || '—',
    c.bank_name ? `${c.bank_name} (${c.bank_account_no || '—'})` : '—',
    <Badge key="a" variant={c.is_active !== false ? 'ok' : 'gray'}>{c.is_active !== false ? 'Active' : 'Inactive'}</Badge>,
  ]);

  const totalCapital = list.reduce((sum: number, c: any) => sum + Number(c.total_capital || 0), 0);
  const deployedCapital = list.reduce((sum: number, c: any) => sum + Number(c.deployed_balance || 0), 0);

  return (
    <AppShell
      title="Creditors & Capital Providers"
      subtitle="Manage equity partners, debt facilities, deployed capital pools, and agreed investor yields"
      actions={
        <Btn variant="primary" size="sm" onClick={() => setShowModal(true)}>
          <Plus className="h-3.5 w-3.5" />
          Register Capital Provider
        </Btn>
      }
    >
      <Alert variant="info">
        <span>
          Creditor accounts track external capital pools and equity partners funding your loan book, with live visibility into deployed principal and unallocated liquidity.
        </span>
      </Alert>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Capital Pool" value={formatCurrency(totalCapital)} sub="All registered creditors" loading={isLoading} />
        <StatCard label="Deployed Capital" value={formatCurrency(deployedCapital)} sub="Active loan book principal" loading={isLoading} />
        <StatCard label="Unallocated Capital" value={formatCurrency(Math.max(0, totalCapital - deployedCapital))} sub="Ready for disbursement" loading={isLoading} />
        <StatCard label="Capital Providers" value={list.length} sub="Registered investors" loading={isLoading} />
      </div>

      <Card title="Capital Source Accounts">
        <Table
          headers={['Creditor / Investor', 'Capital Source', 'Total Capital', 'Deployed Balance', 'Agreed Return (p.a.)', 'Email', 'Bank Account', 'Status']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No capital providers registered yet. Click Register Capital Provider to add one."
        />
      </Card>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Register Capital Provider</h2>
                <p className="mt-1 text-xs text-[var(--text3)]">Add an investor, balance-sheet pool, or institutional credit line.</p>
              </div>
              <button type="button" onClick={() => setShowModal(false)} className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.name.trim() || !Number(form.totalCapital)) {
                  toast.error('Provider name and capital commitment are required.');
                  return;
                }
                createMut.mutate({
                  name: form.name.trim(),
                  entityType: form.entityType,
                  totalCapital: Number(form.totalCapital),
                  agreedReturnPct: Number(form.agreedReturnPct) || 0,
                  contactEmail: form.contactEmail || undefined,
                  bankName: form.bankName || undefined,
                  bankAccountNo: form.bankAccountNo || undefined,
                });
              }}
              className="mt-4 space-y-3.5 text-xs"
            >
              <div>
                <label className="mb-1 block font-medium text-[var(--text2)]">Provider / Investor Name *</label>
                <input required type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. LondoFin Balance Sheet Pool" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Capital Source</label>
                  <select value={form.entityType} onChange={(e) => setForm({ ...form, entityType: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]">
                    <option value="BALANCE_SHEET">Balance Sheet</option>
                    <option value="PRIVATE_INVESTOR">Private Investor</option>
                    <option value="INSTITUTIONAL_DEBT">Institutional Debt</option>
                    <option value="SYNDICATED_POOL">Syndicated Pool</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Total Capital (ZAR) *</label>
                  <input required type="number" min="1000" value={form.totalCapital} onChange={(e) => setForm({ ...form, totalCapital: e.target.value })} placeholder="500000" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Agreed Yield (% p.a.)</label>
                  <input type="number" step="0.1" value={form.agreedReturnPct} onChange={(e) => setForm({ ...form, agreedReturnPct: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Contact Email</label>
                  <input type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} placeholder="treasury@partner.co.za" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Bank Name</label>
                  <input type="text" value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="FNB" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Account Number</label>
                  <input type="text" value={form.bankAccountNo} onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })} placeholder="62XXXXXXXXX" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" onClick={() => setShowModal(false)}>Cancel</Btn>
                <Btn type="submit" variant="primary" disabled={createMut.isPending}>
                  {createMut.isPending ? 'Registering...' : 'Register Provider'}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
