import { z } from 'zod';
import { CatalogLocalizedTextSchema } from './catalog.js';
import { UuidSchema } from './primitives.js';

/** « Bilan » (owner, 2026-12-24): what the shop sells, spends and really earns, month by month. */
const Minor = z.number().int();
export const MonthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const DaySchema = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/);

export const ExpenseCategorySchema = z.enum([
  'ADS',
  'PACKAGING',
  'DELIVERY',
  'SALARY',
  'RENT',
  'TAX',
  'OTHER',
]);
export type ExpenseCategory = z.infer<typeof ExpenseCategorySchema>;
export const EXPENSE_CATEGORIES = ExpenseCategorySchema.options;
export const EXPENSE_LABELS: Record<
  ExpenseCategory,
  { readonly fr: string; readonly ar: string; readonly en: string }
> = {
  ADS: { fr: 'Publicité', ar: 'إعلانات', en: 'Advertising' },
  PACKAGING: { fr: 'Emballage', ar: 'تغليف', en: 'Packaging' },
  DELIVERY: { fr: 'Livraison payée par vous', ar: 'توصيل دفعته أنت', en: 'Delivery you paid' },
  SALARY: { fr: 'Salaires', ar: 'أجور', en: 'Salaries' },
  RENT: { fr: 'Loyer', ar: 'إيجار', en: 'Rent' },
  TAX: { fr: 'Impôts et taxes', ar: 'ضرائب ورسوم', en: 'Taxes' },
  OTHER: { fr: 'Autre', ar: 'أخرى', en: 'Other' },
};

export const ExpenseSchema = z.object({
  id: UuidSchema,
  category: ExpenseCategorySchema,
  amountMinor: Minor,
  /** For a monthly one: the day it started. */
  spentOn: DaySchema,
  monthly: z.boolean(),
  note: z.string().nullable(),
});
export type Expense = z.infer<typeof ExpenseSchema>;
export const AddExpenseInputSchema = z
  .object({
    category: ExpenseCategorySchema,
    amountMinor: z.number().int().min(1).max(100_000_000_000),
    spentOn: DaySchema,
    monthly: z.boolean().optional(),
    note: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
export type AddExpenseInput = z.infer<typeof AddExpenseInputSchema>;

export const AccountsProductSchema = z.object({
  offerId: UuidSchema,
  title: CatalogLocalizedTextSchema,
  variantLabel: z.string().nullable(),
  pieces: z.number().int(),
  salesMinor: Minor,
  /** Null: the shop gave no purchase price. */
  costMinor: Minor.nullable(),
  profitMinor: Minor.nullable(),
});
export type AccountsProduct = z.infer<typeof AccountsProductSchema>;

export const AccountsSchema = z.object({
  month: MonthSchema,
  /** The month in progress: figures still move. */
  current: z.boolean(),
  orders: z.number().int(),
  pieces: z.number().int(),
  /** Paid by customers for the products, discounts taken off, delivery apart. */
  salesMinor: Minor,
  costMinor: Minor,
  /** Pieces sold without a purchase price: the profit is then too high. */
  missingCostPieces: z.number().int(),
  returnFeesMinor: Minor,
  /** Purchase price of the pieces lost or damaged in returned parcels. */
  lossesMinor: Minor,
  expensesMinor: Minor,
  expenses: ExpenseSchema.array(),
  /** Commission, promotions and plan of that month. */
  atlasMinor: Minor,
  profitMinor: Minor,
  failedOrders: z.number().int(),
  /** Delivered free of charge: the shop paid the carrier (to add as an expense). */
  freeDeliveryOrders: z.number().int(),
  shippingCollectedMinor: Minor,
  /** Accepted or on the way: money not received yet. */
  pending: z.object({ orders: z.number().int(), amountMinor: Minor }),
  /** Stock now, at purchase and selling prices. */
  stock: z.object({
    pieces: z.number().int(),
    costMinor: Minor,
    salesMinor: Minor,
    missingCostOffers: z.number().int(),
  }),
  products: AccountsProductSchema.array(),
  /** The last six months, oldest first, this one included. */
  trend: z.array(z.object({ month: MonthSchema, salesMinor: Minor, profitMinor: Minor })),
});
export type Accounts = z.infer<typeof AccountsSchema>;

export const OfferCostSchema = z.object({
  offerId: UuidSchema,
  title: CatalogLocalizedTextSchema,
  variantLabel: z.string().nullable(),
  /** What a customer pays now for one piece (the sale price during a sale). */
  priceMinor: Minor,
  costMinor: Minor.nullable(),
  stock: z.number().int(),
});
export type OfferCost = z.infer<typeof OfferCostSchema>;
export const OfferCostListSchema = z.object({ items: OfferCostSchema.array() });
export const SaveCostsInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            offerId: UuidSchema,
            /** Null removes it. */
            costMinor: z.number().int().min(0).max(2_000_000_000).nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();
export type SaveCostsInput = z.infer<typeof SaveCostsInputSchema>;
