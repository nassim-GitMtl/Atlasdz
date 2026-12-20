import type { Locale } from './i18n';

/** From this many left, clients see « Plus que N en stock » (owner, 2026-12-20). */
export const LOW_STOCK = 5;

/** What clients see about stock: never the exact quantity, only when it is low. */
export function stockLabel(quantity: number, locale: Locale): { text: string; low: boolean } {
  const low = quantity > 0 && quantity <= LOW_STOCK;
  const [fr, ar, en] = low
    ? [
        `Plus que ${quantity} en stock`,
        `بقي ${quantity} فقط في المخزون`,
        `Only ${quantity} left in stock`,
      ]
    : ['En stock', 'متوفر', 'In stock'];
  return { text: locale === 'ar' ? ar : locale === 'en' ? en : fr, low };
}
