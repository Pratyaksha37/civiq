import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Personal and staff areas carry no public content.
      disallow: [
        '/account',
        '/dashboard',
        '/track',
        '/sign-in',
        '/register',
        '/forgot-password',
        '/reset-password',
        '/api/',
      ],
    },
    sitemap: new URL('/sitemap.xml', siteUrl).toString(),
  };
}
