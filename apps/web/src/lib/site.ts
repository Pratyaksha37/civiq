/**
 * The public origin used for canonical links, Open Graph and the sitemap.
 * Set SITE_URL in production; WEB_ORIGIN (shared with the API) is the
 * fallback, then the local development address.
 */
export const siteUrl = new URL(
  process.env.SITE_URL ?? process.env.WEB_ORIGIN ?? 'http://localhost:3000',
);
