import type {
  CatalogEntry,
  DeliveryDestination,
  OrderEditReason,
  SellerDeliveryRate,
  SellerOffer,
  SellerOrder,
  ShopOrderSource,
} from './types';

/**
 * Orders the shop creates and edits (owner, 2026-12-22, canvas WtQkxBs8XARXud9ALwRAL2): the
 * offers it can put on an order, where it delivers, and the totals the API computes the same way.
 */
export interface ShopOrderOffer {
  readonly id: string;
  readonly title: string;
  readonly variantLabel: string | null;
  /** The online price now (a running sale's price), prefilled and editable per order. */
  readonly priceMinor: number;
  readonly packs: readonly { readonly size: number; readonly priceMinor: number }[];
  readonly sellsUnit: boolean;
  /** Pieces in stock. */
  readonly stock: number;
}
export interface DeliveryPlace {
  readonly id: string;
  readonly name: string;
  readonly wilaya: string;
  /** The shop's fee there, null when it does not deliver that way. */
  readonly homeMinor: number | null;
  readonly deskMinor: number | null;
}
/** One order line: packSize 1 is single pieces. */
export interface ShopLine {
  readonly offerId: string;
  readonly packSize: number;
  readonly quantity: number;
  readonly unitPriceMinor: number;
}
export type ShopDiscount = { readonly kind: 'AMOUNT' | 'PERCENT'; readonly value: number } | null;

export const SHOP_SOURCES: readonly ShopOrderSource[] = [
  'PHONE',
  'WHATSAPP',
  'INSTAGRAM',
  'FACEBOOK',
  'STORE',
];
export const EDIT_REASONS: readonly OrderEditReason[] = [
  'CUSTOMER_REQUEST',
  'OUT_OF_STOCK',
  'GOODWILL',
  'OTHER',
];

const pick = (text: CatalogEntry['title'], locale: string) =>
  (locale === 'ar' ? text.ar : locale === 'en' ? text.en : text.fr) ?? text.fr ?? '';

