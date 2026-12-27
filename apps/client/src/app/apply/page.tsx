'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as zod from 'zod';
import { useTenant } from '@/contexts/tenant-context';
import { clientApi, api } from '@/lib/api';
import { SeamlessLoggedInApply } from '@/components/SeamlessLoggedInApply';
import Link from 'next/link';
import {
  FileText,
  User,
  DollarSign,
  ShieldCheck,
  Check,
  Phone,
  Mail,
  MapPin,
  ArrowLeft,
  ChevronRight,
  CheckCircle
} from 'lucide-react';
import toast from 'react-hot-toast';

/* ───────────────────────── Schema ───────────────────────── */
const applySchema = zod.object({
  firstName: zod.string().min(2, 'First name is required'),
  surname: zod.string().min(2, 'Last name is required'),
  idNumber: zod
    .string()
    .length(13, 'South African ID number must be exactly 13 digits')
    .regex(/^\d+$/, 'ID number must contain only numbers'),
  dateOfBirth: zod.string().min(1, 'Date of birth is required'),
  cellphone: zod
    .string()
    .min(9, 'Valid cellphone number required')
    .max(10, 'Cellphone number too long'),
  incomeSource: zod.enum(['Employed', 'Self-Employed', 'Contract', 'Other'], {
    errorMap: () => ({ message: 'Please select an income source' }),
  }),
  employerName: zod.string().optional(),
  monthlyNet: zod
    .string()
    .refine(val => !isNaN(Number(val)) && Number(val) > 0, {
      message: 'Valid monthly net income is required',
    }),
  monthlyExpenses: zod
    .string()
    .refine(val => !isNaN(Number(val)) && Number(val) >= 0, {
      message: 'Valid monthly expenses are required',
    }),
  existingDebt: zod
    .string()
    .refine(val => !isNaN(Number(val)) && Number(val) >= 0, {
      message: 'Valid debt repayments are required',
    }),
  debtReview: zod.enum(['yes', 'no'], {
    errorMap: () => ({ message: 'Please select your debt review status' }),
  }),
  agreeTerms: zod.literal(true, {
    errorMap: () => ({ message: 'You must agree to the Terms & Conditions' }),
  }),
  agreePrivacy: zod.literal(true, {
    errorMap: () => ({ message: 'You must accept the Privacy Policy' }),
  }),
  agreePopia: zod.literal(true, {
    errorMap: () => ({ message: 'You must consent to POPIA data processing' }),
  }),
});

type ApplyFormValues = zod.infer<typeof applySchema>;

/* ═══════════════════════════════════════════════════════════
   COMPONENT
   ═══════════════════════════════════════════════════════════ */
