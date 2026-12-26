import type { MetadataRoute } from 'next';

const BASE_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_BASE_DOMAIN || 'yourloanadmin.co.za';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/'],
        disallow: [
          '/api/',
          '/super-admin/',
          '/admin/',
          '/partner/',
          '/agent/',
          '/borrowers/',
          '/loans/',
          '/contracts/',
          '/mandates/',
          '/payments/',
          '/creditors/',
          '/capital/',
          '/compliance/',
          '/l700/',
          '/fraud/',
          '/audit/',
          '/settings/',
        ],
      },
    ],
    sitemap: `https://${BASE_DOMAIN}/sitemap.xml`,
  };
}
