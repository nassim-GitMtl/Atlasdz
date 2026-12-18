'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { setLowStockThreshold } from '@/lib/api';
import { href, localeFrom } from '@/lib/i18n';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

/** « Alerte stock bas » (owner, 2026-12-18): how few items left e-mail the shop (0 = never). */
export async function lowStockAction(form: FormData): Promise<void> {
  const locale = localeFrom(String(form.get('lang') ?? ''));
  const back = `${href('/offers', locale)}&view=low`;
  const h = await headers();
  const token = await accessToken();
  const value = Number(form.get('threshold'));
  if (
    !trustedMutationOrigin(process.env, h.get('origin'), h.get('host')) ||
    !token ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 999
  )
    redirect(`${back}&lowStock=error`);
  const saved = await setLowStockThreshold(token, value)
    .then(() => true)
    .catch(() => false);
  redirect(`${back}&lowStock=${saved ? 'saved' : 'error'}`);
}
