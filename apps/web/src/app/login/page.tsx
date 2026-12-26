'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { authApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { ShieldCheck, ArrowRight, Building2 } from 'lucide-react';

const BASE_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_BASE_DOMAIN || 'yourloanadmin.co.za';

type PortalMode = 'master_admin' | 'tenant' | 'local';

function formatTenantTitle(slug: string): string {
  if (!slug) return 'Tenant Operations';
  return slug
    .split('-')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');
}

export default function LoginPage() {
  const router = useRouter();
  const [portalMode, setPortalMode] = useState<PortalMode>('local');
  const [tenantSlug, setTenantSlug] = useState<string>('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const host = window.location.hostname.toLowerCase();
    if (host === `admin.${BASE_DOMAIN}` || host.startsWith('admin.')) {
      setPortalMode('master_admin');
    } else if (host === 'localhost' || host === '127.0.0.1') {
      setPortalMode('local');
    } else if (host.endsWith(`.${BASE_DOMAIN}`)) {
      const sub = host.replace(`.${BASE_DOMAIN}`, '');
      setTenantSlug(sub);
      setPortalMode('tenant');
    } else {
      setPortalMode('tenant');
      setTenantSlug(host.split('.')[0] || '');
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await authApi.login(email, password);

      // Strict portal auth boundary enforcement
      if (portalMode === 'master_admin' && data.user.role !== 'SUPER_ADMIN') {
        toast.error('Access denied. This console is restricted to Master Administrators.');
        setLoading(false);
        return;
      }

      localStorage.setItem('lm_token', data.token);
      localStorage.setItem('lm_user', JSON.stringify(data.user));
      toast.success(`Signed in as ${data.user.name}`);

      if (data.user.role === 'SUPER_ADMIN') {
        router.push('/super-admin');
      } else {
        router.push('/');
      }
    } catch {
      toast.error('Invalid credentials or API unreachable');
    } finally {
      setLoading(false);
    }
  };

  const isMaster = portalMode === 'master_admin';
  const tenantDisplay = formatTenantTitle(tenantSlug);
  const brandName = isMaster ? 'YourLoanAdmin' : portalMode === 'tenant' ? tenantDisplay : 'YourLoanAdmin';
  const brandSub = isMaster
    ? `admin.${BASE_DOMAIN}`
    : portalMode === 'tenant'
    ? `${tenantSlug}.${BASE_DOMAIN}`
    : BASE_DOMAIN;

  return (
    <div className="flex min-h-screen bg-[#FAF9F7] text-[#111111]">
      {/* Left Institutional Panel */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between bg-[#111111] p-14 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-xs font-bold text-[#111111]">
            {brandName.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">{brandName}</div>
            <div className="text-[11px] text-neutral-400">{brandSub}</div>
          </div>
        </div>

        <div className="max-w-md space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-[11px] text-neutral-300">
            {isMaster ? <ShieldCheck className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
            {isMaster
              ? 'Master Admin Command Centre'
              : portalMode === 'tenant'
              ? `${tenantDisplay} · Credit Operations Workspace`
              : 'Institutional Credit Management Infrastructure'}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight leading-snug">
            {isMaster
              ? 'Centralized multi-tenant governance, billing, and platform oversight.'
              : portalMode === 'tenant'
              ? `Isolated lending operations and NCR compliance for ${tenantDisplay}.`
              : 'Precision lending operations, multi-tenant governance, and statutory NCR compliance.'}
          </h1>
          <p className="text-sm leading-relaxed text-neutral-400">
            {isMaster
              ? 'Provision white-label credit providers, verify custom domains, monitor live telemetry, and manage platform-wide settings.'
              : 'NCA S80/81/93 loan origination, FICA/KYC verification, SACRRA L700v2 bureau reporting, and automated collections.'}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-6 text-xs text-neutral-500">
          <span>NCA 2005 · FICA · POPIA · SACRRA L700v2</span>
          {isMaster && (
            <Link href={`https://${BASE_DOMAIN}`} className="text-neutral-300 hover:text-white transition">
              Public Site
            </Link>
          )}
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-10 shadow-sm">
          <div className="mb-8">
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-500">
              {isMaster ? 'Restricted Platform Access' : portalMode === 'tenant' ? `${tenantDisplay} Staff Portal` : 'Authorized Access'}
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#111111]">
              {isMaster ? 'Master Admin Sign In' : portalMode === 'tenant' ? `Sign in to ${tenantDisplay}` : 'Sign in to Console'}
            </h2>
            <p className="mt-1.5 text-xs text-neutral-500">
              {isMaster
                ? 'Authenticate with your Master Administrator credentials.'
                : portalMode === 'tenant'
                ? `Enter your ${tenantDisplay} staff credentials to access your isolated workspace.`
                : 'Sign in with your assigned staff or administrator account.'}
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
                placeholder={isMaster ? `admin@${BASE_DOMAIN}` : 'name@company.co.za'}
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

          {portalMode === 'local' && (
            <div className="mt-8 border-t border-neutral-200 pt-5 text-[11px] text-neutral-500 space-y-1">
              <div>
                <span className="font-medium text-[#111111]">Local Master Admin:</span> superadmin@loanmaster.co.za
              </div>
              <div>
                <span className="font-medium text-[#111111]">Local Tenant Ops:</span> admin@loanmaster.co.za
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
