'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Camera, CheckCircle2, ShieldCheck, ArrowLeft, Calculator, UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import { HelpCenterButton } from '@/components/ui/HelpCenterButton';
import { classifyAndQuoteNcaLoan } from '@/lib/nca-products';

/** South African 13-digit ID Luhn checksum validator */
function validateSouthAfricanId(id: string): { valid: boolean; dob?: string; gender?: string } {
  const clean = id.replace(/\D/g, '');
  if (clean.length !== 13) return { valid: false };
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    let digit = Number(clean[i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  if (sum % 10 !== 0) return { valid: false };
  const yy = Number(clean.slice(0, 2));
  const mm = clean.slice(2, 4);
  const dd = clean.slice(4, 6);
  const year = yy <= 26 ? 2000 + yy : 1900 + yy;
  const gender = Number(clean.slice(6, 10)) >= 5000 ? 'Male' : 'Female';
  return { valid: true, dob: `${year}-${mm}-${dd}`, gender };
}

export default function MobileFieldAgentPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [createdRef, setCreatedRef] = useState<string | null>(null);

  const [form, setForm] = useState({
    idNumber: '',
    firstNames: '',
    surname: '',
    mobile: '',
    email: '',
    employerName: '',
    grossMonthlyIncome: '',
    monthlyExpenses: '',
    existingDebtObligations: '',
    requestedAmount: '3000',
    termMonths: '3',
    loanPurpose: 'Personal / Household',
    idPhotoName: '',
    proofOfAddressName: '',
    payslipName: '',
    popiaConsent: false,
    signatureName: '',
  });

  const idCheck = validateSouthAfricanId(form.idNumber);
  const gross = Number(form.grossMonthlyIncome) || 0;
  const expenses = Number(form.monthlyExpenses) || 0;
  const debt = Number(form.existingDebtObligations) || 0;
  const disposable = Math.max(0, gross - expenses - debt);
  const requestedAmt = Math.max(0, Number(form.requestedAmount) || 0);
  const termMonths = Math.max(1, Number(form.termMonths) || 1);
  const ncaQuote = classifyAndQuoteNcaLoan(requestedAmt, termMonths);
  const estInstalment = ncaQuote.monthlyInstalmentZar;
  const affordabilityPasses = disposable > 0 && estInstalment <= disposable;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idCheck.valid) {
      toast.error('Please enter a valid 13-digit South African ID number');
      return;
    }
    if (!form.popiaConsent || !form.signatureName.trim()) {
      toast.error('POPIA consent and applicant signature are required');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/borrowers', {
        idNumber: form.idNumber.replace(/\D/g, ''),
        firstName: form.firstNames,
        surname: form.surname,
        mobile: form.mobile,
        email: form.email,
        employerName: form.employerName,
        monthlyGross: gross,
        monthlyNet: Math.round(gross * 0.8 * 100) / 100,
        monthlyExpenses: expenses,
        existingDebtPm: debt,
      });
      setCreatedRef(data?.borrowerId || data?.id || `FICA-${Date.now()}`);
      toast.success('Borrower onboarded and queued for DHA & FICA verification');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not submit field onboarding (ensure you are signed in)');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-[#111111]">
      {/* Mobile-First Header */}
      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white px-4 py-3.5">
        <div className="mx-auto flex max-w-lg items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Link href="/" className="rounded-lg p-1.5 text-neutral-600 hover:bg-neutral-100">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="text-sm font-semibold tracking-tight">Field Agent Onboarding</div>
              <div className="text-[10px] text-neutral-500">FICA · KYC · NCA S81 · POPIA</div>
            </div>
          </div>
          <HelpCenterButton portalId="agent" />
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-6 space-y-6">
        {/* Progress Stepper */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { n: 1 as const, label: '1. Identity & KYC' },
            { n: 2 as const, label: '2. NCA S81 Income' },
            { n: 3 as const, label: '3. FICA & Sign' },
          ].map((s) => (
            <button
              key={s.n}
              type="button"
              onClick={() => setStep(s.n)}
              className={`rounded-lg border px-2 py-2 text-[11px] font-medium transition ${
                step === s.n
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-neutral-200 bg-white text-neutral-600'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {createdRef ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center space-y-4">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#111111]" />
            <h2 className="text-lg font-semibold">Applicant Onboarded</h2>
            <p className="text-xs text-neutral-600">
              FICA profile created and queued for Home Affairs (DHA) &amp; NCA S81 underwriting. Reference:{' '}
              <span className="font-mono font-semibold text-[#111111]">{createdRef}</span>
            </p>
            <div className="flex gap-2 justify-center pt-2">
              <button
                type="button"
                onClick={() => {
                  setCreatedRef(null);
                  setStep(1);
                }}
                className="rounded-lg bg-[#111111] px-4 py-2 text-xs font-medium text-white"
              >
                Onboard Next Client
              </button>
              <Link
                href="/borrowers"
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-[#111111]"
              >
                View Borrowers
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="rounded-2xl border border-neutral-200 bg-white p-6 space-y-5">
            {step === 1 && (
              <>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#111111]">
                  <UserPlus className="h-4 w-4" />
                  <span>South African Identity Verification</span>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                    13-Digit SA ID Number
                  </label>
                  <input
                    required
                    maxLength={13}
                    value={form.idNumber}
                    onChange={(e) => setForm({ ...form, idNumber: e.target.value })}
                    placeholder="e.g. 9001015009087"
                    className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#111111] focus:bg-white"
                  />
                  {form.idNumber.length === 13 && (
                    <div className="mt-1.5 text-[11px] text-neutral-600">
                      {idCheck.valid
                        ? `Valid SA ID · DOB: ${idCheck.dob} · ${idCheck.gender}`
                        : 'Invalid SA ID Luhn checksum — verify digits before continuing.'}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">First Names</label>
                    <input
                      required
                      value={form.firstNames}
                      onChange={(e) => setForm({ ...form, firstNames: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-sm outline-none focus:border-[#111111] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">Surname</label>
                    <input
                      required
                      value={form.surname}
                      onChange={(e) => setForm({ ...form, surname: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-sm outline-none focus:border-[#111111] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">Mobile (+27)</label>
                    <input
                      required
                      value={form.mobile}
                      onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                      placeholder="082 000 0000"
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-sm outline-none focus:border-[#111111] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">Email</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-sm outline-none focus:border-[#111111] focus:bg-white"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="w-full rounded-lg bg-[#111111] py-3 text-xs font-medium text-white"
                >
                  Continue to NCA S81 Affordability
                </button>
              </>
            )}

            {step === 2 && (
              <>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#111111]">
                  <Calculator className="h-4 w-4" />
                  <span>NCA Section 81 Affordability Assessment</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      Loan Amount Requested (R)
                    </label>
                    <input
                      required
                      type="number"
                      min="500"
                      step="100"
                      value={form.requestedAmount}
                      onChange={(e) => setForm({ ...form, requestedAmount: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 font-mono text-sm outline-none focus:border-[#111111] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      Repayment Term (Months)
                    </label>
                    <select
                      value={form.termMonths}
                      onChange={(e) => setForm({ ...form, termMonths: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-sm outline-none focus:border-[#111111] focus:bg-white"
                    >
                      {[1, 2, 3, 6, 12, 24].map((m) => (
                        <option key={m} value={String(m)}>
                          {m} {m === 1 ? 'Month' : 'Months'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">Employer Name</label>
                  <input
                    value={form.employerName}
                    onChange={(e) => setForm({ ...form, employerName: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-sm outline-none focus:border-[#111111] focus:bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">Gross Income (R)</label>
                    <input
                      type="number"
                      min="0"
                      value={form.grossMonthlyIncome}
                      onChange={(e) => setForm({ ...form, grossMonthlyIncome: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 font-mono text-sm outline-none focus:border-[#111111] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">Living Costs (R)</label>
                    <input
                      type="number"
                      min="0"
                      value={form.monthlyExpenses}
                      onChange={(e) => setForm({ ...form, monthlyExpenses: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 font-mono text-sm outline-none focus:border-[#111111] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">Existing Debt (R)</label>
                    <input
                      type="number"
                      min="0"
                      value={form.existingDebtObligations}
                      onChange={(e) => setForm({ ...form, existingDebtObligations: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 font-mono text-sm outline-none focus:border-[#111111] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-neutral-200 bg-[#FAF9F7] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#111111]">{ncaQuote.productLabel}</span>
                    <span className="rounded-full border border-neutral-300 bg-white px-2.5 py-0.5 text-[10px] font-medium">
                      {affordabilityPasses ? 'NCA S81 Passes' : 'Exceeds Surplus'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-neutral-500">Monthly Instalment</div>
                      <div className="text-lg font-semibold tabular-nums text-[#111111] mt-0.5">
                        R {estInstalment.toLocaleString('en-ZA', { minimumFractionDigits: 2 })} / mo
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] uppercase tracking-wider text-neutral-500">Total Repayable</div>
                      <div className="text-sm font-mono font-semibold text-[#111111] mt-0.5">
                        R {ncaQuote.totalRepayableZar.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-neutral-200 pt-2 text-[11px] text-neutral-600">
                    <span>Rate: {ncaQuote.interestRateLabel} · Init: R{ncaQuote.initiationFeeZar.toFixed(0)}</span>
                    <span className="font-mono font-semibold text-[#111111]">
                      Surplus: R {disposable.toLocaleString('en-ZA', { minimumFractionDigits: 0 })}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="w-full rounded-lg bg-[#111111] py-3 text-xs font-medium text-white"
                >
                  Continue to FICA Documents &amp; Consent
                </button>
              </>
            )}

            {step === 3 && (
              <>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#111111]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>FICA Document Capture &amp; POPIA Signature</span>
                </div>

                <div className="space-y-3">
                  {[
                    { key: 'idPhotoName' as const, label: 'SA Smart ID / Green Book Photo' },
                    { key: 'proofOfAddressName' as const, label: 'Proof of Residence (max 3 months)' },
                    { key: 'payslipName' as const, label: 'Latest Payslip / 3-Month Bank Statement' },
                  ].map((doc) => (
                    <label
                      key={doc.key}
                      className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-neutral-300 bg-[#FAF9F7] px-4 py-3 text-xs hover:border-[#111111]"
                    >
                      <span className="flex items-center gap-2.5 text-neutral-700">
                        <Camera className="h-4 w-4 text-[#111111]" />
                        {form[doc.key] || doc.label}
                      </span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) setForm({ ...form, [doc.key]: file.name });
                        }}
                      />
                      <span className="text-[11px] font-medium text-[#111111]">Upload</span>
                    </label>
                  ))}
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                    Applicant Digital Signature (Full Legal Name)
                  </label>
                  <input
                    required
                    value={form.signatureName}
                    onChange={(e) => setForm({ ...form, signatureName: e.target.value })}
                    placeholder="Type full name to sign ECTA consent"
                    className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3.5 py-2.5 text-sm italic outline-none focus:border-[#111111] focus:bg-white"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-neutral-600">
                  <input
                    type="checkbox"
                    checked={form.popiaConsent}
                    onChange={(e) => setForm({ ...form, popiaConsent: e.target.checked })}
                    className="mt-0.5 accent-[#111111]"
                  />
                  <span>
                    Applicant consents under POPIA &amp; NCA S81 to DHA identity verification, credit bureau inquiry, and FICA document processing.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#111111] py-3 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {submitting ? 'Submitting FICA Onboarding...' : 'Submit FICA & NCA Onboarding'}
                </button>
              </>
            )}
          </form>
        )}
      </main>
    </div>
  );
}
