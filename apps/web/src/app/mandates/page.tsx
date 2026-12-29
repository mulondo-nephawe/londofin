'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, StatCard } from '@/components/ui/StatCard';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { mandatesApi, api } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { RefreshCw, ShieldCheck, Clock, Zap, Plus, X, CheckCircle2, Ban, Eye } from 'lucide-react';

const SA_BANKS = [
  { name: 'Capitec Bank', branch: '470010' },
  { name: 'First National Bank (FNB)', branch: '250655' },
  { name: 'Standard Bank', branch: '051001' },
  { name: 'Absa Bank', branch: '632005' },
  { name: 'Nedbank', branch: '198765' },
  { name: 'TymeBank', branch: '678910' },
  { name: 'African Bank', branch: '430000' },
];

export default function MandatesPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'ALL' | 'AUTHENTICATED' | 'PENDING' | 'FAILED'>('ALL');
  const [mandateChannel, setMandateChannel] = useState<'TT1_INSTANT' | 'TT2_24H'>('TT1_INSTANT');
  const [showInitiateModal, setShowInitiateModal] = useState(false);
  const [form, setForm] = useState({
    loanId: '',
    mandateType: 'TT1_INSTANT' as 'TT1_INSTANT' | 'TT2_24H',
    bankName: '',
    bankAccountNo: '',
    bankBranchCode: '250655',
    debitDay: '25',
  });

  const { data: mandates = [], isLoading } = useQuery<any[]>({
    queryKey: ['mandates-list'],
    queryFn: () => mandatesApi.list().then((r) => r.data),
  });

  const { data: readyLoans = [] } = useQuery<any[]>({
    queryKey: ['mandates-ready-loans'],
    queryFn: () => api.get('/mandates/ready-loans').then((r) => r.data),
  });

  const initiateMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post('/mandates/initiate', payload),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'DebiCheck mandate dispatched (PENDING client auth).');
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
      qc.invalidateQueries({ queryKey: ['mandates-ready-loans'] });
      setShowInitiateModal(false);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to initiate DebiCheck mandate'),
  });

  const verifyMut = useMutation({
    mutationFn: (id: string) => mandatesApi.verify(id),
    onSuccess: (res) => {
      if (res.data.tampered) {
        toast.error('Integrity alert: Mandate hash mismatch detected.');
      } else {
        toast.success('Mandate verified against immutable SARB hash.');
      }
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
    },
    onError: () => toast.error('Integrity check failed'),
  });

  const authCallbackMut = useMutation({
    mutationFn: (netcashRef: string) => mandatesApi.authenticateMock(netcashRef),
    onSuccess: () => {
      toast.success('Bank authentication signal received — Mandate is now AUTHENTICATED and loan is ready for EFT payout.');
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: () => toast.error('Could not confirm mandate authentication'),
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => mandatesApi.cancel(id),
    onSuccess: () => {
      toast.success('Mandate cancelled.');
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
      qc.invalidateQueries({ queryKey: ['mandates-ready-loans'] });
    },
    onError: () => toast.error('Cancellation failed'),
  });

  const openInitiateForLoan = (loan?: any, channel?: 'TT1_INSTANT' | 'TT2_24H') => {
    const chosenChannel = channel || mandateChannel;
    if (loan) {
      setForm({
        loanId: loan.id,
        mandateType: chosenChannel,
        bankName: loan.bank_name || '',
        bankAccountNo: loan.bank_account_no || '',
        bankBranchCode: loan.bank_branch_code || '250655',
        debitDay: String(loan.debit_day || 25),
      });
    } else {
      setForm({
        loanId: '',
        mandateType: chosenChannel,
        bankName: '',
        bankAccountNo: '',
        bankBranchCode: '250655',
        debitDay: '25',
      });
    }
    setShowInitiateModal(true);
  };

  const filtered = mandates.filter((m) => {
    if (filter === 'ALL') return true;
    if (filter === 'FAILED') return ['CANCELLED', 'DISPUTED', 'EXPIRED', 'FAILED'].includes(String(m.status));
    return m.status === filter;
  });

  const activeCount = mandates.filter((m) => ['AUTHENTICATED', 'ACTIVE'].includes(String(m.status))).length;
  const pendingCount = mandates.filter((m) => m.status === 'PENDING').length;
  const failedCount = mandates.filter((m) => ['CANCELLED', 'EXPIRED', 'FAILED', 'DISPUTED'].includes(String(m.status))).length;

  const rows = filtered.map((m: any) => {
    const items: ActionMenuItem[] = [
      { label: 'Review Loan Facility', icon: <Eye className="h-3.5 w-3.5" />, href: `/loans/${m.loan_id}` },
    ];
    if (m.status === 'PENDING') {
      items.push({
        label: 'Confirm Bank Auth Signal',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        onClick: () => authCallbackMut.mutate(m.netcash_ref),
      });
    }
    if (m.status === 'AUTHENTICATED' || m.status === 'ACTIVE') {
      items.push({
        label: 'Verify SARB Integrity Hash',
        icon: <ShieldCheck className="h-3.5 w-3.5" />,
        onClick: () => verifyMut.mutate(m.id),
      });
    }
    if (m.status !== 'CANCELLED') {
      items.push({
        label: 'Cancel Mandate',
        icon: <Ban className="h-3.5 w-3.5" />,
        danger: true,
        dividerBefore: true,
        onClick: () => {
          if (window.confirm(`Cancel DebiCheck mandate ${m.netcash_ref}?`)) {
            cancelMut.mutate(m.id);
          }
        },
      });
    }

    return [
      <Mono key="ref">{m.netcash_ref || '—'}</Mono>,
      <span key="b" className="font-medium text-[var(--text)]">{m.borrower_name}</span>,
      <Link key={m.loan_id} href={`/loans/${m.loan_id}`} className="font-mono text-xs font-semibold text-[var(--text)] hover:underline">
        {m.loan_ref}
      </Link>,
      <Mono key="a">{formatCurrency(Number(m.amount || 0))}</Mono>,
      <span key="d" className="text-xs text-[var(--text2)]">{m.debit_day}th · {m.bank_name}</span>,
      <Badge key="type" variant="gray">{m.mandate_type === 'TT2_24H' ? 'TT2 (24h)' : 'TT1 (120s)'}</Badge>,
      <Badge key="s" variant={m.status === 'AUTHENTICATED' || m.status === 'ACTIVE' ? 'ok' : m.status === 'PENDING' ? 'warn' : 'err'}>
        {m.status}
      </Badge>,
      <ActionMenu key="actions" items={items} label={`Mandate actions for ${m.netcash_ref}`} />,
    ];
  });

  return (
    <AppShell
      title="DebiCheck Mandate Command Centre"
      subtitle="PASA-aligned TT1 (120s real-time) & TT2 (24h delayed) mandate initiation, banking app callbacks, and registry"
      actions={
        <Btn variant="primary" size="sm" onClick={() => openInitiateForLoan()}>
          <Plus className="h-3.5 w-3.5" />
          Initiate DebiCheck Mandate
        </Btn>
      }
    >
      {/* Mandate Channel Selector */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          onClick={() => setMandateChannel('TT1_INSTANT')}
          className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
            mandateChannel === 'TT1_INSTANT'
              ? 'border-[var(--accent)] bg-[var(--bg2)]'
              : 'border-[var(--border)] bg-[var(--bg)] opacity-75 hover:opacity-100'
          }`}
        >
          <Zap className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text)]" />
          <div>
            <div className="text-xs font-semibold text-[var(--text)]">TT1 Real-Time Mandate (120-Second Instant Prompt)</div>
            <div className="mt-0.5 text-[11px] text-[var(--text3)]">
              Dispatches an immediate banking app / USSD approval popup while the client is on the line or in branch.
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMandateChannel('TT2_24H')}
          className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
            mandateChannel === 'TT2_24H'
              ? 'border-[var(--accent)] bg-[var(--bg2)]'
              : 'border-[var(--border)] bg-[var(--bg)] opacity-75 hover:opacity-100'
          }`}
        >
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text)]" />
          <div>
            <div className="text-xs font-semibold text-[var(--text)]">TT2 Delayed Mandate (24-Hour Authorization Window)</div>
            <div className="mt-0.5 text-[11px] text-[var(--text3)]">
              Queues an approval request in the client&apos;s banking app valid for 24–48 hours before expiring.
            </div>
          </div>
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="All Mandates" value={mandates.length} sub="Total DebiCheck streams" loading={isLoading} />
        <StatCard label="Authenticated" value={activeCount} sub="Cleared for EFT disbursement" loading={isLoading} />
        <StatCard label="Pending Bank Auth" value={pendingCount} sub="Awaiting client banking app" loading={isLoading} />
        <StatCard label="Failed / Cancelled" value={failedCount} sub="Requires re-initiation" loading={isLoading} />
      </div>

      {/* Signed Contracts Ready for Mandate Initiation */}
      {readyLoans.length > 0 && (
        <Card
          title={`Signed Contracts Ready for DebiCheck Mandate (${readyLoans.length})`}
          subtitle="These clients have completed ECTA contract signing — initiate a TT1 or TT2 mandate to clear them for EFT payout"
        >
          <div className="space-y-2.5">
            {readyLoans.map((rl: any) => (
              <div
                key={rl.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs"
              >
                <div>
                  <div className="font-semibold text-[var(--text)]">
                    {rl.borrower_name} · <span className="font-mono">{rl.loan_ref}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text3)] mt-0.5">
                    Instalment: {formatCurrency(Number(rl.instalment_amount))} on the {rl.debit_day || 25}th ·{' '}
                    {rl.bank_name ? `${rl.bank_name} (${rl.bank_account_no})` : 'Bank details needed'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Btn size="sm" variant="primary" onClick={() => openInitiateForLoan(rl, 'TT1_INSTANT')}>
                    <Zap className="h-3 w-3" />
                    Initiate TT1
                  </Btn>
                  <Btn size="sm" variant="secondary" onClick={() => openInitiateForLoan(rl, 'TT2_24H')}>
                    <Clock className="h-3 w-3" />
                    Initiate TT2
                  </Btn>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Mandate Registry Table */}
      <Card
        title="DebiCheck Mandate Registry"
        subtitle="Track authenticated, pending, and failed mandates across all credit agreements"
        action={
          <div className="flex items-center gap-1.5">
            {(['ALL', 'AUTHENTICATED', 'PENDING', 'FAILED'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  filter === f
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text2)] hover:text-[var(--text)]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        }
      >
        <Table
          headers={['Reference', 'Client', 'Loan Ref', 'Instalment', 'Collection Account', 'Channel', 'Status', 'Actions']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No DebiCheck mandates initiated yet. Select a signed loan above or click Initiate DebiCheck Mandate."
        />
      </Card>

      {/* Initiate TT1 / TT2 Mandate Modal */}
      {showInitiateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Initiate DebiCheck Mandate</h2>
                <p className="mt-1 text-xs text-[var(--text3)]">
                  Select a signed loan, choose TT1 or TT2, and dispatch the bank authentication prompt.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInitiateModal(false)}
                className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.loanId || !form.bankName || !form.bankAccountNo) {
                  toast.error('Select a signed loan and enter bank name + account number.');
                  return;
                }
                initiateMut.mutate({
                  loanId: form.loanId,
                  mandateType: form.mandateType,
                  bankName: form.bankName,
                  bankAccountNo: form.bankAccountNo,
                  bankBranchCode: form.bankBranchCode,
                  debitDay: Number(form.debitDay) || 25,
                });
              }}
              className="mt-4 space-y-3.5 text-xs"
            >
              <div>
                <label className="mb-1 block font-medium text-[var(--text2)]">Signed Loan Facility *</label>
                <select
                  required
                  value={form.loanId}
                  onChange={(e) => {
                    const picked = readyLoans.find((l) => l.id === e.target.value);
                    setForm({
                      ...form,
                      loanId: e.target.value,
                      bankName: picked?.bank_name || form.bankName,
                      bankAccountNo: picked?.bank_account_no || form.bankAccountNo,
                      bankBranchCode: picked?.bank_branch_code || form.bankBranchCode,
                      debitDay: String(picked?.debit_day || 25),
                    });
                  }}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                >
                  <option value="">Select client loan with signed contract...</option>
                  {readyLoans.map((rl: any) => (
                    <option key={rl.id} value={rl.id}>
                      {rl.loan_ref} — {rl.borrower_name} ({formatCurrency(Number(rl.instalment_amount))}/mo)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">DebiCheck Channel</label>
                  <select
                    value={form.mandateType}
                    onChange={(e) => setForm({ ...form, mandateType: e.target.value as any })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  >
                    <option value="TT1_INSTANT">TT1 Instant (120s)</option>
                    <option value="TT2_24H">TT2 Delayed (24h)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Debit Day of Month</label>
                  <input
                    type="number"
                    min="1"
                    max="28"
                    value={form.debitDay}
                    onChange={(e) => setForm({ ...form, debitDay: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[var(--text2)]">Client Bank *</label>
                <select
                  required
                  value={form.bankName}
                  onChange={(e) => {
                    const b = SA_BANKS.find((x) => x.name === e.target.value);
                    setForm({ ...form, bankName: e.target.value, bankBranchCode: b?.branch || form.bankBranchCode });
                  }}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                >
                  <option value="">Select South African bank...</option>
                  {SA_BANKS.map((b) => (
                    <option key={b.name} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Account Number *</label>
                  <input
                    required
                    type="text"
                    value={form.bankAccountNo}
                    onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value.replace(/\D/g, '') })}
                    placeholder="e.g. 62001234567"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Universal Branch Code</label>
                  <input
                    type="text"
                    value={form.bankBranchCode}
                    onChange={(e) => setForm({ ...form, bankBranchCode: e.target.value.replace(/\D/g, '') })}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-[var(--text)]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" onClick={() => setShowInitiateModal(false)}>Cancel</Btn>
                <Btn type="submit" variant="primary" disabled={initiateMut.isPending}>
                  {initiateMut.isPending ? 'Dispatching...' : `Dispatch ${form.mandateType === 'TT2_24H' ? 'TT2' : 'TT1'} Mandate`}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
