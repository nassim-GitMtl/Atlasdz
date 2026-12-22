'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { actAsShop, endActAs } from '@/lib/auth';
import { href, localeFrom } from '@/lib/i18n';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken, KIND_COOKIE, SESSION_COOKIE } from '@/lib/session';
import { parseSupport, RETURN_COOKIE, SUPPORT_COOKIE, supportCookie } from '@/lib/support-mode';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function validOrigin(): Promise<boolean> {
  const requestHeaders = await headers();
  return trustedMutationOrigin(
    process.env,
    requestHeaders.get('origin'),
    requestHeaders.get('host'),
  );
}

const cookieOptions = (expires: Date) =>
  ({
    httpOnly: true,
    secure: (process.env['SELLER_WEB_ORIGIN'] ?? '').startsWith('https:'),
    sameSite: 'lax',
    path: '/',
    expires,
  }) as const;

/** « Agir comme cette boutique »: the admin's sign-in is kept aside, the shop's one is used. */
export async function startActAsAction(form: FormData): Promise<void> {
  const locale = localeFrom(String(form.get('lang')));
  const sellerId = String(form.get('sellerId') ?? '');
  const name = String(form.get('name') ?? '').slice(0, 200) || 'Boutique';
  const back = href(`/admin/sellers/${sellerId}`, locale);
  if (!UUID.test(sellerId) || !(await validOrigin())) redirect(`${back}&actAs=failed`);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  let started: { accessToken: string; endsAt: string };
  try {
    started = await actAsShop(token, sellerId);
  } catch {
    redirect(`${back}&actAs=failed`);
  }
  const jar = await cookies();
  const endsAt = new Date(started.endsAt);
  // The staff sign-in lasts at most 7 days; the API still checks it when it is put back.
  jar.set(RETURN_COOKIE, token, cookieOptions(new Date(Date.now() + 7 * 86_400_000)));
  jar.set(SESSION_COOKIE, started.accessToken, cookieOptions(endsAt));
  jar.set(KIND_COOKIE, 'seller', cookieOptions(endsAt));
  jar.set(SUPPORT_COOKIE, supportCookie({ sellerId, name, endsAt: started.endsAt }), {
    ...cookieOptions(new Date(Date.now() + 7 * 86_400_000)),
  });
  redirect(href('/', locale));
}

/** « Quitter le mode »: ends the shop session and puts the admin's sign-in back. */
export async function exitActAsAction(form: FormData): Promise<void> {
  const locale = localeFrom(String(form.get('lang')));
  if (!(await validOrigin())) redirect(href('/', locale));
  const jar = await cookies();
  const mode = parseSupport(jar.get(SUPPORT_COOKIE)?.value);
  const shopToken = await accessToken();
  // Already over (hour passed): the API refuses the token, which is fine here.
  if (shopToken) await endActAs(shopToken).catch(() => undefined);
  const staffToken = jar.get(RETURN_COOKIE)?.value;
  jar.delete(SUPPORT_COOKIE);
  jar.delete(RETURN_COOKIE);
  if (!staffToken) {
    jar.delete(SESSION_COOKIE);
    jar.delete(KIND_COOKIE);
    redirect(href('/login', locale));
  }
  const back = new Date(Date.now() + 7 * 86_400_000);
  jar.set(SESSION_COOKIE, staffToken, cookieOptions(back));
  jar.set(KIND_COOKIE, 'staff', cookieOptions(back));
  redirect(href(mode ? `/admin/sellers/${mode.sellerId}` : '/admin/sellers', locale));
}
