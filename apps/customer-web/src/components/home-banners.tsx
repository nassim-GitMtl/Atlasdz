import type { CatalogProduct } from '@atlas/contracts';
import { bestOffer, formatMoney } from '@/lib/catalog-view';
import { lang, localizedHref, text, type Locale } from '@/lib/i18n';
import { promoPercent } from '@/lib/promotions';
import { ProductPhoto } from './product-photo';

/** Each at least 4.5:1 with its own inks; the app's colours. */
const TINTS = [
  { background: '#c9efe4', color: '#0b2f27' },
  { background: '#e9d8fb', color: '#2b1040' },
  { background: '#ffe7bd', color: '#101522' },
] as const;

/**
 * The top of the home, as in the app: only the shops' paid « Accueil » ads, accepted by the team
 * and always marked « Sponsorisé ». The old price shows only while the promotion really runs.
 */
export function HomeBanners({
  slides,
  locale,
}: {
  readonly slides: readonly { readonly promotionId: string; readonly product: CatalogProduct }[];
  readonly locale: Locale;
}) {
  if (slides.length === 0) return null;
  const sponsored = lang(locale, 'Sponsorisé', 'إعلان', 'Sponsored');
  return (
    <section className="home-banners" aria-label={sponsored}>
      {slides.map(({ promotionId, product }, at) => {
        const offer = bestOffer(product);
        const cut = promoPercent(offer);
        // Several shops can sell this product: the shop is named only when it is the one.
        const shops = [...new Set(product.offers.map((item) => item.seller.name))];
        return (
          <a
            key={promotionId}
            className="home-banner"
            style={TINTS[at % TINTS.length] ?? TINTS[0]}
            href={`${localizedHref(`/s/${promotionId}`, locale)}&to=${encodeURIComponent(product.slug)}`}
          >
            <span className="home-banner__copy">
              <small>{shops.length === 1 ? `${sponsored} · ${shops[0]}` : sponsored}</small>
              <strong>{text(product.title, locale)}</strong>
              <span className="home-banner__price">
                <bdi>{formatMoney(offer.priceMinor, locale)}</bdi>
                {cut !== null && offer.regularPriceMinor ? (
                  <s>
                    <bdi>{formatMoney(offer.regularPriceMinor, locale)}</bdi>
                  </s>
                ) : null}
              </span>
              <span className="home-banner__go">
                {lang(locale, 'Voir le produit', 'عرض المنتج', 'See the product')}
              </span>
            </span>
            <span className="home-banner__photo">
              <ProductPhoto src={product.imageUrl} alt="" width={320} height={320} sizes="180px" />
              {cut !== null && <span className="deal-badge">−{cut} %</span>}
            </span>
          </a>
        );
      })}
    </section>
  );
}
