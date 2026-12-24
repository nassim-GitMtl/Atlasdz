/**
 * « Expédier » (owner, 2026-12-24): the shop taps its delivery company and adds the tracking
 * number, or ships it itself, or writes another carrier's name.
 */
export const COMPANIES = [
  'Yalidine',
  'ZR Express',
  'Maystro Delivery',
  'Noest',
  'Anderson',
  'DHD',
  'EMS',
] as const;
/** A company's name, or one of the two other answers; '' when nothing is chosen yet. */
export type ShipPick = string;
export const MYSELF = 'SHOP';
export const OTHER = 'OTHER';

/** The API takes letters, digits, spaces and . _ - in a company's name. */
export const companyName = (value: string) =>
  value
    .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The companies to show: the one already chosen for this order first, when it is not listed. */
export function shipChoices(chosen: string | null): { companies: string[]; pick: ShipPick } {
  const name = companyName(chosen ?? '');
  const known = COMPANIES.find((company) => company.toLowerCase() === name.toLowerCase());
  if (!name || known) return { companies: [...COMPANIES], pick: known ?? '' };
  return { companies: [name, ...COMPANIES], pick: name };
}

/** What is sent to the API, or what is still missing. */
export function shipmentOf(draft: {
  readonly pick: ShipPick;
  readonly other: string;
  readonly tracking: string;
  readonly orderId: string;
  readonly shopLabel: string;
}): { carrier: string; trackingReference: string } | 'PICK' | 'NAME' | 'TRACKING' {
  // Without a tracking number of its own, the parcel goes by the order's reference.
  const reference = draft.orderId.slice(0, 8).toUpperCase();
  if (draft.pick === '') return 'PICK';
  if (draft.pick === MYSELF) return { carrier: draft.shopLabel, trackingReference: reference };
  const other = draft.pick === OTHER;
  const carrier = companyName(other ? draft.other : draft.pick);
  if (carrier.length < 2 || carrier.length > 80) return 'NAME';
  // Copied from a receipt, the number may come with spaces.
  const typed = draft.tracking.replace(/\s+/g, '');
  if (other && typed === '') return { carrier, trackingReference: reference };
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(typed)) return 'TRACKING';
  return { carrier, trackingReference: typed };
}

export interface ShipDraft {
  readonly pick: ShipPick;
  readonly other: string;
  readonly tracking: string;
}
/** « Livraison par la boutique », as saved in the shop's language. */
const SHOP_LABELS: readonly string[] = [
  'Livraison par la boutique',
  'توصيل المتجر',
  'Shop delivery',
];
export const shopDelivers = (carrier: string) => SHOP_LABELS.includes(carrier);

/**
 * The parcel's own tracking number, or null: a shop that delivers itself (or a carrier without a
 * number) is saved with the order's reference, which tells the client nothing.
 */
export const ownTracking = (
  orderId: string,
  shipment: { readonly trackingReference: string },
): string | null =>
  shipment.trackingReference === orderId.slice(0, 8).toUpperCase()
    ? null
    : shipment.trackingReference;

/** « Modifier le suivi »: what the parcel says now, ready to correct. */
export function draftOf(
  orderId: string,
  shipment: { readonly carrier: string; readonly trackingReference: string },
): ShipDraft {
  const tracking = ownTracking(orderId, shipment) ?? '';
  if (shopDelivers(shipment.carrier)) return { pick: MYSELF, other: '', tracking };
  const known = COMPANIES.find(
    (company) => company.toLowerCase() === shipment.carrier.toLowerCase(),
  );
  return known
    ? { pick: known, other: '', tracking }
    : { pick: OTHER, other: shipment.carrier, tracking };
}
