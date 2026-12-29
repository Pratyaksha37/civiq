import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { path: '/', priority: 1, changeFrequency: 'weekly' as const },
    { path: '/report', priority: 0.9, changeFrequency: 'monthly' as const },
    { path: '/issues', priority: 0.8, changeFrequency: 'daily' as const },
    { path: '/privacy', priority: 0.4, changeFrequency: 'yearly' as const },
  ].map(({ path, priority, changeFrequency }) => ({
    url: new URL(path, siteUrl).toString(),
    changeFrequency,
    priority,
  }));
}
