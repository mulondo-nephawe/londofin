'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, StatCard } from '@/components/ui/StatCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { borrowersApi } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Plus, Search, Users, ExternalLink } from 'lucide-react';

export default function BorrowersPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['borrowers', search, page],
    queryFn: () => borrowersApi.list({ search, page: String(page) }).then(r => r.data),
    placeholderData: prev => prev,
  });

  const borrowers: Record<string, any>[] = data?.borrowers || [];
  const verifiedCount = borrowers.filter(b => b.dha_verified === true || b.dha_verified === 'true').length;
  const pendingDocsCount = borrowers.filter(b => !(b.dha_verified === true || b.dha_verified === 'true')).length;
  const debtReviewCount = borrowers.filter(b => b.dc_status && b.dc_status !== 'NONE').length;

  const rows = borrowers.map((b) => [
    <Link key={String(b.id)} href={`/borrowers/${b.id}`} className="font-semibold text-[var(--text)] hover:underline text-xs">
      {String(b.first_names)} {String(b.surname)}
    </Link>,
    <Mono key="id" color="var(--text2)">{String(b.id_number)}</Mono>,
    String(b.mobile || '–'),
    b.dha_verified === true || b.dha_verified === 'true'
      ? <Badge key="dha" variant="ok">Verified</Badge>
      : <Badge key="dha" variant="warn">Pending KYC</Badge>,
    b.transunion_score
      ? <Mono key="sc">{String(b.transunion_score)}</Mono>
      : <span key="sc" className="text-[11px] text-[var(--text3)]">Not pulled</span>,
    b.dc_status && b.dc_status !== 'NONE'
      ? <Badge key="dc" variant="err">{String(b.dc_status)}</Badge>
      : <Badge key="dc" variant="ok">Clear</Badge>,
    String(b.loan_count || 0),
    b.total_outstanding ? <Mono key="o">{formatCurrency(Number(b.total_outstanding))}</Mono> : '–',
    <span key="d" className="text-[11px] text-[var(--text3)]">{formatDate(String(b.created_at))}</span>,
    <Link key="view" href={`/borrowers/${b.id}`}>
      <Btn size="sm" variant="secondary">
        <ExternalLink className="h-3 w-3" />
        View Profile
      </Btn>
    </Link>,
  ]);

  return (
    <AppShell
      title="Borrowers"
      subtitle="Client directory, FICA/DHA verification status, credit bureau checks, and 360° profile access"
      actions={
        <Link href="/borrowers/new">
          <Btn variant="primary" size="sm">
            <Plus className="h-3.5 w-3.5" />
            New Borrower
          </Btn>
        </Link>
      }
    >
      {/* Institutional KPI Summary */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Borrowers"
          value={data?.total ?? borrowers.length}
          sub="Registered under tenant"
          loading={isLoading}
        />
        <StatCard
          label="FICA / DHA Verified"
          value={verifiedCount}
          sub="Identity confirmed"
          loading={isLoading}
        />
        <StatCard
          label="Pending KYC / Docs"
          value={pendingDocsCount}
          sub="Awaiting verification review"
          loading={isLoading}
        />
        <StatCard
          label="Debt Review (NCA S80)"
          value={debtReviewCount}
          sub="Flagged under debt counselling"
          loading={isLoading}
        />
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text3)]" />
          <input
            className="w-72 rounded-lg border border-[var(--border)] bg-[var(--bg2)] py-2 pl-8 pr-3 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
            placeholder="Search name, ID number, mobile…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
      </div>

      <Card>
        {isLoading ? (
          <Table
            headers={['Name', 'ID Number', 'Mobile', 'FICA / DHA', 'Credit Score', 'DC Status', 'Loans', 'Outstanding', 'Created', 'Action']}
            rows={[]}
            loading={true}
          />
        ) : borrowers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No Borrowers Registered"
            desc="Start building your client base by registering your first South African borrower profile."
            actionText="Register First Borrower"
            actionHref="/borrowers/new"
          />
        ) : (
          <>
            <Table
              headers={['Name', 'ID Number', 'Mobile', 'FICA / DHA', 'Credit Score', 'DC Status', 'Loans', 'Outstanding', 'Created', 'Action']}
              rows={rows}
              emptyMsg="No borrowers found"
            />
            <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-3">
              <span className="text-[11px] text-[var(--text3)]">{borrowers.length} records shown</span>
              <div className="flex gap-1.5">
                <Btn size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>← Prev</Btn>
                <span className="px-2 py-1 text-[11px] text-[var(--text2)]">Page {page}</span>
                <Btn size="sm" onClick={() => setPage(p => p + 1)} disabled={borrowers.length < 25}>Next →</Btn>
              </div>
            </div>
          </>
        )}
      </Card>
    </AppShell>
  );
}
