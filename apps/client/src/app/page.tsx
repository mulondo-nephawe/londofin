'use client';

import { useState } from 'react';
import { useTenant } from '@/contexts/tenant-context';
import { LoanCalculator } from '@/components/loan-calculator';
import { SiteHeader, SiteFooter } from '@/components/site-chrome';
import {
  Shield, ShieldAlert, Check, CheckCircle2, Star,
  Smartphone, User, ClipboardCheck, PiggyBank,
  CheckCircle, ArrowRight, BookOpen, AlertTriangle
} from 'lucide-react';
import Link from 'next/link';

export default function HomePage() {
  const tenant = useTenant();
  const [activeStep, setActiveStep] = useState(1);
  const [activeReviewIdx, setActiveReviewIdx] = useState(0);

  const primaryColor = tenant.primaryColor || '#6C5CE7';
  
  const hero = tenant.landingPageConfig?.hero || {
    title: "Get first loan online in just 15 minutes!",
    subtitle: "Quick, digital loan applications with transparent rates. No hidden fees, no branch visits — just fast funding straight to your bank account.",
    ctaText: "Apply Online Now →",
    heroImageUrl: null
  };

  const contact = (tenant.landingPageConfig?.contact || {
    phone: '0800 999 888',
    email: 'support@londolanifinancial.co.za',
    address: 'Johannesburg, South Africa'
  }) as any;

  const fraudAlertText = tenant.landingPageConfig?.contact?.fraudAlertText || 
    (tenant.landingPageConfig?.contact ? '' : 'Londolani Financial Services only communicates via official channels and will never request third-party payments or personal info via unofficial numbers.');

  const rates = tenant.landingPageConfig?.rates || {
    minTermDays: 62,
    maxTermDays: 120,
    minApr: 24.78,
    maxApr: 60.00,
    exampleAmount: 2000,
    exampleTermDays: 91,
    exampleDailyInterest: 0.15,
    exampleInitiationFee: 265,
    exampleServiceFee: 69
  };

  const exampleInterest = Math.round(rates.exampleAmount * (rates.exampleDailyInterest / 100) * rates.exampleTermDays);
  const totalExampleRepayment = rates.exampleAmount + rates.exampleInitiationFee + rates.exampleServiceFee + exampleInterest;

  const defaultFeatures = [
    {
      title: "Complete Transparency",
      desc: "Once you have accepted the loan conditions, the total repayment cost is always visible from your secure personal profile. Zero hidden charges."
    },
    {
      title: `${tenant.name} Approach`,
      desc: "We guarantee absolute confidentiality and full protection of your personal and credit data, compliant with South African POPIA regulations."
    },
    {
      title: "Simple & Quick Solution",
      desc: "Our dynamic application process is fully paperless and can be securely completed in minutes from the absolute comfort of your home."
    }
  ];

  // Testimonials
  const reviews = [
    {
      name: 'Jessica',
      quote: 'My husband and I moved out of a rented apartment, the owners did not want to return the deposit. Nightmare! But I found this service, sent a request, and had money in my card within an hour. Saved us!',
      stars: 5,
      avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?q=80&w=150&auto=format&fit=crop'
    },
    {
      name: 'Anna',
      quote: 'I always use the services of this company. It is a pleasure to work with them. Completely satisfied with the level of service, instant payouts, and the transparency of the cost calculator.',
      stars: 5,
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?q=80&w=150&auto=format&fit=crop'
    },
    {
      name: 'Sipho',
      quote: 'The simplest and fastest process in SA. DebiCheck authorization is instant, the customer support is friendly, and the terms are exactly what they promise. R8,000 payout same day!',
      stars: 5,
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=150&auto=format&fit=crop'
    }
  ];

  return (
    <main className="min-h-screen flex flex-col bg-[#FAF9F6]">
      <SiteHeader />

      {/* ── 1. Fraud Alert Banner ── */}
      {fraudAlertText && (
        <div className="w-full bg-[#FEF3C7] border-y border-[#FDE68A] py-3 px-6 text-center text-xs font-medium text-[#92400E]">
          <div className="max-w-6xl mx-auto flex items-center justify-center gap-2 flex-wrap">
            <ShieldAlert size={16} className="text-[#D97706] shrink-0" />
            <span>
              <span className="font-bold">Fraud Alert:</span> {fraudAlertText} Suspicious? Contact <a href={`mailto:${contact.email}`} className="underline font-bold hover:text-[#B45309]">{contact.email}</a> immediately.
            </span>
          </div>
        </div>
      )}

      {/* ── 2. Hero Section ── */}
      <section className="relative overflow-hidden py-16 md:py-24 border-b border-gray-100 bg-white">
        <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Hero Left Content */}
          <div className="lg:col-span-7 space-y-6">
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-[#0B1628] leading-tight tracking-tight">
              {hero.title}
            </h1>
            <p className="text-gray-500 text-base sm:text-lg leading-relaxed max-w-xl">
              {hero.subtitle}
            </p>

            {/* Illustration image underneath hero copy */}
            <div className="relative rounded-2xl overflow-hidden shadow-lg border border-gray-100 max-w-xl">
              <img
                src={hero.heroImageUrl || "https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?q=80&w=800&auto=format&fit=crop"}
                alt="Quick Online Finance"
                className="w-full h-[280px] object-cover hover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1628]30 to-transparent pointer-events-none" />
            </div>
          </div>

          {/* Hero Right Calculator */}
          <div className="lg:col-span-5 w-full flex justify-center">
            <LoanCalculator />
          </div>
        </div>
      </section>

      {/* ── 3. Advantages Section ── */}
      <section id="why-us" className="py-20 bg-[#f8fafc]">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-12 space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest" style={{ color: primaryColor }}>
              — SERVICE —
            </span>
            <h2 className="text-3xl font-extrabold text-[#0B1628]">
              {tenant.name} advantages
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {(tenant.landingPageConfig?.features && tenant.landingPageConfig.features.length > 0 ? tenant.landingPageConfig.features : defaultFeatures).map((feat, idx) => {
              const icons = [<CheckCircle2 size={26} />, <Shield size={26} />, <PiggyBank size={26} />];
              return (
                <div key={idx} className="bg-white rounded-2xl border border-gray-100/80 shadow-md p-6 hover:shadow-xl transition-all duration-300 group">
                  <div className="w-14 h-14 rounded-2xl bg-violet-50 text-[#6C5CE7] flex items-center justify-center mb-5 group-hover:scale-110 transition-transform"
                       style={{ color: primaryColor, background: `${primaryColor}0C` }}>
                    {icons[idx % icons.length]}
                  </div>
                  <h3 className="text-lg font-bold text-[#0B1628] mb-3">{feat.title}</h3>
                  <p className="text-gray-500 text-xs leading-relaxed font-medium">
                    {feat.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── 4. Loan App Promotion ── */}
      <section className="py-12 bg-white">
        <div className="max-w-4xl mx-auto px-6">
          <div className="rounded-3xl overflow-hidden bg-gradient-to-r from-[#0B1628] to-[#1E293B] text-white p-8 md:p-12 flex flex-col md:flex-row items-center justify-between gap-8 shadow-xl border border-slate-800">
            <div className="space-y-4 max-w-sm">
              <h3 className="text-2xl font-black tracking-tight">The loan portal</h3>
              <p className="text-[#94A3B8] text-sm leading-relaxed">
                Access your personal borrower profile on any mobile or desktop screen. Manage DebiCheck, make manual settlement repayments, or view contracts.
              </p>
              <div className="pt-2">
                <Link href="/login" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold uppercase tracking-widest text-[#0B1628] bg-white hover:bg-slate-100 transition-colors">
                  <span>Sign In Now</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>

            <div className="flex items-center gap-6 bg-white/5 rounded-2xl p-5 border border-white/10">
              <div className="bg-white p-2.5 rounded-xl shadow-inner">
                <div
                  className="w-24 h-24 bg-cover"
                  style={{
                    backgroundImage: `url('https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(
                      `https://${tenant.domain || 'londofin.co.za'}/apply`
                    )}')`,
                  }}
                />
              </div>
              <div className="text-xs space-y-1">
                <div className="font-bold text-gray-100">Scan to apply</div>
                <div className="text-gray-400">Open your camera</div>
                <div className="text-gray-400">Scan the QR code</div>
                <div className="text-gray-400 font-bold" style={{ color: primaryColor }}>Apply on phone</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 5. Interactive Steps Section ── */}
      <section id="how-it-works" className="py-20 bg-[#f8fafc]">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-16 space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest" style={{ color: primaryColor }}>
              — LOAN —
            </span>
            <h2 className="text-3xl font-extrabold text-[#0B1628]">
              Easy steps to get a loan
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Column: Interactive Mobile Mockup */}
            <div className="lg:col-span-5 flex justify-center">
              <div className="relative w-[280px] h-[560px] bg-slate-950 rounded-[40px] shadow-2xl border-[10px] border-slate-900 p-4 flex flex-col justify-between overflow-hidden">
                {/* Phone Speaker notch */}
                <div className="absolute top-2 left-1/2 -translate-x-1/2 w-28 h-4 bg-slate-900 rounded-full" />
                
                {/* Internal Screen */}
                <div className="flex-grow bg-white rounded-[24px] p-4 flex flex-col justify-between overflow-hidden text-xs">
                  <div className="space-y-4 mt-2">
                    <div className="flex items-center justify-between border-b pb-2">
                      <span className="font-extrabold text-[#0B1628]" style={{ color: primaryColor }}>{tenant.name}</span>
                      <span className="text-[10px] text-gray-400 font-mono">Step {activeStep} of 4</span>
                    </div>

                    {/* Step 1 Screen Content */}
                    {activeStep === 1 && (
                      <div className="space-y-3 animate-fade-in">
                        <div className="text-xs font-bold text-gray-700">Personal Details</div>
                        <div className="space-y-2">
                          <div className="bg-gray-50 border p-2 rounded text-[10px] text-gray-400 font-medium">First name (As in ID)</div>
                          <div className="bg-gray-50 border p-2 rounded text-[10px] text-gray-400 font-medium">Surname (As in ID)</div>
                          <div className="bg-gray-50 border p-2 rounded text-[10px] text-gray-400 font-medium">13-Digit ID Number</div>
                          <div className="bg-gray-50 border p-2 rounded text-[10px] text-gray-400 font-medium">Cellphone Number (+27)</div>
                        </div>
                      </div>
                    )}

                    {/* Step 2 Screen Content */}
                    {activeStep === 2 && (
                      <div className="space-y-3 animate-fade-in">
                        <div className="text-xs font-bold text-gray-700">Documents Pre-Check</div>
                        <div className="space-y-2">
                          <div className="flex items-center gap-2 p-1.5 bg-emerald-50 text-emerald-800 rounded text-[9px] font-semibold border border-emerald-100">
                            <Check size={12} className="text-emerald-600 shrink-0" />
                            <span>South African ID Ready</span>
                          </div>
                          <div className="flex items-center gap-2 p-1.5 bg-emerald-50 text-emerald-800 rounded text-[9px] font-semibold border border-emerald-100">
                            <Check size={12} className="text-emerald-600 shrink-0" />
                            <span>3 Months Bank Statements</span>
                          </div>
                          <div className="flex items-center gap-2 p-1.5 bg-emerald-50 text-emerald-800 rounded text-[9px] font-semibold border border-emerald-100">
                            <Check size={12} className="text-emerald-600 shrink-0" />
                            <span>Recent Payslip (If Employed)</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Step 3 Screen Content */}
                    {activeStep === 3 && (
                      <div className="space-y-3 animate-fade-in">
                        <div className="text-xs font-bold text-gray-700">Financial Profile</div>
                        <div className="space-y-2">
                          <div className="border p-2 rounded text-[10px] font-bold text-gray-700 flex justify-between bg-gray-50">
                            <span>Income Source</span>
                            <span className="text-gray-400 font-normal">Employed</span>
                          </div>
                          <div className="border p-2 rounded text-[10px] font-bold text-gray-700 flex justify-between bg-gray-50">
                            <span>Service Plan</span>
                            <span className="text-gray-400 font-normal">Select Plan</span>
                          </div>
                          <div className="text-[9px] text-gray-400 font-semibold mb-1">Debt Review Status</div>
                          <div className="flex gap-2">
                            <div className="flex-1 p-1 bg-violet-50 text-center font-bold rounded text-[9px] border" style={{ borderColor: primaryColor, color: primaryColor }}>No, I am not</div>
                            <div className="flex-1 p-1 bg-gray-50 text-center font-medium text-gray-400 rounded text-[9px] border">Yes, Under Review</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Step 4 Screen Content */}
                    {activeStep === 4 && (
                      <div className="space-y-3 animate-fade-in">
                        <div className="text-xs font-bold text-gray-700">Verification & Legal</div>
                        <div className="space-y-2 text-[9px] text-gray-500 font-medium leading-relaxed">
                          <div className="flex items-start gap-1.5">
                            <input type="checkbox" checked disabled className="mt-0.5" />
                            <span>Agree to T&C and Privacy Policy</span>
                          </div>
                          <div className="flex items-start gap-1.5">
                            <input type="checkbox" checked disabled className="mt-0.5" />
                            <span>Consent to POPIA credit check</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Phone Bottom CTA */}
                  <div className="space-y-2">
                    <div className="w-full py-2.5 rounded-lg text-white font-bold text-[10px] uppercase tracking-widest text-center shadow-sm"
                         style={{ background: primaryColor }}>
                      Apply Now
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Steps description */}
            <div className="lg:col-span-7 space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-sm" style={{ background: primaryColor }}>
                  {activeStep}
                </div>
                <div>
                  <h3 className="text-xl font-bold text-[#0B1628]">
                    {activeStep === 1 && 'Create an online profile'}
                    {activeStep === 2 && 'Confirm your checklist docs'}
                    {activeStep === 3 && 'Specify financial details'}
                    {activeStep === 4 && 'Legal verification & consent'}
                  </h3>
                  <p className="text-xs text-gray-400 font-semibold uppercase tracking-wider mt-0.5">
                    Step {activeStep} of 4
                  </p>
                </div>
              </div>

              <p className="text-gray-500 text-sm leading-relaxed">
                {activeStep === 1 && 'Enter your basic contact details and South African ID number. Our system connects securely to verify your profile instantly and safely.'}
                {activeStep === 2 && 'Make sure you have your South African ID document, last 3 months of bank statements, and recent payslip ready for direct verification.'}
                {activeStep === 3 && 'Indicate your employment status, monthly income range, and debt review status so that our calculator can customize the best repayment options.'}
                {activeStep === 4 && 'Acknowledge the POPIA consent. This allows us to securely fetch your affordability scoring to finalize payouts directly into your bank.'}
              </p>

              {/* Steps toggles */}
              <div className="grid grid-cols-4 gap-3 pt-4">
                {[1, 2, 3, 4].map((stepNum) => (
                  <button
                    key={stepNum}
                    onClick={() => setActiveStep(stepNum)}
                    className="py-3 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all"
                    style={{
                      borderColor: activeStep === stepNum ? primaryColor : '#E2E8F0',
                      background: activeStep === stepNum ? `${primaryColor}08` : 'white',
                      color: activeStep === stepNum ? primaryColor : '#64748B'
                    }}
                  >
                    Step {stepNum}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 6. Testimonials Section ── */}
      <section className="py-20 bg-white border-b border-gray-100">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-extrabold text-[#0B1628]">
              What people say about us
            </h2>
            <p className="text-gray-400 text-sm mt-2">
              Join thousands of South Africans who have accessed quick and safe micro-finance.
            </p>
          </div>

          {/* Testimonial slider / toggle grid */}
          <div className="max-w-3xl mx-auto space-y-8">
            <div className="bg-gray-50 border border-gray-100 rounded-2xl p-8 relative shadow-sm">
              <div className="flex gap-1 text-amber-400 mb-4 justify-center">
                {[...Array(reviews[activeReviewIdx].stars)].map((_, i) => (
                  <Star key={i} size={16} fill="currentColor" />
                ))}
              </div>
              <p className="text-gray-600 text-sm leading-relaxed italic text-center mb-6">
                "{reviews[activeReviewIdx].quote}"
              </p>
              <div className="flex items-center justify-center gap-3">
                <img
                  src={reviews[activeReviewIdx].avatar}
                  alt={reviews[activeReviewIdx].name}
                  className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-md"
                />
                <span className="font-bold text-[#0B1628] text-sm">
                  {reviews[activeReviewIdx].name}
                </span>
              </div>
            </div>

            {/* Dots navigation */}
            <div className="flex justify-center gap-2">
              {reviews.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveReviewIdx(idx)}
                  className="w-2.5 h-2.5 rounded-full transition-all"
                  style={{
                    background: activeReviewIdx === idx ? primaryColor : '#E2E8F0',
                    width: activeReviewIdx === idx ? '24px' : '10px'
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── 7. Worked Example & Rates Disclosure ── */}
      <section id="about" className="py-20 bg-[#f8fafc]">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-14 space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest" style={{ color: primaryColor }}>
              HOW IT WORKS
            </span>
            <h2 className="text-3xl font-extrabold text-[#0B1628]">
              PayDay Loans: what it is
            </h2>
            <p className="text-gray-400 text-xs">
              Advantages, how to apply, and repayment options.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Terms and Rates Bullet List (Left) */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-100 shadow-sm p-8 flex flex-col justify-between">
              <div className="space-y-6">
                <h3 className="text-lg font-bold text-[#0B1628]">Terms & Benefits of {tenant.name}</h3>
                <p className="text-gray-500 text-xs leading-relaxed font-medium">
                  Know your precious time and money. No need to visit anywhere to handover documents. Apply from wherever you are. You can submit an application anytime you want, just using your phone. The process of making a decision and transferring money takes less than 24 hours upon approval.
                </p>                <div className="space-y-4">
                  <h4 className="text-xs font-bold text-[#0B1628] uppercase tracking-wider">Terms and Rates</h4>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-gray-500 font-semibold leading-relaxed">
                    <li className="flex items-center gap-2">
                      <CheckCircle size={14} style={{ color: primaryColor }} />
                      <span>Minimum loan: {rates.minTermDays} days</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle size={14} style={{ color: primaryColor }} />
                      <span>Maximum loan: {rates.maxTermDays} days</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle size={14} style={{ color: primaryColor }} />
                      <span>Maximum annual percentage rate: {rates.maxApr}%</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle size={14} style={{ color: primaryColor }} />
                      <span>Minimum annual percentage rate: {rates.minApr}%</span>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-gray-100 text-[10px] text-gray-400">
                NCR Registration Number: {tenant.ncrNumber || 'NCRCP21001'} · Under NCA regulations
              </div>
            </div>

            {/* worked Example card (Right) */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-100 shadow-sm p-8 flex flex-col justify-between">
              <div className="space-y-6">
                <div className="flex items-center gap-2 text-violet-600" style={{ color: primaryColor }}>
                  <BookOpen size={20} />
                  <h3 className="text-lg font-bold text-[#0B1628]">Worked Example</h3>
                </div>

                <div className="space-y-3.5 text-xs text-gray-500 font-semibold">
                  <p>You want to take your first {tenant.name} loan.</p>
                  <div className="divide-y divide-gray-50">
                    <div className="py-2.5 flex justify-between">
                      <span>Loan Amount Requested</span>
                      <span className="font-bold text-[#0B1628]">R {rates.exampleAmount.toLocaleString()}.00</span>
                    </div>
                    <div className="py-2.5 flex justify-between">
                      <span>Loan Term Chosen</span>
                      <span className="font-bold text-[#0B1628]">{rates.exampleTermDays} Days</span>
                    </div>
                    <div className="py-2.5 flex justify-between">
                      <span>Interest Rate (Max)</span>
                      <span className="font-bold text-[#0B1628]">{rates.exampleDailyInterest}% per day</span>
                    </div>
                    <div className="py-2.5 flex justify-between">
                      <span>Initiation Fee</span>
                      <span className="font-bold text-[#0B1628]">R {rates.exampleInitiationFee.toLocaleString()}.00</span>
                    </div>
                    <div className="py-2.5 flex justify-between">
                      <span>Service Fee (Monthly)</span>
                      <span className="font-bold text-[#0B1628]">R {rates.exampleServiceFee.toLocaleString()}.00</span>
                    </div>
                    <div className="py-2.5 flex justify-between">
                      <span>Estimated Interest</span>
                      <span className="font-bold text-[#0B1628]">R {exampleInterest.toLocaleString()}.00 ZAR</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-gray-100">
                <div className="flex justify-between text-sm font-bold text-gray-700">
                  <span>Total Repayment Cost</span>
                  <span style={{ color: primaryColor }} className="text-base font-extrabold">R {totalExampleRepayment.toLocaleString()}.00 ZAR</span>
                </div>
              </div>
            </div>
          </div>

          {/* Dynamic Branding Banner Image Box */}
          <div className="mt-10 rounded-3xl overflow-hidden shadow-md border border-gray-100/60 max-h-[300px] w-full relative group">
            <img
              src="https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?q=80&w=1200&auto=format&fit=crop"
              alt="Londolani Finance"
              className="w-full h-[240px] md:h-[300px] object-cover group-hover:scale-102 transition-transform duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-transparent pointer-events-none" />
            <div className="absolute bottom-6 left-8 text-white space-y-1">
              <span className="text-[9px] font-bold uppercase tracking-widest text-[#FEF3C7] tracking-widest">
                NCR Registration Number: {tenant.ncrNumber || 'NCRCP21001'}
              </span>
              <h4 className="text-lg md:text-xl font-extrabold tracking-tight">Simple. Digital. Transparent Loans.</h4>
            </div>
          </div>
        </div>
      </section>

      {/* ── 8. FAQ Section ── */}
      <FAQSection />

      <SiteFooter />
    </main>
  );
}

function FAQSection() {
  const tenant = useTenant();
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const primaryColor = tenant.primaryColor || '#6C5CE7';

  const defaultFaqs = [
    {
      q: 'What are the requirements to apply?',
      a: 'You need to be a South African citizen, 18 years or older, have a valid South African ID, an active bank account, and be currently employed with a regular income.',
    },
    {
      q: 'How quickly will I receive the funds?',
      a: 'Once your application is approved and your DebiCheck mandate is authenticated, funds are typically deposited into your bank account within 24-48 hours via EFT.',
    },
    {
      q: 'Do you perform credit checks?',
      a: 'Yes, as an NCR registered credit provider, we are required by the National Credit Act to perform affordability and credit assessments before granting any loan.',
    },
    {
      q: 'Are there any hidden fees?',
      a: 'Absolutely not. All fees are disclosed upfront on our calculator and in your loan agreement. We charge only NCA-regulated initiation fees, monthly service fees, and interest — nothing more.',
    },
    {
      q: 'How do I repay my loan?',
      a: 'Repayments are collected automatically via DebiCheck (authenticated debit order) from your bank account on your chosen debit day each month.',
    }
  ];

  const faqs = tenant.landingPageConfig?.faqs && tenant.landingPageConfig.faqs.length > 0
    ? tenant.landingPageConfig.faqs
    : defaultFaqs;

  return (
    <section id="faq" className="py-20 bg-white border-b border-gray-100">
      <div className="max-w-3xl mx-auto px-6">
        <div className="text-center mb-12">
          <h2 className="text-3xl font-extrabold text-[#0B1628]">Got Questions?</h2>
          <p className="text-gray-400 text-sm mt-2">
            Everything you need to know about getting an instant loan. If you need more help, our team is standing by.
          </p>
        </div>

        <div className="space-y-3">
          {faqs.map((faq, i) => {
            const isOpen = openIdx === i;
            return (
              <div
                key={i}
                className={`rounded-2xl border transition-all ${isOpen ? 'shadow-md' : 'shadow-sm hover:shadow-md'}`}
                style={{ borderColor: isOpen ? primaryColor + '40' : '#e5e7eb' }}
              >
                <button
                  onClick={() => setOpenIdx(isOpen ? null : i)}
                  className="w-full flex items-center justify-between p-5 text-left"
                >
                  <span className="font-bold text-sm text-[#0B1628]" style={isOpen ? { color: primaryColor } : {}}>
                    {faq.q}
                  </span>
                  <div
                    className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ml-4 text-white transition-all"
                    style={{ background: isOpen ? primaryColor : '#e5e7eb', color: isOpen ? 'white' : '#6b7280' }}
                  >
                    {isOpen ? '-' : '+'}
                  </div>
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 -mt-1">
                    <p className="text-gray-500 text-sm leading-relaxed">{faq.a}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
