import { ShopMark } from '@/components/shop-mark';
import Link from 'next/link';
import type { CatalogProduct } from '@atlas/contracts';
import { ProductPhoto } from './product-photo';
import { FavoriteToggle } from './favorite-toggle';
import { PromoPrice } from './promo-price';
import { AutoDiscountBadge, autoDiscountLine } from './auto-discount';
import { UnlessBlocked } from './hidden-context';
import { bestOffer, formatMoney } from '@/lib/catalog-view';
import { copy, localizedHref, text, type Locale, lang } from '@/lib/i18n';
import { offerAvailable, packLabel, startingChoice } from '@/lib/packs';
import { endsInLabel, promoPercent } from '@/lib/promotions';

export function ProductCard({
  product,
  locale,
  showEnds = false,
}: {
  readonly product: CatalogProduct;
  readonly locale: Locale;
  /** In the home Promotions section: « Se termine dans … » from the real end date. */
  readonly showEnds?: boolean;
}) {
  const t = copy[locale];
  const offer = bestOffer(product);
  const choice = startingChoice(offer);
  const title = text(product.title, locale);
  const sellers = new Set(product.offers.map((item) => item.seller.id)).size;
  // The shop's automatic discount (owner, 2026-12-11): a badge and a line under the price.
  const discount =
    offer.autoDiscount ?? product.offers.find((item) => item.autoDiscount)?.autoDiscount;
  // A running price promotion (owner, 2026-12-23): red « −25 % » on the photo, red price.
  const cut = choice.size === 1 ? promoPercent(offer) : null;
  const endsIn = showEnds && cut !== null ? endsInLabel(offer.promotionEndsAt, locale) : null;
  return (
    <article className="product-card">
      <div className="product-card__visual">
        <Link
          prefetch={false}
          className="product-card__image"
          href={localizedHref(`/product/${product.slug}`, locale)}
        >
          <ProductPhoto
            src={product.imageUrl}
            alt={title}
            width={560}
            height={560}
            sizes="(max-width: 760px) 50vw, 25vw"
          />
          {!offerAvailable(offer) && (
            <span className="stock-badge stock-badge--empty">{t.unavailable}</span>
          )}
          {cut !== null ? (
            <span className="deal-badge">−{cut} %</span>
          ) : (
            discount && <AutoDiscountBadge discount={discount} />
          )}
        </Link>
        <FavoriteToggle slug={product.slug} title={title} locale={locale} />
      </div>
      <div className="product-card__body">
        <h3>
          <Link prefetch={false} href={localizedHref(`/product/${product.slug}`, locale)}>
            {title}
          </Link>
        </h3>
        <p className="product-card__seller">
          {sellers > 1 ? (
            `${sellers} ${lang(locale, 'vendeurs', 'بائعين', 'sellers')}`
          ) : (
            <ShopMark shop={offer.seller} locale={locale} />
          )}
        </p>
        <div className="product-card__bottom">
          <p className={cut !== null ? 'price-line price-line--deal' : 'price-line'}>
            {sellers > 1 && <small>{t.from}</small>}
            <strong>
              <bdi>{formatMoney(choice.priceMinor, locale)}</bdi>
            </strong>
          </p>
          {choice.size > 1 && <small>{packLabel(choice.size, locale)}</small>}
          {choice.size === 1 && (
            <PromoPrice
              priceMinor={offer.priceMinor}
              regularPriceMinor={offer.regularPriceMinor}
              endsAt={offer.promotionEndsAt}
              locale={locale}
              compact
            />
          )}
          {discount && (
            <span className="product-card__discount">{autoDiscountLine(discount, locale)}</span>
          )}
          {endsIn && (
            <span className="product-card__ends">
              {lang(locale, 'Se termine dans', 'ينتهي خلال', 'Ends in')} <bdi>{endsIn}</bdi>
            </span>
          )}
          <span className="product-card__handling">
            {offer.preorder
              ? // Imports to order show their window (owner, 2026-12-21).
                `✈️ ${lang(locale, 'Import', 'استيراد', 'Import')} · ${offer.preorder.minDays}–${offer.preorder.maxDays} ${lang(locale, 'j', 'يوم', 'd')}`
              : `${t.preparation} ${offer.handlingDays} ${offer.handlingDays === 1 ? t.day : t.days}`}
          </span>
        </div>
      </div>
    </article>
  );
}
export function ProductGrid({
  products,
  locale,
  showEnds = false,
}: {
  readonly products: readonly CatalogProduct[];
  readonly locale: Locale;
  readonly showEnds?: boolean;
}) {
  return (
    <div className="product-grid">
      {products.map((product) => (
        <UnlessBlocked key={product.id} sellerIds={product.offers.map((o) => o.seller.id)}>
          <ProductCard product={product} locale={locale} showEnds={showEnds} />
        </UnlessBlocked>
      ))}
    </div>
  );
}
