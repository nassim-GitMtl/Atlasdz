import type { Locale } from './types';

export interface ImportRequest {
  readonly product: string;
  readonly link: string;
  readonly quantity: number;
  readonly budget: number | null;
}

/** Reads the form; null when the description or quantity is missing or wrong. */
export function parseImportRequest(read: (key: string) => string): ImportRequest | null {
  const product = read('product').trim();
  const link = read('link').trim();
  const quantity = Number(read('quantity').trim() || '1');
  const budgetText = read('budget').replace(/\s/g, '');
  const budget = budgetText === '' ? null : Number(budgetText);
  if (product.length < 3 || product.length > 600) return null;
  if (link !== '' && (!/^https?:\/\/\S+$/i.test(link) || link.length > 500)) return null;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) return null;
  if (budget !== null && (!Number.isInteger(budget) || budget < 1 || budget > 100_000_000))
    return null;
  return { product, link, quantity, budget };
}

/** The message the shop receives in its client messages. */
export function importRequestMessage(request: ImportRequest, locale: Locale): string {
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  return [
    say('📦 Demande d’importation', '📦 طلب استيراد', '📦 Import request'),
    `${say('Produit', 'المنتج', 'Product')} : ${request.product}`,
    request.link ? `${say('Lien', 'الرابط', 'Link')} : ${request.link}` : null,
    `${say('Quantité', 'الكمية', 'Quantity')} : ${request.quantity}`,
    request.budget === null
      ? null
      : `${say('Budget', 'الميزانية', 'Budget')} : ${request.budget.toLocaleString('fr-FR')} DA`,
  ]
    .filter(Boolean)
    .join('\n');
}
