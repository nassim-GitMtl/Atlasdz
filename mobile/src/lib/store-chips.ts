import { formatRating } from './reviews';
import type { Locale } from './types';

type Rating = { readonly average: number | null; readonly count: number } | null | undefined;

export interface StoreFigures {
  readonly products: number;
  /** The shop's own rating by its clients. */
  readonly shopRating?: Rating;
  /** The rating of its products. */
  readonly itemRating?: Rating;
  /** Wilayas its delivery rates cover. */
  readonly deliveryWilayas?: number | undefined;
  readonly followers?: number | null | undefined;
}

export interface StoreChip {
  readonly key: 'products' | 'shop' | 'items' | 'wilayas' | 'followers';
  readonly label: string;
  readonly star?: boolean;
}

const pick = (locale: Locale, fr: string, ar: string, en: string) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;

/**
 * The shop page's chips (owner's template, 2026-12-22): only real figures, each once there is
 * one — products on sale, the shop's and its items' ratings, wilayas it delivers, followers.
 */
export function storeChips(figures: StoreFigures, locale: Locale): StoreChip[] {
  const chips: StoreChip[] = [];
  const n = figures.products;
  chips.push({
    key: 'products',
    label: pick(
      locale,
      `${n} produit${n > 1 ? 's' : ''}`,
      `${n} منتجات`,
      `${n} product${n > 1 ? 's' : ''}`,
    ),
  });
  const shop = figures.shopRating;
  if (shop && shop.average !== null && shop.count > 0) {
    chips.push({
      key: 'shop',
      star: true,
      label: `★ ${formatRating(shop.average, locale)} ${pick(
        locale,
        `boutique (${shop.count} avis)`,
        `المتجر (${shop.count} تقييم)`,
        `shop (${shop.count} review${shop.count > 1 ? 's' : ''})`,
      )}`,
    });
  }
  const items = figures.itemRating;
  if (items && items.average !== null && items.count > 0) {
    chips.push({
      key: 'items',
      star: true,
      label: `★ ${formatRating(items.average, locale)} ${pick(locale, 'articles', 'المنتجات', 'items')} (${items.count})`,
    });
  }
  const wilayas = figures.deliveryWilayas ?? 0;
  if (wilayas > 0) {
    chips.push({
      key: 'wilayas',
      label: pick(
        locale,
        `Livre dans ${wilayas} wilaya${wilayas > 1 ? 's' : ''}`,
        `يوصل إلى ${wilayas} ولاية`,
        `Delivers to ${wilayas} wilaya${wilayas > 1 ? 's' : ''}`,
      ),
    });
  }
  const followers = figures.followers ?? 0;
  if (followers > 0) {
    chips.push({
      key: 'followers',
      label: pick(
        locale,
        `${followers} abonné${followers > 1 ? 's' : ''}`,
        `${followers} متابع`,
        `${followers} follower${followers > 1 ? 's' : ''}`,
      ),
    });
  }
  return chips;
}
