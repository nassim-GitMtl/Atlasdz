import type { Locale } from './i18n';

/**
 * Pages of the shop website, from the Espace vendeur (owner, 2026-12-11: « Voir ma boutique »
 * and « Voir la page » of each product). Server-only: reads CUSTOMER_WEB_ORIGIN.
 */
export function shopPage(path: string, locale: Locale): string {
  const origin = (process.env['CUSTOMER_WEB_ORIGIN'] ?? '').replace(/\/$/, '');
  return `${origin}${path}?lang=${locale}`;
}
