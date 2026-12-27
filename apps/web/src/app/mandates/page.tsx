'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, StatCard } from '@/components/ui/StatCard';
import { mandatesApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { RefreshCw, ShieldCheck, Clock, Zap } from 'lucide-react';

export default function MandatesPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'ALL' | 'AUTHENTICATED' | 'PENDING' | 'FAILED'>('ALL');
  const [mandateChannel, setMandateChannel] = useState<'TT1_INSTANT' | 'TT2_24H'>('TT1_INSTANT');

  const { data: mandates = [], isLoading } = useQuery<any[]>({
    queryKey: ['mandates-list'],
    queryFn: () => mandatesApi.list().then((r) => r.data),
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

  const retryMut = useMutation({
    mutationFn: (netcashRef: string) => mandatesApi.authenticateMock(netcashRef),
    onSuccess: () => {
      toast.success(
        mandateChannel === 'TT1_INSTANT'
          ? 'TT1 real-time banking app prompt dispatched (120s window)'
          : 'TT2 delayed mandate prompt dispatched (24-hour USSD/App window)'
      );
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
    },
    onError: () => toast.error('Mandate re-initiation failed'),
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => mandatesApi.cancel(id),
    onSuccess: () => {
      toast.success('Mandate cancelled');
      qc.invalidateQueries({ queryKey: ['mandates-list'] });
    },
    onError: () => toast.error('Cancellation failed'),
  });

  const filtered = mandates.filter((m) => {
    if (filter === 'ALL') return true;
    if (filter === 'FAILED') return ['CANCELLED', 'DISPUTED', 'EXPIRED', 'FAILED'].includes(String(m.status));
    return m.status === filter;
  });

  const activeCount = mandates.filter((m) => m.status === 'AUTHENTICATED').length;
  const pendingCount = mandates.filter((m) => m.status === 'PENDING').length;
  const retryCount = mandates.filter((m) => ['EXPIRED', 'FAILED', 'DISPUTED'].includes(String(m.status))).length;

  const rows = filtered.map((m: any) => [
    <Mono key="ref">{m.netcash_ref || '—'}</Mono>,
    <span key="b" className="font-medium text-[var(--text)]">{m.borrower_name}</span>,
    <Link key={m.loan_id} href={`/loans/${m.loan_id}`} className="font-mono text-xs text-[var(--text)] hover:underline">
      {m.loan_ref}
    </Link>,
    <Mono key="a">{formatCurrency(m.amount)}</Mono>,
    <span key="d" className="text-xs text-[var(--text2)]">{m.debit_day}th · {m.bank_name}</span>,
    <Badge key="type" variant="info">{m.mandate_type || (mandateChannel === 'TT1_INSTANT' ? 'TT1 Instant' : 'TT2 24h')}</Badge>,
    <Badge key="s" variant={m.status === 'AUTHENTICATED' ? 'ok' : m.status === 'PENDING' ? 'warn' : 'err'}>
      {m.status}
    </Badge>,
    <div key="actions" className="flex items-center gap-1.5">
      {(m.status === 'PENDING' || m.status === 'EXPIRED' || m.status === 'FAILED') && (
        <Btn size="sm" variant="primary" onClick={() => retryMut.mutate(m.netcash_ref)} disabled={retryMut.isPending}>
          <RefreshCw className="h-3 w-3" />
          {m.status === 'PENDING' ? 'Resend Prompt' : 'Retry Mandate'}
        </Btn>
      )}
      {m.status === 'AUTHENTICATED' && (
        <Btn size="sm" variant="secondary" onClick={() => verifyMut.mutate(m.id)} disabled={verifyMut.isPending}>
          <ShieldCheck className="h-3 w-3" />
          Verify Hash
        </Btn>
      )}
      {m.status !== 'CANCELLED' && (
        <Btn size="sm" variant="ghost" onClick={() => cancelMut.mutate(m.id)} disabled={cancelMut.isPending}>
          Cancel
        </Btn>
      )}
    </div>,
  ]);

  return (
    <AppShell
      title="DebiCheck Mandates (TT1 & TT2)"
      subtitle="PASA-aligned authenticated debit order lifecycle: real-time 120s banking prompts, 24h delayed windows, and retries"
    >
      {/* Mandate Auth Window Mode Selector */}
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
              Use when the client is next to their phone—sends an immediate banking app / USSD approval popup.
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
              Use when the client will authorize later—stays active in their banking app for 24–48 hours before expiring.
            </div>
          </div>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Mandates" value={mandates.length} sub="Registered DebiCheck streams" loading={isLoading} />
        <StatCard label="Authenticated" value={activeCount} sub="Active protected collections" loading={isLoading} />
        <StatCard label="Pending Client Auth" value={pendingCount} sub="Awaiting banking app approval" loading={isLoading} />
        <StatCard label="Needs Retry / Disputed" value={retryCount} sub="Re-initiate when client is ready" loading={isLoading} />
      </div>

      <Card
        title="DebiCheck Mandate Registry"
        subtitle="Track authenticated, pending, and retryable mandates across all active credit agreements"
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
          headers={['Reference', 'Borrower', 'Loan Ref', 'Instalment', 'Collection', 'Channel', 'Status', 'Workflow']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No DebiCheck mandates registered yet."
        />
      </Card>
    </AppShell>
  );
}
