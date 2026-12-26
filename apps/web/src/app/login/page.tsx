'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { authApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { ShieldCheck, ArrowRight } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('superadmin@loanmaster.co.za');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await authApi.login(email, password);
      localStorage.setItem('lm_token', data.token);
      localStorage.setItem('lm_user', JSON.stringify(data.user));
      toast.success(`Signed in as ${data.user.name}`);
      if (data.user.role === 'SUPER_ADMIN') {
        router.push('/super-admin');
      } else {
        router.push('/');
      }
    } catch {
      toast.error('Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#FAF9F7] text-[#111111]">
      {/* Left Institutional Panel */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between bg-[#111111] p-14 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-xs font-bold text-[#111111]">
            YL
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">YourLoanAdmin</div>
            <div className="text-[11px] text-neutral-400">yourloanadmin.co.za</div>
          </div>
        </div>

        <div className="max-w-md space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-[11px] text-neutral-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Institutional Credit Management Infrastructure
          </div>
          <h1 className="text-3xl font-semibold tracking-tight leading-snug">
            Precision lending operations, multi-tenant governance, and statutory NCR compliance.
          </h1>
          <p className="text-sm leading-relaxed text-neutral-400">
            Engineered for South African registered credit providers—combining NCA S80/81/93 origination, SACRRA L700v2 bureau reporting, and automated settlement rails.
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-6 text-xs text-neutral-500">
          <span>NCA 2005 · FICA · POPIA · SACRRA L700v2</span>
          <Link href="/marketing" className="text-neutral-300 hover:text-white transition">
            Platform Overview
          </Link>
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-10 shadow-sm">
          <div className="mb-8">
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-500">
              Authorized Access
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#111111]">
              Sign in to Console
            </h2>
            <p className="mt-1.5 text-xs text-neutral-500">
              Master Admin and Tenant Operations share unified role-based authentication.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.08em] text-neutral-500">
                Work Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3.5 py-2.5 text-sm text-[#111111] outline-none transition focus:border-[#111111] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.08em] text-neutral-500">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3.5 py-2.5 text-sm text-[#111111] outline-none transition focus:border-[#111111] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#111111] px-4 py-3 text-xs font-medium text-white transition hover:bg-neutral-800 disabled:opacity-50"
            >
              <span>{loading ? 'Authenticating...' : 'Continue to Workspace'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>

          <div className="mt-8 border-t border-neutral-200 pt-5 text-[11px] text-neutral-500 space-y-1">
            <div>
              <span className="font-medium text-[#111111]">Master Admin:</span> superadmin@loanmaster.co.za
            </div>
            <div>
              <span className="font-medium text-[#111111]">Tenant Ops:</span> admin@loanmaster.co.za
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
