import { customerApiOrigin } from '@/lib/customer-security';

const FILE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:(?:-640|-1080|-320)?\.(jpg|png|webp)|-share\.jpg)$/;

/** Streams seller product photos from the internal API (the API is never public). */
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  if (!FILE.test(file)) return new Response(null, { status: 404 });
  const upstream = await fetch(new URL(`/media/${file}`, customerApiOrigin(process.env)), {
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (upstream?.status === 404) {
    // Removed photos (seller deletion, staff takedown) show the neutral placeholder in pages
    // and order history that still reference them.
    return new Response(null, {
      status: 302,
      headers: {
        // A link preview of a removed photo falls back to the default card.
        location: file.endsWith('-share.jpg')
          ? '/og-default.png'
          : '/assets/product-placeholder.svg',
        'cache-control': 'no-store',
      },
    });
  }
  if (!upstream?.ok || !upstream.body) return new Response(null, { status: upstream ? 404 : 502 });
  return new Response(upstream.body, {
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      // Photos never change (immutable); the CDN keeps them a day, as preview copies (see the API).
      'cache-control':
        upstream.headers.get('cache-control') ??
        'public, max-age=31536000, s-maxage=86400, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}
