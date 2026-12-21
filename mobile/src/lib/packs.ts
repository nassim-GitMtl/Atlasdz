import type { CatalogProduct, Locale } from './types';

type Offer = Pick<
  CatalogProduct['offers'][number],
  'priceMinor' | 'packs' | 'sellsUnit' | 'availableQuantity'
>;

/**
 * Price of one item (owner, 2026-12-21): the pack's price for a pack, the piece price for
 * single pieces; null when the offer no longer sells that choice.
 */
export function cartItemPrice(offer: Offer, packSize: number): number | null {
  if (packSize === 1) return offer.sellsUnit === false ? null : offer.priceMinor;
  return offer.packs?.find((pack) => pack.size === packSize)?.priceMinor ?? null;
}

/** What the shopper can pick on the product page: single pieces (when sold), then packs. */
export function packChoices(offer: Offer): { size: number; priceMinor: number }[] {
  return [
    ...(offer.sellsUnit === false ? [] : [{ size: 1, priceMinor: offer.priceMinor }]),
    ...(offer.packs ?? []),
  ];
}

export function startingChoice(offer: Offer) {
  const choices = packChoices(offer);
  const available = choices.filter((choice) => choice.size <= offer.availableQuantity);
  return (
    (available.length ? available : choices).sort((a, b) => a.priceMinor - b.priceMinor)[0] ?? {
      size: 1,
      priceMinor: offer.priceMinor,
    }
  );
}

export const offerAvailable = (offer: Offer): boolean =>
  packChoices(offer).some((choice) => choice.size <= offer.availableQuantity);

export function purchasableOffers<T extends Offer>(offers: readonly T[]): readonly T[] {
  const available = offers.filter(offerAvailable);
  return available.length ? available : offers;
}

/** Per-piece comparison, rounded to the nearest centime; the pack price is charged. */
export const perPieceMinor = (packPriceMinor: number, size: number): number =>
  Math.round(packPriceMinor / size);

export const packLabel = (size: number, locale: Locale): string =>
  size === 1
    ? locale === 'ar'
      ? 'قطعة واحدة'
      : locale === 'en'
        ? '1 piece'
        : '1 pièce'
    : locale === 'ar'
      ? `حزمة من ${size}`
      : locale === 'en'
        ? `Pack of ${size}`
        : `Pack de ${size}`;

export const perPieceSuffix = (locale: Locale): string =>
  locale === 'ar' ? 'للقطعة' : locale === 'en' ? 'each' : 'la pièce';

export interface PackRow {
  readonly size: string;
  readonly price: string;
}

/**
 * The seller's pack rows (owner, 2026-12-21): filled rows only, up to 3, each 2–999 pieces with
 * a price, sizes once; a half-filled row is 'invalid'. Without packs, single pieces are sold.
 */
export function parsePacks(
  enabled: boolean,
  rows: readonly PackRow[],
  sellsUnit: boolean,
  toMinor: (text: string) => number | null,
): { packs: { size: number; priceMinor: number }[]; sellsUnit: boolean } | 'invalid' {
  if (!enabled) return { packs: [], sellsUnit: true };
  const packs: { size: number; priceMinor: number }[] = [];
  for (const row of rows.slice(0, 3)) {
    const size = row.size.trim();
    const price = row.price.trim();
    if (size === '' && price === '') continue;
    const priceMinor = toMinor(price);
    if (!/^\d{1,3}$/.test(size) || Number(size) < 2 || Number(size) > 999) return 'invalid';
    if (priceMinor === null || priceMinor <= 0) return 'invalid';
    if (packs.some((pack) => pack.size === Number(size))) return 'invalid';
    packs.push({ size: Number(size), priceMinor });
  }
  return packs.length === 0 ? 'invalid' : { packs, sellsUnit };
}

export const packFormCopy = {
  fr: {
    toggle: 'Vendre aussi en pack',
    help: 'Jusqu’à 3 packs : nombre de pièces et prix du pack. Le stock reste compté en pièces.',
    unit: 'Vendre aussi à l’unité',
    pieces: 'Pièces',
    price: 'Prix du pack (DA)',
    add: '+ Ajouter un pack',
    invalid: 'Chaque pack : de 2 à 999 pièces, un prix, et une taille différente.',
  },
  ar: {
    toggle: 'البيع أيضًا بالحزمة',
    help: 'حتى 3 حزم: عدد القطع وسعر الحزمة. يبقى المخزون محسوبًا بالقطع.',
    unit: 'البيع أيضًا بالقطعة',
    pieces: 'عدد القطع',
    price: 'سعر الحزمة (دج)',
    add: '+ إضافة حزمة',
    invalid: 'كل حزمة: من 2 إلى 999 قطعة، بسعر، وبحجم مختلف.',
  },
  en: {
    toggle: 'Also sell in packs',
    help: 'Up to 3 packs: number of pieces and pack price. Stock stays counted in pieces.',
    unit: 'Also sell single pieces',
    pieces: 'Pieces',
    price: 'Pack price (DA)',
    add: '+ Add a pack',
    invalid: 'Each pack: 2 to 999 pieces, a price, and a different size.',
  },
} as const;
