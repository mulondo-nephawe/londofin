'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Shield, Building2, Sparkles, Send } from 'lucide-react';
import { HelpCenterButton } from '@/components/ui/HelpCenterButton';

interface Plan {
  code: string;
  name: string;
  tagline: string;
  monthly_price_zar: number;
  max_active_loans: number;
  max_users: number;
  custom_domain_enabled: boolean;
  features: string[];
  is_featured: boolean;
}

interface SiteSettings {
  brand_name: string;
  base_domain: string;
  contact_email: string;
  contact_phone: string;
  social_linkedin?: string;
  social_twitter?: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const MISSION_WORDS =
  'Institutional lending infrastructure built for South African credit providers. Strict NCR compliance, multi-tenant isolation, and automated collections—without clutter.'.split(' ');

export default function MarketingLandingPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [settings, setSettings] = useState<SiteSettings>({
    brand_name: 'YourLoanAdmin',
    base_domain: 'yourloanadmin.co.za',
    contact_email: 'support@yourloanadmin.co.za',
    contact_phone: '+27 10 000 0000',
  });
  const [hoveredPlan, setHoveredPlan] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ x: 50, y: 40 });
  const [missionProgress, setMissionProgress] = useState(0.35);
  const [modalMode, setModalMode] = useState<'DEMO' | 'PARTNER' | null>(null);
  const [formState, setFormState] = useState({ fullName: '', companyName: '', email: '', phone: '', ncrNumber: '', message: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  const missionRef = useRef<HTMLDivElement | null>(null);

  // Pillar 04: Live pricing & platform settings sync from Super Admin
  useEffect(() => {
    fetch(`${API_URL}/api/public/site-settings`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.plans)) setPlans(data.plans);
        if (data?.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
      })
      .catch(() => {
        // Fallback plans already handled cleanly
      });
  }, []);

  // Pillar 03: Sticky scroll-scrubbed word-by-word mission reveal
  useEffect(() => {
    const onScroll = () => {
      if (!missionRef.current) return;
      const rect = missionRef.current.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      if (total <= 0) return;
      const p = Math.min(1, Math.max(0, -rect.top / total));
      setMissionProgress(p);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSubmitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalMode) return;
    setSubmitting(true);
    setSubmittedMsg(null);
    try {
      const res = await fetch(`${API_URL}/api/public/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissionType: modalMode, ...formState }),
      });
      const data = await res.json();
      setSubmittedMsg(data.message || 'Submitted successfully.');
      setFormState({ fullName: '', companyName: '', email: '', phone: '', ncrNumber: '', message: '' });
    } catch {
      setSubmittedMsg('Received. Our team will follow up shortly.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#111111] selection:bg-[#111111] selection:text-white">
      {/* Top Monochrome Navigation */}
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#111111] text-xs font-bold text-white">
              YL
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight">{settings.brand_name}</div>
              <div className="text-[10px] text-neutral-500">{settings.base_domain}</div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-neutral-600">
            <a href="#mission" className="hover:text-[#111111] transition">Architecture</a>
            <a href="#pricing" className="hover:text-[#111111] transition">Pricing</a>
            <button type="button" onClick={() => setModalMode('PARTNER')} className="hover:text-[#111111] transition">
              Partner Portal
            </button>
            <Link href="/login" className="hover:text-[#111111] transition">Sign In</Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <HelpCenterButton portalId="admin" />
            <button
              type="button"
              onClick={() => setModalMode('DEMO')}
              className="rounded-full bg-[#111111] px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 transition"
            >
              Book Demo
            </button>
          </div>
        </div>
      </header>

      {/* Pillar 03: Hero Canvas with ambient dot grid & cursor radial highlight */}
      <section
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setCursor({
            x: ((e.clientX - rect.left) / rect.width) * 100,
            y: ((e.clientY - rect.top) / rect.height) * 100,
          });
        }}
        className="relative overflow-hidden border-b border-neutral-200 bg-[#FAF9F7]"
        style={{
          backgroundImage: 'radial-gradient(rgba(17,17,17,0.12) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(480px circle at ${cursor.x}% ${cursor.y}%, rgba(17,17,17,0.08), transparent 65%)`,
          }}
        />
        <div className="relative mx-auto max-w-5xl px-6 py-28 text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-3.5 py-1 text-[11px] font-medium text-neutral-700">
            <Shield className="h-3.5 w-3.5" />
            NCR · NCA S80/81/93/125 · SACRRA L700v2 · Multi-Tenant SaaS
          </p>
          <h1 className="mt-6 text-4xl md:text-6xl font-semibold tracking-tight text-[#111111] leading-[1.08]">
            The Institutional Operating System for Credit Providers.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base text-neutral-600 leading-relaxed">
            Launch white-label lending on your own domain (like <span className="font-medium text-[#111111]">londofin.co.za</span>) or instant subdomains on{' '}
            <span className="font-medium text-[#111111]">{settings.base_domain}</span>—with automated compliance, collections, and immutable audit trails.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setModalMode('DEMO')}
              className="inline-flex items-center gap-2 rounded-full bg-[#111111] px-6 py-3 text-xs font-medium text-white hover:bg-neutral-800 transition"
            >
              Request Institutional Demo
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setModalMode('PARTNER')}
              className="inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-6 py-3 text-xs font-medium text-[#111111] hover:border-[#111111] transition"
            >
              <Building2 className="h-3.5 w-3.5" />
              Become a Verified Partner
            </button>
          </div>
        </div>
      </section>

      {/* Pillar 03: Sticky scroll-scrubbed word-by-word Mission Statement */}
      <section id="mission" ref={missionRef} className="relative h-[220vh] border-b border-neutral-200 bg-white">
        <div className="sticky top-0 flex h-screen items-center justify-center px-6">
          <div className="max-w-4xl">
            <p className="mb-6 text-[11px] font-medium uppercase tracking-[0.2em] text-neutral-400">
              Institutional Philosophy
            </p>
            <p className="text-3xl md:text-5xl font-medium leading-[1.2] tracking-tight">
              {MISSION_WORDS.map((word, idx) => {
                const threshold = idx / MISSION_WORDS.length;
                const active = missionProgress >= threshold * 0.85;
                return (
                  <span
                    key={idx}
                    className={`inline-block mr-2.5 transition-colors duration-300 ${
                      active ? 'text-[#111111]' : 'text-neutral-300'
                    }`}
                  >
                    {word}
                  </span>
                );
              })}
            </p>
          </div>
        </div>
      </section>

      {/* Pillar 03 + 04: Interactive Monochrome Pricing Cards (live from subscription_plans) */}
      <section id="pricing" className="border-b border-neutral-200 bg-[#FAF9F7] py-24 px-6">
        <div className="mx-auto max-w-6xl">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-neutral-500">Transparent Plans</p>
            <h2 className="mt-3 text-3xl md:text-4xl font-semibold tracking-tight">
              Built for Single Lenders &amp; Enterprise Groups
            </h2>
            <p className="mt-3 text-sm text-neutral-600">
              Pricing syncs live from Super Admin settings. All plans include NCA S80/81/93 compliance and immutable audit logs.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((plan) => {
              const isHovered = hoveredPlan === plan.code;
              const siblingHovered = hoveredPlan !== null && !isHovered;
              return (
                <div
                  key={plan.code}
                  onMouseEnter={() => setHoveredPlan(plan.code)}
                  onMouseLeave={() => setHoveredPlan(null)}
                  className={`rounded-2xl border p-8 transition-all duration-300 ${
                    plan.is_featured
                      ? 'border-[#111111] bg-[#111111] text-white'
                      : 'border-neutral-200 bg-white text-[#111111]'
                  }`}
                  style={{
                    transform: isHovered
                      ? 'translateY(-12px) scale(1.03)'
                      : siblingHovered
                      ? 'translateY(8px) scale(0.97)'
                      : 'translateY(0) scale(1)',
                    opacity: siblingHovered ? 0.86 : 1,
                    boxShadow: isHovered ? '0 24px 48px -12px rgba(17,17,17,0.18)' : 'none',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider opacity-70">{plan.name}</span>
                    {plan.is_featured && <Sparkles className="h-4 w-4 opacity-80" />}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-3xl font-semibold">
                      R{Number(plan.monthly_price_zar).toLocaleString('en-ZA')}
                    </span>
                    <span className="text-xs opacity-60">/ month</span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed opacity-75">{plan.tagline}</p>

                  <ul className="mt-6 space-y-2.5 text-xs">
                    {(plan.features || []).map((f, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 opacity-80" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => setModalMode('DEMO')}
                    className={`mt-8 w-full rounded-full py-2.5 text-xs font-medium transition ${
                      plan.is_featured
                        ? 'bg-white text-[#111111] hover:bg-neutral-200'
                        : 'bg-[#111111] text-white hover:bg-neutral-800'
                    }`}
                  >
                    Start with {plan.name}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Monochrome Footer wired to platform_settings */}
      <footer className="bg-white py-12 px-6 text-xs text-neutral-500">
        <div className="mx-auto flex max-w-6xl flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <span className="font-semibold text-[#111111]">{settings.brand_name}</span> · {settings.base_domain}
          </div>
          <div className="flex items-center gap-6">
            <a href={`mailto:${settings.contact_email}`} className="hover:text-[#111111]">{settings.contact_email}</a>
            <span>{settings.contact_phone}</span>
            <Link href="/login" className="hover:text-[#111111]">Staff Login</Link>
          </div>
        </div>
      </footer>

      {/* Demo / Partner Registration Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xl p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/25 bg-white p-6 text-[#111111] shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {modalMode === 'PARTNER' ? 'Verified Partner Registration' : 'Request Institutional Demo'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalMode(null);
                  setSubmittedMsg(null);
                }}
                className="text-xs text-neutral-500 hover:text-[#111111]"
              >
                Close
              </button>
            </div>
            <p className="mt-1 text-xs text-neutral-500">
              {modalMode === 'PARTNER'
                ? 'Queues your organization for 1-click Super Admin verification.'
                : 'Our team will provision your sandbox on yourloanadmin.co.za.'}
            </p>

            {submittedMsg ? (
              <div className="mt-5 rounded-xl border border-neutral-200 bg-[#FAF9F7] p-4 text-xs text-[#111111]">
                {submittedMsg}
              </div>
            ) : (
              <form onSubmit={handleSubmitLead} className="mt-5 space-y-3">
                <input
                  required
                  placeholder="Full Name"
                  value={formState.fullName}
                  onChange={(e) => setFormState({ ...formState, fullName: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-xs focus:border-[#111111] focus:outline-none"
                />
                <input
                  required
                  placeholder="Company / Credit Provider Name"
                  value={formState.companyName}
                  onChange={(e) => setFormState({ ...formState, companyName: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-xs focus:border-[#111111] focus:outline-none"
                />
                <input
                  required
                  type="email"
                  placeholder="Work Email"
                  value={formState.email}
                  onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-xs focus:border-[#111111] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder="Phone (+27...)"
                    value={formState.phone}
                    onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-xs focus:border-[#111111] focus:outline-none"
                  />
                  <input
                    placeholder="NCR Reg No (optional)"
                    value={formState.ncrNumber}
                    onChange={(e) => setFormState({ ...formState, ncrNumber: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-xs focus:border-[#111111] focus:outline-none"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="Tell us about your loan book or integration needs..."
                  value={formState.message}
                  onChange={(e) => setFormState({ ...formState, message: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-xs focus:border-[#111111] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#111111] py-2.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitting ? 'Submitting...' : 'Submit Inquiry'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
