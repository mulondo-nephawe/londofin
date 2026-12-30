'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { paymentsApi, loansApi, api } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { Plus, X, Radar, CalendarClock, Send, SearchCheck, Scale, Banknote, Eye } from 'lucide-react';

export default function PaymentsPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<'collections' | 'receipts'>('collections');
  const [stageFilter, setStageFilter] = useState<'ALL' | 'DAILY_TRACKING' | 'SOFT_PTP' | 'S129_SKIP_TRACE' | 'HANDOVER_90_PLUS'>('ALL');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [trackingLoan, setTrackingLoan] = useState<any | null>(null);
  const [trackingDays, setTrackingDays] = useState('10');
  const [ptpLoan, setPtpLoan] = useState<any | null>(null);
  const [ptpForm, setPtpForm] = useState({ promisedAmount: '', promisedDate: '', notes: '' });

  const [form, setForm] = useState({
    loanId: '',
    amount: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    status: 'COLLECTED',
    netcashRef: '',
  });

  const { data: queueData, isLoading: qLoad } = useQuery({
    queryKey: ['collections-queue'],
    queryFn: () => api.get('/payments/collections-queue').then((r) => r.data),
  });

  const { data: payments = [], isLoading: pLoad } = useQuery({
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

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['collections-queue'] });
    qc.invalidateQueries({ queryKey: ['payments-list'] });
    qc.invalidateQueries({ queryKey: ['loans'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['active-loans-for-payments'] });
  };

  const recordMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => paymentsApi.record(payload),
    onSuccess: (res: any) => {
      invalidateAll();
      if (res?.data?.settled) {
        toast.success(`Payment recorded — Loan settled in full! NCA S125 Paid-Up Letter (${res.data.finalReceipt}) issued automatically.`);
      } else {
        toast.success('Payment receipt recorded and loan balance updated.');
      }
      setShowRecordModal(false);
      setForm({ loanId: '', amount: '', paymentDate: new Date().toISOString().slice(0, 10), status: 'COLLECTED', netcashRef: '' });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to record payment'),
  });

  const trackingMut = useMutation({
    mutationFn: (payload: { loanId: string; trackingDays: number }) => api.post('/payments/tracking', payload),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Daily tracking window updated.');
      invalidateAll();
      setTrackingLoan(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to update tracking window'),
  });

  const ptpMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post('/payments/ptp', payload),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Promise-to-Pay logged.');
      invalidateAll();
      setPtpLoan(null);
      setPtpForm({ promisedAmount: '', promisedDate: '', notes: '' });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to log Promise-to-Pay'),
  });

  const payLinkMut = useMutation({
    mutationFn: (payload: { loanId: string; amount?: number }) => api.post('/payments/pay-link', payload),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Instant Pay-Link sent to client.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to send Instant Pay-Link'),
  });

  const escalateMut = useMutation({
    mutationFn: (payload: { loanId: string; escalationType: 'SKIP_TRACE' | 'AGENCY_HANDOVER'; notes?: string }) =>
      api.post('/payments/escalate', payload),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Escalation logged.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to log escalation'),
  });

  const facilities: any[] = queueData?.facilities || [];
  const summary = queueData?.summary || {
    totalActive: 0,
    dailyTracking: 0,
    softPtp: 0,
    s129SkipTrace: 0,
    handover90Plus: 0,
    totalArrearsExposure: 0,
  };

  const filteredFacilities = facilities.filter((f) => stageFilter === 'ALL' || f.stage === stageFilter);

  const stageLabel = (stage: string) => {
    if (stage === 'DAILY_TRACKING') return { text: '10d Tracking', variant: 'ok' as const };
    if (stage === 'SOFT_PTP') return { text: 'Soft / PTP', variant: 'warn' as const };
    if (stage === 'S129_SKIP_TRACE') return { text: 'S129 / Trace', variant: 'err' as const };
    return { text: '90d+ Handover', variant: 'err' as const };
  };

  const queueRows = filteredFacilities.map((f: any) => {
    const st = stageLabel(f.stage);
    const items: ActionMenuItem[] = [
      {
        label: 'Configure Daily Tracking (1–10d)',
        icon: <Radar className="h-3.5 w-3.5" />,
        onClick: () => {
          setTrackingLoan(f);
          setTrackingDays(String(f.tracking_days || 10));
        },
      },
      {
        label: 'Send Instant Pay-Link (SMS/Email)',
        icon: <Send className="h-3.5 w-3.5" />,
        onClick: () => payLinkMut.mutate({ loanId: f.id, amount: Number(f.arrears_amount || f.instalment_amount || 0) }),
      },
      {
        label: 'Log Promise-to-Pay (PTP)',
        icon: <CalendarClock className="h-3.5 w-3.5" />,
        onClick: () => {
          setPtpLoan(f);
          setPtpForm({
            promisedAmount: String(f.arrears_amount || f.instalment_amount || ''),
            promisedDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
            notes: '',
          });
        },
      },
      {
        label: 'Record EFT / Cash Receipt',
        icon: <Banknote className="h-3.5 w-3.5" />,
        onClick: () => {
          setForm({
            loanId: f.id,
            amount: String(f.instalment_amount || ''),
            paymentDate: new Date().toISOString().slice(0, 10),
            status: 'COLLECTED',
            netcashRef: '',
          });
          setShowRecordModal(true);
        },
      },
      {
        label: 'Log Bureau Skip-Trace',
        icon: <SearchCheck className="h-3.5 w-3.5" />,
        dividerBefore: true,
        onClick: () => escalateMut.mutate({ loanId: f.id, escalationType: 'SKIP_TRACE' }),
      },
      {
        label: 'NCA S129 / Agency Handover',
        icon: <Scale className="h-3.5 w-3.5" />,
        danger: true,
        onClick: () => {
          const notes = window.prompt(`Handover / legal escalation notes for ${f.loan_ref}:`, 'Handed over to external debt collector');
          if (notes !== null) escalateMut.mutate({ loanId: f.id, escalationType: 'AGENCY_HANDOVER', notes });
        },
      },
      { label: 'Inspect Loan Facility', icon: <Eye className="h-3.5 w-3.5" />, href: `/loans/${f.id}`, dividerBefore: true },
    ];

    return [
      <Link key={f.id} href={`/loans/${f.id}`} className="font-mono text-xs font-semibold text-[var(--text)] hover:underline">
        {f.loan_ref}
      </Link>,
      <div key="b">
        <Link href={`/borrowers/${f.borrower_id}`} className="font-medium text-[var(--text)] hover:underline">
          {f.borrower_name}
        </Link>
        <div className="text-[11px] text-[var(--text3)]">{f.bank_name || 'Bank on file'} · Debit {f.debit_day || 25}th</div>
      </div>,
      <Mono key="bal">{formatCurrency(Number(f.outstanding_balance || 0))}</Mono>,
      <Mono key="arr">{Number(f.days_in_arrears || 0) > 0 ? `${f.days_in_arrears}d (${formatCurrency(Number(f.arrears_amount || 0))})` : 'Current'}</Mono>,
      <Badge key="tr" variant="gray">{f.tracking_days || 10}d PASA Track</Badge>,
      <Badge key="st" variant={st.variant}>{st.text}</Badge>,
      <div key="last" className="text-[11px] text-[var(--text3)] max-w-[180px] truncate">
        {f.next_ptp_date ? `PTP: ${formatCurrency(Number(f.next_ptp_amount || 0))} on ${formatDate(f.next_ptp_date)}` : f.last_action_notes || 'Auto-tracking active'}
      </div>,
      <ActionMenu key="act" items={items} label={`Collection actions for ${f.loan_ref}`} />,
    ];
  });

  const list: any[] = Array.isArray(payments) ? payments : [];
  const receiptRows = list.map((p: any) => [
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

  const totalCollected = list
    .filter((p: any) => p.status === 'COLLECTED')
    .reduce((sum: number, p: any) => sum + Number(p.amount), 0);

  return (
    <AppShell
      title="Collections & Daily Tracking Command"
      subtitle="PASA DebiCheck 10-day funds tracking, Promise-to-Pay (PTP), Instant Pay-Links, NCA S129 escalations, and EFT receipting"
      actions={
        <Btn variant="primary" size="sm" onClick={() => setShowRecordModal(true)}>
          <Plus className="h-3.5 w-3.5" />
          Record Payment / EFT
        </Btn>
      }
    >
      <Alert variant="info">
        <span>
          <strong>PASA DebiCheck Daily Tracking:</strong> Every active facility defaults to a 10-day bank tracking window so funds are swept automatically the moment salary deposits land. Use Instant Pay-Links and PTPs for clients who switched bank accounts.
        </span>
      </Alert>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Daily Tracking Active" value={summary.dailyTracking} sub="1–10d PASA automated sweep" loading={qLoad} />
        <StatCard label="Soft Collections / PTP" value={summary.softPtp} sub="1–19 days past due" loading={qLoad} />
        <StatCard label="S129 / Skip-Trace / 90d+" value={summary.s129SkipTrace + summary.handover90Plus} sub={formatCurrency(summary.totalArrearsExposure) + ' arrears exposure'} loading={qLoad} />
        <StatCard label="Verified Receipts" value={formatCurrency(totalCollected)} sub={`${list.length} total ledger entries`} loading={pLoad} />
      </div>

      {/* Console Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('collections')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'collections'
              ? 'bg-[var(--text)] text-[var(--bg)]'
              : 'bg-[var(--bg2)] text-[var(--text2)] hover:text-[var(--text)]'
          }`}
        >
          4-Stage Daily Tracking &amp; Collections ({facilities.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('receipts')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'receipts'
              ? 'bg-[var(--text)] text-[var(--bg)]'
              : 'bg-[var(--bg2)] text-[var(--text2)] hover:text-[var(--text)]'
          }`}
        >
          Payment Receipts Ledger ({list.length})
        </button>
      </div>

      {activeTab === 'collections' ? (
        <Card
          title="Active Facilities & Collections Escalation Queue"
          subtitle="Configure 1–10 day DebiCheck tracking, send Instant Pay-Links, log PTPs, or escalate defaulters"
          action={
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['ALL', 'All Active'],
                  ['DAILY_TRACKING', '10d Tracking'],
                  ['SOFT_PTP', 'Soft / PTP'],
                  ['S129_SKIP_TRACE', 'S129 / Trace'],
                  ['HANDOVER_90_PLUS', '90d+ Handover'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStageFilter(key)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    stageFilter === key
                      ? 'border-[var(--text)] bg-[var(--text)] text-[var(--bg)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text2)] hover:text-[var(--text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        >
          <Table
            headers={['Loan Ref', 'Client & Bank', 'Balance', 'Arrears', 'Daily Tracking', 'Stage', 'Latest Action / PTP', 'Actions']}
            rows={queueRows}
            loading={qLoad}
            emptyMsg="No active or arrears facilities in this collections stage."
          />
        </Card>
      ) : (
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
            rows={receiptRows}
            loading={pLoad}
            emptyMsg="No payment receipts recorded yet."
          />
        </Card>
      )}

      {/* Modal 1: Configure PASA DebiCheck Daily Tracking Window */}
      {trackingLoan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">PASA DebiCheck Daily Tracking</h2>
                <p className="mt-1 text-xs text-[var(--text3)]">
                  {trackingLoan.loan_ref} · {trackingLoan.borrower_name}
                </p>
              </div>
              <button type="button" onClick={() => setTrackingLoan(null)} className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                trackingMut.mutate({ loanId: trackingLoan.id, trackingDays: Number(trackingDays) });
              }}
              className="mt-4 space-y-4 text-xs"
            >
              <div>
                <label className="mb-1.5 block font-medium text-[var(--text2)]">Daily Bank Funds Tracking Window</label>
                <select
                  value={trackingDays}
                  onChange={(e) => setTrackingDays(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                >
                  <option value="1">1 Day (Single-day sweep)</option>
                  <option value="3">3 Days (Short tracking window)</option>
                  <option value="5">5 Days (Standard payday tracking)</option>
                  <option value="10">10 Days (Maximum PASA daily funds tracking)</option>
                </select>
                <p className="mt-1.5 text-[11px] text-[var(--text3)]">
                  During this window, the borrower&apos;s bank automatically monitors incoming deposits and sweeps your instalment with EDO priority.
                </p>
              </div>
              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" onClick={() => setTrackingLoan(null)}>Cancel</Btn>
                <Btn type="submit" variant="primary" disabled={trackingMut.isPending}>
                  {trackingMut.isPending ? 'Saving...' : 'Save Tracking Window'}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Log Promise-to-Pay (PTP) */}
      {ptpLoan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Log Promise-to-Pay (PTP)</h2>
                <p className="mt-1 text-xs text-[var(--text3)]">
                  {ptpLoan.loan_ref} · {ptpLoan.borrower_name}
                </p>
              </div>
              <button type="button" onClick={() => setPtpLoan(null)} className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ptpMut.mutate({
                  loanId: ptpLoan.id,
                  promisedAmount: Number(ptpForm.promisedAmount),
                  promisedDate: ptpForm.promisedDate,
                  notes: ptpForm.notes,
                });
              }}
              className="mt-4 space-y-3.5 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Promised Amount (ZAR) *</label>
                  <input required type="number" step="0.01" value={ptpForm.promisedAmount} onChange={(e) => setPtpForm({ ...ptpForm, promisedAmount: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Promised Date *</label>
                  <input required type="date" value={ptpForm.promisedDate} onChange={(e) => setPtpForm({ ...ptpForm, promisedDate: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-[var(--text2)]">Agent / Call Notes</label>
                <textarea rows={2} value={ptpForm.notes} onChange={(e) => setPtpForm({ ...ptpForm, notes: e.target.value })} placeholder="Client confirmed EFT after payday..." className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
              </div>
              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" onClick={() => setPtpLoan(null)}>Cancel</Btn>
                <Btn type="submit" variant="primary" disabled={ptpMut.isPending}>
                  {ptpMut.isPending ? 'Logging...' : 'Save Promise-to-Pay'}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Record Payment / EFT Receipt */}
      {showRecordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg2)] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Record Payment / EFT Receipt</h2>
                <p className="mt-1 text-xs text-[var(--text3)]">Only ACTIVE or ARREARS facilities can receive payments.</p>
              </div>
              <button type="button" onClick={() => setShowRecordModal(false)} className="rounded-lg p-1.5 text-[var(--text3)] hover:bg-[var(--bg)] hover:text-[var(--text)]">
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
                  <input required type="number" step="0.01" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Payment Date *</label>
                  <input required type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Receipt Status</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]">
                    <option value="COLLECTED">COLLECTED (Cleared)</option>
                    <option value="FAILED">FAILED (Unpaid Debit)</option>
                    <option value="NSF">NSF (Insufficient Funds)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text2)]">Bank / EFT Reference</label>
                  <input type="text" value={form.netcashRef} onChange={(e) => setForm({ ...form, netcashRef: e.target.value })} placeholder="e.g. EFT-2026-001" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]" />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                <Btn type="button" variant="secondary" onClick={() => setShowRecordModal(false)}>Cancel</Btn>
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
