import type { Accounts } from '@atlas/contracts';

/** What is left of the sales, in whole percents; null without a sale. */
export const marginPercent = (profitMinor: number, salesMinor: number): number | null =>
  salesMinor > 0 ? Math.round((profitMinor / salesMinor) * 100) : null;

/** « 2026-12 » moved by whole months. */
export function addMonths(month: string, count: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

type Words = readonly [fr: string, ar: string, en: string];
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
