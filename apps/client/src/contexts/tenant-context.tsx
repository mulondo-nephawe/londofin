'use client';

import { createContext, useContext, ReactNode } from 'react';

export interface TenantConfig {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  logoUrl: string | null;
  primaryColor: string;
  ncrNumber: string | null;
  landingPageConfig?: {
    hero: {
      title: string;
      subtitle: string;
      ctaText: string;
      heroImageUrl: string | null;
    };
    features: { title: string; desc: string }[];
    contact: {
      phone: string;
      email: string;
      address: string;
      whatsapp?: string;
      facebook?: string;
      instagram?: string;
      twitter?: string;
      linkedin?: string;
      fraudAlertText?: string;
    };
    rates?: {
      minTermDays: number;
      maxTermDays: number;
      minApr: number;
      maxApr: number;
      exampleAmount: number;
      exampleTermDays: number;
      exampleDailyInterest: number;
      exampleInitiationFee: number;
      exampleServiceFee: number;
    };
    faqs?: { q: string; a: string }[];
  };
  calculatorConfig?: {
    minAmount: number;
    maxAmount: number;
    defaultAmount: number;
    minTerm: number;
    maxTerm: number;
    defaultTerm: number;
  };
}

const TenantContext = createContext<TenantConfig | null>(null);

export function TenantProvider({ children, initialTenant }: { children: ReactNode; initialTenant: TenantConfig }) {
  return <TenantContext.Provider value={initialTenant}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
}
