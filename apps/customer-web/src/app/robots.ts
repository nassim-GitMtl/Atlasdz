import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const origin = process.env['CUSTOMER_WEB_ORIGIN'];
  if (process.env['ATLAS_LIVE_CHECKOUT'] !== 'true') {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  return {
    rules: {
      userAgent: '*',
      // Category pages in other languages stay crawlable; their filtered copies do not.
      allow: ['/', '/category/*?lang='],
      disallow: [
        // Search results and filtered categories are noindex already, and crawling them cost
        // most of the shop's server time (2026-12-22). Products are listed in the sitemap.
        '/search',
        '/category/*?*',
        '/favorites',
        '/following',
        '/import-request',
        '/account',
        '/cart',
        '/checkout',
        '/orders',
        '/notifications',
        '/support',
        '/login',
        '/forgot-password',
        '/reset-password',
        '/verify-email',
      ],
    },
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}
