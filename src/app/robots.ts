import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000';

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/privacy-policy', '/roadmap', '/sign-in', '/sign-up'],
        disallow: ['/dashboard/', '/projects/', '/tasks/', '/profile/', '/api/', '/q/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
