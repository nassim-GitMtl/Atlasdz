import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, newNonce } from '@/lib/csp';

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  const lang = request.nextUrl.searchParams.get('lang');
  headers.set('x-atlas-locale', lang === 'ar' || lang === 'en' ? lang : 'fr');
  // Next.js takes the nonce from the request's policy and puts it on its scripts.
  const policy = contentSecurityPolicy(newNonce(), process.env.NODE_ENV === 'development');
  headers.set('content-security-policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = { matcher: ['/((?!api|_next|assets|favicon.ico).*)'] };
