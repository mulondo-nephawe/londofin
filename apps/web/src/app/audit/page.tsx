'use client';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Table, Mono, Alert, Btn } from '@/components/ui/StatCard';
import { auditApi, api } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export default function AuditLogPage() {
  const { data: logs, isLoading } = useQuery({
    queryKey: ['audit-logs-list'],
    queryFn: () => auditApi.list().then(r => r.data),
  });

  const handleExportCsv = async () => {
    try {
      const response = await api.get('/audit/export', { responseType: 'blob' });
      const blob = new Blob([response.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `audit-trail-${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success('Immutable audit trail CSV downloaded.');
    } catch (err) {
      console.error(err);
      toast.error('Failed to export audit CSV. Please try again.');
    }
  };

  const rows = (logs || []).map((l: any) => [
    <Mono key="c" color="var(--text2)">{formatDate(l.created_at)}</Mono>,
    l.actor_name || 'System Auto-Job',
    <Badge key="a" variant="purple">{l.action}</Badge>,
    <Mono key="et" color="var(--text)">{l.entity_type}</Mono>,
    l.entity_id ? <Mono key="ei" color="var(--text3)">{l.entity_id.substring(0, 18)}…</Mono> : '–',
    l.actor_ip || '–',
    <Mono key="h" color="var(--text3)">{l.hash ? `${l.hash.substring(0, 16)}…` : '–'}</Mono>
  ]);

  return (
    <AppShell title="Immutable Audit Trail (NCA Compliance)">
      <Alert variant="success">
        <span></span>
        <span>Every regulatory action, credit check, and disbursement is logged in a hash-chained ledger. Any modification of past records breaks the cryptographic chain, making the audit trail fully tamper-evident.</span>
      </Alert>

      <Card 
        title="Cryptographically Chained Audit Ledger"
        action={
          <Btn variant="secondary" size="sm" onClick={handleExportCsv}>
            Export CSV Ledger
          </Btn>
        }
      >
        <Table
          headers={['Timestamp (SAST)', 'Actor', 'Action Perform', 'Entity Type', 'Entity ID', 'IP Address', 'Chain Hash (SHA-256)']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No audit logs recorded yet."
        />
      </Card>
    </AppShell>
  );
}
