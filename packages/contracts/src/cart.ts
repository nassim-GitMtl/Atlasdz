import { z } from 'zod';
import { CatalogOfferSchema, CatalogProductSchema, MAX_PACK_SIZE } from './catalog.js';
import { UuidSchema } from './primitives.js';

export const SetCartItemInputSchema = z
  .object({
    quantity: z.number().int().min(0).max(99),
    /** Pieces per item: 1 (absent) for a single piece, else one of the offer's packs. */
    packSize: z.number().int().min(1).max(MAX_PACK_SIZE).optional(),
    expectedVersion: z.number().int().min(0).max(2_147_483_646),
  })
  .strict();
export const CartLineSchema = z
  .object({
    offerId: UuidSchema,
    quantity: z.number().int().min(1).max(99),
    /** Pieces per item (1: single pieces); stock needed is quantity × packSize. */
    packSize: z.number().int().min(1).max(MAX_PACK_SIZE),
    /** Price of one item of this line: the pack's price, or the piece price. */
    itemPriceMinor: z.number().int().min(1).max(2_000_000_000).nullable(),
    state: z.enum(['AVAILABLE', 'INSUFFICIENT_STOCK', 'UNAVAILABLE']),
    product: CatalogProductSchema.pick({
      id: true,
      slug: true,
      title: true,
      imageUrl: true,
    }).nullable(),
    offer: CatalogOfferSchema.nullable(),
    lineSubtotalMinor: z.number().int().min(0).max(198_000_000_000).nullable(),
  })
  .strict();
export const CustomerCartSchema = z
  .object({
    version: z.number().int().min(0).max(2_147_483_647),
    items: z.array(CartLineSchema).max(50),
    currency: z.literal('DZD'),
    // Excludes unavailable lines and shipping; never presented as a checkout quote.
    availableSubtotalMinor: z.number().int().min(0).max(9_900_000_000_000),
  })
  .strict();
export type SetCartItemInput = z.infer<typeof SetCartItemInputSchema>;
export type CartLine = z.infer<typeof CartLineSchema>;
export type CustomerCart = z.infer<typeof CustomerCartSchema>;

/**
 * Price of one item of a cart line (owner, 2026-12-21): the pack's price for a pack, the piece
 * price for single pieces; null when the offer no longer sells that choice.
 */
export function cartItemPrice(
  offer: {
    readonly priceMinor: number;
    readonly packs?: readonly { size: number; priceMinor: number }[] | null | undefined;
    readonly sellsUnit?: boolean | null | undefined;
  },
  packSize: number,
): number | null {
  if (packSize === 1) return offer.sellsUnit === false ? null : offer.priceMinor;
  return offer.packs?.find((pack) => pack.size === packSize)?.priceMinor ?? null;
}
