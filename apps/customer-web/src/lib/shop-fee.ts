/** A shop's fees for a commune, as GET /api/v1/delivery/fees returns them. */
export interface ShopFee {
  sellerId: string;
  available: boolean;
  shippingFeeMinor: number | null;
  /** Present only when the seller offers stop desk in the commune's wilaya. */
  stopDeskFeeMinor?: number | null;
  /** The shop's free shipping when the commune qualifies (owner, 2026-12-12). */
  freeShipping?: {
    minSubtotalMinor: number;
    modes: 'BOTH' | 'HOME' | 'DESK';
    /** DESK, once reached: what home costs then. */
    homeFeeMinor?: number;
  };
}

/**
 * What a shop's delivery costs the client, one way, for its items: free once its free shipping is
 * reached; free at the office only, home costs the difference (owner, 2026-12-24). As the quote.
 */
export function wayFeeMinor(
  fee: ShopFee | undefined,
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
