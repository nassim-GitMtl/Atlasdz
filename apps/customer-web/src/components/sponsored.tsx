import type { CatalogProduct } from '@atlas/contracts';
import { ProductPhoto } from './product-photo';
import { bestOffer, formatMoney } from '@/lib/catalog-view';
import { PromoPrice } from './promo-price';
import { lang, localizedHref, text, type Locale } from '@/lib/i18n';

const sponsoredLabel = (locale: Locale) => lang(locale, 'Sponsorisé', 'مموّل', 'Sponsored');
const track = (promotionId: string, slug: string, locale: Locale, shop = false) =>
  `${localizedHref(`/s/${promotionId}`, locale)}&to=${encodeURIComponent(slug)}${shop ? '&shop=1' : ''}`;

export function CategoryBanner({
  banner,
  locale,
}: {
  readonly banner: {
    promotionId: string;
    productSlug: string;
    headline?: string | undefined;
    shopName?: string | undefined;
  } | null;
  readonly locale: Locale;
}) {
  if (!banner?.headline) return null;
  return (
    <aside className="category-sponsor">
      <span className="sponsored-note">{sponsoredLabel(locale)}</span>
      <h2>
        <a href={track(banner.promotionId, banner.productSlug, locale)}>{banner.headline}</a>
      </h2>
      <p>{banner.shopName}</p>
    </aside>
  );
}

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
                {/* A running promotion shows here too, with the shop's real regular price. */}
                <PromoPrice
                  priceMinor={offer.priceMinor}
                  regularPriceMinor={offer.regularPriceMinor}
                  endsAt={offer.promotionEndsAt}
                  locale={locale}
                  compact
                />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

type FeaturedShop = {
  readonly promotionId: string;
  readonly slug: string;
  readonly name: string;
  readonly logoUrl: string | null;
  readonly productCount: number;
  readonly pro: boolean;
  readonly previews: readonly {
    readonly slug: string;
    readonly title: { readonly fr: string; readonly ar: string; readonly en?: string | undefined };
    readonly imageUrl: string;
  }[];
};

/** Mark colours for shops without a logo: white text stays readable on each. */
const MARKS = ['#2957f5', '#0f766e', '#b4235f', '#6d28d9', '#9a3412'] as const;
const markOf = (name: string) =>
  MARKS[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % MARKS.length];

/**
 * Shops that paid to be featured, first thing on the home page (approved canvas
 * 3aACCQeZwK9xED3GoxDK39): photos of what they sell, marked "Sponsorisé". The API leaves out
 * shops with nothing in stock. One link per card; the click is counted for the seller.
 */
export function FeaturedShops({
  shops,
  locale,
}: {
  readonly shops: readonly FeaturedShop[];
  readonly locale: Locale;
}) {
  if (shops.length === 0) return null;
  return (
    <section className="featured-shops" aria-labelledby="featured-shops">
      <div className="featured-shops__head">
        <span className="featured-shops__icon" aria-hidden="true">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 9l1.5-5h15L21 9" />
            <path d="M4 9v11h16V9" />
            <path d="M3 9h18" />
            <path d="M9 20v-6h6v6" />
          </svg>
        </span>
        <div>
          <h2 id="featured-shops">
            {lang(locale, 'Boutiques à la une', 'متاجر مميّزة', 'Featured shops')}
          </h2>
          <p>
            {lang(
              locale,
              'Des vendeurs à découvrir, avec leurs produits disponibles.',
              'بائعون لاكتشافهم، مع منتجاتهم المتوفرة.',
              'Sellers to discover, with the products they have in stock.',
            )}
          </p>
        </div>
        <span className="sponsored-note">{sponsoredLabel(locale)}</span>
      </div>
      <div className="featured-shops__row">
        {shops.map((shop, index) => {
          const [first, ...rest] = shop.previews;
          // The first shop's photos are the largest thing on a phone's first screen.
          const priority = index === 0;
          return (
            <article className="featured-shop" key={shop.promotionId}>
              <div className="featured-shop__photos" aria-hidden="true">
                {first ? (
                  <ProductPhoto
                    src={first.imageUrl}
                    alt=""
                    width={420}
                    height={420}
                    sizes="(max-width: 760px) 70vw, 22vw"
                    priority={priority}
                  />
                ) : (
                  <span />
                )}
                {[0, 1].map((i) => {
                  const item = rest[i];
                  return item ? (
                    <ProductPhoto
                      key={item.slug}
                      src={item.imageUrl}
                      alt=""
                      width={200}
                      height={200}
                      sizes="(max-width: 760px) 35vw, 11vw"
                      priority={priority}
                    />
                  ) : (
                    <span key={i} />
                  );
                })}
              </div>
              <div className="featured-shop__body">
                {shop.logoUrl ? (
                  // Shop logos are square WebP files served from /media.
                  <img
                    loading="lazy"
                    className="featured-shop__logo"
                    src={shop.logoUrl}
                    alt=""
                    width={64}
                    height={64}
                  />
                ) : (
                  <span
                    className="featured-shop__logo featured-shop__mark"
                    style={{ background: markOf(shop.name) }}
                    aria-hidden="true"
                  >
                    {shop.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <h3>
                  <a href={track(shop.promotionId, shop.slug, locale, true)}>{shop.name}</a>
                  {shop.pro && <span className="pro-badge">Pro</span>}
                </h3>
                <p>
                  {shop.productCount}{' '}
                  {shop.productCount === 1
                    ? lang(locale, 'produit disponible', 'منتج متوفر', 'product in stock')
                    : lang(locale, 'produits disponibles', 'منتجات متوفرة', 'products in stock')}
                </p>
                <span className="featured-shop__cta" aria-hidden="true">
                  {lang(locale, 'Voir la boutique', 'زيارة المتجر', 'Visit the shop')}
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path d="M5 12h14" />
                    <path d="M13 6l6 6-6 6" />
                  </svg>
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
