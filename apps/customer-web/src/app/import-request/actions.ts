'use server';
import { headers } from 'next/headers';
import { registerGuest } from '@/lib/auth-client';
import { customerToken } from '@/lib/cart-api';
import { getImportShop } from '@/lib/catalog-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { clientIp, keepCustomerSession } from '@/lib/customer-session';
import { mergeGuestCart } from '@/lib/guest-cart';
import { localizedHref, resolveLocale } from '@/lib/i18n';
import { importRequestMessage, parseDraft } from '@/lib/import-request';
import { OrderApiError, writeToShop } from '@/lib/orders-api';

export type ImportSendResult =
  | { readonly sent: true; readonly href: string; readonly guest: boolean }
  | { readonly sent: false; readonly error: 'invalid' | 'failed' | 'auth' };

/**
 * Sends the questionnaire's answers to the import shop's messages, as one clear message
 * (owner, 2026-12-23). The answers are checked again here: the browser's copy is not trusted.
 * No account needed: it is sent as a guest, as a checkout is, and the client is then invited to
 * finish the account.
 */
export async function sendImportRequest(raw: unknown, lang: string): Promise<ImportSendResult> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host')))
    return { sent: false, error: 'failed' };
  const locale = resolveLocale(lang);
  const draft = parseDraft(raw);
  if (!draft) return { sent: false, error: 'invalid' };
  const shop = await getImportShop();
  if (!shop) return { sent: false, error: 'failed' };
  let token = await customerToken();
  const guest = !token;
  if (!token) {
    try {
      token = await keepCustomerSession(await registerGuest(null, locale, await clientIp()));
      // The cart kept in this browser follows the client, as at checkout.
      await mergeGuestCart(token).catch(() => undefined);
    } catch {
      return { sent: false, error: 'failed' };
    }
  }
  try {
    await writeToShop(token, shop.slug, importRequestMessage(draft, locale));
  } catch (error) {
    return {
      sent: false,
      error: error instanceof OrderApiError && error.code === 'auth' ? 'auth' : 'failed',
    };
  }
  return { sent: true, href: localizedHref(`/messages/shop/${shop.slug}`, locale), guest };
}
