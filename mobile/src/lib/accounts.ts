import type { Accounts, ExpenseCategory, OfferCost } from './types';

type Words = readonly [fr: string, ar: string, en: string];
/** « Bilan » (owner, 2026-12-24); the same words as packages/contracts accounts.ts. */
export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'ADS',
  'PACKAGING',
  'DELIVERY',
  'SALARY',
  'RENT',
  'TAX',
  'OTHER',
];
export const EXPENSE_LABELS: Record<ExpenseCategory, Words> = {
  ADS: ['Publicité', 'إعلانات', 'Advertising'],
  PACKAGING: ['Emballage', 'تغليف', 'Packaging'],
  DELIVERY: ['Livraison payée par vous', 'توصيل دفعته أنت', 'Delivery you paid'],
  SALARY: ['Salaires', 'أجور', 'Salaries'],
  RENT: ['Loyer', 'إيجار', 'Rent'],
  TAX: ['Impôts et taxes', 'ضرائب ورسوم', 'Taxes'],
  OTHER: ['Autre', 'أخرى', 'Other'],
};

/** What is left of the sales, in whole percents; null without a sale. */
export const marginPercent = (profitMinor: number, salesMinor: number): number | null =>
  salesMinor > 0 ? Math.round((profitMinor / salesMinor) * 100) : null;

/** From the sales down to the profit, one line per cost; costs that are zero are left out. */
export function moneyLines(accounts: Accounts): { key: string; words: Words; minor: number }[] {
  const costs: [string, Words, number][] = [
    [
      'cost',
      ['Achat des produits vendus', 'شراء المنتجات المباعة', 'Products bought'],
      accounts.costMinor,
    ],
    ['returns', ['Frais de retour', 'مصاريف الإرجاع', 'Return fees'], accounts.returnFeesMinor],
    [
      'losses',
      ['Produits perdus ou abîmés', 'منتجات مفقودة أو تالفة', 'Lost or damaged products'],
      accounts.lossesMinor,
    ],
    ['expenses', ['Autres dépenses', 'مصاريف أخرى', 'Other expenses'], accounts.expensesMinor],
    ['atlas', ['Facture Atlas DZ', 'فاتورة Atlas DZ', 'Atlas DZ bill'], accounts.atlasMinor],
  ];
  return [
    { key: 'sales', words: ['Ventes', 'المبيعات', 'Sales'], minor: accounts.salesMinor },
    ...costs
      .filter(([, , minor]) => minor !== 0)
      .map(([key, words, minor]) => ({ key, words, minor: -minor })),
  ];
}

/** Bar heights between 0 and 1 around one baseline, for profits and losses alike. */
export function barShares(values: readonly number[]): number[] {
  const most = Math.max(1, ...values.map(Math.abs));
  return values.map((value) => value / most);
}

/** The purchase prices to save: only those changed; a blank one is removed. Null: a bad number. */
export function changedCosts(
  items: readonly OfferCost[],
  typed: Readonly<Record<string, string>>,
  parse: (raw: string) => number | null,
): { offerId: string; costMinor: number | null }[] | null {
  const changed: { offerId: string; costMinor: number | null }[] = [];
  for (const item of items) {
    const raw = typed[item.offerId];
    if (raw === undefined) continue;
    const costMinor = raw.trim() === '' ? null : parse(raw);
    if (costMinor === null && raw.trim() !== '') return null;
    if (costMinor !== item.costMinor) changed.push({ offerId: item.offerId, costMinor });
  }
  return changed;
}