/** The shop's approved offers with their product names, for the product search. */
export function orderOffers(
  offers: readonly SellerOffer[],
  products: readonly CatalogEntry[],
  locale: string,
  now = Date.now(),
): ShopOrderOffer[] {
  return offers
    .filter((offer) => offer.status === 'APPROVED')
    .map((offer) => {
      const product = products.find((p) => p.id === offer.productId);
      const promo = offer.promotion;
      const onSale = promo && Date.parse(promo.startsAt) <= now && now < Date.parse(promo.endsAt);
      return {
        id: offer.id,
        title: product ? pick(product.title, locale) : offer.id.slice(0, 8),
        variantLabel: offer.variantLabel ?? null,
        priceMinor: onSale ? promo.priceMinor : offer.priceMinor,
        packs: [...(offer.packs ?? [])].sort((a, b) => a.size - b.size),
        sellsUnit: offer.sellsUnit !== false,
        stock: offer.availableQuantity,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * The communes the shop delivers to, with its home and office fees: the commune's own rate, or
 * the wilaya's when the commune follows it (the same rule as checkout).
 */
export function deliveryPlaces(
  destinations: readonly DeliveryDestination[],
  rates: readonly SellerDeliveryRate[],
  locale: string,
): DeliveryPlace[] {
  const places: (DeliveryPlace & { code: string })[] = [];
  for (const destination of destinations) {
    if (destination.kind === 'WILAYA') continue;
    const own = rates.find((rate) => rate.destination.id === destination.id);
    const wilaya = rates.find(
      (rate) =>
        rate.destination.kind === 'WILAYA' && rate.destination.id === destination.wilaya?.id,
    );
    const home = own && !own.useWilayaRate ? own : own?.useWilayaRate ? wilaya : undefined;
    const homeMinor = home?.enabled ? home.shippingFeeMinor : null;
    const deskMinor =
      wilaya?.enabled && wilaya.stopDeskFeeMinor !== undefined ? wilaya.stopDeskFeeMinor : null;
    if (homeMinor === null && deskMinor === null) continue;
    places.push({
      id: destination.id,
      name: pick(destination.name, locale),
      wilaya: destination.wilaya
        ? `${destination.wilaya.code} — ${pick(destination.wilaya.name, locale)}`
        : '',
      code: destination.wilaya?.code ?? '',
      homeMinor,
      deskMinor,
    });
  }
  return places
    .sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name))
    .map((place) => ({
      id: place.id,
      name: place.name,
      wilaya: place.wilaya,
      homeMinor: place.homeMinor,
      deskMinor: place.deskMinor,
    }));
}

/** Items, discount and amount to collect, worked out as the API does. */
export function orderTotals(lines: readonly ShopLine[], discount: ShopDiscount, feeMinor: number) {
  const itemsMinor = lines.reduce((sum, line) => sum + line.unitPriceMinor * line.quantity, 0);
  const discountMinor = !discount
    ? 0
    : discount.kind === 'PERCENT'
      ? Math.floor((itemsMinor * Math.min(90, Math.max(0, discount.value))) / 100)
      : Math.min(Math.max(0, discount.value), itemsMinor);
  return { itemsMinor, discountMinor, totalMinor: itemsMinor - discountMinor + feeMinor };
}

/** Pieces each product gives back to (+) or takes from (−) stock with an edit. */
export function stockChange(before: readonly ShopLine[], after: readonly ShopLine[]) {
  const pieces = (lines: readonly ShopLine[], offerId: string) =>
    lines
      .filter((line) => line.offerId === offerId)
      .reduce((sum, line) => sum + line.quantity * line.packSize, 0);
  const ids = [...new Set([...before, ...after].map((line) => line.offerId))];
  return ids
    .map((offerId) => ({ offerId, pieces: pieces(before, offerId) - pieces(after, offerId) }))
    .filter((change) => change.pieces !== 0);
}

/** The lines of an order as the edit form starts them. */
export function orderLines(order: SellerOrder): ShopLine[] {
  return order.snapshot.items.map((item) => ({
    offerId: item.offerId,
    packSize: item.packSize ?? 1,
    quantity: item.quantity,
    unitPriceMinor: item.unitPriceMinor,
  }));
}

/** Whether the order's products and prices may still change (and not only its address). */
export const itemsEditable = (order: SellerOrder, parcelSent: boolean) =>
  ['AWAITING_SELLER', 'ACCEPTED', 'PREPARING'].includes(order.status) && !parcelSent;
export const contactEditable = (order: SellerOrder) =>
  ['AWAITING_SELLER', 'ACCEPTED', 'PREPARING', 'SHIPPED'].includes(order.status);

/** A typed phone as the API takes it: digits with an optional leading +. */
export const cleanPhone = (value: string) => value.replace(/[\s.()-]/g, '');

/** The office the customer picked at checkout (livraison simple, 2026-12-22); null: none. */
export function customerDesk(snapshot: {
  readonly deliveryRate?:
    | {
        readonly mode?: 'STOP_DESK' | undefined;
        readonly desk?: { readonly name: string; readonly address: string | null } | undefined;
      }
    | undefined;
}): { name: string; address: string | null } | null {
  const desk = snapshot.deliveryRate?.mode === 'STOP_DESK' ? snapshot.deliveryRate.desk : undefined;
  return desk ? { name: desk.name, address: desk.address } : null;
}

/**
 * « Expédier avec Yalidine » in one tap: an open order whose customer picked a Yalidine office,
 * a shop with Yalidine connected, and no parcel yet (owner, 2026-12-22).
 */
export function oneTapYalidine(
  order: { readonly status: string; readonly snapshot: Parameters<typeof customerDesk>[0] },
  providers: readonly string[],
  hasParcel: boolean,
): boolean {
  return (
    ['ACCEPTED', 'PREPARING'].includes(order.status) &&
    customerDesk(order.snapshot) !== null &&
    providers.includes('yalidine') &&
    !hasParcel
  );
}
