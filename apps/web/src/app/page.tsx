'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { dashboardApi, api } from '@/lib/api';
import { AppShell } from '@/components/layout/AppShell';
import { StatCard, Btn, Card, Table, Badge, Mono, loanStatusBadge } from '@/components/ui/StatCard';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { LoanPipeline, ComplianceWidget } from '@/components/dashboard/LoanPipeline';
import { formatCurrency, formatDate } from '@/lib/utils';
import { normalizeRole } from '@/lib/rbac';
import toast from 'react-hot-toast';
import Link from 'next/link';
import {
  Plus,
  Smartphone,
  ArrowUpRight,
  CheckCircle2,
  XCircle,
  Eye,
  Trash2,
  Clock,
  ShieldCheck,
  AlertTriangle,
  FileCheck2,
} from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [isSystemOwner, setIsSystemOwner] = useState(false);

  useEffect(() => {
    const userStr = localStorage.getItem('lm_user');
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        if (user.role === 'SUPER_ADMIN') {
          router.push('/super-admin');
          return;
        }
        const norm = normalizeRole(user.role);
        setIsSystemOwner(norm === 'owner' || norm === 'superadmin');
      } catch {
        // Ignore parse error
      }
    }
  }, [router]);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => dashboardApi.get().then((r) => r.data),
    refetchInterval: 60_000,
  });

  const approveMut = useMutation({
    mutationFn: (loanId: string) => api.post(`/loans/${loanId}/approve`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan approved successfully.');
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to approve loan.'),
  });

  const rejectMut = useMutation({
    mutationFn: ({ loanId, reason }: { loanId: string; reason: string }) =>
      api.post(`/loans/${loanId}/reject`, { reason }),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan rejected and closed.');
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to reject loan.'),
  });

  const deleteMut = useMutation({
    mutationFn: (loanId: string) => api.delete(`/loans/${loanId}`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan record permanently removed.');
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to delete loan.'),
  });

  const stats = data?.loanStats;
  const bStats = data?.borrowerStats;
  const col = data?.collectionStats;
  const actionQueue: any[] = data?.actionQueue || [];

  const totalArrearsAccounts = (stats?.arrears30 ?? 0) + (stats?.arrears31To60 ?? 0) + (stats?.arrears60Plus ?? 0);
  const agingTotal = Math.max(
    1,
    (stats?.currentLoans ?? 0) + (stats?.arrears30 ?? 0) + (stats?.arrears31To60 ?? 0) + (stats?.arrears60Plus ?? 0)
  );

  const queueRows = actionQueue.map((l: any) => {
    const items: ActionMenuItem[] = [
      { label: 'Review Facility', icon: <Eye className="h-3.5 w-3.5" />, href: `/loans/${l.id}` },
      { label: 'View Borrower Profile', icon: <ArrowUpRight className="h-3.5 w-3.5" />, href: `/borrowers/${l.borrower_id}` },
    ];
    if (l.loan_status === 'PENDING') {
      items.push({
        label: 'Approve Loan',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        disabled: approveMut.isPending,
        onClick: () => {
          if (window.confirm(`Approve ${l.loan_ref} for ${l.borrower_name} (${formatCurrency(Number(l.principal_amount))})?`)) {
            approveMut.mutate(l.id);
          }
        },
      });
    }
    items.push({
      label: 'Reject / Decline',
      icon: <XCircle className="h-3.5 w-3.5" />,
      disabled: rejectMut.isPending,
      onClick: () => {
        const reason = window.prompt(`Reason for rejecting ${l.loan_ref}:`, 'Declined during underwriting');
        if (reason !== null) rejectMut.mutate({ loanId: l.id, reason });
      },
    });
    if (isSystemOwner) {
      items.push({
        label: 'Delete Record (Owner)',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        dividerBefore: true,
        disabled: deleteMut.isPending,
        onClick: () => {
          if (window.confirm(`Permanently delete ${l.loan_ref}? This cannot be undone.`)) {
            deleteMut.mutate(l.id);
          }
        },
      });
    }

    return [
      <Link key={l.id} href={`/loans/${l.id}`} className="font-mono text-xs font-semibold text-[var(--text)] hover:underline">
        {l.loan_ref}
      </Link>,
      <Link key="b" href={`/borrowers/${l.borrower_id}`} className="font-medium text-[var(--text)] hover:underline">
        {l.borrower_name}
      </Link>,
      <Mono key="p">{formatCurrency(Number(l.principal_amount))}</Mono>,
      <span key="t" className="text-xs text-[var(--text2)]">{l.term_months}m · {formatCurrency(Number(l.instalment_amount))}/mo</span>,
      <Badge key="f" variant={l.dha_verified ? 'ok' : 'warn'}>{l.dha_verified ? 'FICA Verified' : 'Verify Docs'}</Badge>,
      <Badge key="s" variant={loanStatusBadge(String(l.loan_status))}>{l.loan_status}</Badge>,
      <span key="d" className="text-xs text-[var(--text3)]">{formatDate(l.created_at)}</span>,
      <ActionMenu key="a" items={items} label={`Actions for ${l.loan_ref}`} />,
    ];
  });

  return (
    <AppShell
      title="Executive Operations Command"
      subtitle="Real-time credit portfolio telemetry, underwriting queues, PAR aging, and NCA statutory controls"
      actions={
        <div className="flex items-center gap-2">
          <Link href="/agent">
            <Btn variant="secondary" size="sm">
              <Smartphone className="h-3.5 w-3.5" />
              Field Onboarding
            </Btn>
          </Link>
          <Link href="/loans/new">
            <Btn variant="primary" size="sm">
              <Plus className="h-3.5 w-3.5" />
              Originate Loan
            </Btn>
          </Link>
        </div>
      }
    >
      {/* Row 1: Primary Bank KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Loan Book"
          value={formatCurrency(stats?.totalBook)}
          sub={`${stats?.activeLoans ?? 0} active facilities · Avg ${stats?.avgRatePa ?? '0.0'}% p.a.`}
          loading={isLoading}
        />
        <StatCard
          label="Portfolio At Risk (PAR 30+)"
          value={`${stats?.par30Ratio ?? '0.0'}%`}
          sub={`${formatCurrency(stats?.totalArrears)} arrears · ${totalArrearsAccounts} account(s)`}
          loading={isLoading}
        />
        <StatCard
          label="30-Day Collections"
          value={formatCurrency(col?.collectedAmount30d)}
          sub={`${col ? `${col.collectionRate}%` : '—'} debit success (${col?.collected30d ?? 0} collected)`}
          loading={isLoading}
        />
        <StatCard
          label="Underwriting Queue"
          value={(stats?.pendingLoans ?? 0) + (stats?.approvedLoans ?? 0)}
          sub={`${stats?.pendingLoans ?? 0} pending · ${stats?.approvedLoans ?? 0} awaiting payout`}
          loading={isLoading}
        />
      </div>

      {/* Row 2: Secondary Institutional Portfolio Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Registered Clients"
          value={bStats?.totalBorrowers ?? 0}
          sub={`${bStats?.ficaVerifiedPct ?? 0}% FICA / DHA verified`}
          loading={isLoading}
        />
        <StatCard
          label="Total Principal Originated"
          value={formatCurrency(stats?.totalOriginated)}
          sub="Disbursed & settled facilities"
          loading={isLoading}
        />
        <StatCard
          label="Lifetime Collections"
          value={formatCurrency(col?.totalCollectedAllTime)}
          sub="Verified EFT & DebiCheck receipts"
          loading={isLoading}
        />
        <StatCard
          label="Paid-Up Facilities"
          value={stats?.closedPaidUp ?? 0}
          sub="Settled with NCA S125 Paid-Up Letter"
          loading={isLoading}
        />
      </div>

      {/* Row 3: Action Required Operational Command Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/loans?status=PENDING"
          className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-4 transition hover:border-[var(--text)]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg3)] text-[var(--text)]">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--text)]">Pending Approvals</div>
              <div className="text-[11px] text-[var(--text3)]">{stats?.pendingLoans ?? 0} awaiting decision</div>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-[var(--text3)]" />
        </Link>

        <Link
          href="/loans?status=APPROVED"
          className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-4 transition hover:border-[var(--text)]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg3)] text-[var(--text)]">
              <FileCheck2 className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--text)]">Ready for Payout</div>
              <div className="text-[11px] text-[var(--text3)]">{stats?.approvedLoans ?? 0} approved facilities</div>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-[var(--text3)]" />
        </Link>

        <Link
          href="/leads"
          className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-4 transition hover:border-[var(--text)]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg3)] text-[var(--text)]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--text)]">FICA Verification</div>
              <div className="text-[11px] text-[var(--text3)]">{bStats?.unverifiedFica ?? 0} clients pending check</div>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-[var(--text3)]" />
        </Link>

        <Link
          href="/compliance"
          className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-4 transition hover:border-[var(--text)]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg3)] text-[var(--text)]">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--text)]">Arrears &amp; NCA S129</div>
              <div className="text-[11px] text-[var(--text3)]">{totalArrearsAccounts} delinquent accounts</div>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-[var(--text3)]" />
        </Link>
      </div>

      {/* Row 4: Actionable Origination & Underwriting Queue */}
      <Card
        title="Actionable Underwriting & Disbursement Queue"
        subtitle="Approve, review, reject, or manage live applications directly from the command dashboard"
        action={
          <Link href="/loans">
            <Btn size="sm" variant="secondary">View Full Loan Book</Btn>
          </Link>
        }
      >
        <Table
          headers={['Loan Ref', 'Client', 'Principal', 'Structure', 'FICA', 'Status', 'Submitted', 'Actions']}
          rows={queueRows}
          loading={isLoading}
          emptyMsg="All caught up — no pending or awaiting-disbursement applications in queue."
        />
      </Card>

      {/* Row 5: Pipeline Distribution + Portfolio Aging & Statutory Compliance */}
      <LoanPipeline pipeline={data?.pipeline} loading={isLoading} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Portfolio Aging & Delinquency Buckets" subtitle="Bank-standard PAR breakdown across active credit agreements">
          <div className="space-y-3.5 text-xs">
            {[
              { label: 'Current (0 days past due)', count: stats?.currentLoans ?? 0 },
              { label: 'Early Arrears (1–30 days)', count: stats?.arrears30 ?? 0 },
              { label: 'PAR 30–60 (NCA S129 Eligible)', count: stats?.arrears31To60 ?? 0 },
              { label: 'PAR 60+ (Legal / Default)', count: stats?.arrears60Plus ?? 0 },
            ].map((bucket) => {
              const pct = Math.round((bucket.count / agingTotal) * 100);
              return (
                <div key={bucket.label} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[var(--text2)]">{bucket.label}</span>
                    <span className="font-mono font-semibold text-[var(--text)]">
                      {bucket.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg3)]">
                    <div
                      className="h-full rounded-full bg-[var(--text)] transition-all"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <ComplianceWidget />
      </div>
    </AppShell>
  );
}
