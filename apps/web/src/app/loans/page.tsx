'use client';
import { useState, useEffect, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { loansApi, api } from '@/lib/api';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Btn, Table, Mono, loanStatusBadge, Card, Alert } from '@/components/ui/StatCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatCurrency, formatDate } from '@/lib/utils';
import { normalizeRole } from '@/lib/rbac';
import toast from 'react-hot-toast';
import { Plus, FileText, CheckCircle2, XCircle, Trash2 } from 'lucide-react';

function LoansContent() {
  const sp = useSearchParams();
  const qc = useQueryClient();
  const [status, setStatus] = useState(sp.get('status') || '');
  const [page, setPage] = useState(1);
  const [isSystemOwner, setIsSystemOwner] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('lm_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        const role = normalizeRole(parsed?.role);
        setIsSystemOwner(role === 'owner' || role === 'superadmin');
      }
    } catch {
      setIsSystemOwner(false);
    }
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ['loans', status, page],
    queryFn: () => loansApi.list({ ...(status && { status }), page: String(page) }).then(r => r.data),
  });

  const approveMut = useMutation({
    mutationFn: (loanId: string) => api.post(`/loans/${loanId}/approve`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan approved successfully.');
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to approve loan.'),
  });

  const rejectMut = useMutation({
    mutationFn: ({ loanId, reason }: { loanId: string; reason: string }) =>
      api.post(`/loans/${loanId}/reject`, { reason }),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan rejected and closed.');
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to reject loan.'),
  });

  const deleteMut = useMutation({
    mutationFn: ({ loanId, force }: { loanId: string; force?: boolean }) =>
      api.delete(`/loans/${loanId}${force ? '?force=true' : ''}`),
    onSuccess: (res: any) => {
      toast.success(res?.data?.message || 'Loan permanently deleted.');
      qc.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to delete loan.'),
  });

  const statuses = ['', 'PENDING', 'APPROVED', 'ACTIVE', 'ARREARS', 'CLOSED', 'CANCELLED'];

  const rows = (data?.loans || []).map((l: Record<string, unknown>) => {
    const loanId = String(l.id);
    const loanRef = String(l.loan_ref);
    const loanStatus = String(l.loan_status);
    return [
      <Link key={loanId} href={`/loans/${loanId}`} style={{ color: 'var(--text)', textDecoration: 'none', fontSize: 11, fontWeight: 600 }}>{loanRef}</Link>,
      String(l.borrower_name),
      <Mono key="p">{formatCurrency(Number(l.principal_amount))}</Mono>,
      <Mono key="o">{formatCurrency(Number(l.outstanding_balance))}</Mono>,
      <Mono key="i">{formatCurrency(Number(l.instalment_amount))}</Mono>,
      Number(l.days_in_arrears) > 0
        ? <span style={{ color: 'var(--text)', fontSize: 11 }}>{String(l.days_in_arrears)}d</span>
        : <span style={{ color: 'var(--text3)', fontSize: 11 }}>Current</span>,
      l.debicheck_mandate
        ? <Badge variant="ok">TT1</Badge>
        : <Badge variant="warn">No Mandate</Badge>,
      <Badge key="s" variant={loanStatusBadge(loanStatus)}>{loanStatus}</Badge>,
      <span key="d" style={{ color: 'var(--text3)', fontSize: 11 }}>{formatDate(String(l.open_date))}</span>,
      <div key="act" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Link href={`/loans/${loanId}`}>
          <Btn size="sm" variant="secondary">Review</Btn>
        </Link>
        {loanStatus === 'PENDING' && (
          <Btn
            size="sm"
            variant="primary"
            disabled={approveMut.isPending}
            onClick={() => {
              if (window.confirm(`Approve loan ${loanRef} (${formatCurrency(Number(l.principal_amount))})?`)) {
                approveMut.mutate(loanId);
              }
            }}
          >
            <CheckCircle2 size={12} /> Approve
          </Btn>
        )}
        {['PENDING', 'APPROVED'].includes(loanStatus) && (
          <Btn
            size="sm"
            variant="secondary"
            disabled={rejectMut.isPending}
            onClick={() => {
              const reason = window.prompt(`Reason for rejecting/cancelling ${loanRef}:`, 'Duplicate / Declined application');
              if (reason !== null) rejectMut.mutate({ loanId, reason });
            }}
          >
            <XCircle size={12} /> Reject
          </Btn>
        )}
        {isSystemOwner && (
          <Btn
            size="sm"
            variant="danger"
            disabled={deleteMut.isPending}
            onClick={() => {
              const isActive = ['ACTIVE', 'DISBURSED'].includes(loanStatus);
              const msg = isActive
                ? `System Owner Override: ${loanRef} is ACTIVE. Permanently delete this loan record?`
                : `Permanently delete loan ${loanRef}? This cannot be undone.`;
              if (window.confirm(msg)) {
                deleteMut.mutate({ loanId, force: isActive });
              }
            }}
          >
            <Trash2 size={12} />
          </Btn>
        )}
      </div>,
    ];
  });

  return (
    <>
      <Alert variant="info">
        <span></span>
        <span>All loans governed by NCA 34 of 2005. Arrears trigger automatic SACRRA payment status update. DebiCheck TT1 mandates required before disbursement.</span>
      </Alert>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {statuses.map(s => (
            <button key={s || 'ALL'} onClick={() => { setStatus(s); setPage(1); }}
              style={{ padding: '4px 12px', borderRadius: 7, fontSize: 11, fontWeight: 500, cursor: 'pointer', transition: 'all .12s', background: status === s ? 'var(--border)' : 'transparent', border: status === s ? '1px solid var(--border)' : '1px solid rgba(255,255,255,.08)', color: status === s ? 'var(--text)' : 'var(--text2)' }}>
              {s || 'All'}
            </button>
          ))}
        </div>
        <Link href="/loans/new">
          <Btn variant="primary"><Plus size={13} style={{ marginRight: 4 }} />New Application</Btn>
        </Link>
      </div>

      <Card>
        {isLoading ? (
          <Table
            headers={['Ref', 'Borrower', 'Principal', 'Outstanding', 'Instalment', 'Arrears', 'Mandate', 'Status', 'Opened', 'Actions']}
            rows={[]}
            loading={true}
          />
        ) : !data?.loans || data.loans.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No Loan Applications"
            desc="You don't have any registered loan requests. Click below to manually configure an application."
            actionText="Create Loan Application"
            actionHref="/loans/new"
          />
        ) : (
          <>
            <Table
              headers={['Ref', 'Borrower', 'Principal', 'Outstanding', 'Instalment', 'Arrears', 'Mandate', 'Status', 'Opened', 'Actions']}
              rows={rows}
              emptyMsg="No loans found"
            />
            {data && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--border)', marginTop: 4 }}>
                <span style={{ fontSize: 11, color: 'var(--text3)' }}>{data.total} total records</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <Btn size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>← Prev</Btn>
                  <span style={{ fontSize: 11, color: 'var(--text2)', padding: '4px 8px' }}>Page {page}</span>
                  <Btn size="sm" onClick={() => setPage(p => p + 1)} disabled={data.loans?.length < 25}>Next →</Btn>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}

export default function LoansPage() {
  return (
    <AppShell title="Loan Portfolio">
      <Suspense fallback={<div style={{ padding: 40, textAlign: 'center', color: 'var(--text3)' }}>Loading loan portfolio…</div>}>
        <LoansContent />
      </Suspense>
    </AppShell>
  );
}
