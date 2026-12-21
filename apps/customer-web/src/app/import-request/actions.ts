'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { customerToken } from '@/lib/cart-api';
import { getImportShop } from '@/lib/catalog-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { localizedHref, resolveLocale } from '@/lib/i18n';
import { importRequestMessage, parseImportRequest } from '@/lib/import-request';
import { writeToShop } from '@/lib/orders-api';

export interface ImportRequestState {
  readonly error?: 'invalid' | 'failed' | 'auth';
  /** What was typed, given back so a failed send loses nothing. */
  readonly values?: Readonly<Record<string, string>>;
}

/** Sends « Demander une importation » to the import shop's messages (owner, 2026-12-21). */
export async function importRequestAction(
  _state: ImportRequestState,
  form: FormData,
): Promise<ImportRequestState> {
  const values = Object.fromEntries(
    ['product', 'link', 'quantity', 'budget'].map((key) => [key, String(form.get(key) ?? '')]),
  );
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host')))
    return { error: 'failed', values };
  const locale = resolveLocale(String(form.get('lang') ?? 'fr'));
  const request = parseImportRequest((key) => values[key] ?? '');
  if (!request) return { error: 'invalid', values };
  const token = await customerToken();
  if (!token) return { error: 'auth', values };
  const shop = await getImportShop();
  if (!shop) return { error: 'failed', values };
  try {
    await writeToShop(token, shop.slug, importRequestMessage(request, locale));
  } catch {
    return { error: 'failed', values };
  }
  redirect(localizedHref(`/messages/shop/${shop.slug}`, locale));
}
