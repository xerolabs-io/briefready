import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/site-url';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/plans',
          '/roadmap',
          '/privacy-policy',
          '/sign-in',
          '/sign-up',
        ],
        disallow: [
          '/dashboard',
          '/projects',
          '/tasks',
          '/api',
          '/q',
          '/invite',
          '/__clerk',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
