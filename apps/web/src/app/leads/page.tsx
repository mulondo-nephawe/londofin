'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Badge, Mono, Btn } from '@/components/ui/StatCard';
import { borrowersApi, api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { UserPlus, Globe, Smartphone, Mail, CheckCircle2 } from 'lucide-react';

export default function LeadsPipelinePage() {
  const qc = useQueryClient();
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'WEBSITE' | 'FIELD_AGENT' | 'CAMPAIGN'>('ALL');

  const { data: borrowers, isLoading } = useQuery({
    queryKey: ['leads-borrowers'],
    queryFn: () => borrowersApi.list().then((r) => r.data),
  });

  const verifyDocsMut = useMutation({
    mutationFn: (borrowerId: string) => api.post(`/borrowers/${borrowerId}/verify-docs`),
    onSuccess: () => {
      toast.success('Client FICA & documents verified');
      qc.invalidateQueries({ queryKey: ['leads-borrowers'] });
    },
    onError: () => toast.error('Could not verify documents'),
  });

  const list: any[] = Array.isArray(borrowers)
    ? borrowers
    : borrowers?.borrowers || borrowers?.data || [];

  const enriched = list.map((b: any) => {
    const source = b.lead_source || (b.email ? 'WEBSITE' : 'FIELD_AGENT');
    const hasId = Boolean(b.id_doc_s3 || b.loan_has_id);
    const hasPor = Boolean(b.proof_of_residence_s3);
    const hasPayslip = Boolean(b.payslip_doc_s3 || b.loan_has_payslip);
    const hasBank = Boolean(b.bank_stmt_doc_s3 || b.loan_has_bank_stmt);
    const docsCount = [hasId, hasPor, hasPayslip, hasBank].filter(Boolean).length;
    const stmt = b.bank_stmt_raw && typeof b.bank_stmt_raw === 'object' ? b.bank_stmt_raw : null;
    return { ...b, leadSource: source, hasId, hasPor, hasPayslip, hasBank, docsCount, stmt };
  });

  const filtered = enriched.filter((b) => sourceFilter === 'ALL' || b.leadSource === sourceFilter);

  const rows = filtered.map((b: any) => [
    <Link key={b.id} href={`/borrowers/${b.id}`} className="font-medium text-[var(--text)] hover:underline">
      {b.first_names} {b.surname}
    </Link>,
    <Mono key="id">{b.id_number}</Mono>,
    <span key="c" className="text-xs text-[var(--text2)]">{b.mobile || b.email || '—'}</span>,
    <Badge key="src" variant="info">{b.leadSource}</Badge>,
    <div key="docs" className="space-y-1">
      <Badge variant={b.docsCount >= 3 ? 'ok' : b.docsCount > 0 ? 'warn' : 'err'}>
        {b.docsCount}/4 Docs Uploaded
      </Badge>
      <div className="text-[10px] text-[var(--text3)] font-mono">
        {b.hasId ? 'ID✓' : 'ID·'} {b.hasPor ? 'PoR✓' : 'PoR·'} {b.hasPayslip ? 'Pay✓' : 'Pay·'} {b.hasBank ? 'Bank✓' : 'Bank·'}
      </div>
    </div>,
    b.stmt?.meritScore !== undefined ? (
      <Badge key="merit" variant={b.stmt.meritScore >= 70 ? 'ok' : b.stmt.meritScore >= 45 ? 'warn' : 'err'}>
        Grade {b.stmt.meritGrade} · {b.stmt.meritScore}/100
      </Badge>
    ) : (
      <Badge key="dha" variant={b.dha_verified ? 'ok' : 'warn'}>
        {b.dha_verified ? 'Verified' : 'Pending Review'}
      </Badge>
    ),
    <span key="dt" className="text-xs text-[var(--text3)]">{b.created_at ? formatDate(b.created_at) : '—'}</span>,
    <div key="act" className="flex items-center gap-1.5">
      {!b.dha_verified && (
        <Btn
          size="sm"
          variant="primary"
          disabled={verifyDocsMut.isPending}
          onClick={() => verifyDocsMut.mutate(b.id)}
        >
          <CheckCircle2 className="h-3 w-3" />
          Verify
        </Btn>
      )}
      <Link href={`/borrowers/${b.id}`}>
        <Btn size="sm" variant="secondary">View Profile</Btn>
      </Link>
    </div>,
  ]);

  return (
    <AppShell
      title="Leads & Intake Pipeline"
      subtitle="Live client intake, uploaded FICA & income documents, statement merit scoring, and one-click verification"
      actions={
        <div className="flex items-center gap-2">
          <Link href="/agent">
            <Btn variant="secondary" size="sm">
              <Smartphone className="h-3.5 w-3.5" />
              Field Agent Intake
            </Btn>
          </Link>
          <Link href="/borrowers/new">
            <Btn variant="primary" size="sm">
              <UserPlus className="h-3.5 w-3.5" />
              Add Lead
            </Btn>
          </Link>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-4">
        <StatCard
          label="Total Acquired Leads"
          value={enriched.length}
          sub="All channels combined"
          loading={isLoading}
        />
        <StatCard
          label="Website Applications"
          value={enriched.filter((b) => b.leadSource === 'WEBSITE').length}
          sub="Direct from client portal"
          loading={isLoading}
        />
        <StatCard
          label="Docs Ready for Review"
          value={enriched.filter((b) => b.docsCount > 0 && !b.dha_verified).length}
          sub="Uploaded & awaiting check"
          loading={isLoading}
        />
        <StatCard
          label="FICA Verified"
          value={enriched.filter((b) => b.dha_verified).length}
          sub="Cleared for credit decision"
          loading={isLoading}
        />
      </div>

      <Card
        title="Incoming Client Leads"
        subtitle="Verify uploaded ID, Proof of Residence, Payslip, and 3-Month Bank Statements or select View Profile"
        action={
          <div className="flex items-center gap-1.5">
            {([
              { id: 'ALL', label: 'All Sources', icon: null },
              { id: 'WEBSITE', label: 'Website', icon: Globe },
              { id: 'FIELD_AGENT', label: 'Field Agent', icon: Smartphone },
              { id: 'CAMPAIGN', label: 'Social / Email', icon: Mail },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceFilter(tab.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  sourceFilter === tab.id
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text2)] hover:text-[var(--text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      >
        <Table
          headers={['Applicant', 'SA ID', 'Contact', 'Channel', 'Uploaded Docs', 'Verification / Merit', 'Captured', 'Action']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No incoming leads recorded yet."
        />
      </Card>
    </AppShell>
  );
}
