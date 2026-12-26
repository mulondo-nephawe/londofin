import { NextRequest, NextResponse } from 'next/server';

const BASE_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_BASE_DOMAIN || 'yourloanadmin.co.za';

export function middleware(req: NextRequest) {
  const { nextUrl } = req;
  const host = (req.headers.get('host') || '').split(':')[0].toLowerCase();
  const proto = req.headers.get('x-forwarded-proto');
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');

  // 1. Enforce HTTPS in production
  if (!isLocal && proto && proto !== 'https') {
    const httpsUrl = new URL(nextUrl.pathname + nextUrl.search, `https://${host}`);
    return NextResponse.redirect(httpsUrl, 308);
  }

  // 2. Subdomain portal isolation (Pillar 01)
  if (!isLocal) {
    const isPublicApex = host === BASE_DOMAIN || host === `www.${BASE_DOMAIN}`;
    const isAdminSubdomain = host === `admin.${BASE_DOMAIN}`;
    const isPartnerSubdomain = host === `partners.${BASE_DOMAIN}`;

    // Redirect /super-admin and /partner off the public apex domain
    if (isPublicApex) {
      if (nextUrl.pathname === '/') {
        return NextResponse.rewrite(new URL('/marketing', req.url));
      }
      if (nextUrl.pathname.startsWith('/super-admin') || nextUrl.pathname.startsWith('/superadmin')) {
        return NextResponse.redirect(new URL(nextUrl.pathname.replace('/superadmin', '/super-admin'), `https://admin.${BASE_DOMAIN}`));
      }
      if (nextUrl.pathname.startsWith('/partner')) {
        return NextResponse.redirect(new URL(nextUrl.pathname, `https://partners.${BASE_DOMAIN}`));
      }
    }

    // Route admin.<BASE_DOMAIN> root directly to Super Admin Command Centre
    if (isAdminSubdomain && nextUrl.pathname === '/') {
      return NextResponse.rewrite(new URL('/super-admin', req.url));
    }

    // Route partners.<BASE_DOMAIN> root directly to Partner Portal
    if (isPartnerSubdomain && nextUrl.pathname === '/') {
      return NextResponse.rewrite(new URL('/partner', req.url));
    }
  }

  const response = NextResponse.next();
  response.headers.set('x-portal-host', host || 'localhost');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|docs/|og-image.png).*)'],
};
