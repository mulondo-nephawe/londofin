'use client';

import { useState, useEffect, useRef } from 'react';
import { useTenant } from '@/contexts/tenant-context';
import { SiteHeader, SiteFooter } from '@/components/site-chrome';
import { Shield, Clock, X, CheckCircle, FileText, Landmark, Calendar, User, ArrowRight, LogOut } from 'lucide-react';
import { api } from '@/lib/api';
import { uploadBorrowerDocument, DOC_TYPE_LABELS } from '@/lib/upload';
import { useRouter } from 'next/navigation';
import { SessionTimeoutWatcher } from '@/components/auth/SessionTimeoutWatcher';
import toast from 'react-hot-toast';

export default function AccountPage() {
  const tenant = useTenant();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'credit' | 'history' | 'documents' | 'bank'>('credit');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<any>(null);
  
  // Timer state for cooling off countdown
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  const [coolingActive, setCoolingActive] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const primaryColor = tenant.primaryColor || '#00B4D8';

  const [settlementQuote, setSettlementQuote] = useState<any>(null);
  const [isSettlementOpen, setIsSettlementOpen] = useState(false);
  const [loadingSettlement, setLoadingSettlement] = useState(false);

  const [linkingStitch, setLinkingStitch] = useState(false);
  const [showStitchModal, setShowStitchModal] = useState(false);

  const handleStitchLink = () => {
    setShowStitchModal(true);
  };

  const completeStitchLink = async () => {
    setLinkingStitch(true);
    try {
      const token = localStorage.getItem('borrower_token');
      // Call backend route to complete LinkPay OAuth simulation
      await api.post('/api/mandates/stitch/link', {
        loanId: data.activeLoan.id,
        borrowerId: data.borrower.id,
        authorizationCode: `mock_auth_code_${Date.now()}`,
        redirectUri: window.location.origin + '/stitch-callback'
      }, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      // Refresh dashboard data
      const res = await api.get('/api/borrower/portal/dashboard', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      setData(res.data);
      setShowStitchModal(false);
      toast.success('Bank account linked successfully.');
    } catch (err: any) {
      console.error(err);
      toast.error(err.response?.data?.error || 'Bank linking failed. Please try again.');
    } finally {
      setLinkingStitch(false);
    }
  };

  const fetchSettlementQuote = async () => {
    setLoadingSettlement(true);
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.get(`/api/borrower/portal/loans/${activeLoan.id}/settlement-quote`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'x-tenant-slug': tenant.slug
        }
      });
      setSettlementQuote(res.data);
      setIsSettlementOpen(true);
    } catch (err) {
      console.error(err);
      toast.error('Could not retrieve settlement quote. Please try again.');
    } finally {
      setLoadingSettlement(false);
    }
  };

  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);
  const [draggingDoc, setDraggingDoc] = useState<string | null>(null);

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [bankName, setBankName] = useState('');
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [bankBranchCode, setBankBranchCode] = useState('');
  const [employerName, setEmployerName] = useState('');
  const [monthlyNet, setMonthlyNet] = useState('');
  const [updatingProfile, setUpdatingProfile] = useState(false);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingProfile(true);
    try {
      const token = localStorage.getItem('borrower_token');
      await api.post('/api/borrower/portal/update-profile', {
        bankName,
        bankAccountNo,
        bankBranchCode,
        employerName,
        monthlyNet: monthlyNet ? Number(monthlyNet) : null
      }, {
        headers: {
          Authorization: `Bearer ${token}`,
          'x-tenant-slug': tenant.slug
        }
      });

      // Refresh dashboard data
      const res = await api.get('/api/borrower/portal/dashboard', {
        headers: {
          Authorization: `Bearer ${token}`,
          'x-tenant-slug': tenant.slug
        }
      });
      setData(res.data);
      setIsEditingProfile(false);
      toast.success('Profile and banking details saved successfully.');
    } catch (err: any) {
      console.error(err);
      toast.error(err.response?.data?.error || 'Failed to update details. Please try again.');
    } finally {
      setUpdatingProfile(false);
    }
  };

  const uploadDocFile = async (
    file: File,
    docType: 'id_document' | 'proof_of_residence' | 'payslip' | 'bank_statement'
  ) => {
    const token = localStorage.getItem('borrower_token');
    const label = DOC_TYPE_LABELS[docType] || 'Document';
    const toastId = `account-upload-${docType}`;

    setUploadingDoc(docType);
    try {
      await uploadBorrowerDocument({
        file,
        docType,
        tenantSlug: tenant.slug,
        loanId: activeLoan?.id || null,
        onProgress: (msg) => toast.loading(msg, { id: toastId }),
      });

      const res = await api.get('/api/borrower/portal/dashboard', {
        headers: {
          Authorization: `Bearer ${token}`,
          'x-tenant-slug': tenant.slug
        }
      });
      setData(res.data);
      toast.success(`${label} uploaded successfully and queued for verification.`, {
        id: toastId,
        duration: 4500,
      });
    } catch (err: any) {
      console.error(err);
      const errMsg =
        err?.response?.data?.error ||
        (err?.response?.status === 413
          ? `${label} is too large. Please upload a PDF under 15 MB.`
          : err?.message || `Could not upload ${label}. Please try again.`);
      toast.error(errMsg, { id: toastId, duration: 6000 });
    } finally {
      setUploadingDoc(null);
    }
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    docType: 'id_document' | 'proof_of_residence' | 'payslip' | 'bank_statement'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadDocFile(file, docType);
    e.target.value = '';
  };

  const handleFileDrop = async (
    e: React.DragEvent<HTMLDivElement>,
    docType: 'id_document' | 'proof_of_residence' | 'payslip' | 'bank_statement'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingDoc(null);
    const file = e.dataTransfer.files?.[0];
    if (!file || uploadingDoc !== null) return;
    await uploadDocFile(file, docType);
  };

  // Logout handler
  const handleLogout = () => {
    localStorage.removeItem('borrower_token');
    localStorage.removeItem('borrower_user');
    router.push('/login');
    router.refresh();
  };

  useEffect(() => {
    const token = localStorage.getItem('borrower_token');
    if (!token) {
      router.push('/login');
      return;
    }

    const fetchData = async () => {
      try {
        const res = await api.get('/api/borrower/portal/dashboard', {
          headers: {
            Authorization: `Bearer ${token}`,
            'x-tenant-slug': tenant.slug
          }
        });
        setData(res.data);
        const b = res.data.borrower;
        if (b) {
          setBankName(b.bankDetails?.bankName || '');
          setBankAccountNo(b.bankDetails?.accountNumber || '');
          setBankBranchCode(b.bankDetails?.branchCode || '');
          setEmployerName(b.employer || '');
          setMonthlyNet(b.netIncome ? String(b.netIncome) : '');
        }
      } catch (err: any) {
        console.error(err);
        if (err.response?.status === 401 || err.response?.status === 403) {
          handleLogout();
        } else {
          setError('Failed to load dashboard data. Please try again.');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [tenant.slug]);

  // Set up cooling-off countdown timer
  useEffect(() => {
    if (data?.coolingOffExpiresAt) {
      setCoolingActive(true);
      
      const updateTimer = () => {
        const diff = +new Date(data.coolingOffExpiresAt) - +new Date();
        if (diff <= 0) {
          setCoolingActive(false);
          if (timerRef.current) clearInterval(timerRef.current);
          return;
        }

        setTimeLeft({
          days: Math.floor(diff / (1000 * 60 * 60 * 24)),
          hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
          minutes: Math.floor((diff / 1000 / 60) % 60),
          seconds: Math.floor((diff / 1000) % 60)
        });
      };

      updateTimer();
      timerRef.current = setInterval(updateTimer, 1000);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [data?.coolingOffExpiresAt]);

  const [savedDraft, setSavedDraft] = useState<any>(null);
  const [selectedDocLoanId, setSelectedDocLoanId] = useState<string>('');
  const [docLoading, setDocLoading] = useState(false);
  const [signOtp, setSignOtp] = useState('');
  const [signOtpSent, setSignOtpSent] = useState(false);
  const [signOtpChannel, setSignOtpChannel] = useState<'SMS' | 'EMAIL'>('SMS');
  const [signingContract, setSigningContract] = useState(false);

  const { borrower, activeLoan, history, documentStatus, coolingOff, paidUpLetters = [] } = data || {};
  const allClientLoans: any[] = Array.isArray(history) ? history : [];

  useEffect(() => {
    if (!selectedDocLoanId && allClientLoans.length > 0) {
      setSelectedDocLoanId(allClientLoans[0].id);
    }
  }, [allClientLoans, selectedDocLoanId]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('londofin_draft_loan');
      if (raw) setSavedDraft(JSON.parse(raw));
    } catch {
      // ignore
    }
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f8fafc]">
        <SiteHeader />
        <div className="flex-grow flex flex-col items-center justify-center py-20">
          <div className="w-12 h-12 rounded-full border-4 border-gray-200 border-t-sky-500 animate-spin mb-4" style={{ borderTopColor: primaryColor }}></div>
          <p className="text-gray-500 text-sm font-semibold">Loading account profile...</p>
        </div>
        <SiteFooter />
      </div>
    );
  }

  const openHtmlInNewTab = (html: string) => {
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } else {
      toast.error('Please allow pop-ups in your browser to view and print your statement.');
    }
  };

  const handleViewContract = async (loanId: string) => {
    setDocLoading(true);
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.get(`/api/borrower/portal/loans/${loanId}/contract`, {
        headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug },
        responseType: 'text',
      });
      openHtmlInNewTab(res.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not load contract.');
    } finally {
      setDocLoading(false);
    }
  };

  const handleRequestSignOtp = async (loanId: string) => {
    setSigningContract(true);
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.post(
        `/api/borrower/portal/loans/${loanId}/request-sign-otp`,
        { channel: signOtpChannel },
        { headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug } }
      );
      setSignOtpSent(true);
      toast.success(res.data?.message || `6-digit signing code sent via ${signOtpChannel}.`, { duration: 7000 });
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not send signing code.');
    } finally {
      setSigningContract(false);
    }
  };

  const handleSignContract = async (loanId: string) => {
    if (!signOtp.trim()) {
      toast.error('Please enter the 6-digit signing code first.');
      return;
    }
    setSigningContract(true);
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.post(
        `/api/borrower/portal/loans/${loanId}/sign-contract`,
        {
          code: signOtp.trim(),
          fullNameConfirm: `${borrower?.firstName || ''} ${borrower?.surname || ''}`.trim(),
        },
        { headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug } }
      );
      toast.success(res.data?.message || 'Loan agreement signed and archived successfully.');
      const refreshed = await api.get('/api/borrower/portal/dashboard', {
        headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug },
      });
      setData(refreshed.data);
      setSignOtp('');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not verify signing code.');
    } finally {
      setSigningContract(false);
    }
  };

  const handleAuthorizeMandate = async (loanId: string) => {
    if (!bankName.trim() || !bankAccountNo.trim()) {
      toast.error('Please enter your bank name and bank account number first.');
      return;
    }
    setSigningContract(true);
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.post(
        `/api/borrower/portal/loans/${loanId}/authorize-mandate`,
        {
          bankName: bankName.trim(),
          bankAccountNo: bankAccountNo.trim(),
          bankBranchCode: bankBranchCode.trim() || '250655',
        },
        { headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug } }
      );
      toast.success(res.data?.message || 'DebiCheck mandate authenticated! Your loan is cleared for EFT payout.');
      const refreshed = await api.get('/api/borrower/portal/dashboard', {
        headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug },
      });
      setData(refreshed.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not authorize DebiCheck mandate.');
    } finally {
      setSigningContract(false);
    }
  };

  const handleRequestStatement = async (loanId?: string) => {
    const targetId = loanId || selectedDocLoanId || allClientLoans[0]?.id;
    if (!targetId) {
      toast.error('No loan found on your account yet.');
      return;
    }
    setDocLoading(true);
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.get(`/api/borrower/portal/loans/${targetId}/statement`, {
        headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug },
        responseType: 'text',
      });
      openHtmlInNewTab(res.data);
      toast.success('Official Statement of Account generated.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not generate Statement of Account.');
    } finally {
      setDocLoading(false);
    }
  };

  const handleRequestPaidUpLetter = async (loanId?: string, explicitPaidUpId?: string) => {
    setDocLoading(true);
    try {
      const token = localStorage.getItem('borrower_token');
      let paidUpId = explicitPaidUpId;
      if (!paidUpId) {
        const targetId = loanId || selectedDocLoanId || allClientLoans[0]?.id;
        if (!targetId) {
          toast.error('Select a loan first.');
          return;
        }
        const gen = await api.post(
          `/api/borrower/portal/loans/${targetId}/paidup`,
          {},
          { headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug } }
        );
        paidUpId = gen.data?.id;
      }
      if (!paidUpId) return;
      const docRes = await api.get(`/api/borrower/portal/paidup/${paidUpId}/document`, {
        headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug },
        responseType: 'text',
      });
      openHtmlInNewTab(docRes.data);
      toast.success('Official Paid-Up Letter generated.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Paid-Up Letter is only available for settled loans.');
    } finally {
      setDocLoading(false);
    }
  };

  const missingLoanDocs = activeLoan
    ? !activeLoan.idDocumentS3 || !activeLoan.payslipS3 || !activeLoan.bankStatementS3
    : false;
  const loanStatusLabel = !activeLoan
    ? coolingOff?.isLocked
      ? '30-Day Wait Period'
      : savedDraft
      ? 'Saved Application'
      : 'No Active Loan'
    : activeLoan.status === 'PENDING'
    ? missingLoanDocs
      ? 'Documents Needed'
      : 'Being Checked'
    : activeLoan.status === 'APPROVED'
    ? 'Approved — Ready to Sign'
    : activeLoan.status === 'ACTIVE' || activeLoan.status === 'DISBURSED'
    ? 'Active Loan'
    : activeLoan.status;

  const handleDeclineApprovedOffer = async () => {
    if (!activeLoan) return;
    if (
      !window.confirm(
        'Are you sure you want to decline this approved credit offer? Under our anti-fraud policy, declining an approved loan triggers a 30-day (1-month) cooling-off period before you can reapply.'
      )
    ) {
      return;
    }
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.post(
        `/api/borrower/portal/loans/${activeLoan.id}/decline-offer`,
        {},
        { headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug } }
      );
      toast.success(res.data?.message || 'Approved offer cancelled. 30-day cooling-off applied.');
      const refreshed = await api.get('/api/borrower/portal/dashboard', {
        headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug },
      });
      setData(refreshed.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not cancel approved offer.');
    }
  };

  const handleWithdrawPendingLoan = async (loanId: string, loanRef: string) => {
    if (
      !window.confirm(
        `Cancel and withdraw this pending loan (${loanRef})? Your profile and uploaded documents will stay saved.`
      )
    ) {
      return;
    }
    try {
      const token = localStorage.getItem('borrower_token');
      const res = await api.post(
        `/api/borrower/portal/loans/${loanId}/withdraw`,
        {},
        { headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug } }
      );
      toast.success(res.data?.message || `Application ${loanRef} withdrawn successfully.`);
      const refreshed = await api.get('/api/borrower/portal/dashboard', {
        headers: { Authorization: `Bearer ${token}`, 'x-tenant-slug': tenant.slug },
      });
      setData(refreshed.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not withdraw application. Please try again.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc]">
      <SiteHeader />

      <main className="flex-grow max-w-6xl w-full mx-auto px-6 py-12">
        {/* Page Title & Profile Summary Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-[#0B1628] tracking-tight">
              Personal account
            </h1>
            <p className="text-gray-500 text-sm mt-1">
              Welcome back, <span className="font-semibold text-gray-700">{borrower?.firstName} {borrower?.surname}</span>
              {borrower?.idNumber ? <span className="ml-2 font-mono text-xs text-gray-400">· ID {borrower.idNumber}</span> : null}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {!activeLoan && !coolingOff?.isLocked && (
              <button
                onClick={() => router.push('/apply')}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white transition-all hover:opacity-90"
                style={{ backgroundColor: primaryColor }}
              >
                <span>New Loan Application</span>
                <ArrowRight size={14} />
              </button>
            )}
            <button
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-gray-200 rounded-xl text-xs font-semibold text-gray-500 hover:text-red-500 hover:border-red-200 transition-all bg-white"
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Simple Customer-Friendly Account Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Loan Status</div>
            <div className="mt-1.5 text-base font-extrabold text-[#0B1628] flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  activeLoan?.status === 'ACTIVE' || activeLoan?.status === 'DISBURSED'
                    ? 'bg-emerald-500'
                    : coolingOff?.isLocked
                    ? 'bg-red-500'
                    : activeLoan
                    ? 'bg-amber-500'
                    : 'bg-gray-400'
                }`}
              />
              {loanStatusLabel}
            </div>
            <div className="text-[11px] text-gray-500 mt-1">
              {activeLoan?.loanRef ? `Ref: ${activeLoan.loanRef}` : 'Apply anytime in minutes'}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
              {activeLoan?.status === 'ACTIVE' ? 'Balance Left to Pay' : 'Loan Amount'}
            </div>
            <div className="mt-1.5 text-xl font-extrabold font-mono text-[#0B1628]">
              R {Number(activeLoan?.outstandingBalance || activeLoan?.principalAmount || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-gray-500 mt-1">NCR regulated fair rates</div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Monthly Payment</div>
            <div className="mt-1.5 text-xl font-extrabold font-mono text-[#0B1628]">
              {activeLoan?.instalmentAmount
                ? `R ${Number(activeLoan.instalmentAmount).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`
                : '—'}
            </div>
            <div className="text-[11px] text-gray-500 mt-1">
              {activeLoan?.termMonths ? `Over ${activeLoan.termMonths} months` : 'Choose 3, 6, or 12 months'}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Your Documents</div>
            <div className="mt-1.5 text-base font-extrabold text-[#0B1628] flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${documentStatus?.documentsValid ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {documentStatus?.documentsValid ? 'Up to Date' : 'Needed'}
            </div>
            <div className="text-[11px] text-gray-500 mt-1">
              {documentStatus?.documentsValid
                ? `Valid for ${documentStatus.daysRemaining} more days`
                : 'ID, payslip & bank statements'}
            </div>
          </div>
        </div>

        {/* Saved Incomplete Loan Draft Banner */}
        {!activeLoan && savedDraft && !coolingOff?.isLocked && (
          <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <div>
              <strong>Incomplete Loan Application Saved:</strong> You started an application for{' '}
              <span className="font-mono font-bold">R {Number(savedDraft.principal || 0).toLocaleString('en-ZA')}</span>{' '}
              ({savedDraft.selectedTerm || 6} months). Your progress has been preserved so you can finish seamlessly.
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('londofin_draft_loan');
                  setSavedDraft(null);
                }}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Discard Draft
              </button>
              <button
                type="button"
                onClick={() => router.push('/apply')}
                className="rounded-lg px-3.5 py-1.5 text-xs font-bold text-white"
                style={{ backgroundColor: primaryColor }}
              >
                Resume Application →
              </button>
            </div>
          </div>
        )}

        {/* Approved Offer Decline Action (Triggers 30-Day Anti-Fraud Cooling-Off) */}
        {activeLoan?.status === 'APPROVED' && (
          <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <div>
              <strong>Credit Offer Approved ({activeLoan.loanRef}):</strong> Complete your contract signature &amp;
              DebiCheck mandate below to receive funds. Declining an approved offer triggers a 30-day anti-fraud cooling-off period.
            </div>
            <button
              type="button"
              onClick={handleDeclineApprovedOffer}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
            >
              Decline Approved Offer
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 mb-8 border-b border-gray-200 pb-3">
          {[
            { id: 'credit', label: 'My Loan' },
            { id: 'history', label: 'Loan History' },
            { id: 'documents', label: 'My Documents' },
            { id: 'bank', label: 'Bank Account' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className="px-5 py-2 text-sm font-semibold rounded-lg transition-all focus:outline-none"
              style={{
                background: activeTab === tab.id ? `${primaryColor}12` : 'transparent',
                color: activeTab === tab.id ? primaryColor : '#64748B'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Credit */}
        {activeTab === 'credit' && (
          <div className="space-y-8 animate-fade-in-up">
            {/* Case A: Declined with Cooling Off Timer */}
            {coolingActive ? (
              <div className="flex flex-col items-center justify-center py-14 px-6 bg-white rounded-2xl border border-gray-100 shadow-xl max-w-xl mx-auto text-center">
                {/* Purple Circular Cross Icon */}
                <div className="w-16 h-16 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center mb-6">
                  <X size={32} strokeWidth={2.5} />
                </div>

                <h2 className="text-2xl font-extrabold text-[#0B1628] mb-2 leading-tight">
                  Unfortunately your application was declined
                </h2>
                
                <p className="text-gray-400 text-sm mb-8 max-w-sm">
                  We calculate loan offers based on credit history and bank transaction affordability metrics. You can re-apply once your cooling-off period ends.
                </p>

                <p className="text-xs uppercase tracking-widest text-gray-400 font-semibold mb-4">
                  You can apply for a new loan in
                </p>

                {/* Countdown Timers */}
                <div className="flex gap-4">
                  {[
                    { val: timeLeft.days, unit: 'Days' },
                    { val: timeLeft.hours, unit: 'Hours' },
                    { val: timeLeft.minutes, unit: 'Minutes' }
                  ].map((t, idx) => (
                    <div key={idx} className="flex flex-col items-center">
                      <div className="w-16 py-3.5 bg-gray-50 rounded-xl border border-gray-100 font-extrabold text-2xl text-[#0B1628] shadow-sm">
                        {t.val.toString().padStart(2, '0')}
                      </div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mt-2">
                        {t.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : activeLoan ? (
              /* Case B: Active Loan Details Dashboard */
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Main Loan Info Panel */}
                <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-xl p-8 space-y-6">
                  <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                    <div>
                      <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                        Loan Reference
                      </span>
                      <h3 className="text-lg font-bold text-[#0B1628]">
                        {activeLoan.loanRef}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold"
                         style={{
                           background: activeLoan.status === 'ACTIVE' || activeLoan.status === 'DISBURSED' ? '#ECFDF5' : '#FEF3C7',
                           color: activeLoan.status === 'ACTIVE' || activeLoan.status === 'DISBURSED' ? '#059669' : '#D97706'
                         }}>
                      <div className="w-1.5 h-1.5 rounded-full"
                           style={{
                             background: activeLoan.status === 'ACTIVE' || activeLoan.status === 'DISBURSED' ? '#10B981' : '#F59E0B'
                           }} />
                      {activeLoan.status}
                    </div>
                  </div>

                  {activeLoan.status === 'PENDING' ? (
                    <div className="py-6 space-y-6">
                      <div className="text-center pb-4">
                        <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center mx-auto mb-3">
                          <Clock size={24} className="animate-pulse" />
                        </div>
                        <h4 className="text-lg font-bold text-[#0B1628]">Application Under Active Review</h4>
                        <p className="text-xs text-gray-400 max-w-md mx-auto mt-1">
                          Our verification team is currently reviewing your application and uploaded documents.
                        </p>
                        <div className="mt-4">
                          <button
                            type="button"
                            onClick={() => handleWithdrawPendingLoan(activeLoan.id, activeLoan.loanRef)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <X size={13} />
                            Cancel / Withdraw Loan
                          </button>
                        </div>
                      </div>

                      {/* Visual Timeline steps */}
                      <div className="max-w-md mx-auto relative border-l-2 border-gray-100 ml-6 pl-6 space-y-6 text-left py-2">
                        {/* Step 1 */}
                        <div className="relative">
                          <div className="absolute -left-[31px] top-0.5 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center shadow-sm">
                            <div className="w-1.5 h-1.5 rounded-full bg-white" />
                          </div>
                          <div>
                            <h5 className="text-xs font-bold text-gray-700">Step 1: Application Received</h5>
                            <p className="text-[10px] text-gray-400 mt-0.5">Your application request has been logged successfully.</p>
                          </div>
                        </div>

                        {/* Step 2 */}
                        <div className="relative">
                          <div className="absolute -left-[31px] top-0.5 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center shadow-sm">
                            <div className="w-1.5 h-1.5 rounded-full bg-white" />
                          </div>
                          <div>
                            <h5 className="text-xs font-bold text-gray-700">Step 2: ID & Bureau Verification</h5>
                            <p className="text-[10px] text-gray-400 mt-0.5">SA ID and credit bureau data checked via Home Affairs & POPIA consent.</p>
                          </div>
                        </div>

                        {/* Step 3 */}
                        <div className="relative">
                          <div className="absolute -left-[31px] top-0.5 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center shadow-sm">
                            <div className="w-1.5 h-1.5 rounded-full bg-white" />
                          </div>
                          <div>
                            <h5 className="text-xs font-bold text-gray-700">Step 3: Income Affordability Scan</h5>
                            <p className="text-[10px] text-gray-400 mt-0.5">Verification of income source, service plan, and debt review status resolved.</p>
                          </div>
                        </div>

                        {/* Step 4 */}
                        <div className="relative">
                          <div 
                            className="absolute -left-[31px] top-0.5 w-4 h-4 rounded-full border-2 border-white flex items-center justify-center shadow-sm animate-pulse"
                            style={{ backgroundColor: primaryColor }}
                          >
                            <div className="w-1.5 h-1.5 rounded-full bg-white" />
                          </div>
                          <div>
                            <h5 className="text-xs font-bold text-[#0B1628]">Step 4: Underwriting Decision Engine</h5>
                            <p className="text-[10px] text-gray-400 mt-0.5">Decision engine is processing final credit calculation parameters.</p>
                          </div>
                        </div>
                      </div>

                      {/* Required Documents Section */}
                      <div className="pt-6 border-t border-gray-100">
                        <h4 className="text-sm font-bold text-[#0B1628] mb-2">Required Documents Upload</h4>
                        <p className="text-xs text-gray-500 mb-4">
                          Please upload all necessary documents below to finalize your loan approval process. Allowed formats: PDF, JPEG, PNG (Max 10MB).
                        </p>
                        <div className="space-y-3">
                          {[
                            {
                              type: 'id_document' as const,
                              label: 'South African ID Copy',
                              description: 'Green ID book or Smart ID card (both sides)',
                              uploaded: !!activeLoan.idDocumentS3,
                            },
                            {
                              type: 'payslip' as const,
                              label: 'Recent Payslip',
                              description: 'Most recent payslip (last 3 months)',
                              uploaded: !!activeLoan.payslipS3,
                            },
                            {
                              type: 'bank_statement' as const,
                              label: '3 Months Bank Statements',
                              description: 'Official bank statements showing regular income deposits',
                              uploaded: !!activeLoan.bankStatementS3,
                            },
                          ].map((doc) => (
                            <div key={doc.type} className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-100 text-sm">
                              <div className="flex-1 pr-4">
                                <span className="font-semibold text-gray-700 block text-xs">{doc.label}</span>
                                <span className="text-[10px] text-gray-400 block mt-0.5">{doc.description}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                {doc.uploaded && (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-600 text-xs font-bold border border-emerald-100">
                                    <CheckCircle size={14} />
                                    <span>Uploaded</span>
                                  </span>
                                )}
                                <label className="relative cursor-pointer">
                                  <span
                                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-bold transition-all hover:brightness-110 active:scale-95 shadow-sm"
                                    style={{ backgroundColor: doc.uploaded ? '#111111' : primaryColor }}
                                  >
                                    {uploadingDoc === doc.type
                                      ? 'Uploading...'
                                      : doc.uploaded
                                      ? 'Replace'
                                      : 'Upload'}
                                  </span>
                                  <input
                                    type="file"
                                    className="hidden"
                                    accept="application/pdf,image/*"
                                    disabled={uploadingDoc !== null}
                                    onChange={(e) => handleFileUpload(e, doc.type)}
                                  />
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : activeLoan.status === 'APPROVED' ? (
                    <div className="py-6 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                            <FileText size={22} />
                          </div>
                          <div>
                            <h4 className="text-base font-extrabold text-[#0B1628]">
                              {activeLoan.contractSignedAt ? 'Contract Signed & Verified' : 'Loan Approved — Sign Your Contract'}
                            </h4>
                            <p className="text-xs text-gray-500">
                              Approved amount: <span className="font-bold text-[#0B1628]">R {activeLoan.principalAmount.toLocaleString('en-ZA')}</span> · Monthly payment: <span className="font-bold text-[#0B1628]">R {activeLoan.instalmentAmount.toLocaleString('en-ZA')}</span>
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={docLoading}
                          onClick={() => handleViewContract(activeLoan.id)}
                          className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-xs font-bold text-gray-900 hover:bg-gray-50"
                        >
                          Read Contract &amp; Quote
                        </button>
                      </div>

                      {/* Plain-Language 4-Step Progress Tracker */}
                      {(() => {
                        const signed = Boolean(activeLoan.contractSignedAt);
                        const mStatus = String(activeLoan.mandateStatus || '').toUpperCase();
                        const mandateDone = ['AUTHENTICATED', 'ACTIVE'].includes(mStatus);
                        const mandatePending = mStatus === 'PENDING';
                        const steps = [
                          { num: 1, title: 'Loan Approved', done: true, active: false },
                          { num: 2, title: 'Sign Agreement', done: signed, active: !signed },
                          { num: 3, title: 'Approve on Your Phone', done: mandateDone, active: signed && !mandateDone },
                          { num: 4, title: 'Money Paid Out', done: false, active: signed && mandateDone },
                        ];
                        return (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {steps.map((s) => (
                              <div
                                key={s.num}
                                className={`rounded-xl border p-3 text-xs ${
                                  s.done
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                    : s.active
                                    ? 'border-gray-900 bg-white text-gray-900 shadow-sm'
                                    : 'border-gray-100 bg-gray-50 text-gray-400'
                                }`}
                              >
                                <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                                  Step {s.num} · {s.done ? 'Done' : s.active ? (s.num === 3 && mandatePending ? 'Check Phone' : 'Current') : 'Next'}
                                </div>
                                <div className="mt-0.5 font-bold">{s.title}</div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}

                      {activeLoan.contractSignedAt ? (
                        <div className="space-y-4">
                          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 space-y-1">
                            <div className="font-bold">Step 2 Complete: Your Loan Agreement is Signed</div>
                            <div>Signed electronically on {new Date(activeLoan.contractSignedAt).toLocaleString('en-ZA')}</div>
                            {activeLoan.contractHash && (
                              <div className="font-mono text-[10px] text-emerald-800 break-all">
                                Reference Hash: {activeLoan.contractHash}
                              </div>
                            )}
                          </div>

                          {['AUTHENTICATED', 'ACTIVE'].includes(String(activeLoan.mandateStatus || '').toUpperCase()) ? (
                            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-xs text-emerald-950 space-y-1.5">
                              <div className="text-sm font-extrabold">All Done! Your Money is Queued for Payout</div>
                              <p className="leading-relaxed">
                                Your bank debit approval ({activeLoan.debicheckMandate || 'Confirmed'}) is complete. Our team has been notified and will pay{' '}
                                <strong>R {activeLoan.principalAmount.toLocaleString('en-ZA')}</strong> directly into your bank account shortly.
                              </p>
                            </div>
                          ) : String(activeLoan.mandateStatus || '').toUpperCase() === 'PENDING' ? (
                            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-950 space-y-2.5">
                              <div className="text-sm font-extrabold text-amber-950">
                                Check Your Phone Now — Approve Your Bank Debit Request
                              </div>
                              <p className="leading-relaxed">
                                We have sent a DebiCheck approval request to your{' '}
                                <strong>{activeLoan.mandateBankName || 'banking app'}</strong>{' '}
                                {activeLoan.mandateType === 'TT2_24H'
                                  ? '(valid for 24 hours on your banking app or SMS/USSD)'
                                  : '(please check your banking app or USSD popup right now — it stays open for 2 minutes)'}
                                .
                              </p>
                              <div className="rounded-xl bg-white/80 border border-amber-200 p-3 space-y-1 text-[11px]">
                                <div><strong>Reference:</strong> <span className="font-mono">{activeLoan.debicheckMandate || 'Pending'}</span></div>
                                <div><strong>Monthly Debit:</strong> R {activeLoan.instalmentAmount.toLocaleString('en-ZA')} on the {activeLoan.debitDay || 25}th of each month</div>
                                <div><strong>What to do:</strong> Open your banking app → go to <strong>DebiCheck / Mandates</strong> → tap <strong>Approve</strong>. As soon as you approve, your loan payout will be released.</div>
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-2xl border border-gray-200 bg-gray-50 p-5 space-y-4">
                              <div>
                                <div className="text-xs font-extrabold uppercase tracking-wider text-gray-500">Step 3 of 4 · Confirm Your Bank Account</div>
                                <h5 className="text-sm font-bold text-[#0B1628] mt-0.5">Confirm Where We Must Pay Your Money &amp; Send Bank Approval</h5>
                                <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                                  Check your bank account details below so we can send your monthly debit approval (DebiCheck) of{' '}
                                  <strong>R {activeLoan.instalmentAmount.toLocaleString('en-ZA')}</strong> to your phone. Once you approve it on your banking app, we pay out your loan.
                                </p>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                <div>
                                  <label className="block font-semibold text-gray-600 mb-1">Bank Name *</label>
                                  <select
                                    value={bankName}
                                    onChange={(e) => setBankName(e.target.value)}
                                    className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-gray-900"
                                  >
                                    <option value="">Select Bank</option>
                                    <option value="Capitec Bank">Capitec Bank</option>
                                    <option value="First National Bank (FNB)">First National Bank (FNB)</option>
                                    <option value="Standard Bank">Standard Bank</option>
                                    <option value="Absa Bank">Absa Bank</option>
                                    <option value="Nedbank">Nedbank</option>
                                    <option value="TymeBank">TymeBank</option>
                                    <option value="African Bank">African Bank</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block font-semibold text-gray-600 mb-1">Account Number *</label>
                                  <input
                                    type="text"
                                    value={bankAccountNo}
                                    onChange={(e) => setBankAccountNo(e.target.value.replace(/\D/g, ''))}
                                    placeholder="e.g. 62001234567"
                                    className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 font-mono text-gray-900"
                                  />
                                </div>
                                <div>
                                  <label className="block font-semibold text-gray-600 mb-1">Branch Code</label>
                                  <input
                                    type="text"
                                    value={bankBranchCode}
                                    onChange={(e) => setBankBranchCode(e.target.value.replace(/\D/g, ''))}
                                    placeholder="250655"
                                    className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 font-mono text-gray-900"
                                  />
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={signingContract}
                                onClick={() => handleAuthorizeMandate(activeLoan.id)}
                                className="rounded-xl px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                                style={{ backgroundColor: primaryColor }}
                              >
                                {signingContract ? 'Authorizing Mandate...' : 'Authorize DebiCheck Mandate'}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-5 space-y-4">
                          <div className="space-y-1">
                            <div className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                              Awaiting Electronic Signature (ECTA)
                            </div>
                            <div className="text-xs text-gray-600 leading-relaxed">
                              Read your Pre-Agreement Statement &amp; Quotation above, choose whether to receive your random 6-digit one-time PIN via <strong>SMS</strong> or <strong>Email</strong>, and enter it below to sign electronically.
                            </div>
                          </div>

                          {/* Dual-Channel OTP Selector (SMS or Email) */}
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-gray-600 mr-1">Send code to:</span>
                            <button
                              type="button"
                              onClick={() => setSignOtpChannel('SMS')}
                              className={`rounded-xl border px-3.5 py-2 font-bold transition ${
                                signOtpChannel === 'SMS'
                                  ? 'border-gray-900 bg-gray-900 text-white'
                                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                              }`}
                            >
                              SMS ({borrower?.mobile || 'Mobile'})
                            </button>
                            <button
                              type="button"
                              onClick={() => setSignOtpChannel('EMAIL')}
                              className={`rounded-xl border px-3.5 py-2 font-bold transition ${
                                signOtpChannel === 'EMAIL'
                                  ? 'border-gray-900 bg-gray-900 text-white'
                                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                              }`}
                            >
                              Email ({borrower?.email || 'Email'})
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={signingContract}
                              onClick={() => handleRequestSignOtp(activeLoan.id)}
                              className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs font-bold text-gray-900 hover:bg-gray-100 disabled:opacity-50"
                            >
                              {signOtpSent ? `Resend Code via ${signOtpChannel}` : `Send 6-Digit Code via ${signOtpChannel}`}
                            </button>
                            <input
                              type="text"
                              maxLength={6}
                              value={signOtp}
                              onChange={(e) => setSignOtp(e.target.value.replace(/\D/g, ''))}
                              placeholder="Enter 6-digit OTP"
                              className="w-40 rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-xs font-mono text-gray-900 outline-none focus:border-gray-900"
                            />
                            <button
                              type="button"
                              disabled={signingContract || signOtp.length < 6}
                              onClick={() => handleSignContract(activeLoan.id)}
                              className="rounded-xl px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                              style={{ backgroundColor: primaryColor }}
                            >
                              {signingContract ? 'Signing...' : 'Sign & Accept Contract'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Active/Disbursed loan */
                    <div className="space-y-6">
                      <div className="grid grid-cols-2 gap-6">
                        <div>
                          <span className="text-xs font-semibold text-gray-400 block mb-1">
                            Outstanding Balance
                          </span>
                          <span className="text-3xl font-extrabold text-[#0B1628]">
                            R{activeLoan.outstandingBalance.toLocaleString()}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs font-semibold text-gray-400 block mb-1">
                            Monthly Instalment
                          </span>
                          <span className="text-2xl font-bold text-[#0B1628]">
                            R{activeLoan.instalmentAmount.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Payment Schedule Tracker */}
                      <div>
                        <h4 className="text-sm font-bold text-[#0B1628] mb-3">Recent Payments</h4>
                        {activeLoan.payments && activeLoan.payments.length > 0 ? (
                          <div className="space-y-3">
                            {activeLoan.payments.map((p: any) => (
                              <div key={p.id} className="flex items-center justify-between p-3.5 bg-gray-50 rounded-xl border border-gray-100 text-sm">
                                <div className="flex items-center gap-3">
                                  <Calendar size={15} className="text-gray-400" />
                                  <span className="font-semibold text-gray-700">
                                    {new Date(p.date).toLocaleDateString()}
                                  </span>
                                </div>
                                <span className="font-bold text-[#0B1628]">
                                  R{p.amount.toLocaleString()}
                                </span>
                                <span className="text-xs px-2 py-0.5 rounded font-bold"
                                      style={{
                                        background: p.status === 'CLEARED' ? '#ECFDF5' : '#FEF3C7',
                                        color: p.status === 'CLEARED' ? '#059669' : '#D97706'
                                      }}>
                                  {p.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="p-4 text-center text-xs text-gray-400 bg-gray-50 rounded-xl border border-gray-100 font-medium">
                            No repayments logged yet. First debit is scheduled for your next salary date.
                          </div>
                        )}
                      </div>

                      {/* Settlement Action */}
                      <div className="pt-4 border-t border-gray-50 flex justify-end">
                        <button
                          onClick={fetchSettlementQuote}
                          disabled={loadingSettlement}
                          className="inline-flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-all bg-white"
                        >
                          {loadingSettlement ? 'Calculating...' : 'Request Settlement Quote'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Sidebar Card: DebiCheck Status & Bank Info */}
                <div className="bg-white rounded-2xl border border-gray-100 shadow-xl p-8 space-y-6 flex flex-col justify-between">
                  <div className="space-y-6">
                    <h3 className="text-lg font-bold text-[#0B1628]">Collection details</h3>
                    
                    <div className="rounded-xl p-4 bg-gray-50 border border-gray-100 space-y-4">
                      <div className="flex items-start gap-3">
                        <Landmark className="text-gray-400 shrink-0 mt-0.5" size={18} />
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">
                            Bank Account
                          </span>
                          <span className="text-sm font-bold text-gray-700 block mt-0.5">
                            {borrower?.bankDetails?.bankName}
                          </span>
                          <span className="text-xs text-gray-500 font-mono">
                            ****{borrower?.bankDetails?.accountNumber?.slice(-4)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <Shield className="text-gray-400 shrink-0 mt-0.5" size={18} />
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">
                            {activeLoan.paymentMethod === 'STITCH_LINKPAY' ? 'Stitch LinkPay Mandate' : 'DebiCheck Mandate'}
                          </span>
                          <span className="text-sm font-bold text-gray-700 block mt-0.5">
                            {activeLoan.debicheckMandate || 'Pending SARB Code'}
                          </span>
                          <span className="inline-block text-[10px] font-bold px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded mt-1 border border-emerald-100">
                            {activeLoan.mandateStatus}
                          </span>
                        </div>
                      </div>

                      {activeLoan.mandateStatus === 'PENDING' && (
                        <div className="pt-4 border-t border-gray-100 space-y-3">
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">
                            Instant Authorization
                          </span>
                          <p className="text-xs text-gray-500">
                            Or link your bank account via Stitch LinkPay for immediate one-click authorization:
                          </p>
                          <button
                            onClick={handleStitchLink}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0D0B1C] hover:bg-[#1C1835] text-white text-xs font-bold rounded-xl transition-all shadow-md"
                          >
                            Link Bank Account via Stitch
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-gray-100 text-xs text-gray-400 flex items-center gap-2">
                    <Shield size={14} className="text-gray-300" />
                    <span>Regulated by the National Credit Regulator (NCR).</span>
                  </div>
                </div>
              </div>
            ) : (
              /* Case C: No loan or applications */
              <div className="flex flex-col items-center justify-center py-20 px-8 bg-white rounded-3xl border border-gray-100 shadow-2xl max-w-lg mx-auto text-center relative overflow-hidden">
                {/* Glowing decorative background orb */}
                <div 
                  className="absolute -top-12 -left-12 w-24 h-24 rounded-full filter blur-2xl opacity-10"
                  style={{ backgroundColor: primaryColor }}
                />
                <div 
                  className="absolute -bottom-12 -right-12 w-24 h-24 rounded-full filter blur-2xl opacity-10"
                  style={{ backgroundColor: primaryColor }}
                />

                <div 
                  className="w-16 h-16 rounded-full flex items-center justify-center mb-6 shadow-lg border"
                  style={{ 
                    backgroundColor: 'rgba(0, 180, 216, 0.05)',
                    borderColor: 'rgba(0, 180, 216, 0.15)'
                  }}
                >
                  <CheckCircle size={28} style={{ color: primaryColor }} />
                </div>
                
                <h2 className="text-xl font-black text-[#0B1628] mb-3 leading-tight tracking-tight">
                  No Active Loans Found
                </h2>
                <p className="text-gray-500 text-xs mb-8 max-w-xs leading-relaxed font-semibold">
                  You do not have any active loans or pending applications. Get instant affordability assessment and payout within 24 hours.
                </p>
                <a
                  href="/apply"
                  className="inline-flex items-center gap-2 px-8 py-4 rounded-full text-white font-extrabold text-xs uppercase tracking-widest transition-all hover:brightness-110 active:scale-95 shadow-lg"
                  style={{ 
                    background: `linear-gradient(135deg, ${primaryColor}, #0077B6)`,
                    boxShadow: `0 8px 20px rgba(0, 180, 216, 0.2)`
                  }}
                >
                  <span>Apply Online Now</span>
                  <ArrowRight size={13} />
                </a>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Credit History */}
        {activeTab === 'history' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-xl p-8 animate-fade-in-up">
            <h3 className="text-lg font-bold text-[#0B1628] mb-6">Loan Application History</h3>

            {history && history.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-bold text-gray-400 uppercase tracking-widest">
                      <th className="pb-3">Reference</th>
                      <th className="pb-3">Date</th>
                      <th className="pb-3">Amount</th>
                      <th className="pb-3">Balance</th>
                      <th className="pb-3">Status</th>
                      <th className="pb-3 text-right">Documents</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 text-sm">
                    {history.map((h: any) => {
                      const matchingPaidUp = paidUpLetters.find((pl: any) => pl.loanId === h.id);
                      const canStatement = Boolean(h.canDownloadStatement);
                      const canPaidUp = Boolean(h.canDownloadPaidUp || matchingPaidUp);
                      return (
                        <tr key={h.id} className="hover:bg-gray-50/50 transition-colors">
                          <td className="py-4 font-bold text-[#0B1628]">{h.reference || 'N/A'}</td>
                          <td className="py-4 text-gray-500">
                            {new Date(h.date).toLocaleDateString()}
                          </td>
                          <td className="py-4 font-semibold text-gray-700">R{h.amount.toLocaleString()}</td>
                          <td className="py-4 font-mono text-xs text-gray-500">R{h.balance.toLocaleString()}</td>
                          <td className="py-4">
                            <span
                              className="inline-block text-xs font-bold px-2.5 py-1 rounded-full"
                              style={{
                                background:
                                  h.status === 'ACTIVE' || h.status === 'DISBURSED' || (h.status === 'CLOSED' && h.closeReason === 'PU')
                                    ? '#E6F4EA'
                                    : h.status === 'DECLINED' || (h.status === 'CLOSED' && h.closeReason === 'WD')
                                    ? '#FCE8E6'
                                    : '#FEF3C7',
                                color:
                                  h.status === 'ACTIVE' || h.status === 'DISBURSED' || (h.status === 'CLOSED' && h.closeReason === 'PU')
                                    ? '#137333'
                                    : h.status === 'DECLINED' || (h.status === 'CLOSED' && h.closeReason === 'WD')
                                    ? '#C5221F'
                                    : '#D97706',
                              }}
                            >
                              {h.status === 'CLOSED' && h.closeReason === 'PU'
                                ? 'PAID UP'
                                : h.status === 'CLOSED' && h.closeReason === 'WD'
                                ? 'WITHDRAWN'
                                : h.status}
                            </span>
                          </td>
                          <td className="py-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              {canStatement ? (
                                <button
                                  type="button"
                                  disabled={docLoading}
                                  onClick={() => handleRequestStatement(h.id)}
                                  className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                                >
                                  Statement
                                </button>
                              ) : (
                                <span className="text-[11px] text-gray-400">
                                  {h.statementRuleReason || 'Not yet eligible'}
                                </span>
                              )}
                              {canPaidUp && (
                                <button
                                  type="button"
                                  disabled={docLoading}
                                  onClick={() => handleRequestPaidUpLetter(h.id, matchingPaidUp?.id)}
                                  className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                  style={{ backgroundColor: primaryColor }}
                                >
                                  Paid-Up Letter
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-10 text-gray-400 font-medium">
                No past applications logged.
              </div>
            )}
          </div>
        )}

        {/* Tab 3: My Documents (Self-Service Upload anytime) */}
        {activeTab === 'documents' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-xl p-8 animate-fade-in-up space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-[#0B1628]">My Documents</h3>
                <p className="text-xs text-gray-500 mt-1">
                  Upload your ID, Proof of Residence, Payslip, and 3-Month Bank Statements once. Valid for 3 months (90 days).
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  documentStatus?.documentsValid
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    documentStatus?.documentsValid ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {documentStatus?.documentsValid
                  ? `Up to Date (${documentStatus.daysRemaining} days left)`
                  : 'Documents Needed'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  type: 'id_document' as const,
                  title: 'South African ID Copy',
                  desc: 'Clear photo or PDF of your Smart ID card or Green ID book',
                  uploaded: Boolean(borrower?.documents?.idDocument || activeLoan?.idDocumentS3),
                },
                {
                  type: 'proof_of_residence' as const,
                  title: 'Proof of Residence',
                  desc: 'Utility bill, municipal account, or lease agreement (less than 3 months old)',
                  uploaded: Boolean(borrower?.documents?.proofOfResidence),
                },
                {
                  type: 'payslip' as const,
                  title: 'Latest Payslip',
                  desc: 'Your most recent monthly payslip or proof of income',
                  uploaded: Boolean(borrower?.documents?.payslip || activeLoan?.payslipS3),
                },
                {
                  type: 'bank_statement' as const,
                  title: '3 Months Bank Statements',
                  desc: 'Official 3-month bank statement PDF showing salary deposits',
                  uploaded: Boolean(borrower?.documents?.bankStatement || activeLoan?.bankStatementS3),
                },
              ].map((doc) => {
                const isDragging = draggingDoc === doc.type;
                return (
                  <div
                    key={doc.type}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDraggingDoc(doc.type);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDraggingDoc((prev) => (prev === doc.type ? null : prev));
                    }}
                    onDrop={(e) => handleFileDrop(e, doc.type)}
                    className={`flex flex-col justify-between gap-4 rounded-2xl border-2 border-dashed p-5 transition-all ${
                      isDragging
                        ? 'border-[#111111] bg-gray-100 scale-[1.01]'
                        : 'border-gray-300 bg-gray-50/70 hover:border-gray-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#0B1628]">{doc.title}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              doc.uploaded
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {doc.uploaded ? 'Uploaded' : 'Needed'}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">{doc.desc}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-gray-200/70">
                      <span className="text-[11px] font-medium text-gray-500">
                        {isDragging ? 'Drop PDF or image here...' : 'Drag & drop file here, or click to browse'}
                      </span>
                      <label className="cursor-pointer shrink-0">
                        <span
                          className="inline-flex items-center justify-center rounded-xl px-4 py-2 text-xs font-bold text-white transition-all hover:opacity-90"
                          style={{ backgroundColor: doc.uploaded ? '#111111' : primaryColor }}
                        >
                          {uploadingDoc === doc.type
                            ? 'Uploading...'
                            : doc.uploaded
                            ? 'Replace'
                            : 'Choose File'}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          disabled={uploadingDoc !== null}
                          onChange={(e) => handleFileUpload(e, doc.type)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 4: Bank Account */}
        {activeTab === 'bank' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-xl p-8 max-w-xl mx-auto animate-fade-in-up">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold text-[#0B1628]">Verified Bank Details</h3>
              {!isEditingProfile && (
                <button
                  onClick={() => setIsEditingProfile(true)}
                  className="px-3.5 py-1.5 rounded-lg border border-gray-200 text-xs font-bold text-[#0B1628] hover:border-gray-300 transition-all bg-white"
                >
                  Edit Details
                </button>
              )}
            </div>

            {isEditingProfile ? (
              <form onSubmit={handleUpdateProfile} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Bank Name</label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:outline-none focus:border-gray-400"
                    placeholder="e.g. Standard Bank"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Account Number</label>
                  <input
                    type="text"
                    value={bankAccountNo}
                    onChange={(e) => setBankAccountNo(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:outline-none focus:border-gray-400"
                    placeholder="e.g. 1234567890"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Branch Code</label>
                  <input
                    type="text"
                    value={bankBranchCode}
                    onChange={(e) => setBankBranchCode(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:outline-none focus:border-gray-400"
                    placeholder="e.g. 051001"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Employer Name</label>
                  <input
                    type="text"
                    value={employerName}
                    onChange={(e) => setEmployerName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:outline-none focus:border-gray-400"
                    placeholder="e.g. Acme Corp"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Monthly Net Income (R)</label>
                  <input
                    type="number"
                    value={monthlyNet}
                    onChange={(e) => setMonthlyNet(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:outline-none focus:border-gray-400"
                    placeholder="e.g. 15000"
                    required
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingProfile(false)}
                    className="flex-1 py-2.5 border border-gray-200 rounded-xl text-xs font-bold uppercase transition-all text-gray-500 hover:border-gray-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updatingProfile}
                    className="flex-1 py-2.5 rounded-xl text-white text-xs font-bold uppercase transition-all disabled:opacity-50"
                    style={{ backgroundColor: primaryColor }}
                  >
                    {updatingProfile ? 'Saving...' : 'Save Details'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-5">
                <div className="divide-y divide-gray-100">
                  <div className="py-3.5 flex justify-between text-sm">
                    <span className="text-gray-400 font-medium">Bank Name</span>
                    <span className="font-bold text-[#0B1628]">{borrower?.bankDetails?.bankName || 'N/A'}</span>
                  </div>
                  <div className="py-3.5 flex justify-between text-sm">
                    <span className="text-gray-400 font-medium">Account Number</span>
                    <span className="font-mono text-sm font-bold text-gray-700">
                      {borrower?.bankDetails?.accountNumber || 'N/A'}
                    </span>
                  </div>
                  <div className="py-3.5 flex justify-between text-sm">
                    <span className="text-gray-400 font-medium">Branch Code</span>
                    <span className="font-mono text-sm font-semibold text-gray-500">
                      {borrower?.bankDetails?.branchCode || 'N/A'}
                    </span>
                  </div>
                  <div className="py-3.5 flex justify-between text-sm">
                    <span className="text-gray-400 font-medium">Employer Name</span>
                    <span className="font-semibold text-gray-700">{borrower?.employer || 'N/A'}</span>
                  </div>
                  <div className="py-3.5 flex justify-between text-sm">
                    <span className="text-gray-400 font-medium">Net Income Verified</span>
                    <span className="font-bold text-[#0B1628]">R{borrower?.netIncome?.toLocaleString() || '0.00'}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ── Settlement Quote Modal ── */}
      {isSettlementOpen && settlementQuote && (
        <div className="fixed inset-0 bg-[#070F1A]/80 backdrop-blur-md flex items-center justify-center z-50 p-6">
          <div className="bg-white rounded-3xl border border-gray-100 shadow-2xl p-8 max-w-md w-full relative flex flex-col gap-6 animate-fade-in-up">
            <button
              onClick={() => setIsSettlementOpen(false)}
              className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 transition-colors"
            >
              <X size={18} />
            </button>

            <div className="text-center space-y-1.5 pb-2 border-b border-gray-100">
              <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#94A3B8]">
                NCA Compliant Quote
              </span>
              <h3 className="text-xl font-extrabold text-[#0B1628]">Official Settlement Quote</h3>
              <p className="text-[10px] text-amber-600 font-semibold bg-amber-50 px-2.5 py-1 rounded-full inline-block mt-1">
                Valid until: {settlementQuote.validUntil} (Today Only)
              </p>
            </div>

            <div className="space-y-3.5 text-xs text-gray-500 font-semibold">
              <div className="flex justify-between">
                <span>Outstanding Principal</span>
                <span className="font-bold text-[#0B1628]">R {settlementQuote.outstandingPrincipal.toLocaleString()}.00</span>
              </div>
              <div className="flex justify-between">
                <span>Accrued Interest (as of today)</span>
                <span className="font-bold text-[#0B1628]">R {settlementQuote.interestAccrued.toLocaleString()}.00</span>
              </div>
              <div className="flex justify-between">
                <span>Settlement Admin Fee</span>
                <span className="font-bold text-[#0B1628]">R {settlementQuote.adminFees.toLocaleString()}.00</span>
              </div>
              <div className="pt-3.5 border-t border-dashed border-gray-150 flex justify-between text-sm font-bold text-gray-700">
                <span>Total Settlement Payoff</span>
                <span style={{ color: primaryColor }} className="text-base font-extrabold">R {settlementQuote.totalSettlement.toLocaleString()}.00 ZAR</span>
              </div>
            </div>

            {/* EFT Banking Instructions */}
            <div className="bg-[#f8fafc] border border-gray-100 rounded-2xl p-5 space-y-4">
              <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#94A3B8] block">
                EFT Settlement Payment Details
              </span>
              
              <div className="divide-y divide-gray-100 text-xs font-semibold text-gray-500">
                <div className="py-2 flex justify-between">
                  <span>Bank Name</span>
                  <span className="font-bold text-[#0B1628]">{settlementQuote.bankingDetails.bankName}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>Account Number</span>
                  <span className="font-bold text-[#0B1628]">{settlementQuote.bankingDetails.accountNumber}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>Branch Code</span>
                  <span className="font-bold text-[#0B1628]">{settlementQuote.bankingDetails.branchCode}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>Recipient Name</span>
                  <span className="font-bold text-[#0B1628]">{settlementQuote.bankingDetails.recipientName}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>Payment Reference</span>
                  <span className="font-bold text-[#0B1628] bg-yellow-100 px-2 py-0.5 rounded font-mono text-[11px] text-yellow-800">{settlementQuote.bankingDetails.paymentReference}</span>
                </div>
              </div>
            </div>

            <div className="text-[9px] text-gray-400 text-center leading-relaxed">
              Please email proof of payment to payments@{tenant.slug}.co.za to close your account.
            </div>
          </div>
        </div>
      )}

      {/* ── Stitch LinkPay Simulation Modal ── */}
      {showStitchModal && (
        <div className="fixed inset-0 bg-[#070F1A]/85 backdrop-blur-md flex items-center justify-center z-50 p-6">
          <div className="bg-[#0D0B1C] border border-[#1C1835] rounded-3xl shadow-2xl p-8 max-w-md w-full relative flex flex-col gap-6 text-white animate-fade-in-up">
            <button
              onClick={() => setShowStitchModal(false)}
              className="absolute top-5 right-5 text-gray-400 hover:text-gray-200 transition-colors"
            >
              <X size={18} />
            </button>

            <div className="text-center space-y-2 pb-4 border-b border-[#1C1835]">
              <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#00B4D8]">
                Stitch LinkPay Bank Connection
              </span>
              <h3 className="text-xl font-extrabold">Connect Your Bank Account</h3>
              <p className="text-xs text-gray-400">
                Authorize secure variable recurring payments for automated collections.
              </p>
            </div>

            <div className="space-y-4">
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">
                Select Your Bank
              </span>
              <div className="grid grid-cols-2 gap-3">
                {['Capitec', 'FNB', 'Standard Bank', 'Nedbank', 'ABSA', 'TymeBank'].map((bank) => (
                  <button
                    key={bank}
                    onClick={completeStitchLink}
                    className="flex items-center gap-2.5 p-3 rounded-xl border border-[#1C1835] bg-[#16132b] hover:bg-[#201c3d] text-left text-xs font-bold transition-all"
                  >
                    <Landmark size={16} className="text-[#00B4D8]" />
                    <span>{bank}</span>
                  </button>
                ))}
              </div>

              <div className="bg-[#16132b] border border-[#1C1835] rounded-xl p-4 space-y-2.5 text-xs text-gray-400">
                <div className="flex gap-2 items-start">
                  <CheckCircle size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                  <span>No login details or bank passwords are stored on our servers.</span>
                </div>
                <div className="flex gap-2 items-start">
                  <CheckCircle size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                  <span>Supports variable recurring payment cap values.</span>
                </div>
                <div className="flex gap-2 items-start">
                  <CheckCircle size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                  <span>Direct integration under South African Reserve Bank rules.</span>
                </div>
              </div>
            </div>

            <button
              onClick={completeStitchLink}
              disabled={linkingStitch}
              className="w-full flex items-center justify-center gap-2 py-3 bg-[#00B4D8] hover:bg-[#0094B8] text-white font-bold rounded-xl transition-all shadow-lg"
            >
              {linkingStitch ? (
                <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
              ) : (
                <span>AUTHORIZE & LINK ACCOUNT</span>
              )}
            </button>
          </div>
        </div>
      )}

      <SessionTimeoutWatcher />
      <SiteFooter />
    </div>
  );
}
