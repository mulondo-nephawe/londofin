'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { paymentsApi, loansApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { Plus, X } from 'lucide-react';

export default function PaymentsPage() {
  const qc = useQueryClient();
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState({
    loanId: '',
    amount: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    status: 'COLLECTED',
    netcashRef: '',
  });

  const { data: payments = [], isLoading } = useQuery({
    queryKey: ['payments-list', statusFilter],
    queryFn: () => paymentsApi.list(statusFilter ? { status: statusFilter } : undefined).then((r) => r.data),
  });

  const { data: activeLoansData } = useQuery({
    queryKey: ['active-loans-for-payments'],
    queryFn: () => loansApi.list({ limit: '100' }).then((r) => r.data),
  });

  const eligibleLoans: any[] = (activeLoansData?.loans || []).filter((l: any) =>
    ['ACTIVE', 'ARREARS'].includes(String(l.loan_status))
  );

  const recordMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => paymentsApi.record(payload),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['payments-list'] });
      qc.invalidateQueries({ queryKey: ['loans'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['active-loans-for-payments'] });
      if (res?.data?.settled) {
        toast.success(`Payment recorded — Loan settled in full! NCA S125 Paid-Up Letter (${res.data.finalReceipt}) issued automatically.`);
      } else {
        toast.success('Payment receipt recorded and loan balance updated.');
      }
      setShowRecordModal(false);
      setForm({
        loanId: '',
        amount: '',
        paymentDate: new Date().toISOString().slice(0, 10),
        status: 'COLLECTED',
        netcashRef: '',
      });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to record payment'),
  });

  const rows = (Array.isArray(payments) ? payments : []).map((p: any) => [
    <Mono key="d" color="var(--text2)">{formatDate(p.payment_date)}</Mono>,
    <span key="b" className="font-medium text-[var(--text)]">{p.borrower_name}</span>,
    <Link key={p.loan_id} href={`/loans/${p.loan_id}`} className="font-mono text-xs font-semibold text-[var(--text)] hover:underline">
      {p.loan_ref}
    </Link>,
    <Mono key="a">{formatCurrency(Number(p.amount))}</Mono>,
    p.netcash_ref ? <Mono key="n" color="var(--text3)">{p.netcash_ref}</Mono> : <span className="text-xs text-[var(--text3)]">Manual EFT</span>,
    <Badge key="s" variant={p.status === 'COLLECTED' ? 'ok' : p.status === 'PENDING' ? 'warn' : 'err'}>{p.status}</Badge>,
    <span key="r" className="text-xs text-[var(--text3)]">{p.failure_reason || '—'}</span>,
  ]);

  const list: any[] = Array.isArray(payments) ? payments : [];
  const totalCollected = list
    .filter((p: any) => p.status === 'COLLECTED')
    .reduce((sum: number, p: any) => sum + Number(p.amount), 0);

  const failureRate = list.length
    ? ((list.filter((p: any) => p.status === 'FAILED' || p.status === 'NSF').length / list.length) * 100).toFixed(1)
    : '0.0';

  return (
    <AppShell
      title="Collections & Receipts"
      subtitle="DebiCheck debit order collections, manual EFT receipting, and automatic NCA S125 settlement triggers"
      actions={
        <Btn variant="primary" size="sm" onClick={() => setShowRecordModal(true)}>
          <Plus className="h-3.5 w-3.5" />
          Record Payment / EFT
        </Btn>
      }
    >
      <Alert variant="info">
        <span>
          Recording a collected payment automatically reduces the outstanding balance. When a facility reaches R 0.00, it closes as Paid-Up (PU) and issues the official NCA S125 Paid-Up Letter to the client portal.
        </span>
      </Alert>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Receipts" value={formatCurrency(totalCollected)} sub="Verified EFT & DebiCheck" loading={isLoading} />
        <StatCard label="Transactions" value={list.length} sub="Recorded ledger entries" loading={isLoading} />
        <StatCard label="Failed / NSF Rate" value={`${failureRate}%`} sub="Unpaid debit order returns" loading={isLoading} />
        <StatCard label="Active Collectible Loans" value={eligibleLoans.length} sub="ACTIVE & ARREARS facilities" loading={isLoading} />
      </div>

      <Card
        title="Payment Receipts Ledger"
        subtitle="Filter by collection status or record a manual EFT / cash receipt"
        action={
          <div className="flex items-center gap-1.5">
            {['', 'COLLECTED', 'PENDING', 'FAILED', 'NSF'].map((s) => (
              <button
                key={s || 'ALL'}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  statusFilter === s
                    ? 'border-[var(--text)] bg-[var(--text)] text-[var(--bg)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text2)] hover:text-[var(--text)]'
                }`}
              >
                {s || 'All'}
              </button>
            ))}
          </div>
        }
      >
        <Table
          headers={['Payment Date', 'Client', 'Loan Ref', 'Amount', 'Reference', 'Status', 'Notes / Failure Reason']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No payment receipts recorded yet."
        />
      </Card>

      {/* Record Payment Modal */}
      {showRecordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Record Payment / EFT Receipt</h2>
                <p className="mt-1 text-xs text-[var(--text3)]">
                  Only ACTIVE or ARREARS facilities can receive payments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecordModal(false)}
                className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.loanId || !Number(form.amount) || Number(form.amount) <= 0) {
                  toast.error('Select an active loan and enter a valid payment amount.');
                  return;
                }
                recordMut.mutate({
                  loanId: form.loanId,
                  amount: Number(form.amount),
                  paymentDate: form.paymentDate,
                  status: form.status,
                  netcashRef: form.netcashRef || undefined,
                });
              }}
              className="mt-4 space-y-4 text-xs"
            >
              <div>
                <label className="mb-1 block font-medium text-[var(--text2)]">Active Loan Facility *</label>
                <select
                  required
                  value={form.loanId}
                  onChange={(e) => {
                    const selected = eligibleLoans.find((l) => l.id === e.target.value);
                    setForm({
                      ...form,
                      loanId: e.target.value,
                      amount: selected ? String(selected.instalment_amount || '') : form.amount,
                    });
                  }}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                >
                  <option value="">Select active loan...</option>
                  {eligibleLoans.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.loan_ref} — {l.borrower_name} (Bal: {formatCurrency(Number(l.outstanding_balance))})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Amount (ZAR) *</label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="1"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Payment Date *</label>
                  <input
                    required
                    type="date"
                    value={form.paymentDate}
                    onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Receipt Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  >
                    <option value="COLLECTED">COLLECTED (Cleared)</option>
                    <option value="FAILED">FAILED (Unpaid Debit)</option>
                    <option value="NSF">NSF (Insufficient Funds)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Bank / EFT Reference</label>
                  <input
                    type="text"
                    value={form.netcashRef}
                    onChange={(e) => setForm({ ...form, netcashRef: e.target.value })}
                    placeholder="e.g. EFT-2026-001"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" onClick={() => setShowRecordModal(false)}>
                  Cancel
                </Btn>
                <Btn type="submit" variant="primary" disabled={recordMut.isPending}>
                  {recordMut.isPending ? 'Recording...' : 'Record Payment'}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
