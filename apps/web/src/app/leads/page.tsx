'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Badge, Mono, Btn } from '@/components/ui/StatCard';
import { borrowersApi } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import Link from 'next/link';
import { UserPlus, Globe, Smartphone, Mail } from 'lucide-react';

export default function LeadsPipelinePage() {
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'WEBSITE' | 'FIELD_AGENT' | 'CAMPAIGN'>('ALL');

  const { data: borrowers, isLoading } = useQuery({
    queryKey: ['leads-borrowers'],
    queryFn: () => borrowersApi.list().then((r) => r.data),
  });

  const list: any[] = Array.isArray(borrowers)
    ? borrowers
    : borrowers?.borrowers || borrowers?.data || [];

  const enriched = list.map((b: any) => {
    const source = b.lead_source || (b.email ? 'WEBSITE' : 'FIELD_AGENT');
    return { ...b, leadSource: source };
  });

  const filtered = enriched.filter((b) => sourceFilter === 'ALL' || b.leadSource === sourceFilter);

  const rows = filtered.map((b: any) => [
    <Link key={b.id} href={`/borrowers/${b.id}`} className="font-medium text-[var(--text)] hover:underline">
      {b.first_names} {b.surname}
    </Link>,
    <Mono key="id">{b.id_number}</Mono>,
    <span key="c" className="text-xs text-[var(--text2)]">{b.mobile || b.email || '—'}</span>,
    <Badge key="src" variant="info">{b.leadSource}</Badge>,
    <Badge key="dha" variant={b.dha_verified ? 'ok' : 'warn'}>{b.dha_verified ? 'FICA Verified' : 'Pending KYC'}</Badge>,
    <span key="dt" className="text-xs text-[var(--text3)]">{b.created_at ? formatDate(b.created_at) : '—'}</span>,
    <Link key="act" href={`/borrowers/${b.id}`}>
      <Btn size="sm" variant="secondary">View Profile</Btn>
    </Link>,
  ]);

  return (
    <AppShell
      title="Leads & Intake Pipeline"
      subtitle="Unified borrower acquisition across your public website, Field Agent app, and digital campaigns"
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
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <StatCard
          label="Total Acquired Leads"
          value={enriched.length}
          sub="All channels combined"
          loading={isLoading}
        />
        <StatCard
          label="Website Applications"
          value={enriched.filter((b) => b.leadSource === 'WEBSITE').length}
          sub="Direct from tenant client portal"
          loading={isLoading}
        />
        <StatCard
          label="Field Agent & Campaigns"
          value={enriched.filter((b) => b.leadSource !== 'WEBSITE').length}
          sub="Street onboarding, social & email"
          loading={isLoading}
        />
      </div>

      <Card
        title="Incoming Client Leads"
        subtitle="Select View Profile on any lead to inspect their credit risk grade, affordability, and FICA documents"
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
          headers={['Applicant', 'SA ID', 'Contact', 'Channel', 'FICA / KYC', 'Captured', 'Action']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No incoming leads recorded yet."
        />
      </Card>
    </AppShell>
  );
}
