import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

const BASE_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_BASE_DOMAIN || 'yourloanadmin.co.za';
const BASE_URL = `https://${BASE_DOMAIN}`;

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: 'YourLoanAdmin | Institutional NCR-Compliant Lending SaaS',
    template: '%s | YourLoanAdmin',
  },
  description:
    'Institutional multi-tenant loan & creditors management platform for South African NCR-registered credit providers. NCA S80/81/93/125, Form 39/40, SACRRA L700v2, and automated collections.',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_ZA',
    url: BASE_URL,
    siteName: 'YourLoanAdmin',
    title: 'YourLoanAdmin | Institutional NCR-Compliant Lending SaaS',
    description:
      'Multi-tenant loan management, NCR compliance, SACRRA L700v2 reporting, and automated collections for South African credit providers.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'YourLoanAdmin — Institutional Lending Platform',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'YourLoanAdmin | Institutional NCR-Compliant Lending SaaS',
    description:
      'Multi-tenant loan management, NCR compliance, SACRRA L700v2 reporting, and automated collections for South African credit providers.',
    images: ['/og-image.png'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: 'YourLoanAdmin',
      url: BASE_URL,
      logo: `${BASE_URL}/og-image.png`,
      sameAs: [],
    },
    {
      '@type': 'SoftwareApplication',
      name: 'YourLoanAdmin',
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web',
      url: BASE_URL,
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'ZAR',
        lowPrice: '2499',
        highPrice: '14999',
      },
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
