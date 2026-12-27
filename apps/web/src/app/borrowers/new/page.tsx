'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Field, inputStyle, Btn, Alert } from '@/components/ui/StatCard';
import { borrowersApi } from '@/lib/api';

const steps = ['ID & Personal', 'Employment & Income', 'Review & Submit'];

export default function NewBorrowerPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    idNumber: '', firstName: '', surname: '', mobile: '', email: '',
    employerName: '', employmentType: 'PERMANENT',
    monthlyGross: '', monthlyNet: '', monthlyExpenses: '', existingDebtPm: '',
  });

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const createMut = useMutation({
    mutationFn: () => borrowersApi.create({
      idNumber: form.idNumber,
      firstName: form.firstName,
      surname: form.surname,
      mobile: form.mobile,
      email: form.email,
      employerName: form.employerName,
      employmentType: form.employmentType,
      monthlyGross: Number(form.monthlyGross),
      monthlyNet: Number(form.monthlyNet),
      monthlyExpenses: Number(form.monthlyExpenses),
      existingDebtPm: Number(form.existingDebtPm) || 0,
    }),
    onSuccess: (res) => {
      if (res.data.dhaVerified) {
        toast.success(`Borrower created & DHA verified ✓ (ref: ${res.data.dhaReference})`);
      } else {
        toast('Borrower created. DHA verification pending.', { icon: '' });
      }
      router.push(`/borrowers/${res.data.borrowerId}`);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to create borrower';
      toast.error(msg);
    },
  });

  return (
    <AppShell title="New Borrower — Digital Onboarding">
      {/* Stepper */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 20 }}>
        {steps.map((s, i) => (
          <div key={s} style={{ display: 'flex', alignItems: 'center', flex: i < steps.length - 1 ? 1 : 'none' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 24, height: 24, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, background: i < step ? 'var(--text)' : i === step ? 'var(--text)' : 'var(--bg3)', color: i <= step ? '#000' : 'var(--text2)', border: i > step ? '1.5px solid var(--border)' : 'none' }}>
                {i < step ? '✓' : i + 1}
              </div>
              <span style={{ fontSize: 11, color: i === step ? 'var(--text)' : 'var(--text2)', fontWeight: i === step ? 500 : 400 }}>{s}</span>
            </div>
            {i < steps.length - 1 && <div style={{ flex: 1, height: 1, background: i < step ? 'var(--text)' : 'var(--border)', margin: '0 10px' }} />}
          </div>
        ))}
      </div>

      <Alert variant="info">
        <span>Identity verification via Home Affairs (DHA) and direct bank statement verification (Netcash open banking) are processed automatically to comply with FICA and NCA regulations.</span>
      </Alert>

      {step === 0 && (
        <Card title="Step 1: Identity Details (NCA S81 + FICA)">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="SA ID Number *">
              <input style={inputStyle} value={form.idNumber} onChange={e => set('idNumber', e.target.value)} placeholder="13-digit SA ID number" maxLength={13} />
            </Field>
            <Field label="First Names *">
              <input style={inputStyle} value={form.firstName} onChange={e => set('firstName', e.target.value)} />
            </Field>
            <Field label="Surname *">
              <input style={inputStyle} value={form.surname} onChange={e => set('surname', e.target.value)} />
            </Field>
            <Field label="Mobile Number *">
              <input style={inputStyle} value={form.mobile} onChange={e => set('mobile', e.target.value)} placeholder="082 000 0000" />
            </Field>
            <Field label="Email Address">
              <input style={inputStyle} type="email" value={form.email} onChange={e => set('email', e.target.value)} />
            </Field>
          </div>
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <Btn variant="primary" onClick={() => setStep(1)} disabled={!form.idNumber || form.idNumber.length !== 13 || !form.firstName || !form.surname}>
              Next: Employment →
            </Btn>
          </div>
        </Card>
      )}

      {step === 1 && (
        <Card title="Step 2: Employment & Income (NCA S81 Affordability)">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Employer Name">
              <input style={inputStyle} value={form.employerName} onChange={e => set('employerName', e.target.value)} />
            </Field>
            <Field label="Employment Type">
              <select style={inputStyle} value={form.employmentType} onChange={e => set('employmentType', e.target.value)}>
                {['PERMANENT', 'SELF_EMPLOYED', 'CONTRACT', 'CASUAL', 'RETIRED'].map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Monthly Gross Income (R)">
              <input style={inputStyle} type="number" value={form.monthlyGross} onChange={e => set('monthlyGross', e.target.value)} />
            </Field>
            <Field label="Monthly Net Income (R)">
              <input style={inputStyle} type="number" value={form.monthlyNet} onChange={e => set('monthlyNet', e.target.value)} />
            </Field>
            <Field label="Monthly Expenses (R)">
              <input style={inputStyle} type="number" value={form.monthlyExpenses} onChange={e => set('monthlyExpenses', e.target.value)} />
            </Field>
            <Field label="Existing Debt Obligations / Month (R)">
              <input style={inputStyle} type="number" value={form.existingDebtPm} onChange={e => set('existingDebtPm', e.target.value)} placeholder="0" />
            </Field>
          </div>
          {form.monthlyNet && form.monthlyExpenses && form.existingDebtPm !== undefined && (
            <div style={{ marginTop: 12, background: 'var(--bg3)', borderRadius: 8, padding: '10px 14px' }}>
              <div style={{ fontSize: 11, color: 'var(--text2)', marginBottom: 6 }}>Affordability Preview (NCA S81)</div>
              <div style={{ display: 'flex', gap: 24 }}>
                {[
                  { label: 'Net Income', val: `R ${(Number(form.monthlyNet)).toLocaleString()}`, ok: true },
                  { label: 'Existing Debt', val: `R ${(Number(form.existingDebtPm)).toLocaleString()}`, ok: true },
                  { label: 'Disposable', val: `R ${(Number(form.monthlyNet) - Number(form.existingDebtPm) - Number(form.monthlyExpenses)).toLocaleString()}`, ok: (Number(form.monthlyNet) - Number(form.existingDebtPm) - Number(form.monthlyExpenses)) > 0 },
                ].map(({ label, val, ok }) => (
                  <div key={label}>
                    <div style={{ fontSize: 10, color: 'var(--text3)' }}>{label}</div>
                    <div style={{  fontSize: 13, fontWeight: 600, color: ok ? 'var(--text)' : 'var(--text)' }}>{val}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between' }}>
            <Btn onClick={() => setStep(0)}>← Back</Btn>
            <Btn variant="primary" onClick={() => setStep(2)}>Next: Review →</Btn>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card title="Step 3: Review & Submit">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
            {[
              ['Full Name', `${form.firstName} ${form.surname}`],
              ['ID Number', form.idNumber],
              ['Mobile', form.mobile],
              ['Email', form.email || '–'],
              ['Employer', form.employerName || '–'],
              ['Employment Type', form.employmentType],
              ['Monthly Net', `R ${Number(form.monthlyNet).toLocaleString()}`],
              ['Existing Debt / Mo', `R ${Number(form.existingDebtPm).toLocaleString()}`],
            ].map(([label, val]) => (
              <div key={label} style={{ background: 'var(--bg3)', borderRadius: 6, padding: '8px 10px' }}>
                <div style={{ fontSize: 9, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 2 }}>{label}</div>
                <div style={{ fontSize: 12.5, fontWeight: 500 }}>{val}</div>
              </div>
            ))}
          </div>
          <Alert variant="success">
            <span>Submitting will trigger identity verification with Home Affairs and queue the necessary credit register checks.</span>
          </Alert>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
            <Btn onClick={() => setStep(1)}>← Back</Btn>
            <Btn variant="primary" onClick={() => createMut.mutate()} disabled={createMut.isPending} style={{ padding: '10px 24px', fontSize: 13 }}>
              {createMut.isPending ? 'Verifying identity…' : 'Register Borrower'}
            </Btn>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
