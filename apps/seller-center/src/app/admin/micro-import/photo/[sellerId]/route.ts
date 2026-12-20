import { apiOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A micro-importer's card photo, for signed-in staff only (never cached, never public). */
export async function GET(_request: Request, context: { params: Promise<{ sellerId: string }> }) {
  const { sellerId } = await context.params;
  if (!UUID.test(sellerId)) return new Response(null, { status: 404 });
  const token = await accessToken();
  if (!token) return new Response(null, { status: 401 });
  const upstream = await fetch(
    new URL(`/api/v1/admin/micro-import/profiles/${sellerId}/photo`, apiOrigin(process.env)),
    {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { authorization: `Bearer ${token}` },
    },
  ).catch(() => null);
  if (!upstream?.ok || !upstream.body)
    return new Response(null, { status: upstream ? upstream.status : 502 });
  return new Response(upstream.body, {
    headers: {
      'content-type': 'image/webp',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}
