'use server';
import { headers } from 'next/headers';
import { customerToken } from '@/lib/cart-api';
import { getImportShop } from '@/lib/catalog-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { localizedHref, resolveLocale } from '@/lib/i18n';
import { importRequestMessage, parseDraft } from '@/lib/import-request';
import { OrderApiError, writeToShop } from '@/lib/orders-api';

export type ImportSendResult =
  | { readonly sent: true; readonly href: string }
  | { readonly sent: false; readonly error: 'invalid' | 'failed' | 'auth' };

/**
 * Sends the questionnaire's answers to the import shop's messages, as one clear message
 * (owner, 2026-12-23). The answers are checked again here: the browser's copy is not trusted.
 */
export async function sendImportRequest(raw: unknown, lang: string): Promise<ImportSendResult> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host')))
    return { sent: false, error: 'failed' };
  const locale = resolveLocale(lang);
  const draft = parseDraft(raw);
  if (!draft) return { sent: false, error: 'invalid' };
  const token = await customerToken();
  if (!token) return { sent: false, error: 'auth' };
  const shop = await getImportShop();
  if (!shop) return { sent: false, error: 'failed' };
  try {
    await writeToShop(token, shop.slug, importRequestMessage(draft, locale));
  } catch (error) {
    return {
      sent: false,
      error: error instanceof OrderApiError && error.code === 'auth' ? 'auth' : 'failed',
    };
  }
  return { sent: true, href: localizedHref(`/messages/shop/${shop.slug}`, locale) };
}
