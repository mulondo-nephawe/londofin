import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: 'https://londofin.co.za/', lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: 'https://londofin.co.za/apply', lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: 'https://londofin.co.za/contact', lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
  ];
}
