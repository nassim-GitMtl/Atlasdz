import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  // A photo in « Contactez-nous » (5 MB at most) goes through a server action.
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
  // Same headers as the VPS proxy (Caddy), so hosts without it (e.g. Vercel) send them too.
  // The page Content Security Policy, with its per-request nonce, comes from proxy.ts.
  // Links that open the app (2026-12-20): the files Android and iPhone look for.
  async rewrites() {
    return [
      { source: '/.well-known/assetlinks.json', destination: '/app-links/android' },
      { source: '/.well-known/apple-app-site-association', destination: '/app-links/apple' },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
        ],
      },
      {
        // Bundled pictures (logo, categories). Their names do not change with their content, so
        // 30 days rather than a year; the image optimizer passes this on to its resized copies.
        source: '/assets/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' },
        ],
      },
    ];
  },
};

export default nextConfig;
