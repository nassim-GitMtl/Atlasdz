/**
 * Content Security Policy for pages, with a fresh nonce per request. Next.js reads the nonce from
 * the request's policy and adds it to its own scripts; 'strict-dynamic' lets those load the
 * page's chunks. An injected inline script (no nonce) cannot run. Development keeps 'unsafe-eval'
 * for hot reload. Styles stay inline-capable (React style attributes).
 */
export function contentSecurityPolicy(
  nonce: string,
  development = false,
  extra: { readonly connect?: readonly string[]; readonly img?: readonly string[] } = {},
): string {
  const more = (list: readonly string[] | undefined) => (list?.length ? ` ${list.join(' ')}` : '');
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${more(extra.img)}`,
    "font-src 'self'",
    `connect-src 'self'${more(extra.connect)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** 128 random bits, base64: unguessable for each response. */
export const newNonce = () => btoa(crypto.randomUUID());
