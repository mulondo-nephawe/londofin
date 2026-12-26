'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Field, inputStyle, Btn, Alert, Mono } from '@/components/ui/StatCard';
import { borrowersApi, loansApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';

function calcInstalment(principal: number, ratePa: number, months: number, serviceFee: number) {
  const r = ratePa / 100 / 12;
  const f = Math.pow(1 + r, months);
  return Math.round(((principal * r * f) / (f - 1) + serviceFee) * 100) / 100;
}
function calcInitFee(principal: number) {
  return Math.min(100 + Math.max(principal - 1000, 0) * 0.06, 1207.50);
}

export default function NewLoanPage() {
  const router = useRouter();
  const [borrowerSearch, setBorrowerSearch] = useState('');
  const [selectedBorrower, setSelectedBorrower] = useState<Record<string, string> | null>(null);
  const [form, setForm] = useState({ principal: '15000', termMonths: '12', loanPurpose: 'Personal / Household Use', debitDay: '25', creditorId: '' });

  const ratePA = 29.5;
  const serviceFee = 69;
  const principal = Number(form.principal) || 0;
  const term = Number(form.termMonths) || 12;
  const initFee = calcInitFee(principal);
  const instalment = calcInstalment(principal, ratePA, term, serviceFee);
  const totalCost = instalment * term;
  const apr = (((totalCost - principal) / principal) / (term / 12) * 100).toFixed(1);

  const { data: borrowers } = useQuery({
    queryKey: ['borrowers-search', borrowerSearch],
    queryFn: () => borrowersApi.list({ search: borrowerSearch, limit: '8' }).then(r => r.data.borrowers),
    enabled: borrowerSearch.length >= 1,
  });

  const createMutation = useMutation({
    mutationFn: () => loansApi.create({
      borrowerId: selectedBorrower?.id,
      principal: Number(form.principal),
      termMonths: Number(form.termMonths),
      loanPurpose: form.loanPurpose,
      debitDay: Number(form.debitDay),
      ...(form.creditorId && { creditorId: form.creditorId }),
    }),
    onSuccess: (res) => {
      toast.success(`Loan ${res.data.loanRef} created — affordability passed ✓`);
      router.push(`/loans/${res.data.loanId}`);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to create loan';
      toast.error(msg);
    },
  });

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  return (
    <AppShell title="New Loan Application">
      <Alert variant="info">
        <span>NCA S81 affordability check runs automatically. NCA S80 reckless lending check applied. Max rate: Repo + 21% = 29.5% p.a. Initiation fee capped at R1,207.50 (NCA S101).</span>
      </Alert>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* Left: Form */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Borrower search */}
          <Card title="1. Select Borrower">
            {!selectedBorrower && (
              <Field label="Search by name, ID, or mobile">
                <input
                  style={inputStyle}
                  placeholder="Sipho Mthembu / 880312... / 082..."
                  value={borrowerSearch}
                  onChange={e => setBorrowerSearch(e.target.value)}
                />
              </Field>
            )}
            {borrowers && borrowers.length > 0 && !selectedBorrower && (
              <div style={{ marginTop: 8, background: 'var(--bg3)', borderRadius: 8, overflow: 'hidden', border: '1px solid rgba(0,212,255,.15)' }}>
                {borrowers.map((b: Record<string, string>) => (
                  <button key={b.id} onClick={() => { setSelectedBorrower(b); setBorrowerSearch(''); }}
                    style={{ width: '100%', padding: '9px 12px', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', borderBottom: '1px solid rgba(0,212,255,.08)', color: 'var(--text)', fontSize: 12 }}>
                    <strong>{b.first_names} {b.surname}</strong>
                    <span style={{ color: 'var(--text2)', marginLeft: 8,  fontSize: 11 }}>{b.id_number}</span>
                    {b.dha_verified === 'true' && <span style={{ color: '#00E676', marginLeft: 8, fontSize: 10 }}>DHA ✓</span>}
                  </button>
                ))}
              </div>
            )}
            {borrowers && borrowers.length === 0 && borrowerSearch.length >= 1 && !selectedBorrower && (
              <div style={{ marginTop: 8, background: 'var(--bg3)', borderRadius: 8, padding: '10px 12px', border: '1px solid rgba(255,68,68,.15)', color: '#FF4444', fontSize: 12 }}>
                No registered consumers found matching "{borrowerSearch}"
              </div>
            )}
            {selectedBorrower && (
              <div style={{ marginTop: 8, background: 'rgba(0,212,255,.06)', border: '1px solid rgba(0,212,255,.2)', borderRadius: 8, padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{selectedBorrower.first_names} {selectedBorrower.surname}</div>
                  <div style={{  fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>ID: {selectedBorrower.id_number}</div>
                  {selectedBorrower.transunion_score && <div style={{ fontSize: 11, color: '#00E676', marginTop: 2 }}>Score: {selectedBorrower.transunion_score}</div>}
                </div>
                <button onClick={() => setSelectedBorrower(null)} style={{ background: 'none', border: 'none', color: 'var(--text3)', cursor: 'pointer', fontSize: 16 }}>✕</button>
              </div>
            )}
            {!selectedBorrower && (
              <div style={{ marginTop: 10 }}>
                <Btn variant="ghost" size="sm" onClick={() => router.push('/borrowers/new')} style={{ color: '#00D4FF', fontSize: 11 }}>+ Create new borrower first →</Btn>
              </div>
            )}
          </Card>

          {/* Loan terms */}
          <Card title="2. Loan Terms (NCA S93)">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Principal Amount (R)">
                <input style={inputStyle} type="number" min="500" max="300000" value={form.principal} onChange={e => set('principal', e.target.value)} />
              </Field>
              <Field label="Term (Months)">
                <input style={inputStyle} type="number" min="1" max="72" value={form.termMonths} onChange={e => set('termMonths', e.target.value)} />
              </Field>
              <Field label="Debit Day (1–28)">
                <input style={inputStyle} type="number" min="1" max="28" value={form.debitDay} onChange={e => set('debitDay', e.target.value)} />
              </Field>
              <Field label="Loan Purpose">
                <select style={inputStyle} value={form.loanPurpose} onChange={e => set('loanPurpose', e.target.value)}>
                  {['Personal / Household Use', 'Education', 'Medical Emergency', 'Home Improvement', 'Business (Sole Proprietor)', 'Funeral Cover', 'Other'].map(p => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </Field>
            </div>
          </Card>
        </div>

        {/* Right: Cost summary + submit */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Card title="NCA Cost Disclosure (S93)">
            {[
              { label: 'Principal Amount', value: formatCurrency(principal), highlight: false },
              { label: `Interest Rate (NCA S100)`, value: `${ratePA}% p.a. (RR + 21%)`, highlight: false },
              { label: 'Initiation Fee (NCA S101)', value: formatCurrency(initFee), highlight: false },
              { label: 'Monthly Service Fee (NCA S102)', value: formatCurrency(serviceFee), highlight: false },
              { label: 'Monthly Instalment', value: formatCurrency(instalment), highlight: true },
              { label: `Total Cost of Credit (${term} months)`, value: formatCurrency(totalCost), highlight: false },
              { label: 'Annual Percentage Rate (APR)', value: `${apr}%`, highlight: false },
            ].map(({ label, value, highlight }) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid rgba(0,212,255,.06)' }}>
                <span style={{ fontSize: 12, color: 'var(--text2)' }}>{label}</span>
                <Mono color={highlight ? '#FFB300' : '#E2EAF4'}>{value}</Mono>
              </div>
            ))}
          </Card>

          <Card title="4. Collection Method">
            <Alert variant="success">
              <span>DebiCheck TT1 mandate will be created after loan approval. Borrower authenticates via their bank. Mandate stored at SARB — tamper-proof.</span>
            </Alert>
          </Card>

          <Btn
            variant="primary"
            onClick={() => createMutation.mutate()}
            disabled={!selectedBorrower || !principal || createMutation.isPending}
            style={{ width: '100%', padding: '12px', fontSize: 14 }}
          >
            {createMutation.isPending ? 'Creating Application…' : 'Create Loan Application →'}
          </Btn>

          <div style={{ fontSize: 10.5, color: 'var(--text3)', lineHeight: 1.7, textAlign: 'center' }}>
            NCA S81 affordability check · NCA S80 reckless lending check · DHA identity required · NCR {process.env.NEXT_PUBLIC_NCR_REG}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
