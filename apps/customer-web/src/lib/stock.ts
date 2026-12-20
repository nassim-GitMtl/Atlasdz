import type { Locale } from './i18n';

/** From this many left, clients see « Stock faible », never a number (owner, 2026-12-20). */
export const LOW_STOCK = 5;

/** What clients see about stock: never the exact quantity, only when it is low. */
export function stockLabel(quantity: number, locale: Locale): { text: string; low: boolean } {
  const low = quantity > 0 && quantity <= LOW_STOCK;
  const [fr, ar, en] = low
    ? ['Stock faible', 'مخزون منخفض', 'Low stock']
    : ['En stock', 'متوفر', 'In stock'];
  return { text: locale === 'ar' ? ar : locale === 'en' ? en : fr, low };
}
