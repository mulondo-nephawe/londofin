'use client';

import { useState } from 'react';
import { useTenant } from '@/contexts/tenant-context';
import { SiteHeader, SiteFooter } from '@/components/site-chrome';
import { Phone, MessageSquare, ShieldCheck, Mail, Lock, User } from 'lucide-react';
import { api } from '@/lib/api';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const tenant = useTenant();
  const router = useRouter();

  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [loginMode, setLoginMode] = useState<'password' | 'otp' | 'email_otp' | 'forgot'>('password');
  const [method, setMethod] = useState<'SMS' | 'Call'>('SMS');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [newPassword, setNewPassword] = useState('');

  // Input Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [firstName, setFirstName] = useState('');
  const [surname, setSurname] = useState('');
  const [idNumber, setIdNumber] = useState('');

  // States
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [otpCode, setOtpCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const primaryColor = tenant.primaryColor || '#6C5CE7';

  // Handle Forgot Password — Step 1: Request 6-digit code
  const handleForgotPasswordRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setError('Please enter your registered email address.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await api.post(
        '/api/auth/borrower/forgot-password',
        { email },
        { headers: { 'x-tenant-slug': tenant.slug } }
      );
      setSuccessMsg(res.data?.message || 'Reset code sent to your email.');
      setResetStep('confirm');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not send reset code.');
    } finally {
      setLoading(false);
    }
  };

  // Handle Forgot Password — Step 2: Confirm code & set new password
  const handleResetPasswordConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !otpCode || !newPassword) {
      setError('Enter the 6-digit reset code and your new password.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await api.post(
        '/api/auth/borrower/reset-password',
        { email, code: otpCode, newPassword },
        { headers: { 'x-tenant-slug': tenant.slug } }
      );
      setSuccessMsg(res.data?.message || 'Password updated! Sign in with your new password.');
      setOtpCode('');
      setNewPassword('');
      setResetStep('request');
      setLoginMode('password');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not reset password.');
    } finally {
      setLoading(false);
    }
  };

  // Handle Email Password Login
  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setError('');
    setLoading(true);

    try {
      const res = await api.post('/api/auth/borrower/login', {
        email,
        password
      }, {
        headers: {
          'x-tenant-slug': tenant.slug
        }
      });

      localStorage.setItem('borrower_token', res.data.token);
      localStorage.setItem('borrower_user', JSON.stringify(res.data.borrower));
      
      router.push('/account');
      router.refresh();
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.error || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  // Handle Email Password Sign Up / Registration
  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !idNumber || !firstName || !surname || !phoneNumber) {
      setError('Please fill in all registration fields.');
      return;
    }
    if (idNumber.length !== 13) {
      setError('A valid 13-digit South African ID number is required.');
      return;
    }
    setError('');
    setLoading(true);

    try {
      const res = await api.post('/api/auth/borrower/register', {
        email,
        password,
        idNumber,
        firstName,
        surname,
        mobile: phoneNumber
      }, {
        headers: {
          'x-tenant-slug': tenant.slug
        }
      });

      localStorage.setItem('borrower_token', res.data.token);
      localStorage.setItem('borrower_user', JSON.stringify(res.data.borrower));
      
      router.push('/account');
      router.refresh();
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.error || 'Registration failed. Please make sure ID number and email are unique.');
    } finally {
      setLoading(false);
    }
  };

  // Handle requesting OTP
  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMode === 'otp' && !phoneNumber) {
      setError('Please enter your cellphone number.');
      return;
    }
    if (loginMode === 'email_otp' && !email) {
      setError('Please enter your email address.');
      return;
    }
    setError('');
    setLoading(true);

    try {
      const payload = loginMode === 'otp' ? { mobile: phoneNumber } : { email: email };
      const res = await api.post('/api/auth/borrower/request-otp', payload, {
        headers: {
          'x-tenant-slug': tenant.slug
        }
      });
      
      setSuccessMsg(res.data.message || 'OTP code sent! Please check your device/email.');
      setStep('verify');
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to request code. Please make sure your account is registered.');
    } finally {
      setLoading(false);
    }
  };

  // Handle verifying OTP
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode || otpCode.length < 4) {
      setError('Please enter a valid verification code.');
      return;
    }
    setError('');
    setLoading(true);

    try {
      const payload = loginMode === 'otp'
        ? { mobile: phoneNumber, code: otpCode }
        : { email: email, code: otpCode };
      const res = await api.post('/api/auth/borrower/verify-otp', payload, {
        headers: {
          'x-tenant-slug': tenant.slug
        }
      });

      localStorage.setItem('borrower_token', res.data.token);
      localStorage.setItem('borrower_user', JSON.stringify(res.data.borrower));
      
      router.push('/account');
      router.refresh();
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.error || 'Invalid or expired verification code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc]">
      <SiteHeader />

      <main className="flex-grow flex items-center justify-center py-16 px-4">
        <div className="w-full max-w-[480px] bg-white rounded-2xl shadow-xl border border-gray-100 p-8 sm:p-10 animate-fade-in-up">
          
          {/* Tenant Brand Logo Header */}
          <div className="flex justify-center mb-6">
            {tenant.logoUrl ? (
              <img
                src={tenant.logoUrl}
                alt={tenant.name}
                className="h-12 w-auto object-contain"
              />
            ) : (
              <div className="flex items-center gap-2">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-extrabold text-sm"
                  style={{ background: primaryColor }}
                >
                  {tenant.name.substring(0, 2).toUpperCase()}
                </div>
                <span className="font-extrabold text-xl text-[#0B1628] tracking-tight">
                  {tenant.name}
                </span>
              </div>
            )}
          </div>

          {/* Form Tabs */}
          <div className="flex border-b border-gray-100 mb-6">
            <button
              onClick={() => { setTab('signin'); setError(''); setSuccessMsg(''); }}
              className="flex-1 pb-3 text-sm font-bold border-b-2 transition-colors text-center"
              style={{
                borderColor: tab === 'signin' ? primaryColor : 'transparent',
                color: tab === 'signin' ? '#0B1628' : '#94A3B8'
              }}
            >
              Sign In
            </button>
            <button
              onClick={() => { setTab('signup'); setError(''); setSuccessMsg(''); }}
              className="flex-1 pb-3 text-sm font-bold border-b-2 transition-colors text-center"
              style={{
                borderColor: tab === 'signup' ? primaryColor : 'transparent',
                color: tab === 'signup' ? '#0B1628' : '#94A3B8'
              }}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 text-xs font-semibold text-red-600 text-center border border-red-100 animate-pulse">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 text-xs font-semibold text-emerald-600 text-center border border-emerald-100 animate-pulse">
              {successMsg}
            </div>
          )}

          {/* TAB 1: SIGN IN */}
          {tab === 'signin' && (
            <>
              {/* Login Method Toggle */}
              <div className="flex justify-center gap-4 mb-6">
                <button
                  type="button"
                  onClick={() => { setLoginMode('password'); setError(''); setSuccessMsg(''); }}
                  className="text-xs font-bold uppercase tracking-wider py-1.5 px-3 rounded-full border transition-all"
                  style={{
                    borderColor: loginMode === 'password' ? primaryColor : 'transparent',
                    background: loginMode === 'password' ? `${primaryColor}10` : 'transparent',
                    color: loginMode === 'password' ? primaryColor : '#94A3B8'
                  }}
                >
                  Password
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginMode('otp'); setError(''); setSuccessMsg(''); }}
                  className="text-xs font-bold uppercase tracking-wider py-1.5 px-3 rounded-full border transition-all"
                  style={{
                    borderColor: loginMode === 'otp' ? primaryColor : 'transparent',
                    background: loginMode === 'otp' ? `${primaryColor}10` : 'transparent',
                    color: loginMode === 'otp' ? primaryColor : '#94A3B8'
                  }}
                >
                  Cellphone OTP
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginMode('email_otp'); setError(''); setSuccessMsg(''); }}
                  className="text-xs font-bold uppercase tracking-wider py-1.5 px-3 rounded-full border transition-all"
                  style={{
                    borderColor: loginMode === 'email_otp' ? primaryColor : 'transparent',
                    background: loginMode === 'email_otp' ? `${primaryColor}10` : 'transparent',
                    color: loginMode === 'email_otp' ? primaryColor : '#94A3B8'
                  }}
                >
                  Email OTP
                </button>
              </div>

              {loginMode === 'password' && (
                /* Email & Password Sign In Form */
                <form onSubmit={handleEmailLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                      Email Address
                    </label>
                    <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="yourname@gmail.com"
                        className="w-full pl-11 pr-4 py-3 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                        disabled={loading}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                      Password
                    </label>
                    <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                      <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-11 pr-4 py-3 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                        disabled={loading}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMode('forgot');
                        setResetStep('request');
                        setError('');
                        setSuccessMsg('');
                      }}
                      className="text-xs font-semibold text-gray-500 hover:text-gray-900 underline"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-4 mt-2 rounded-xl text-white font-bold text-sm uppercase tracking-widest transition-all hover:brightness-110 active:scale-98 disabled:opacity-50"
                    style={{ background: primaryColor }}
                  >
                    {loading ? 'Signing In...' : 'Sign In'}
                  </button>
                </form>
              )}

              {loginMode === 'forgot' && (
                resetStep === 'request' ? (
                  <form onSubmit={handleForgotPasswordRequest} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                        Registered Email Address
                      </label>
                      <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="yourname@gmail.com"
                          className="w-full pl-11 pr-4 py-3 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                          disabled={loading}
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-4 rounded-xl text-white font-bold text-sm uppercase tracking-widest transition-all hover:brightness-110 disabled:opacity-50"
                      style={{ background: primaryColor }}
                    >
                      {loading ? 'Sending Reset Code...' : 'Send Reset Code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setLoginMode('password'); setError(''); setSuccessMsg(''); }}
                      className="w-full text-center text-xs font-semibold text-gray-500 hover:text-gray-900"
                    >
                      Back to Sign In
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleResetPasswordConfirm} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                        6-Digit Reset Code
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="123456"
                        className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm font-mono font-bold text-gray-800 outline-none focus:border-gray-900"
                        disabled={loading}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                        New Password (min 6 characters)
                      </label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Enter new password"
                        className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800 outline-none focus:border-gray-900"
                        disabled={loading}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-4 rounded-xl text-white font-bold text-sm uppercase tracking-widest transition-all hover:brightness-110 disabled:opacity-50"
                      style={{ background: primaryColor }}
                    >
                      {loading ? 'Updating Password...' : 'Save New Password'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setResetStep('request'); setError(''); }}
                      className="w-full text-center text-xs font-semibold text-gray-500 hover:text-gray-900"
                    >
                      Resend Code
                    </button>
                  </form>
                )
              )}

              {(loginMode === 'otp' || loginMode === 'email_otp') && (
                /* OTP Sign In Form (Cellphone or Email) */
                step === 'request' ? (
                  <form onSubmit={handleRequestOtp} className="space-y-4">
                    {loginMode === 'otp' && (
                      <div className="grid grid-cols-2 gap-3 mb-2">
                        <button
                          type="button"
                          onClick={() => setMethod('SMS')}
                          className="flex items-center justify-center gap-2 py-2.5 rounded-lg border text-xs font-semibold transition-all"
                          style={{
                            borderColor: method === 'SMS' ? primaryColor : '#E2E8F0',
                            background: method === 'SMS' ? `${primaryColor}08` : 'transparent',
                            color: method === 'SMS' ? primaryColor : '#64748B'
                          }}
                        >
                          <MessageSquare size={14} />
                          <span>SMS</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMethod('Call')}
                          className="flex items-center justify-center gap-2 py-2.5 rounded-lg border text-xs font-semibold transition-all"
                          style={{
                            borderColor: method === 'Call' ? primaryColor : '#E2E8F0',
                            background: method === 'Call' ? `${primaryColor}08` : 'transparent',
                            color: method === 'Call' ? primaryColor : '#64748B'
                          }}
                        >
                          <Phone size={14} />
                          <span>Call</span>
                        </button>
                      </div>
                    )}

                    {loginMode === 'otp' ? (
                      <div>
                        <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                          Cellphone Number
                        </label>
                        <div className="relative rounded-xl border border-gray-200 overflow-hidden focus-within:border-indigo-500 transition-colors">
                          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-gray-400">
                            +27
                          </span>
                          <input
                            type="tel"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value.replace(/[^0-9\s-]/g, ''))}
                            placeholder="82 123 4567"
                            className="w-full pl-12 pr-4 py-3 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                            disabled={loading}
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                          Email Address
                        </label>
                        <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                          <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="yourname@gmail.com"
                            className="w-full pl-11 pr-4 py-3 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                            disabled={loading}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-4 mt-2 rounded-xl text-white font-bold text-sm uppercase tracking-widest transition-all hover:brightness-110 active:scale-98 disabled:opacity-50"
                      style={{ background: primaryColor }}
                    >
                      {loading ? 'Sending Code...' : 'Request Code'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                        Verification Code
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="123456"
                        className="w-full px-4 py-3 text-center text-lg font-bold letter-spacing-2 text-gray-800 rounded-xl border border-gray-200 focus:border-indigo-500 focus:outline-none"
                        disabled={loading}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-4 rounded-xl text-white font-bold text-sm uppercase tracking-widest transition-all hover:brightness-110 active:scale-98 disabled:opacity-50"
                      style={{ background: primaryColor }}
                    >
                      {loading ? 'Verifying...' : 'Verify & Login'}
                    </button>

                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => { setStep('request'); setOtpCode(''); setError(''); setSuccessMsg(''); }}
                        className="text-xs font-semibold text-gray-400 hover:text-gray-600 hover:underline"
                      >
                        ← Request a new code
                      </button>
                    </div>
                  </form>
                )
              )}
            </>
          )}

          {/* TAB 2: SIGN UP */}
          {tab === 'signup' && (
            <form onSubmit={handleEmailRegister} className="space-y-4 animate-fade-in">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                    First Name
                  </label>
                  <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                    <User className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="John"
                      className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                      disabled={loading}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                    Surname
                  </label>
                  <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                    <User className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                    <input
                      type="text"
                      value={surname}
                      onChange={(e) => setSurname(e.target.value)}
                      placeholder="Doe"
                      className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                      disabled={loading}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                  SA ID Number
                </label>
                <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                  <ShieldCheck className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type="text"
                    maxLength={13}
                    value={idNumber}
                    onChange={(e) => setIdNumber(e.target.value.replace(/\D/g, ''))}
                    placeholder="9001015001083"
                    className="w-full pl-11 pr-4 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                    disabled={loading}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                  Cellphone Number
                </label>
                <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-gray-400">
                    +27
                  </span>
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value.replace(/[^0-9\s-]/g, ''))}
                    placeholder="82 123 4567"
                    className="w-full pl-12 pr-4 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                    disabled={loading}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                  Email Address
                </label>
                <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="john.doe@gmail.com"
                    className="w-full pl-11 pr-4 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                    disabled={loading}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                  Password
                </label>
                <div className="relative rounded-xl border border-gray-200 focus-within:border-indigo-500 transition-colors">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-11 pr-4 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none bg-transparent"
                    disabled={loading}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 mt-2 rounded-xl text-white font-bold text-sm uppercase tracking-widest transition-all hover:brightness-110 active:scale-98 disabled:opacity-50"
                style={{ background: primaryColor }}
              >
                {loading ? 'Creating Account...' : 'Register & Sign Up'}
              </button>
            </form>
          )}

        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