export default function ApplyPage() {
  const tenant = useTenant();
  const pc = tenant.primaryColor;

  // Synchronously check for logged in user to avoid hydration mismatch
  const getLoggedInUser = () => {
    if (typeof window !== 'undefined') {
      const u = localStorage.getItem('borrower_user');
      if (u) {
        try {
          return JSON.parse(u);
        } catch {
          return null;
        }
      }
    }
    return null;
  };
  const cachedUser = getLoggedInUser();

  // Documents pre-check state
  const [idFile, setIdFile] = useState<File | null>(null);
  const [payslipFile, setPayslipFile] = useState<File | null>(null);
  const [bankStatementFile, setBankStatementFile] = useState<File | null>(null);

  const allDocsChecked = !!idFile && !!payslipFile && !!bankStatementFile;
  const isPreCheckApproved = allDocsChecked || !!cachedUser;

  const [userProfile, setUserProfile] = useState<any>(cachedUser);
  const [portalDashboard, setPortalDashboard] = useState<any>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(!!cachedUser);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ApplyFormValues>({
    resolver: zodResolver(applySchema),
    defaultValues: {
      firstName: cachedUser?.firstName || '',
      surname: cachedUser?.surname || '',
      idNumber: cachedUser?.idNumber || '',
      dateOfBirth: cachedUser?.dateOfBirth || '',
      cellphone: cachedUser?.mobile ? cachedUser.mobile.replace(/^\+27/, '').replace(/^0/, '') : '',
      incomeSource: undefined,
      employerName: '',
      monthlyNet: '',
      monthlyExpenses: '',
      existingDebt: '',
      debtReview: undefined,
      agreeTerms: undefined,
      agreePrivacy: undefined,
      agreePopia: undefined,
    },
    mode: 'onTouched',
  });

  const debtReviewValue = watch('debtReview');
  const incomeSourceValue = watch('incomeSource');
  const idNumberValue = watch('idNumber');

  useEffect(() => {
    if (idNumberValue && idNumberValue.length >= 6) {
      const cleanId = idNumberValue.replace(/\D/g, '');
      if (cleanId.length >= 6) {
        const yy = cleanId.substring(0, 2);
        const mm = cleanId.substring(2, 4);
        const dd = cleanId.substring(4, 6);
        
        const year = parseInt(yy) > 30 ? `19${yy}` : `20${yy}`;
        const formattedDob = `${year}-${mm}-${dd}`;
        
        const m = parseInt(mm);
        const d = parseInt(dd);
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          setValue('dateOfBirth', formattedDob);
        }
      }
    }
  }, [idNumberValue, setValue]);

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('borrower_token') : null;
    if (token) {
      setIsLoggedIn(true);
      setIsLoadingProfile(true);
      // Fetch full profile info to get ID number & DOB from DB
      clientApi.getTenantByHostname(window.location.host).then(tenantData => {
        api.get('/api/borrower/portal/dashboard', {
          headers: {
            Authorization: `Bearer ${token}`,
            'x-tenant-slug': tenantData.slug
          }
        }).then(res => {
          setPortalDashboard(res.data);
          const b = res.data?.borrower;
          if (b) {
            setUserProfile(b);
            setValue('firstName', b.firstName || '');
            setValue('surname', b.surname || '');
            if (b.idNumber) {
              setValue('idNumber', b.idNumber);
            }
            if (b.dateOfBirth) {
              setValue('dateOfBirth', b.dateOfBirth);
            }
            let cell = b.mobile || '';
            if (cell.startsWith('+27')) {
              cell = cell.substring(3);
            } else if (cell.startsWith('27')) {
              cell = cell.substring(2);
            } else if (cell.startsWith('0')) {
              cell = cell.substring(1);
            }
            setValue('cellphone', cell);
          }
        }).catch(err => {
          console.error('Failed to load profile in apply page', err);
        }).finally(() => {
          setIsLoadingProfile(false);
        });
      }).catch(() => {
        setIsLoadingProfile(false);
      });
    }
  }, [setValue]);

  const onSubmit = async (data: ApplyFormValues) => {
    try {
      const savedProductId = localStorage.getItem('apply_product_id') || undefined;
      const savedPrincipal = localStorage.getItem('apply_principal');
      const savedTermDays = localStorage.getItem('apply_term_days');

      const principal = savedPrincipal ? Number(savedPrincipal) : 3000;
      const termMonths = savedTermDays ? Math.max(1, Math.ceil(Number(savedTermDays) / 30)) : 3;

      // Call API helper to register borrower and launch simulated application flow
      const appResult = await clientApi.submitApplication({
        tenantId: tenant.id,
        idNumber: data.idNumber,
        firstName: data.firstName,
        surname: data.surname,
        mobile: '+27' + data.cellphone.replace(/^0/, ''),
        email: userProfile?.email || `${data.firstName.toLowerCase()}.${data.surname.toLowerCase()}@example.com`,
        monthlyNet: Number(data.monthlyNet),
        monthlyGross: Number(data.monthlyNet) * 1.3, // approximate gross
        monthlyExpenses: Number(data.monthlyExpenses),
        existingDebtPm: Number(data.existingDebt),
        employerName: data.employerName || 'N/A',
        employmentType: data.incomeSource,
        principal,
        termMonths,
        debitDay: 25,
        bankAccountNo: '1234567890',
        bankName: 'Standard Bank',
        bankBranchCode: '051001',
        productId: savedProductId,
      });

      const loanId = appResult?.loanId;
      const token = typeof window !== 'undefined' ? localStorage.getItem('borrower_token') : null;

      if (loanId && token) {
        const uploadPromises = [];
        if (idFile) {
          const fd = new FormData();
          fd.append('file', idFile);
          fd.append('docType', 'id_document');
          fd.append('loanId', loanId);
          uploadPromises.push(api.post('/api/borrower/portal/upload-doc', fd, {
            headers: { 'Content-Type': 'multipart/form-data', Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug }
          }));
        }
        if (payslipFile) {
          const fd = new FormData();
          fd.append('file', payslipFile);
          fd.append('docType', 'payslip');
          fd.append('loanId', loanId);
          uploadPromises.push(api.post('/api/borrower/portal/upload-doc', fd, {
            headers: { 'Content-Type': 'multipart/form-data', Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug }
          }));
        }
        if (bankStatementFile) {
          const fd = new FormData();
          fd.append('file', bankStatementFile);
          fd.append('docType', 'bank_statement');
          fd.append('loanId', loanId);
          uploadPromises.push(api.post('/api/borrower/portal/upload-doc', fd, {
            headers: { 'Content-Type': 'multipart/form-data', Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug }
          }));
        }

        if (uploadPromises.length > 0) {
          toast.loading('Uploading documents...', { id: 'upload' });
          await Promise.all(uploadPromises);
          toast.success('Documents uploaded successfully!', { id: 'upload' });
        }
      }

      toast.success('Application submitted successfully! Redirecting to dashboard...', { duration: 5000 });
      // Redirect staff/admin to view it or borrower to completion page
      setTimeout(() => {
        window.location.href = '/';
      }, 3000);
    } catch (err) {
      toast.error('Submission failed. Please check your connection.');
    }
  };

  const activeBtnStyle = {
    backgroundColor: pc,
    borderColor: pc,
    color: '#ffffff',
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc]">
      {/* ── Header ── */}
      <header className="sticky top-0 z-50 bg-white border-b border-gray-100 shadow-sm">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            {tenant.logoUrl ? (
              <img
                src={tenant.logoUrl}
                alt={tenant.name}
                className="h-9 w-auto object-contain"
              />
            ) : (
              <>
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-extrabold text-xs"
                  style={{ background: pc }}
                >
                  {tenant.name.substring(0, 2).toUpperCase()}
                </div>
                <span className="font-bold text-base text-[#0B1628]">{tenant.name}</span>
              </>
            )}
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-500">
            <Link href="/" className="hover:text-gray-900 transition-colors">Home</Link>
            <Link href="/#how-it-works" className="hover:text-gray-900 transition-colors">How It Works</Link>
            <Link href="/#why-us" className="hover:text-gray-900 transition-colors">Why Us</Link>
            <Link href="/#about" className="hover:text-gray-900 transition-colors">About</Link>
            <Link href="/#contact" className="hover:text-gray-900 transition-colors">Contact</Link>
            <Link href="/#faq" className="hover:text-gray-900 transition-colors">FAQ</Link>
          </nav>

          {isLoggedIn ? (
            <div className="flex items-center gap-3">
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Signed in as {userProfile?.firstName || 'Client'}
              </span>
              <Link href="/account">
                <button
                  className="px-4 py-2 rounded-full text-white text-xs font-bold uppercase tracking-wider transition-all"
                  style={{ background: pc }}
                >
                  My Account
                </button>
              </Link>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('borrower_token');
                  localStorage.removeItem('borrower_user');
                  window.location.href = '/';
                }}
                className="px-3 py-2 rounded-full border border-gray-200 text-xs font-semibold text-gray-600 hover:text-gray-900"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <Link href="/login">
              <button
                className="px-5 py-2.5 rounded-full text-white text-xs font-bold uppercase tracking-widest transition-all"
                style={{ background: pc }}
              >
                Client Login
              </button>
            </Link>
          )}
        </div>
      </header>

      {/* ── Main content ── */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-12">
        <div className="text-center mb-10">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-semibold text-gray-400 hover:text-gray-600 mb-4 transition-colors">
            <ArrowLeft size={14} /> Back to Home
          </Link>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0B1628] tracking-tight">Complete Application</h1>
          <p className="text-gray-500 text-sm mt-2 max-w-lg mx-auto">
            Please provide accurate information for an instant decision. This is a secure 256-bit encrypted session.
          </p>
        </div>

        {isLoggedIn && portalDashboard ? (
          <SeamlessLoggedInApply tenant={tenant} dashboardData={portalDashboard} />
        ) : isLoggedIn && isLoadingProfile ? (
          <div className="max-w-xl mx-auto bg-white rounded-3xl p-10 border border-gray-100 text-center text-sm text-gray-500">
            Loading your verified profile &amp; NCA S81 affordability engine...
          </div>
        ) : (
        <form 
          onSubmit={handleSubmit(onSubmit, (errs) => {
            console.error('Validation Errors:', errs);
            const firstErr = Object.values(errs)[0];
            if (firstErr?.message) {
              toast.error(String(firstErr.message));
            }
          })} 
          className="space-y-6 max-w-xl mx-auto"
        >
          {/* Card 1: Documents Pre-Check */}
          <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-xl shadow-gray-100/50">
            <div className="flex items-center justify-center gap-2 mb-2 text-gray-400 font-semibold text-xs tracking-wider uppercase">
              <span className="w-8 h-px bg-gray-200"></span>
              <span className="flex items-center gap-1.5"><FileText size={14} /> Documents Pre-Check</span>
              <span className="w-8 h-px bg-gray-200"></span>
            </div>

            <p className="text-gray-500 text-center text-xs font-medium mb-6">
              Please select the required documents to upload:
            </p>

            <div className="space-y-3">
              {[
                { label: 'South African ID Copy', file: idFile, set: setIdFile, desc: 'Green ID book or Smart ID card (both sides)' },
                { label: 'Recent Payslip', file: payslipFile, set: setPayslipFile, desc: 'Most recent payslip (last 3 months)' },
                { label: '3 Months Bank Statements', file: bankStatementFile, set: setBankStatementFile, desc: 'Official statements with income deposits' }
              ].map((item, idx) => (
                <div
                  key={idx}
                  className="w-full flex items-center justify-between p-4 rounded-xl border border-gray-200 text-left text-xs transition-all bg-gray-50/50 hover:border-gray-300"
                >
                  <div className="flex-1 pr-4">
                    <span className="font-bold text-gray-700 block">{item.label}</span>
                    <span className="text-[10px] text-gray-400 block mt-0.5">{item.desc}</span>
                  </div>
                  <div>
                    <label className="relative cursor-pointer">
                      <span 
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-bold transition-all hover:brightness-110 active:scale-95 shadow-sm"
                        style={{ backgroundColor: item.file ? '#10B981' : pc }}
                      >
                        {item.file ? 'Selected ✓' : 'Choose File'}
                      </span>
                      <input 
                        type="file" 
                        className="hidden" 
                        accept="application/pdf,image/*"
                        onChange={(e) => item.set(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            {!allDocsChecked && !isLoggedIn && (
              <div className="text-center text-[10px] text-gray-400 font-semibold tracking-wide uppercase mt-4">
                Please select all 3 files to proceed with application
              </div>
            )}
          </div>

          {/* Card 2: Identity & Contact */}
          {isPreCheckApproved && (
            <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-xl shadow-gray-100/50 animate-fade-in-up">
              <div className="flex items-center justify-center gap-2 mb-6 text-gray-400 font-semibold text-xs tracking-wider uppercase">
                <span className="w-8 h-px bg-gray-200"></span>
                <span className="flex items-center gap-1.5"><User size={14} /> Identity &amp; Contact</span>
                <span className="w-8 h-px bg-gray-200"></span>
              </div>

              {isLoggedIn && (
                <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-100 flex items-center gap-3 text-xs text-emerald-800 font-semibold mb-6 justify-center">
                  <CheckCircle className="text-emerald-600 flex-shrink-0" size={16} />
                  <span>Connected Account Verified. You can review or edit details below.</span>
                </div>
              )}

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">First Name</label>
                    <input
                      {...register('firstName')}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium placeholder-gray-300 focus:outline-none focus:border-gray-400"
                      placeholder="John"
                    />
                    {errors.firstName && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.firstName.message}</p>}
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Last Name</label>
                    <input
                      {...register('surname')}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium placeholder-gray-300 focus:outline-none focus:border-gray-400"
                      placeholder="Doe"
                    />
                    {errors.surname && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.surname.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">South African ID Number</label>
                    <input
                      {...register('idNumber')}
                      maxLength={13}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium placeholder-gray-300 focus:outline-none focus:border-gray-400"
                      placeholder="e.g. 8910125000085"
                    />
                    {errors.idNumber && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.idNumber.message}</p>}
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Date of Birth</label>
                    <input
                      type="date"
                      {...register('dateOfBirth')}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium focus:outline-none focus:border-gray-400"
                    />
                    {errors.dateOfBirth && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.dateOfBirth.message}</p>}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Cellphone Number</label>
                  <div className="flex rounded-xl overflow-hidden border border-gray-200">
                    <span className="bg-gray-50 border-r border-gray-200 px-4 py-3 text-xs font-medium text-gray-500 select-none">+27</span>
                    <input
                      type="tel"
                      {...register('cellphone')}
                      className="w-full px-4 py-3 text-xs font-medium focus:outline-none"
                      placeholder="821234567"
                    />
                  </div>
                  {errors.cellphone && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.cellphone.message}</p>}
                </div>
              </div>
            </div>
          )}

          {/* Card 3: Financial Profile */}
          {isPreCheckApproved && (
            <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-xl shadow-gray-100/50 animate-fade-in-up">
              <div className="flex items-center justify-center gap-2 mb-6 text-gray-400 font-semibold text-xs tracking-wider uppercase">
                <span className="w-8 h-px bg-gray-200"></span>
                <span className="flex items-center gap-1.5"><DollarSign size={14} /> Financial Profile</span>
                <span className="w-8 h-px bg-gray-200"></span>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Income Source</label>
                    <select
                      {...register('incomeSource')}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium bg-white focus:outline-none focus:border-gray-400"
                    >
                      <option value="">Select Source</option>
                      <option value="Employed">Employed</option>
                      <option value="Self-Employed">Self-Employed</option>
                      <option value="Contract">Contract</option>
                      <option value="Other">Other</option>
                    </select>
                    {errors.incomeSource && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.incomeSource.message}</p>}
                  </div>
                  
                  {(incomeSourceValue === 'Employed' || incomeSourceValue === 'Contract') ? (
                    <div>
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Employer Name</label>
                      <input
                        {...register('employerName')}
                        className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium placeholder-gray-300 focus:outline-none focus:border-gray-400"
                        placeholder="Company name"
                      />
                      {errors.employerName && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.employerName.message}</p>}
                    </div>
                  ) : (
                    <div className="hidden sm:block"></div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Monthly Net Income (R)</label>
                    <input
                      type="number"
                      {...register('monthlyNet')}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium placeholder-gray-300 focus:outline-none focus:border-gray-400"
                      placeholder="e.g. 15000"
                    />
                    {errors.monthlyNet && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.monthlyNet.message}</p>}
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Monthly Expenses (R)</label>
                    <input
                      type="number"
                      {...register('monthlyExpenses')}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium placeholder-gray-300 focus:outline-none focus:border-gray-400"
                      placeholder="e.g. 5000"
                    />
                    {errors.monthlyExpenses && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.monthlyExpenses.message}</p>}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Existing Monthly Debt Repayments (R)</label>
                  <input
                    type="number"
                    {...register('existingDebt')}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-medium placeholder-gray-300 focus:outline-none focus:border-gray-400"
                    placeholder="e.g. 2000"
                  />
                  {errors.existingDebt && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.existingDebt.message}</p>}
                </div>


                <div className="pt-2">
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Debt Review Status</label>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setValue('debtReview', 'yes', { shouldValidate: true })}
                      className="flex-1 py-3 border border-gray-200 rounded-xl text-xs font-semibold shadow-sm transition-all"
                      style={debtReviewValue === 'yes' ? activeBtnStyle : {}}
                    >
                      Yes, Under Review
                    </button>
                    <button
                      type="button"
                      onClick={() => setValue('debtReview', 'no', { shouldValidate: true })}
                      className="flex-1 py-3 border border-gray-200 rounded-xl text-xs font-semibold shadow-sm transition-all"
                      style={debtReviewValue === 'no' ? activeBtnStyle : {}}
                    >
                      No, I am not
                    </button>
                  </div>
                  {errors.debtReview && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.debtReview.message}</p>}
                </div>
              </div>
            </div>
          )}

          {/* Card 4: Verification & Legal */}
          {isPreCheckApproved && (
            <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-xl shadow-gray-100/50 animate-fade-in-up">
              <div className="flex items-center justify-center gap-2 mb-6 text-gray-400 font-semibold text-xs tracking-wider uppercase">
                <span className="w-8 h-px bg-gray-200"></span>
                <span className="flex items-center gap-1.5"><ShieldCheck size={14} /> Verification &amp; Legal</span>
                <span className="w-8 h-px bg-gray-200"></span>
              </div>

              <div className="space-y-4">
                {[
                  { id: 'agreeTerms', label: 'I have read and agree to the ', linkText: 'Terms & Conditions', href: '/terms' },
                  { id: 'agreePrivacy', label: 'I accept the ', linkText: 'Privacy Policy', href: '/privacy' },
                  { id: 'agreePopia', label: 'I consent to the collection and processing of my personal and credit data in accordance with ', linkText: 'POPIA', href: '/popia' }
                ].map((item) => {
                  const val = watch(item.id as any);
                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        onClick={() => setValue(item.id as any, !val, { shouldValidate: true })}
                        className="flex items-start gap-3 text-left"
                      >
                        <div
                          className="w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 mt-0.5"
                          style={val ? { background: pc, borderColor: pc } : { borderColor: '#d1d5db' }}
                        >
                          {val && <Check size={12} className="text-white font-extrabold" />}
                        </div>
                        <span className="text-xs text-gray-500 font-medium leading-relaxed select-none">
                          {item.label}
                          <a href={item.href} target="_blank" className="font-bold underline" style={{ color: pc }}>{item.linkText}</a>.
                        </span>
                      </button>
                      {errors[item.id as keyof ApplyFormValues] && (
                        <p className="text-[10px] text-red-500 font-bold mt-1 ml-8">{(errors as any)[item.id].message}</p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Submit Button */}
              <div className="mt-8">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 rounded-full text-white font-black text-xs uppercase tracking-widest shadow-lg transition-all hover:brightness-105 active:scale-95 disabled:opacity-50"
                  style={{ background: pc }}
                >
                  {isSubmitting ? 'Submitting Application...' : 'Proceed to Apply'}
                </button>
                <div className="text-center text-[10px] text-gray-400 font-semibold tracking-widest uppercase mt-4">
                  {tenant.slug} · South Africa · Secure Finance
                </div>
              </div>
            </div>
          )}
        </form>
        )}
      </main>

      {/* ── Footer ── */}
      <footer className="text-gray-400 border-t border-[#1a2a42]" style={{ background: '#0B1628' }}>
        <div className="max-w-6xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-3 gap-10">
          <div>
            {tenant.logoUrl ? (
              <img
                src={tenant.logoUrl}
                alt={tenant.name}
                className="h-9 w-auto object-contain mb-4"
              />
            ) : (
              <div className="flex items-center gap-2.5 mb-4">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-extrabold text-xs"
                  style={{ background: pc }}
                >
                  {tenant.name.substring(0, 2).toUpperCase()}
                </div>
                <span className="text-white font-bold text-base">{tenant.name}</span>
              </div>
            )}
            <p className="text-xs leading-relaxed mb-5" style={{ color: '#7b8ba6' }}>
              We are helping individuals and small businesses move forward with dignity, confidence, and financial stability.
            </p>
            <div className="space-y-1 text-[11px]" style={{ color: '#7b8ba6' }}>
              <div><span className="font-semibold text-gray-300">Monday - Friday:</span> 8am - 5pm</div>
              <div><span className="font-semibold text-gray-300">Saturday:</span> 8am - 1pm</div>
            </div>
            <div className="flex gap-3 mt-4">
              <a href="#" className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-gray-400 hover:text-white hover:border-gray-400 transition-colors">
                <Phone size={13} />
              </a>
              <a href="#" className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-gray-400 hover:text-white hover:border-gray-400 transition-colors">
                <Mail size={13} />
              </a>
            </div>
          </div>

          <div>
            <h4 className="text-white font-bold text-xs uppercase tracking-wider mb-4">Quick Links</h4>
            <div className="space-y-2.5">
              {['Apply Now', 'How it works', 'FAQs', 'Contact Us', 'About Us'].map((link) => (
                <a
                  key={link}
                  href="#"
                  className="block text-xs hover:text-white transition-colors"
                  style={{ color: pc }}
                >
                  {link}
                </a>
              ))}
            </div>
          </div>

          <div>
            <h4 className="text-white font-bold text-xs uppercase tracking-wider mb-4">Regulatory &amp; Legal</h4>
            <p className="text-xs mb-4" style={{ color: '#7b8ba6' }}>
              {tenant.name} (Pty) Ltd is a company duly incorporated and registered under the laws of South Africa.
            </p>
            <div className="space-y-3">
              <div className="rounded-lg p-3" style={{ background: '#111D32', border: '1px solid #1a2a42' }}>
                <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#5a6b82' }}>Company Registration</div>
                <div className="text-white font-bold text-xs font-mono">2025/896219/07</div>
              </div>
              <div className="rounded-lg p-3" style={{ background: '#111D32', border: '1px solid #1a2a42' }}>
                <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#5a6b82' }}>NCR Registration</div>
                <div className="text-white font-bold text-xs font-mono">{tenant.ncrNumber || 'NCRCP21572'}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#1a2a42] py-4 px-6 text-center text-[10px]" style={{ color: '#5a6b82' }}>
          © {new Date().getFullYear()} {tenant.name} (Pty) Ltd. All Rights Reserved.
        </div>
      </footer>
    </div>
  );
}
