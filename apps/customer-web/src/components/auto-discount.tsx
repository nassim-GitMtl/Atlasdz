import type { CatalogProduct } from '@atlas/contracts';
import { formatMoney } from '@/lib/catalog-view';
import { lang, type Locale } from '@/lib/i18n';

type Discount = NonNullable<CatalogProduct['offers'][number]['autoDiscount']>;

const until = (endsAt: string | null, locale: Locale) =>
  endsAt
    ? ` · ${lang(locale, 'jusqu’au', 'حتى', 'until')} ${new Intl.DateTimeFormat(
        locale === 'ar' ? 'ar-DZ' : 'fr-DZ',
        { day: 'numeric', month: 'long', timeZone: 'Africa/Algiers' },
      ).format(new Date(endsAt))}`
    : '';

/** « −10 % » on a product card: the shop's automatic discount (owner, 2026-12-11). */
export function AutoDiscountBadge({ discount }: { readonly discount: Discount }) {
  return <span className="discount-badge">−{discount.percentOff} %</span>;
}

/** One line under a price: applied in the cart, from a minimum when the shop set one. */
export function autoDiscountLine(discount: Discount, locale: Locale) {
  return discount.minSubtotalMinor > 0
    ? lang(
        locale,
        `−${discount.percentOff} % dès ${formatMoney(discount.minSubtotalMinor, locale)} chez cette boutique`,
        `−${discount.percentOff} ٪ ابتداءً من ${formatMoney(discount.minSubtotalMinor, locale)} في هذا المتجر`,
        `−${discount.percentOff}% from ${formatMoney(discount.minSubtotalMinor, locale)} at this shop`,
      )
    : lang(
        locale,
        `−${discount.percentOff} % au panier`,
        `−${discount.percentOff} ٪ في السلة`,
        `−${discount.percentOff}% in the cart`,
      );
}

/** The product page box: price after discount, applied automatically, real end date. */
export function AutoDiscountNote({
  discount,
  priceMinor,
  sellerName,
  locale,
}: {
  readonly discount: Discount;
  readonly priceMinor: number;
  readonly sellerName: string;
  readonly locale: Locale;
}) {
  const after = priceMinor - Math.floor((priceMinor * discount.percentOff) / 100);
  return (
    <div className="auto-discount" role="note">
      <strong>
        −{discount.percentOff} % {lang(locale, 'chez', 'لدى', 'at')} {sellerName}
      </strong>
      <span>
        {discount.minSubtotalMinor <= priceMinor
          ? lang(
              locale,
              `${formatMoney(after, locale)} après remise, appliquée automatiquement au panier`,
              `${formatMoney(after, locale)} بعد التخفيض، يُطبق تلقائيًا في السلة`,
              `${formatMoney(after, locale)} after discount, applied automatically in the cart`,
            )
          : lang(
              locale,
              `Appliquée automatiquement dès ${formatMoney(discount.minSubtotalMinor, locale)} d’achat dans cette boutique`,
              `يُطبق تلقائيًا ابتداءً من ${formatMoney(discount.minSubtotalMinor, locale)} من المشتريات في هذا المتجر`,
              `Applied automatically from ${formatMoney(discount.minSubtotalMinor, locale)} spent at this shop`,
            )}
        {until(discount.endsAt, locale)}
      </span>
    </div>
  );
}

/** « Livraison gratuite dès X DA » on a shop's offer (owner, 2026-12-12). */
export function FreeShippingNote({
  free,
  sellerName,
  locale,
}: {
  readonly free: {
    minSubtotalMinor: number;
    modes: 'BOTH' | 'HOME' | 'DESK';
    someWilayas: boolean;
  };
  readonly sellerName: string;
  readonly locale: Locale;
}) {
  const where =
    free.modes === 'HOME'
      ? lang(locale, ' (à domicile)', ' (إلى المنزل)', ' (home delivery)')
      : free.modes === 'DESK'
        ? lang(
            locale,
            ' au bureau ; à domicile, payez la différence',
            ' في المكتب؛ وإلى المنزل ادفع الفرق',
            ' at the office; at home, pay the difference',
          )
        : '';
  return (
    <div className="free-shipping-note" role="note">
      <strong>
        {free.minSubtotalMinor > 0
          ? lang(
              locale,
              `Livraison gratuite dès ${formatMoney(free.minSubtotalMinor, locale)}`,
              `توصيل مجاني ابتداءً من ${formatMoney(free.minSubtotalMinor, locale)}`,
              `Free shipping from ${formatMoney(free.minSubtotalMinor, locale)}`,
            )
          : lang(locale, 'Livraison gratuite', 'توصيل مجاني', 'Free shipping')}
        {where}
      </strong>
      <span>
        {lang(locale, 'chez', 'لدى', 'at')} {sellerName}
        {free.someWilayas
          ? lang(locale, ' · dans certaines wilayas', ' · في بعض الولايات', ' · in some wilayas')
          : ''}
      </span>
    </div>
  );
}
