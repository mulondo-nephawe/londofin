'use client';

import { useTenant } from '@/contexts/tenant-context';
import { SiteHeader, SiteFooter } from '@/components/site-chrome';

export default function TermsPage() {
  const tenant = useTenant();
  return (
    <main className="min-h-screen flex flex-col bg-[#FAF9F7]">
      <SiteHeader />
      <div className="max-w-3xl mx-auto px-6 py-16 flex-grow space-y-6 text-sm text-gray-700 leading-relaxed">
        <h1 className="text-3xl font-black text-[#0B1628]">Terms &amp; Conditions</h1>
        <p className="text-xs text-gray-500">
          {tenant.name} · Registered Credit Provider ({tenant.ncrNumber || 'NCRCP Pending'}) · Governed by the National Credit Act 34 of 2005 (NCA).
        </p>
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#0B1628]">1. Credit Assessment &amp; Affordability (NCA S81)</h2>
          <p>
            All loan applications are subject to mandatory affordability and reckless credit assessments in accordance with Sections 80 and 81 of the National Credit Act. Interest rates, initiation fees (capped under NCA S101), and monthly service fees are disclosed in your Pre-Agreement Statement and Quotation before you sign.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#0B1628]">2. Electronic Signatures (ECTA)</h2>
          <p>
            Credit agreements accepted via our 6-digit OTP verification carry a legally binding electronic signature and SHA-256 audit hash under the Electronic Communications and Transactions Act 25 of 2002.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#0B1628]">3. Cooling-Off &amp; Early Settlement</h2>
          <p>
            You may settle your credit agreement early at any time in terms of Section 125 of the NCA and request an official Statement of Account or Paid-Up Letter directly from your personal account portal.
          </p>
        </section>
      </div>
      <SiteFooter />
    </main>
  );
}
