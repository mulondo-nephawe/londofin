'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Badge, Mono } from '@/components/ui/StatCard';
import { borrowersApi, loansApi } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import Link from 'next/link';
import { Search } from 'lucide-react';

export default function DocumentVaultPage() {
  const [search, setSearch] = useState('');

  const { data: borrowersData, isLoading: bLoad } = useQuery({
    queryKey: ['vault-borrowers'],
    queryFn: () => borrowersApi.list().then((r) => r.data),
  });
  const { data: loansData, isLoading: lLoad } = useQuery({
    queryKey: ['vault-loans'],
    queryFn: () => loansApi.list().then((r) => r.data),
  });

  const borrowers: any[] = Array.isArray(borrowersData)
    ? borrowersData
    : borrowersData?.borrowers || borrowersData?.data || [];
  const loans: any[] = Array.isArray(loansData)
    ? loansData
    : loansData?.loans || loansData?.data || [];

  const filtered = borrowers.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${b.first_names} ${b.surname} ${b.id_number}`.toLowerCase().includes(q);
  });

  const rows = filtered.map((b) => {
    const clientLoans = loans.filter((l) => l.borrower_id === b.id);
    const loanCount = Math.max(Number(b.loan_count || 0), clientLoans.length);
    const hasContract = clientLoans.some((l) => Boolean(l.contract_s3 || l.contract_hash));
    const hasId = Boolean(b.dha_verified || b.id_doc_s3 || b.loan_has_id || clientLoans.some((l) => Boolean(l.id_document_s3)));
    const hasBank = Boolean(b.bank_stmt_doc_s3 || b.loan_has_bank_stmt || clientLoans.some((l) => Boolean(l.bank_statement_s3)));
    return [
      <Link key={b.id} href={`/borrowers/${b.id}`} className="font-medium text-[var(--text)] hover:underline">
        {b.first_names} {b.surname}
      </Link>,
      <Mono key="id">{b.id_number}</Mono>,
      <Badge key="fica" variant={hasId ? 'ok' : 'err'}>{hasId ? 'ID Ready' : 'Missing ID'}</Badge>,
      <Badge key="bank" variant={hasBank ? 'ok' : 'warn'}>{hasBank ? 'Statements' : 'Pending'}</Badge>,
      <Badge key="ct" variant={hasContract ? 'ok' : 'gray'}>{hasContract ? 'ECTA Signed' : `${loanCount} Loan(s)`}</Badge>,
      <span key="dt" className="text-xs text-[var(--text3)]">{b.created_at ? formatDate(b.created_at) : '—'}</span>,
    ];
  });

  return (
    <AppShell
      title="Electronic Document Vault"
      subtitle="Centralized FICA, KYC, ECTA credit agreements, and NCR/FIC inspection archive"
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <StatCard label="Client Files Indexed" value={borrowers.length} sub="FICA & KYC consumer dossiers" loading={bLoad} />
        <StatCard label="Archived Agreements" value={loans.length} sub="NCA S93 credit contracts" loading={lLoad} />
        <StatCard
          label="DHA Verified Profiles"
          value={borrowers.filter((b) => b.dha_verified).length}
          sub="Audit-ready identity records"
          loading={bLoad}
        />
      </div>

      <Card
        title="Central FICA & Contract Repository"
        subtitle="Click any client to inspect their complete FICA document vault and signed agreements"
        action={
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text3)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client or SA ID..."
              className="w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg)] pl-9 pr-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--text)]"
            />
          </div>
        }
      >
        <Table
          headers={['Client', 'SA ID Number', 'FICA Identity', 'Bank Statements', 'Credit Agreements', 'Indexed']}
          rows={rows}
          loading={bLoad || lLoad}
          emptyMsg="No client dossiers archived yet."
        />
      </Card>
    </AppShell>
  );
}
