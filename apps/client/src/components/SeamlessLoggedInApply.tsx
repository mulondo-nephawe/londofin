'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { api } from '@/lib/api';
import { uploadBorrowerDocument, DOC_TYPE_LABELS, type BorrowerDocType } from '@/lib/upload';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Clock,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';

interface TermOffer {
  termMonths: number;
  principal: number;
  interestRatePa: number;
  rateLabel: string;
  initiationFee: number;
  serviceFeePm: number;
  totalServiceFees: number;
  totalInterest: number;
  monthlyInstalment: number;
  totalRepayable: number;
  passesS81: boolean;
  affordabilityRatioPct: number;
}

interface QuoteResponse {
  principal: number;
  affordability: {
    monthlyNet: number;
    declaredExpenses: number;
    ncaMinExpenseBuffer: number;
    effectiveExpenses: number;
    existingDebtPm: number;
    disposableIncome: number;
    recklessLendingFlag: boolean;
    recklessReason: string | null;
  };
  statutoryCaps: {
    maxRatePa: number;
    rateFormula: string;
    maxInitiationFeeInclVat: number;
    maxServiceFeePm: number;
  };
  offers: TermOffer[];
  documentStatus: {
    documentsValid: boolean;
    requiresFreshDocs: boolean;
    lastVerifiedAt: string | null;
    daysSinceUpload: number | null;
    daysRemaining: number;
  };
  coolingOff: {
    isLocked: boolean;
    expiresAt: string | null;
    reason: string | null;
  };
}

interface Props {
  tenant: { id: string; name: string; slug: string; primaryColor: string };
  dashboardData: any;
}

