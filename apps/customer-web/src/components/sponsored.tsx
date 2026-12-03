import type { CatalogProduct } from '@atlas/contracts';
import { ProductPhoto } from './product-photo';
import { bestOffer, formatMoney } from '@/lib/catalog-view';
import { lang, localizedHref, text, type Locale } from '@/lib/i18n';

const sponsoredLabel = (locale: Locale) => lang(locale, 'Sponsorisé', 'مموّل', 'Sponsored');
const track = (promotionId: string, slug: string, locale: Locale, shop = false) =>
  `${localizedHref(`/s/${promotionId}`, locale)}&to=${encodeURIComponent(slug)}${shop ? '&shop=1' : ''}`;

/**
 * Products a seller paid to show first (approved canvas EDjqPJg5qiN7FN6SWesqmN): each card
 * carries the word "Sponsorisé", and a click is counted for the seller's statistics.
 */
export function SponsoredProducts({
  items,
  locale,
  title,
}: {
  readonly items: readonly { readonly promotionId: string; readonly product: CatalogProduct }[];
  readonly locale: Locale;
  readonly title?: string;
}) {
  if (items.length === 0) return null;
  return (
    <section
      className="sponsored"
      aria-label={
        title ?? lang(locale, 'Produits sponsorisés', 'منتجات مموّلة', 'Sponsored products')
      }
    >
      {title && <h2>{title}</h2>}
      <div className="product-grid">
        {items.map(({ promotionId, product }) => {
          const offer = bestOffer(product);
          const name = text(product.title, locale);
          return (
            <article className="product-card sponsored-card" key={promotionId}>
              <div className="product-card__visual">
                <a className="product-card__image" href={track(promotionId, product.slug, locale)}>
                  <ProductPhoto
                    src={product.imageUrl}
                    alt={name}
                    width={560}
                    height={560}
                    sizes="(max-width: 760px) 50vw, 25vw"
                  />
                </a>
                <span className="sponsored-tag">{sponsoredLabel(locale)}</span>
              </div>
              <div className="product-card__body">
                <h3>
                  <a href={track(promotionId, product.slug, locale)}>{name}</a>
                </h3>
                <p className="product-card__seller">{offer.seller.name}</p>
                <p className="price-line">
                  <strong>
                    <bdi>{formatMoney(offer.priceMinor, locale)}</bdi>
                  </strong>
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** Shops that paid to be featured on the home page, marked "Sponsorisé". */
export function FeaturedShops({
  shops,
  locale,
}: {
  readonly shops: readonly {
    readonly promotionId: string;
    readonly slug: string;
    readonly name: string;
    readonly logoUrl: string | null;
    readonly productCount: number;
    readonly pro: boolean;
  }[];
  readonly locale: Locale;
}) {
  if (shops.length === 0) return null;
  return (
    <section className="featured-shops" aria-labelledby="featured-shops">
      <div className="featured-shops__head">
        <h2 id="featured-shops">
          {lang(locale, 'Boutiques à la une', 'متاجر مميّزة', 'Featured shops')}
        </h2>
        <span className="sponsored-note">{sponsoredLabel(locale)}</span>
      </div>
      <div className="featured-shops__row">
        {shops.map((shop) => (
          <a
            key={shop.promotionId}
            className="featured-shop"
            href={track(shop.promotionId, shop.slug, locale, true)}
          >
            {shop.logoUrl ? (
              // Shop logos are square WebP files served from /media.
              <img src={shop.logoUrl} alt="" width={56} height={56} />
            ) : (
              <span className="featured-shop__mark" aria-hidden="true">
                {shop.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span>
              <strong>
                {shop.name}
                {shop.pro && <span className="pro-badge">Pro</span>}
              </strong>
              <small>
                {shop.productCount} {lang(locale, 'produits', 'منتجات', 'products')}
              </small>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
