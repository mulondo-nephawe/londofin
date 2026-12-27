'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono } from '@/components/ui/StatCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { borrowersApi } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Plus, Search, Users } from 'lucide-react';

export default function BorrowersPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['borrowers', search, page],
    queryFn: () => borrowersApi.list({ search, page: String(page) }).then(r => r.data),
    placeholderData: prev => prev,
  });

  const rows = (data?.borrowers || []).map((b: Record<string, unknown>) => [
    <Link key={String(b.id)} href={`/borrowers/${b.id}`} style={{ color: 'var(--text)', textDecoration: 'none', fontSize: 12, fontWeight: 500 }}>
      {String(b.first_names)} {String(b.surname)}
    </Link>,
    <Mono key="id" color="var(--text2)">{String(b.id_number)}</Mono>,
    String(b.mobile || '–'),
    b.dha_verified === true || b.dha_verified === 'true'
      ? <Badge variant="ok">DHA ✓</Badge>
      : <Badge variant="warn">Pending</Badge>,
    b.transunion_score
      ? <Mono key="sc" color={Number(b.transunion_score) >= 650 ? 'var(--text)' : Number(b.transunion_score) >= 580 ? 'var(--text)' : 'var(--text)'}>{String(b.transunion_score)}</Mono>
      : <span style={{ color: 'var(--text3)', fontSize: 11 }}>Not pulled</span>,
    b.dc_status !== 'NONE' ? <Badge variant="err">{String(b.dc_status)}</Badge> : <span style={{ color: 'var(--text3)', fontSize: 11 }}>—</span>,
    String(b.loan_count || 0),
    b.total_outstanding ? <Mono key="o">{formatCurrency(Number(b.total_outstanding))}</Mono> : '–',
    <span key="d" style={{ color: 'var(--text3)', fontSize: 11 }}>{formatDate(String(b.created_at))}</span>,
  ]);

  return (
    <AppShell title="Borrowers">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ position: 'relative' }}>
          <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)' }} />
          <input
            style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 12px 7px 30px', color: 'var(--text)', fontSize: 12.5, outline: 'none', width: 280 }}
            placeholder="Search name, ID number, mobile…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
        <Link href="/borrowers/new">
          <Btn variant="primary"><Plus size={13} style={{ marginRight: 4 }} />New Borrower</Btn>
        </Link>
      </div>

      <Card>
        {isLoading ? (
          <Table
            headers={['Name', 'ID Number', 'Mobile', 'DHA', 'Credit Score', 'DC Status', 'Loans', 'Outstanding', 'Created']}
            rows={[]}
            loading={true}
          />
        ) : !data?.borrowers || data.borrowers.length === 0 ? (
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
              headers={['Name', 'ID Number', 'Mobile', 'DHA', 'Credit Score', 'DC Status', 'Loans', 'Outstanding', 'Created']}
              rows={rows}
              emptyMsg="No borrowers found"
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--border)', marginTop: 4 }}>
              <span style={{ fontSize: 11, color: 'var(--text3)' }}>{data.borrowers?.length} records shown</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <Btn size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>← Prev</Btn>
                <span style={{ fontSize: 11, color: 'var(--text2)', padding: '4px 8px' }}>Page {page}</span>
                <Btn size="sm" onClick={() => setPage(p => p + 1)} disabled={(data.borrowers?.length ?? 0) < 25}>Next →</Btn>
              </div>
            </div>
          </>
        )}
      </Card>
    </AppShell>
  );
}
