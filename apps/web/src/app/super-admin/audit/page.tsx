'use client';

import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Table, Mono, Alert } from '@/components/ui/StatCard';
import axios from 'axios';
import { formatDate } from '@/lib/utils';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function SuperAdminAuditPage() {
  const getHeaders = () => {
    const token = localStorage.getItem('lm_token');
    return { Authorization: `Bearer ${token}` };
  };

  const { data: logs, isLoading } = useQuery({
    queryKey: ['sa-audit-logs'],
    queryFn: () => axios.get(`${API_URL}/api/audit`, { headers: getHeaders() }).then(r => r.data),
  });

  const rows = (logs || []).map((l: any) => [
    <Mono key="c" color="var(--text2)">{formatDate(l.created_at)}</Mono>,
    <strong key="t" style={{ color: '#A78BFA' }}>{l.tenant_name || 'System Operator'}</strong>,
    l.actor_name || 'System Auto-Job',
    <Badge key="a" variant="purple">{l.action}</Badge>,
    <Mono key="et" color="#00D4FF">{l.entity_type}</Mono>,
    l.entity_id ? <Mono key="ei" color="var(--text3)">{l.entity_id.substring(0, 18)}…</Mono> : '–',
    l.actor_ip || '–',
    <Mono key="h" color="var(--text3)">{l.hash ? `${l.hash.substring(0, 16)}…` : '–'}</Mono>
  ]);

  return (
    <AppShell title="Immutable Master Audit Trail (SaaS Control)">
      <Alert variant="success">
        <span>🔐 Platform Master Audit Logs: Displays regulatory activities across all active white-labeled client brands.</span>
      </Alert>

      <Card title="Central Platform Audit Ledger">
        <Table
          headers={['Timestamp (SAST)', 'Tenant Brand', 'Actor', 'Action', 'Entity Type', 'Entity ID', 'IP Address', 'Chain Hash (SHA-256)']}
          rows={rows}
          loading={isLoading}
          emptyMsg="No global audit logs recorded yet."
        />
      </Card>
    </AppShell>
  );
}
