/** A whole-dinar price bound typed by the shopper, or undefined when empty or invalid. */
export function parsePriceBound(value: string): number | undefined {
  if (!/^\d{1,8}$/.test(value.trim())) return undefined;
  const dinars = Number(value.trim());
  // The API accepts prices up to 2 000 000 000 centimes (20 000 000 DA).
  return dinars <= 20_000_000 ? dinars : undefined;
}

/** On/off shop filters; « fast » is preparation days only, never a delivery promise. */
export const TOGGLES = ['fast', 'free', 'pickup', 'promo', 'ready', 'verified', 'stars'] as const;
export type Toggle = (typeof TOGGLES)[number];
export const FAST_HANDLING_DAYS = 3;

/** Catalogue query parameters for the filters (prices in centimes). */
export function filterParams(filters: {
  readonly inStock: boolean;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  /** Only products a seller delivers to this commune. */
  readonly commune?: { readonly id: string } | undefined;
  /** Shop filters (owner, 2026-12-20), as on the website. */
  readonly brands?: readonly string[];
  readonly toggles?: readonly Toggle[];
}): Record<string, string> {
  const on = (toggle: Toggle) => filters.toggles?.includes(toggle) ?? false;
  return {
    ...(filters.brands?.length ? { brands: filters.brands.join(',') } : {}),
    ...(on('fast') ? { maxHandlingDays: String(FAST_HANDLING_DAYS) } : {}),
    ...(on('free') ? { freeShipping: 'true' } : {}),
    ...(on('pickup') ? { stopDesk: 'true' } : {}),
    ...(on('promo') ? { promo: 'true' } : {}),
    ...(on('ready') ? { readyOnly: 'true' } : {}),
    ...(on('verified') ? { verified: 'true' } : {}),
    ...(on('stars') ? { minRating: '4' } : {}),
    ...(filters.inStock ? { available: 'true' } : {}),
    ...(filters.min !== undefined ? { minPrice: String(filters.min * 100) } : {}),
    ...(filters.max !== undefined ? { maxPrice: String(filters.max * 100) } : {}),
    ...(filters.commune ? { deliversTo: filters.commune.id } : {}),
  };
}
