'use client';

import { useTenant } from '@/contexts/tenant-context';
import { SiteHeader, SiteFooter } from '@/components/site-chrome';

export default function PrivacyPage() {
  const tenant = useTenant();
  return (
    <main className="min-h-screen flex flex-col bg-[#FAF9F7]">
      <SiteHeader />
      <div className="max-w-3xl mx-auto px-6 py-16 flex-grow space-y-6 text-sm text-gray-700 leading-relaxed">
        <h1 className="text-3xl font-black text-[#0B1628]">Privacy Policy</h1>
        <p className="text-xs text-gray-500">
          {tenant.name} · Protection of Personal Information Act 4 of 2013 (POPIA) Compliance Notice.
        </p>
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#0B1628]">1. Information We Collect</h2>
          <p>
            We collect your South African ID number, contact details, employment and income information, banking details, and FICA/NCA verification documents (SA ID, Proof of Residence, Payslip, and 3-Month Bank Statements) strictly to verify identity, perform NCA affordability checks, and manage your credit facility.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#0B1628]">2. Data Security &amp; Retention</h2>
          <p>
            All personal data and uploaded documents are encrypted in transit (TLS 1.3) and stored securely with full audit trails. Records are retained for the statutory period required by the National Credit Act and FICA.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#0B1628]">3. Your POPIA Rights</h2>
          <p>
            You have the right to request access to, correction of, or deletion of your personal information (subject to statutory credit-ledger retention requirements) by contacting {tenant.name} support.
          </p>
        </section>
      </div>
      <SiteFooter />
    </main>
  );
}
