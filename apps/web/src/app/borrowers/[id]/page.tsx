'use client';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Badge, Btn, Table, Mono, Alert, StatCard } from '@/components/ui/StatCard';
import { borrowersApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { User, Shield, Briefcase, FileText, ChevronLeft } from 'lucide-react';

export default function BorrowerDetailPage() {
  const params = useParams();
  const id = String(params.id);

  const { data: borrower, isLoading, error } = useQuery({
    queryKey: ['borrower-detail', id],
    queryFn: () => borrowersApi.get(id).then(r => r.data),
  });

  if (isLoading) {
    return (
      <AppShell title="Borrower Profile">
        <Card title="Loading Profile...">
          <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text3)' }}>
            Retrieving Consumer Data from Ledger...
          </div>
        </Card>
      </AppShell>
    );
  }

  if (error || !borrower) {
    return (
      <AppShell title="Borrower Profile">
        <Alert variant="danger">
          <span>Borrower not found or failed to load. Please verify the ID.</span>
        </Alert>
        <Link href="/borrowers">
          <Btn variant="secondary"><ChevronLeft size={14} /> Back to Borrowers</Btn>
        </Link>
      </AppShell>
    );
  }

  const loanRows = (borrower.loans || []).map((l: any) => [
    <Link key={l.id} href={`/loans/${l.id}`} style={{ color: '#00D4FF', textDecoration: 'none', }}>{l.loan_ref}</Link>,
    <Mono key="p">{formatCurrency(Number(l.principal_amount))}</Mono>,
    <Mono key="o">{formatCurrency(Number(l.outstanding_balance))}</Mono>,
    <Badge key="s" variant={l.loan_status === 'ACTIVE' ? 'ok' : l.loan_status === 'CLOSED' ? 'gray' : 'warn'}>{l.loan_status}</Badge>,
    <span key="d" style={{ color: 'var(--text3)' }}>{formatDate(l.open_date)}</span>
  ]);

  const netIncome = Number(borrower.monthly_net) || 0;
  const grossIncome = Number(borrower.monthly_gross) || 0;
  const expenses = Number(borrower.monthly_expenses) || 0;
  const existingDebt = Number(borrower.existing_debt_pm) || 0;
  const disposable = netIncome - existingDebt;

  return (
    <AppShell title={`Borrower: ${borrower.first_names} ${borrower.surname}`}>
      <div style={{ marginBottom: 14 }}>
        <Link href="/borrowers">
          <Btn size="sm"><ChevronLeft size={13} style={{ marginRight: 4 }} />Back to list</Btn>
        </Link>
      </div>

      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="DHA Verification" value={borrower.dha_verified ? 'VERIFIED' : 'FAILED'} sub={borrower.dha_verified ? `Ref: ${borrower.dha_reference}` : 'Pending re-run'} color={borrower.dha_verified ? 'green' : 'red'} />
        <StatCard label="Credit Score (TU)" value={borrower.transunion_score ?? '–'} sub="TransUnion SA pull" color={Number(borrower.transunion_score) >= 650 ? 'green' : Number(borrower.transunion_score) >= 580 ? 'amber' : 'red'} />
        <StatCard label="Debt Counselling" value={borrower.dc_status !== 'NONE' ? 'UNDER DC' : 'NONE'} sub={borrower.dc_status !== 'NONE' ? `NCA S86 active` : 'No DC register flags'} color={borrower.dc_status !== 'NONE' ? 'red' : 'green'} />
        <StatCard label="Monthly Net Surplus" value={formatCurrency(disposable - expenses)} sub="Income vs Expenses" color="cyan" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14, marginBottom: 14 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Identity Card */}
          <Card title="Consumer Identity Details">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Full Names</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#E2EAF4', marginTop: 2 }}>{borrower.first_names}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Surname</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#E2EAF4', marginTop: 2 }}>{borrower.surname}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>SA ID Number</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: '#E2EAF4', marginTop: 2 }}>{borrower.id_number}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Gender / DOB</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#E2EAF4', marginTop: 2 }}>{borrower.gender === 'M' ? 'Male' : borrower.gender === 'F' ? 'Female' : 'Unknown'} ({borrower.date_of_birth ? formatDate(borrower.date_of_birth) : '–'})</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Mobile Contact</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#E2EAF4', marginTop: 2 }}>{borrower.mobile || '–'}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Email Address</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#E2EAF4', marginTop: 2 }}>{borrower.email || '–'}</div>
              </div>
            </div>
            <div style={{ marginTop: 14, borderTop: '1px solid rgba(0,212,255,.06)', paddingTop: 10 }}>
              <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase', marginBottom: 4 }}>Residential Address</div>
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                {borrower.address_line1 ? (
                  <>
                    {borrower.address_line1}, {borrower.address_line2 && `${borrower.address_line2}, `}
                    {borrower.suburb && `${borrower.suburb}, `} {borrower.city}, {borrower.postal_code} ({borrower.province_code})
                  </>
                ) : 'No address recorded'}
              </div>
            </div>
          </Card>

          {/* Affordability Details */}
          <Card title="NCA S81 Affordability Assessment">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Employer / Source</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#E2EAF4', marginTop: 2 }}>{borrower.employer_name || 'Unspecified'}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Employment Type</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#E2EAF4', marginTop: 2 }}>{borrower.employment_type || 'Unspecified'}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Gross Monthly Income</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: '#E2EAF4', marginTop: 2 }}>{formatCurrency(grossIncome)}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Net Monthly Income</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: '#E2EAF4', marginTop: 2 }}>{formatCurrency(netIncome)}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Monthly Expenses</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: '#FFB300', marginTop: 2 }}>- {formatCurrency(expenses)}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Existing Bureau Debt (p.m.)</div>
                <div style={{ fontSize: 12.5, fontWeight: 600,  color: '#FFB300', marginTop: 2 }}>- {formatCurrency(existingDebt)}</div>
              </div>
            </div>
          </Card>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Active Loans list */}
          <Card title="Registered Loan Agreements">
            <Table
              headers={['Loan Ref', 'Principal', 'Balance', 'Status', 'Opened']}
              rows={loanRows}
              emptyMsg="No loan agreements recorded for this consumer."
            />
          </Card>

          {/* Risk Checks stubs */}
          <Card title="Biometric & Risk Screenings">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid rgba(0,212,255,.05)' }}>
                <span style={{ fontSize: 12 }}>DHA ID Screening</span>
                <Badge variant={borrower.dha_verified ? 'ok' : 'err'}>{borrower.dha_verified ? 'MATCHED' : 'FAILED'}</Badge>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid rgba(0,212,255,.05)' }}>
                <span style={{ fontSize: 12 }}>Bank Statement Fraud Check</span>
                <Badge variant={borrower.bank_stmt_fraud_ok === true || borrower.bank_stmt_fraud_ok === 'true' ? 'ok' : borrower.bank_stmt_fraud_ok === false || borrower.bank_stmt_fraud_ok === 'false' ? 'err' : 'gray'}>
                  {borrower.bank_stmt_fraud_ok === true || borrower.bank_stmt_fraud_ok === 'true' ? 'CLEARED' : borrower.bank_stmt_fraud_ok === false || borrower.bank_stmt_fraud_ok === 'false' ? 'REVIEW' : 'NOT ANALYZED'}
                </Badge>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid rgba(0,212,255,.05)' }}>
                <span style={{ fontSize: 12 }}>Debt Counselling Register</span>
                <Badge variant={borrower.dc_status === 'NONE' ? 'ok' : 'err'}>{borrower.dc_status === 'NONE' ? 'NO FLAGS' : 'UNDER DC'}</Badge>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0' }}>
                <span style={{ fontSize: 12 }}>Sequestration / Admin Order</span>
                <Badge variant={!borrower.sequestration && !borrower.administration ? 'ok' : 'err'}>{!borrower.sequestration && !borrower.administration ? 'CLEAR' : 'FLAGS DETECTED'}</Badge>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
