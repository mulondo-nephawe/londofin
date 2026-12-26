'use client';

import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, StatCard, Table, Mono, Badge, Btn } from '@/components/ui/StatCard';
import axios from 'axios';
import { RefreshCw } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function MasterAdminAuditHealthPage() {
  const getHeaders = () => ({
    Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('lm_token') : ''}`,
  });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['sa-health'],
    queryFn: () => axios.get(`${API_URL}/api/tenants/health`, { headers: getHeaders() }).then((r) => r.data),
  });

  const auditRows = (data?.recentAudit || []).map((log: any) => [
    <Mono key="ts">{log.created_at ? new Date(log.created_at).toLocaleString('en-ZA') : '—'}</Mono>,
    <span key="act" className="font-medium text-[var(--text)]">{log.action}</span>,
    <Mono key="ent">{log.entity_type || 'SYSTEM'}</Mono>,
    <span key="actor" className="text-xs text-[var(--text2)]">{log.actor_email || 'System'}</span>,
    <Mono key="ip">{log.ip_address || '—'}</Mono>,
  ]);

  return (
    <AppShell
      title="Audit & System Health"
      subtitle="Live infrastructure monitoring and immutable cross-tenant regulatory audit trail"
      actions={
        <Btn variant="secondary" onClick={() => refetch()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Telemetry
        </Btn>
      }
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <StatCard label="Overall Platform Status" value={data?.status || 'HEALTHY'} sub="Real-time core probe" loading={isLoading} />
        <StatCard
          label="API Process Uptime"
          value={data?.uptimeSeconds ? `${Math.floor(data.uptimeSeconds / 60)}m ${data.uptimeSeconds % 60}s` : '—'}
          sub="Continuous runtime"
          loading={isLoading}
        />
        <StatCard
          label="Resident Memory"
          value={data?.memoryMb ? `${data.memoryMb} MB` : '—'}
          sub="Core API process RSS"
          loading={isLoading}
        />
      </div>

      <Card title="Subsystem Health Matrix" subtitle="Database, object storage, compliance scheduler, and payment rails">
        <div className="divide-y divide-[var(--border-muted)]">
          {(data?.services || []).map((svc: any) => (
            <div key={svc.name} className="flex items-center justify-between py-3.5 first:pt-0 last:pb-0">
              <div>
                <div className="text-[13px] font-medium text-[var(--text)]">{svc.name}</div>
                <div className="text-xs text-[var(--text3)]">{svc.detail}</div>
              </div>
              <Badge variant={svc.status === 'OPERATIONAL' ? 'ok' : 'warn'}>{svc.status}</Badge>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Immutable Platform Audit Log" subtitle="Latest 50 statutory and administrative events across all tenants">
        <Table
          headers={['Timestamp', 'Action', 'Entity', 'Actor', 'IP Address']}
          rows={auditRows}
          loading={isLoading}
          emptyMsg="No audit events recorded yet."
        />
      </Card>
    </AppShell>
  );
}