export function SeamlessLoggedInApply({ tenant, dashboardData }: Props) {
  const pc = tenant.primaryColor || '#111111';
  const b = dashboardData?.borrower || {};
  const docStatus = dashboardData?.documentStatus || {
    documentsValid: false,
    requiresFreshDocs: true,
    daysRemaining: 0,
    daysSinceUpload: null,
  };
  const coolingOff = dashboardData?.coolingOff || { isLocked: false, expiresAt: null, reason: null };

  const savedDraft = (() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('londofin_draft_loan');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const savedPrincipal =
    savedDraft?.principal ??
    (typeof window !== 'undefined' ? Number(localStorage.getItem('apply_principal') || 3000) : 3000);

  const [principal, setPrincipal] = useState<number>(Math.max(500, Math.min(25000, Number(savedPrincipal) || 3000)));
  const [monthlyNet, setMonthlyNet] = useState<string>(
    savedDraft?.monthlyNet ?? (b.netIncome ? String(b.netIncome) : '')
  );
  const [monthlyExpenses, setMonthlyExpenses] = useState<string>(
    savedDraft?.monthlyExpenses ?? (b.monthlyExpenses ? String(b.monthlyExpenses) : '')
  );
  const [existingDebtPm, setExistingDebtPm] = useState<string>(
    savedDraft?.existingDebtPm ?? (b.existingDebtPm ? String(b.existingDebtPm) : '0')
  );
  const [employerName, setEmployerName] = useState<string>(savedDraft?.employerName ?? (b.employer || ''));
  const [employmentType, setEmploymentType] = useState<string>(savedDraft?.employmentType ?? (b.employmentType || 'Employed'));
  const [debtReview, setDebtReview] = useState<boolean>(Boolean(savedDraft?.debtReview ?? b.debtReview));
  const [selectedTerm, setSelectedTerm] = useState<number>(Number(savedDraft?.selectedTerm) || 6);

  // Auto-save incomplete loan draft so client never loses progress if they leave mid-application
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const draft = {
      principal,
      monthlyNet,
      monthlyExpenses,
      existingDebtPm,
      employerName,
      employmentType,
      debtReview,
      selectedTerm,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem('londofin_draft_loan', JSON.stringify(draft));
  }, [principal, monthlyNet, monthlyExpenses, existingDebtPm, employerName, employmentType, debtReview, selectedTerm]);

  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [showOptionalDocUpdate, setShowOptionalDocUpdate] = useState(false);

  const [idFile, setIdFile] = useState<File | null>(null);
  const [payslipFile, setPayslipFile] = useState<File | null>(null);
  const [bankStatementFile, setBankStatementFile] = useState<File | null>(null);
  const [consentChecked, setConsentChecked] = useState(true);

  const runQuote = useCallback(async () => {
    const netNum = Number(monthlyNet);
    if (!netNum || netNum <= 0) {
      setQuote(null);
      return;
    }
    setLoadingQuote(true);
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.post<QuoteResponse>(
        '/api/borrower/portal/quote',
        {
          principal,
          monthlyNet: netNum,
          monthlyExpenses: Number(monthlyExpenses) || 0,
          existingDebtPm: Number(existingDebtPm) || 0,
          debtReview,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'x-tenant-slug': tenant.slug,
          },
        }
      );
      setQuote(res.data);
      // Auto-select first passing term if current selection doesn't pass
      const currentOffer = res.data.offers.find((o) => o.termMonths === selectedTerm);
      if (!currentOffer?.passesS81) {
        const firstPassing = res.data.offers.find((o) => o.passesS81);
        if (firstPassing) setSelectedTerm(firstPassing.termMonths);
      }
    } catch (err) {
      console.error('Quote calculation error', err);
    } finally {
      setLoadingQuote(false);
    }
  }, [principal, monthlyNet, monthlyExpenses, existingDebtPm, debtReview, tenant.slug, selectedTerm]);

  useEffect(() => {
    const timer = setTimeout(() => {
      runQuote();
    }, 300);
    return () => clearTimeout(timer);
  }, [runQuote]);

  // 1. Mandatory 30-Day Anti-Fraud Cooling-Off Lock Screen
  if (coolingOff.isLocked) {
    const unlockDate = coolingOff.expiresAt
      ? new Date(coolingOff.expiresAt).toLocaleDateString('en-ZA', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : '30 days';

    return (
      <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 border border-red-200 shadow-xl">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 flex items-center justify-center shrink-0">
            <AlertTriangle className="text-red-600" size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#0B1628]">30-Day Anti-Fraud Cooling-Off Period Active</h2>
            <p className="text-sm text-gray-600 mt-2 leading-relaxed">{coolingOff.reason}</p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-800">
              <Clock size={14} />
              Next eligible application date: {unlockDate}
            </div>
            <div className="mt-6">
              <Link
                href="/account"
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white"
                style={{ backgroundColor: pc }}
              >
                Return to My Account <ChevronRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 1b. Block duplicate pending/approved application so client continues their existing loan in /account
  const existingInProgress = dashboardData?.activeLoan;
  if (existingInProgress && ['PENDING', 'APPROVED'].includes(existingInProgress.status)) {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 border border-gray-200 shadow-xl">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 flex items-center justify-center shrink-0">
            <Clock className="text-amber-600" size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#0B1628]">
              You Already Have a Loan Application In Progress
            </h2>
            <p className="text-sm text-gray-600 mt-2 leading-relaxed">
              Your application <span className="font-mono font-bold text-gray-900">{existingInProgress.loanRef}</span>{' '}
              for <strong>R {Number(existingInProgress.principalAmount || 0).toLocaleString('en-ZA')}</strong> is currently{' '}
              <strong>{existingInProgress.status === 'APPROVED' ? 'Approved — Ready to Sign' : 'Being Checked'}</strong>.
              Please complete or check this application in your account before starting another one.
            </p>
            <div className="mt-6">
              <Link
                href="/account"
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white"
                style={{ backgroundColor: pc }}
              >
                Go to My Account <ChevronRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeOffer = quote?.offers.find((o) => o.termMonths === selectedTerm) || null;
  const needsDocUpload = docStatus.requiresFreshDocs;

  const handleSeamlessSubmit = async () => {
    setSubmitError('');
    if (!Number(monthlyNet)) {
      const msg = 'Please enter how much money you earn each month (after deductions) first.';
      setSubmitError(msg);
      toast.error(msg);
      return;
    }
    if (!activeOffer || !activeOffer.passesS81) {
      const msg = 'This monthly payment is too high for your budget. Please choose a longer repayment period (6 or 12 months) or a smaller loan amount.';
      setSubmitError(msg);
      toast.error(msg);
      return;
    }
    if (!consentChecked) {
      const msg = 'Please tick the box to confirm your details are true.';
      setSubmitError(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.post(
        '/api/borrower/portal/apply',
        {
          principal,
          termMonths: selectedTerm,
          monthlyNet: Number(monthlyNet),
          monthlyExpenses: Number(monthlyExpenses) || 0,
          existingDebtPm: Number(existingDebtPm) || 0,
          employerName: employerName || undefined,
          employmentType,
          debtReview,
          debitDay: 25,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'x-tenant-slug': tenant.slug,
          },
        }
      );

      const loanId = res.data?.loanId;
      const loanRef = res.data?.loanRef || 'Pending';

      // Application is ALREADY created on the server — clear draft immediately so client never duplicates it
      localStorage.removeItem('londofin_draft_loan');
      toast.success(
        `Loan application ${loanRef} submitted successfully!`,
        { duration: 5000 }
      );

      const filesToUpload: Array<{ file: File; docType: BorrowerDocType }> = [];
      if (idFile) filesToUpload.push({ file: idFile, docType: 'id_document' });
      if (payslipFile) filesToUpload.push({ file: payslipFile, docType: 'payslip' });
      if (bankStatementFile) filesToUpload.push({ file: bankStatementFile, docType: 'bank_statement' });

      const failedDocs: string[] = [];
      if (loanId && filesToUpload.length > 0) {
        for (const { file, docType } of filesToUpload) {
          const label = DOC_TYPE_LABELS[docType];
          const toastId = `upload-${docType}`;
          try {
            await uploadBorrowerDocument({
              file,
              docType,
              tenantSlug: tenant.slug,
              loanId,
              onProgress: (msg) => toast.loading(msg, { id: toastId }),
            });
            toast.success(`${label} uploaded successfully.`, { id: toastId, duration: 3500 });
          } catch (uploadErr: any) {
            const reason = uploadErr?.response?.data?.error || uploadErr?.message || 'Upload failed';
            toast.error(`${label}: ${reason}`, { id: toastId, duration: 6000 });
            failedDocs.push(label);
          }
        }
      }

      if (failedDocs.length > 0) {
        toast(
          `Application ${loanRef} is saved! You can finish uploading ${failedDocs.join(', ')} inside My Account.`,
          { duration: 6000 }
        );
      }

      setTimeout(() => {
        window.location.href = '/account';
      }, 900);
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Could not submit your application. Please try again.';
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* 1. Logged-In Identity & 90-Day SA Document Status Banner */}
      <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
              Logged-In Seamless Application
            </div>
            <h2 className="text-lg font-bold text-[#0B1628] mt-0.5">
              Welcome back, {b.firstName} {b.surname}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              SA ID: <span className="font-mono font-semibold text-gray-700">{b.idNumber}</span> · {b.email}
            </p>
          </div>

          {docStatus.documentsValid ? (
            <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5">
              <CheckCircle2 className="text-emerald-600 shrink-0" size={18} />
              <div className="text-xs">
                <div className="font-bold text-emerald-900">Documents Verified (No Re-Upload Needed)</div>
                <div className="text-[11px] text-emerald-700">
                  Valid for {docStatus.daysRemaining} more days under SA 3-month FICA/NCA rules
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5">
              <FileText className="text-amber-600 shrink-0" size={18} />
              <div className="text-xs">
                <div className="font-bold text-amber-900">
                  {docStatus.daysSinceUpload && docStatus.daysSinceUpload > 90
                    ? `Documents Expired (${docStatus.daysSinceUpload} days old)`
                    : 'Fresh FICA & Income Documents Required'}
                </div>
                <div className="text-[11px] text-amber-700">
                  South African rules require updated documents every 3 months (90 days)
                </div>
              </div>
            </div>
          )}
        </div>

        {docStatus.documentsValid && (
          <div className="mt-3 pt-3 border-t border-gray-100 flex justify-end">
            <button
              type="button"
              onClick={() => setShowOptionalDocUpdate((v) => !v)}
              className="text-xs font-semibold text-gray-500 hover:text-gray-900 underline"
            >
              {showOptionalDocUpdate ? 'Hide optional document update' : 'Want to upload newer payslip / bank statements?'}
            </button>
          </div>
        )}
      </div>

      {/* 2. Loan Amount & Automatic NCA S81 Affordability Inputs */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0B1628]">1. Choose Loan Amount &amp; Affordability</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              NCA S81 affordability &amp; NCA S80 reckless lending checks run automatically.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-[11px] font-semibold text-gray-700">
            <ShieldCheck size={13} /> Max Rate: Repo + 21% = 29.5% p.a. · Max Initiation: R1,207.50
          </span>
        </div>

        {/* Amount Slider */}
        <div className="rounded-2xl bg-gray-50 p-5 border border-gray-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Desired Loan Amount</span>
            <span className="text-2xl font-extrabold font-mono text-[#0B1628]">
              R {principal.toLocaleString('en-ZA')}
            </span>
          </div>
          <input
            type="range"
            min={500}
            max={25000}
            step={500}
            value={principal}
            onChange={(e) => setPrincipal(Number(e.target.value))}
            className="w-full accent-[#111111] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-gray-400 font-mono mt-1">
            <span>R500</span>
            <span>R8,000</span>
            <span>R15,000</span>
            <span>R25,000</span>
          </div>
        </div>

        {/* Affordability Inputs — Locked for existing customers with verified income on file */}
        {Number(b.netIncome || 0) > 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-800">Verified Monthly Budget on File</span>
              <span className="rounded-full bg-white border border-gray-200 px-2.5 py-0.5 text-[10px] font-bold text-gray-600">
                Managed by Credit Team
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
              <div className="rounded-xl bg-white p-3 border border-gray-100">
                <div className="text-[10px] uppercase text-gray-400 font-bold">Monthly Income</div>
                <div className="font-mono font-bold text-gray-900 mt-0.5">
                  R {Number(monthlyNet || 0).toLocaleString('en-ZA')}
                </div>
              </div>
              <div className="rounded-xl bg-white p-3 border border-gray-100">
                <div className="text-[10px] uppercase text-gray-400 font-bold">Living Expenses</div>
                <div className="font-mono font-bold text-gray-900 mt-0.5">
                  R {Number(monthlyExpenses || 0).toLocaleString('en-ZA')}
                </div>
              </div>
              <div className="rounded-xl bg-white p-3 border border-gray-100">
                <div className="text-[10px] uppercase text-gray-400 font-bold">Existing Debt</div>
                <div className="font-mono font-bold text-gray-900 mt-0.5">
                  R {Number(existingDebtPm || 0).toLocaleString('en-ZA')}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-gray-500">
              To update your verified income, upload a newer payslip or 3-month bank statement for review.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Monthly Income (After Tax) *</label>
              <input
                type="number"
                min={0}
                value={monthlyNet}
                onChange={(e) => setMonthlyNet(e.target.value)}
                placeholder="e.g. 15000"
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm font-mono text-gray-900 outline-none focus:border-gray-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Monthly Living Expenses</label>
              <input
                type="number"
                min={0}
                value={monthlyExpenses}
                onChange={(e) => setMonthlyExpenses(e.target.value)}
                placeholder="e.g. 6000"
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm font-mono text-gray-900 outline-none focus:border-gray-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Other Monthly Debt Payments</label>
              <input
                type="number"
                min={0}
                value={existingDebtPm}
                onChange={(e) => setExistingDebtPm(e.target.value)}
                placeholder="e.g. 1500"
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm font-mono text-gray-900 outline-none focus:border-gray-900"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Employer Name</label>
            <input
              type="text"
              value={employerName}
              onChange={(e) => setEmployerName(e.target.value)}
              placeholder="Company / Employer"
              className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-900"
            />
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2.5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-xs font-semibold text-gray-700 w-full cursor-pointer">
              <input
                type="checkbox"
                checked={debtReview}
                onChange={(e) => setDebtReview(e.target.checked)}
                className="h-4 w-4 rounded accent-[#111111]"
              />
              I am currently under Debt Review (NCA S80 Check)
            </label>
          </div>
        </div>

        {/* Live NCA S81 / S80 Verdict Strip */}
        {quote && (
          <div
            className={`rounded-2xl p-4 border text-xs flex flex-wrap items-center justify-between gap-3 ${
              quote.affordability.recklessLendingFlag
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <div>
              <div className="font-bold">
                {quote.affordability.recklessLendingFlag
                  ? 'Not Affordable Right Now'
                  : 'Good News — You Qualify for a Loan'}
              </div>
              <div className="text-[11px] opacity-80 mt-0.5">
                {quote.affordability.recklessReason ||
                  `Available monthly budget: R ${quote.affordability.disposableIncome.toLocaleString('en-ZA', {
                    minimumFractionDigits: 2,
                  })} per month`}
              </div>
            </div>
            <button
              type="button"
              onClick={runQuote}
              className="inline-flex items-center gap-1 rounded-lg bg-white/80 px-3 py-1.5 text-[11px] font-bold text-gray-800 border border-gray-200"
            >
              <RefreshCw size={12} className={loadingQuote ? 'animate-spin' : ''} />
              Recalculate
            </button>
          </div>
        )}
      </div>

      {/* 3. Capfin-Style 3-Month, 6-Month, and 12-Month Quote Options */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm">
        <div className="mb-5">
          <h3 className="text-base font-bold text-[#0B1628]">2. Select Your Repayment Term (3, 6, or 12 Months)</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Compare NCA S101 compliant quotes side by side and choose the monthly instalment that fits your budget.
          </p>
        </div>

        {!quote ? (
          <div className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-xs text-gray-500">
            Enter your Monthly Net Income above to generate live 3-month, 6-month, and 12-month quotes.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {quote.offers.map((offer) => {
              const isSelected = selectedTerm === offer.termMonths;
              const disabled = !offer.passesS81;
              return (
                <button
                  key={offer.termMonths}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelectedTerm(offer.termMonths)}
                  className={`text-left rounded-2xl p-5 border-2 transition-all ${
                    disabled
                      ? 'border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed'
                      : isSelected
                      ? 'border-[#111111] bg-[#111111] text-white shadow-lg'
                      : 'border-gray-200 bg-white hover:border-gray-400 text-[#0B1628]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-extrabold uppercase tracking-wider">
                      {offer.termMonths} Months
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        disabled
                          ? 'bg-red-100 text-red-700'
                          : isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          disabled ? 'bg-red-600' : 'bg-emerald-500'
                        }`}
                      />
                      {disabled ? 'Too High for Budget' : 'Affordable'}
                    </span>
                  </div>

                  <div className="text-2xl font-extrabold font-mono">
                    R {offer.monthlyInstalment.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
                    <span className="text-xs font-normal opacity-75"> /mo</span>
                  </div>

                  <div className={`mt-4 space-y-1.5 text-[11px] border-t pt-3 ${isSelected ? 'border-white/20 text-white/80' : 'border-gray-100 text-gray-500'}`}>
                    <div className="flex justify-between">
                      <span>Interest Rate</span>
                      <span className="font-mono font-semibold">{offer.interestRatePa}% p.a.</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Initiation Fee (S101)</span>
                      <span className="font-mono">R {offer.initiationFee.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Service Fee</span>
                      <span className="font-mono">R {offer.serviceFeePm.toFixed(2)}/mo</span>
                    </div>
                    <div className={`flex justify-between font-bold pt-1 ${isSelected ? 'text-white' : 'text-gray-900'}`}>
                      <span>Total Repayable</span>
                      <span className="font-mono">
                        R {offer.totalRepayable.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Document Upload (ONLY shown when missing or > 90 days old, or if user toggled optional update) */}
      {(needsDocUpload || showOptionalDocUpdate) && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm">
          <h3 className="text-base font-bold text-[#0B1628]">
            3. {needsDocUpload ? 'Upload Fresh Verification Documents (SA 3-Month Rule)' : 'Optional: Upload Newer Documents'}
          </h3>
          <p className="text-xs text-gray-500 mt-1 mb-5">
            Once verified, your documents remain valid for 90 days so future applications skip this step automatically.
          </p>
          <div className="space-y-3">
            {[
              { label: 'South African ID Copy', file: idFile, set: setIdFile, desc: 'Drag & drop or choose Smart ID / Green ID book' },
              { label: 'Latest Payslip', file: payslipFile, set: setPayslipFile, desc: 'Drag & drop or choose your most recent payslip' },
              { label: '3 Months Bank Statements', file: bankStatementFile, set: setBankStatementFile, desc: 'Drag & drop or choose official 3-month bank statement PDF' },
            ].map((item, idx) => (
              <div
                key={idx}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const f = e.dataTransfer.files?.[0];
                  if (f) item.set(f);
                }}
                className="flex items-center justify-between p-4 rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50/70 hover:border-gray-500 transition-colors"
              >
                <div>
                  <div className="text-xs font-bold text-gray-800">{item.label}</div>
                  <div className="text-[11px] text-gray-500">{item.desc}</div>
                </div>
                <label className="cursor-pointer">
                  <span
                    className="inline-flex items-center px-3.5 py-2 rounded-xl text-white text-xs font-bold"
                    style={{ backgroundColor: item.file ? '#10B981' : pc }}
                  >
                    {item.file ? `${item.file.name.slice(0, 18)}... ✓` : 'Choose File'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    className="hidden"
                    onChange={(e) => item.set(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Consent, Anti-Fraud Cooling-Off Notice & Submit */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-4">
        <div className="rounded-2xl bg-gray-50 border border-gray-200 p-4 text-xs text-gray-600 leading-relaxed">
          <strong className="text-gray-900">Anti-Fraud &amp; Cooling-Off Policy:</strong> Submitting this application runs
          a live NCA S81 affordability and credit review. If your application is approved by our credit team and you
          choose not to take up the loan, a mandatory <strong>30-day (1-month) cooling-off period</strong> is applied to
          protect against credit fraud.
        </div>

        <label className="flex items-start gap-2.5 text-xs text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[#111111]"
          />
          <span>
            I confirm the affordability information above is accurate under NCA Section 81 and consent to credit &amp;
            POPIA verification by {tenant.name}.
          </span>
        </label>

        {submitError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
            {submitError}
          </div>
        )}

        <button
          type="button"
          disabled={submitting || !activeOffer?.passesS81}
          onClick={handleSeamlessSubmit}
          className="w-full rounded-2xl py-4 text-sm font-bold text-white transition-all hover:opacity-95 disabled:opacity-50"
          style={{ backgroundColor: pc }}
        >
          {submitting
            ? 'Sending Your Application...'
            : activeOffer?.passesS81
            ? `Apply for R ${principal.toLocaleString('en-ZA')} over ${selectedTerm} Months (R ${activeOffer.monthlyInstalment.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}/mo)`
            : 'Enter Your Monthly Income Above to Continue'}
        </button>
      </div>
    </div>
  );
}
