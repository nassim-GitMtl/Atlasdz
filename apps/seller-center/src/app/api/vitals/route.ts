import { VitalsInputSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { apiOrigin } from '@/lib/security';

/**
 * Real-user speed from this site's pages (components/speed-reporter.tsx), forwarded to the API.
 * Only same-site requests are accepted; the API keeps daily counts per page kind, nothing else.
 */
export async function POST(request: NextRequest) {
  // Same site only: the Origin's host must be the host this request was sent to.
  const origin = request.headers.get('origin');
  let sameSite = origin === null;
  try {
    sameSite ||= new URL(origin ?? '').host === request.headers.get('host');
  } catch {
    sameSite = false;
  }
  if (!sameSite) return new NextResponse(null, { status: 403 });
  const text = await request.text().catch(() => '');
  if (text.length > 4_000) return new NextResponse(null, { status: 413 });
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Rejected below.
  }
  const input = VitalsInputSchema.safeParse(parsed);
  if (!input.success) return new NextResponse(null, { status: 400 });
  const api = apiOrigin(process.env);
  await fetch(new URL('/api/v1/vitals', api), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input.data),
    cache: 'no-store',
    signal: AbortSignal.timeout(3_000),
  }).catch(() => null);
  return new NextResponse(null, { status: 204 });
}
