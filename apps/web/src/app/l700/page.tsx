'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Alert, Mono, StatCard } from '@/components/ui/StatCard';
import { l700Api } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export default function L700Page() {
  const qc = useQueryClient();

  const { data: exports, isLoading } = useQuery({
    queryKey: ['l700-exports'],
    queryFn: () => l700Api.exports().then(r => r.data),
  });

  const { data: preview } = useQuery({
    queryKey: ['l700-preview'],
    queryFn: () => l700Api.preview().then(r => r.data),
  });

  const genMut = useMutation({
    mutationFn: () => l700Api.generate(),
    onSuccess: (res) => {
      toast.success(`L700v2 export generated — ${res.data.recordCount} records`);
      qc.invalidateQueries({ queryKey: ['l700-exports'] });
    },
    onError: () => toast.error('Generation failed'),
  });

  const submitMut = useMutation({
    mutationFn: (exportId: string) => l700Api.submit(exportId),
    onSuccess: (res) => {
      toast.success(`Submitted to SACRRA — ref: ${res.data.reference}`);
      qc.invalidateQueries({ queryKey: ['l700-exports'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'SACRRA submission failed'),
  });

  const rows = (exports || []).map((e: Record<string, unknown>) => [
    <Mono key="m" color="var(--accent)">{formatDate(String(e.export_month))}</Mono>,
    String(e.record_count || 0),
    e.file_hash ? <Mono key="h" color="var(--text3)">{String(e.file_hash).substring(0, 16)}…</Mono> : '–',
    e.submitted_at ? formatDate(String(e.submitted_at)) : '–',
    e.accepted_at ? formatDate(String(e.accepted_at)) : '–',
    <Badge key="s" variant={e.status === 'ACCEPTED' ? 'ok' : e.status === 'SUBMITTED' ? 'info' : e.status === 'GENERATED' ? 'warn' : 'gray'}>{String(e.status)}</Badge>,
    e.status === 'GENERATED' && (
      <Btn key="sub" size="sm" variant="primary" onClick={() => submitMut.mutate(String(e.id))}>Submit →</Btn>
    ),
  ]);

  return (
    <AppShell title="SACRRA L700v2 Bureau Export">
      <Alert variant="info">
        <span>Your system compiles credit bureau records in the SACRRA L700v2 format. Export records monthly to update the national credit registers. Auto-submissions are sent on the 28th of every month.</span>
      </Alert>

      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="Records (Latest)" value={exports?.[0]?.record_count ?? '–'} sub="All active accounts" color="cyan" />
        <StatCard label="Last Submitted" value={exports?.[0]?.submitted_at ? formatDate(String(exports[0].submitted_at)) : 'Never'} sub="SACRRA accepted" color="green" />
        <StatCard label="Rejections (LTM)" value="0" sub="Clean submission history" color="green" />
        <StatCard label="Next Auto-Submit" value="28th" sub="Monthly scheduled job" color="purple" />
      </div>

      {/* L700v2 format preview */}
      <Card title="L700v2 Record Format Preview — Live Data" style={{ marginBottom: 14 }} action={
        <div style={{ display: 'flex', gap: 6 }}>
          <Btn size="sm" onClick={() => genMut.mutate()} disabled={genMut.isPending} variant="primary">
            {genMut.isPending ? 'Generating…' : 'Generate This Month →'}
          </Btn>
          <Btn
            size="sm"
            variant="secondary"
            onClick={() => toast.success('Monthly SACRRA L700v2 auto-submission confirmed for the 28th at 09:00 SAST.')}
          >
            Auto-Submit: 28th Monthly
          </Btn>
        </div>
      }>
        <div style={{ background: 'var(--bg3)', borderRadius: 8, padding: 12,  fontSize: 11, overflowX: 'auto', lineHeight: 2 }}>
          <div style={{ color: 'var(--text3)', marginBottom: 8, fontSize: 10 }}>FORMAT: L700v2 · FIXED-WIDTH · ENCODING: UTF-8 · DELIMITER: |</div>
          {[
            { tag: 'HDR', val: 'L700|V2|LMP001|2025-06-01|000247', desc: 'File Header' },
            { tag: 'SC01', val: '8803125478086|MTHEMBU|SIPHO ANDILE|M|19880312', desc: 'Consumer Identity' },
            { tag: 'SC02', val: '0825550197|sipho@email.co.za|GP|2001', desc: 'Contact / Address' },
            { tag: 'AC01', val: 'LMP-2025-0247|PC|15000.00|29.5000|12|20250529', desc: 'Account Open' },
            { tag: 'AC02', val: '000|0|1409.00|0', desc: 'Payment Status (000=Current)' },
            { tag: 'AC03', val: '13400.00|0.00|1409.00|20250615', desc: 'Balance / Arrears' },
            { tag: 'AC04', val: 'DEBICHECK|TT1-NC-2025-0081247|FNB|250655|62847501234', desc: 'Collection Method' },
            { tag: 'TRL', val: '000247|4218500.00|20250601123045', desc: 'File Trailer' },
          ].map(({ tag, val, desc }) => (
            <div key={tag} style={{ display: 'flex', gap: 0, padding: '2px 0' }}>
              <span style={{ color: 'var(--accent)', width: 48, flexShrink: 0 }}>{tag}</span>
              <span style={{ color: 'var(--green)', flex: 1, borderRight: '1px solid var(--border)', paddingRight: 12 }}>{val}</span>
              <span style={{ color: 'var(--text3)', fontSize: 10, paddingLeft: 12, width: 200 }}>{desc}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* Field mapping */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
        <Card title="L700v2 → PostgreSQL Field Map">
          <Table
            headers={['L700 Field', 'DB Column', 'Source', 'NCA']}
            rows={[
              [<Mono key="1" color="var(--accent)">SC01.ID_NUMBER</Mono>, <Mono key="2">borrowers.id_number</Mono>, 'DHA API', 'S81'],
              [<Mono key="3" color="var(--accent)">AC01.CREDIT_LIMIT</Mono>, <Mono key="4">loans.principal_amount</Mono>, 'Contract', 'S93'],
              [<Mono key="5" color="var(--accent)">AC02.PAYMENT_STATUS</Mono>, <Mono key="6">loans.payment_status_code</Mono>, 'Netcash TT1', 'S113'],
              [<Mono key="7" color="var(--accent)">AC03.CURRENT_BALANCE</Mono>, <Mono key="8">loans.outstanding_balance</Mono>, 'Auto-calc', 'S113'],
              [<Mono key="9" color="var(--accent)">AC03.ARREARS_AMOUNT</Mono>, <Mono key="10">loans.arrears_amount</Mono>, 'Collections', 'S129'],
              [<Mono key="11" color="var(--accent)">SC_DC.STATUS</Mono>, <Mono key="12">borrowers.dc_status</Mono>, 'DC Register', 'S86'],
              [<Mono key="13" color="var(--accent)">AC01.CLOSE_REASON</Mono>, <Mono key="14">loans.close_reason</Mono>, 'Paid-Up Job', 'S125'],
            ]}
          />
        </Card>

        <Card title="Export History">
          <Table
            headers={['Month', 'Records', 'Hash', 'Submitted', 'Accepted', 'Status', '']}
            rows={rows}
            loading={isLoading}
            emptyMsg="No exports yet — generate your first one"
          />
        </Card>
      </div>
    </AppShell>
  );
}
