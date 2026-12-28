import { TenantProvider } from '@/contexts/tenant-context';
import { ThemeProvider } from '@/components/theme-provider';
import { ClientToaster } from '@/components/ClientToaster';
import './globals.css';
import { headers } from 'next/headers';
import { clientApi } from '@/lib/api';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const headerList = headers();
  const host = headerList.get('host') || 'londofin.co.za';
  const cleanHost = host.split(':')[0];
  const baseUrl = cleanHost === 'localhost' || cleanHost === '127.0.0.1'
    ? 'https://londofin.co.za'
    : `https://${cleanHost}`;

  try {
    const tenant = await clientApi.getTenantByHostname(host);
    const title = `${tenant.name} — Apply for an NCR-Compliant Loan`;
    const description = `Apply for a personal loan with ${tenant.name}. NCR Reg: ${tenant.ncrNumber || 'Pending'}. Fast, digital, and fully NCA compliant.`;
    return {
      metadataBase: new URL(baseUrl),
      title,
      description,
      alternates: { canonical: '/' },
      openGraph: {
        type: 'website',
        locale: 'en_ZA',
        url: baseUrl,
        siteName: tenant.name,
        title,
        description,
        images: [{ url: '/og-image.png', width: 1200, height: 630, alt: tenant.name }],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: ['/og-image.png'],
      },
    };
  } catch {
    return {
      metadataBase: new URL('https://londofin.co.za'),
      title: 'LondoFin — Apply for a Loan',
      description: 'NCR compliant microlending application gateway powered by YourLoanAdmin.',
      alternates: { canonical: '/' },
    };
  }
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headerList = headers();
  const host = headerList.get('host') || 'londofin.co.za';
  const tenant = await clientApi.getTenantByHostname(host);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FinancialService',
    name: tenant.name,
    url: `https://${tenant.domain || 'londofin.co.za'}`,
    areaServed: 'ZA',
    currenciesAccepted: 'ZAR',
  };

  return (
    <html lang="en">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="min-h-screen bg-[#FAF9F7] text-[#111111]">
        <TenantProvider initialTenant={tenant}>
          <ThemeProvider>
            {children}
            <ClientToaster />
          </ThemeProvider>
        </TenantProvider>
      </body>
    </html>
  );
}
