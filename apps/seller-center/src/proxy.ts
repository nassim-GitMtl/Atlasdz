import { localeFrom } from '@/lib/i18n';
import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, newNonce } from '@/lib/csp';

export function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(
    'x-atlas-locale',
    localeFrom(request.nextUrl.searchParams.get('lang')),
  );
  // Next.js takes the nonce from the request's policy and puts it on its scripts.
  const policy = contentSecurityPolicy(newNonce(), process.env.NODE_ENV === 'development');
  requestHeaders.set('content-security-policy', policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = { matcher: ['/((?!api|_next|favicon.ico).*)'] };
