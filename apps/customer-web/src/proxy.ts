import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, newNonce } from '@/lib/csp';
import { marketingConfig, marketingSources } from '@/lib/marketing';
import { customerApiOrigin } from '@/lib/customer-security';

/** As in lib/cart-api.ts (not imported: it reads next/headers). */
const CUSTOMER_COOKIE = 'atlas_customer_session';
/** Set for a day once the session was offered for renewal. */
const CHECKED_COOKIE = 'atlas_session_checked';

/**
 * Stay signed in (owner, 2026-12-18): on a page visit, once a day, a session a day old or more
 * is swapped for a fresh 30-day one. Any failure keeps the current session as it is.
 */
async function renewedSession(
  request: NextRequest,
): Promise<{ accessToken: string; expiresAt: string } | 'checked' | null> {
  const token = request.cookies.get(CUSTOMER_COOKIE)?.value;
  if (!token || request.cookies.has(CHECKED_COOKIE)) return null;
  if (request.headers.get('sec-fetch-mode') !== 'navigate') return null;
  try {
    const response = await fetch(
      new URL('/api/v1/auth/session/renew', customerApiOrigin(process.env)),
      {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(3000),
        cache: 'no-store',
      },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as {
      status?: string;
      accessToken?: unknown;
      expiresAt?: unknown;
    };
    if (
      body.status === 'RENEWED' &&
      typeof body.accessToken === 'string' &&
      typeof body.expiresAt === 'string'
    )
      return { accessToken: body.accessToken, expiresAt: body.expiresAt };
    return body.status === 'UNCHANGED' ? 'checked' : null;
  } catch {
    return null;
  }
}

/**
 * Scripted browsers announcing themselves (HeadlessChrome) are turned away before any page is
 * rendered: they were 18% of the shop's requests (2026-12-22) and no visitor or search engine
 * uses that name. Local copies (localhost, *.localhost) stay open for the browser tests.
 */
function scriptedBrowser(request: NextRequest): boolean {
  if (!(request.headers.get('user-agent') ?? '').includes('HeadlessChrome')) return false;
  const host = request.nextUrl.hostname;
  return host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.localhost');
}

export async function proxy(request: NextRequest) {
  if (scriptedBrowser(request))
    return new NextResponse(null, { status: 403, headers: { 'cache-control': 'no-store' } });
  const headers = new Headers(request.headers);
  const lang = request.nextUrl.searchParams.get('lang');
  headers.set('x-atlas-locale', lang === 'ar' || lang === 'en' ? lang : 'fr');
  // Next.js takes the nonce from the request's policy and puts it on its scripts.
  // Marketing tools that are switched on (owner, 2026-12-20) may send their measurements.
  const policy = contentSecurityPolicy(
    newNonce(),
    process.env.NODE_ENV === 'development',
    marketingSources(marketingConfig(process.env)),
  );
  headers.set('content-security-policy', policy);
  const renewal = await renewedSession(request);
  if (renewal !== null && renewal !== 'checked') {
    // This page already reads the new session.
    request.cookies.set(CUSTOMER_COOKIE, renewal.accessToken);
    headers.set('cookie', request.cookies.toString());
  }
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  const secure = (process.env['CUSTOMER_WEB_ORIGIN'] ?? '').startsWith('https:');
  if (renewal !== null) {
    response.cookies.set(CHECKED_COOKIE, '1', {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: 86_400,
    });
  }
  if (renewal !== null && renewal !== 'checked') {
    response.cookies.set(CUSTOMER_COOKIE, renewal.accessToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      expires: new Date(renewal.expiresAt),
    });
  }
  return response;
}

export const config = { matcher: ['/((?!media/|api|_next|assets|favicon.ico).*)'] };
