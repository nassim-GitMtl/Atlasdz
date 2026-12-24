import type { CartLine, DeliveryDestination, DeliveryFees } from './types';
import { requestedPreorderDepositMinor } from './preorder';

export function sellerCartGroups(lines: readonly CartLine[]) {
  const groups = new Map<
    string,
    {
      id: string;
      seller: NonNullable<CartLine['offer']>['seller'] | null;
      items: CartLine[];
      subtotalMinor: number;
      valid: boolean;
    }
  >();
  for (const line of lines) {
    const seller = line.offer?.seller ?? null;
    const id = seller?.id ?? 'unavailable';
    const group = groups.get(id) ?? { id, seller, items: [], subtotalMinor: 0, valid: true };
    group.items.push(line);
    group.valid &&= line.state === 'AVAILABLE' && line.offer !== null;
    if (line.state === 'AVAILABLE' && line.offer)
      group.subtotalMinor += line.lineSubtotalMinor ?? 0;
    groups.set(id, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    hasPreorder: group.items.some((line) => !!line.offer?.preorder),
    depositMinor: requestedPreorderDepositMinor(
      group.items.map((line) => ({
        lineSubtotalMinor: line.lineSubtotalMinor,
        preorder: line.offer?.preorder,
      })),
    ),
  }));
}

export type SellerCartGroup = ReturnType<typeof sellerCartGroups>[number];

/** Reject incomplete or inconsistent fee responses; missing values are never free shipping. */
export function parseDeliveryFees(
  value: unknown,
  sellerIds: readonly string[],
): DeliveryFees['items'] {
  if (!value || typeof value !== 'object' || !('items' in value) || !Array.isArray(value.items))
    throw new Error('INVALID_DELIVERY_FEES');
  const items = value.items as DeliveryFees['items'];
  if (
    items.length !== sellerIds.length ||
    new Set(items.map((item) => item?.sellerId)).size !== items.length
  )
    throw new Error('INVALID_DELIVERY_FEES');
  for (const item of items) {
    if (
      !item ||
      !sellerIds.includes(item.sellerId) ||
      typeof item.available !== 'boolean' ||
      (item.available
        ? !Number.isSafeInteger(item.shippingFeeMinor) ||
          item.shippingFeeMinor! < 0 ||
          item.shippingFeeMinor! > 2_000_000_000
        : item.shippingFeeMinor !== null) ||
      // Present only where the seller offers stop desk in the commune's wilaya.
      ('stopDeskFeeMinor' in item &&
        item.stopDeskFeeMinor !== null &&
        (!Number.isSafeInteger(item.stopDeskFeeMinor) ||
          item.stopDeskFeeMinor! < 0 ||
          item.stopDeskFeeMinor! > 2_000_000_000))
    ) {
      throw new Error('INVALID_DELIVERY_FEES');
    }
  }
  return items;
}

/**
 * What a shop's delivery costs the client, one way, for its items: free once its free shipping is
 * reached; free at the office only, home costs the difference (owner, 2026-12-24). As the quote.
 */
export function wayFeeMinor(
  fee: DeliveryFees['items'][number] | undefined,
  subtotalMinor: number,
  way: 'HOME' | 'STOP_DESK',
): number | null {
  if (!fee) return null;
  const base =
    way === 'STOP_DESK'
      ? (fee.stopDeskFeeMinor ?? null)
      : fee.available
        ? fee.shippingFeeMinor
        : null;
  const free = fee.freeShipping;
  if (base === null || !free || subtotalMinor < free.minSubtotalMinor) return base;
  if (free.modes === 'BOTH' || (free.modes === 'DESK') === (way === 'STOP_DESK')) return 0;
  return free.modes === 'DESK' ? (free.homeFeeMinor ?? base) : base;
}

/** A shop's home delivery fee for its items, as at checkout. */
export const homeFeeMinor = (
  fee: DeliveryFees['items'][number] | undefined,
  subtotalMinor: number,
) => wayFeeMinor(fee, subtotalMinor, 'HOME');

export function cartDeliveryTotal(
  groups: readonly SellerCartGroup[],
  fees: DeliveryFees['items'] | undefined,
): number | null {
  if (!groups.length || !fees || groups.some((group) => !group.valid || !group.seller)) return null;
  let total = 0;
  for (const group of groups) {
    const fee = homeFeeMinor(
      fees.find((item) => item.sellerId === group.id),
      group.subtotalMinor,
    );
    if (fee === null || !Number.isSafeInteger(fee) || fee < 0) return null;
    total += group.subtotalMinor + fee;
  }
  return Number.isSafeInteger(total) ? total : null;
}

export const destinationGroup = (destination: DeliveryDestination) =>
  destination.wilaya?.id ?? 'test';

/** Every change which can alter the displayed estimate invalidates the previous response. */
export const cartDeliveryKey = (lines: readonly CartLine[]) =>
  JSON.stringify(
    lines.map((line) => [
      line.offerId,
      line.quantity,
      line.state,
      line.offer?.seller.id,
      line.offer?.priceMinor,
    ]),
  );
