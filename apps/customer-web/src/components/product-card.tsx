import { ShopMark } from '@/components/shop-mark';
import Link from 'next/link';
import type { CatalogProduct } from '@atlas/contracts';
import { ProductPhoto } from './product-photo';
import { FavoriteToggle } from './favorite-toggle';
import { PromoPrice } from './promo-price';
import { QuickAdd } from './quick-add';
import { quickOffer } from '@/lib/home-feed';
import { AutoDiscountBadge, autoDiscountLine } from './auto-discount';
import { UnlessBlocked } from './hidden-context';
import { bestOffer, formatMoney } from '@/lib/catalog-view';
import { copy, localizedHref, text, type Locale, lang } from '@/lib/i18n';
import { offerAvailable, packLabel, startingChoice } from '@/lib/packs';
import { endsInLabel, promoPercent } from '@/lib/promotions';

/** A white card with the photo to its edges and « + », as in the app (owner, 2026-12-24). */
export function ProductCard({
  product,
  locale,
}: {
  readonly product: CatalogProduct;
  readonly locale: Locale;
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
  const endsIn = cut !== null ? endsInLabel(offer.promotionEndsAt, locale) : null;
  const quick = quickOffer(product);
  const shown = quick ?? offer;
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
          {/* Imports to order show their window (owner, 2026-12-21). */}
          {offer.preorder && (
            <span className="import-tag">
              ✈️ {lang(locale, 'Import', 'استيراد', 'Import')} · {offer.preorder.minDays}–
              {offer.preorder.maxDays} {lang(locale, 'j', 'يوم', 'd')}
            </span>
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
              {lang(locale, 'Fin dans', 'ينتهي خلال', 'Ends in')} <bdi>{endsIn}</bdi>
            </span>
          )}
        </div>
        <QuickAdd
          offerId={quick?.id ?? null}
          slug={product.slug}
          locale={locale}
          item={{
            name: title,
            imageUrl: product.imageUrl ?? null,
            priceMinor: shown.priceMinor,
            sellerName: shown.seller.name,
            regularPriceMinor: shown.regularPriceMinor ?? null,
          }}
        />
      </div>
    </article>
  );
}
export function ProductGrid({
  products,
  locale,
  rail = false,
}: {
  readonly products: readonly CatalogProduct[];
  readonly locale: Locale;
  /** One line scrolled sideways, as the app's rows. */
  readonly rail?: boolean;
}) {
  return (
    <div className={rail ? 'product-rail' : 'product-grid'}>
      {products.map((product) => (
        <UnlessBlocked key={product.id} sellerIds={product.offers.map((o) => o.seller.id)}>
          <ProductCard product={product} locale={locale} />
        </UnlessBlocked>
      ))}
    </div>
  );
}
