import type { Locale } from './i18n.ts';
import type { CatalogProduct } from '@atlas/contracts';

type Offer = Pick<
  CatalogProduct['offers'][number],
  'priceMinor' | 'packs' | 'sellsUnit' | 'availableQuantity'
>;

export function packChoices(offer: Offer): { size: number; priceMinor: number }[] {
  return [
    ...(offer.sellsUnit === false ? [] : [{ size: 1, priceMinor: offer.priceMinor }]),
    ...(offer.packs ?? []),
  ];
}

/** The catalogue advertises a choice that can actually be bought, including packs-only offers. */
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

/** « Pack de 3 » (owner, 2026-12-21). */
export const packLabel = (size: number, locale: Locale): string =>
  locale === 'ar' ? `حزمة من ${size}` : locale === 'en' ? `Pack of ${size}` : `Pack de ${size}`;

/** « 1 pièce » for single pieces. */
export const pieceLabel = (locale: Locale): string =>
  locale === 'ar' ? 'قطعة واحدة' : locale === 'en' ? '1 piece' : '1 pièce';

/** Per-piece comparison, rounded to the nearest centime; the pack price is charged. */
export const perPieceMinor = (packPriceMinor: number, size: number): number =>
  Math.round(packPriceMinor / size);

/** « la pièce » after a per-piece price. */
export const perPieceSuffix = (locale: Locale): string =>
  locale === 'ar' ? 'للقطعة' : locale === 'en' ? 'each' : 'la pièce';
