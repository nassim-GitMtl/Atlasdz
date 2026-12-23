import { ShopPanel } from '@/components/shop-mark';
import { ProductGallery } from '@/components/product-gallery';
import Link from 'next/link';
import { breadcrumbJsonLd, jsonForScript, productJsonLd } from '@/lib/structured-data';
import { StockAlert } from '@/components/stock-alert';
import { RememberViewed } from '@/components/recently-viewed';
import { ShareButton } from '@/components/share-button';
import { customerToken } from '@/lib/cart-api';
import { stockAlertWaiting } from '@/lib/stock-alerts-api';
import { notFound } from 'next/navigation';
import { PRODUCT_SPEC_LABELS, type CatalogProduct } from '@atlas/contracts';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { OfferSelector } from '@/components/offer-selector';
import { TrackEvent } from '@/components/track-event';
import { DeliveryEstimate } from '@/components/delivery-estimate';
import { SiteChrome } from '@/components/site-chrome';
import type { Metadata } from 'next';
import { getShopRating } from '@/lib/reviews-api';
import { listWishlists } from '@/lib/wishlists-api';
import { AddToList } from '@/components/wishlist-forms';
import { RatingBadge, ReviewsSection } from '@/components/reviews-section';
import { Money, Truck } from '@phosphor-icons/react/dist/ssr';
import { ProductGrid } from '@/components/product-card';
import { SponsoredProducts } from '@/components/sponsored';
import {
  CatalogNotFoundError,
  getProduct,
  getProductPage,
  getQuestions,
  getReviews,
  getSponsoredProducts,
} from '@/lib/catalog-api';
import { ProductQuestions } from '@/components/product-questions';
import { ReportProduct } from '@/components/report-product';
import { localizedHref, resolveLocale, text, type SearchParams, lang } from '@/lib/i18n';
import { productShareLine, shareImage, shareLocale, sharePath } from '@/lib/share-meta';
import { formatMoney } from '@/lib/catalog-view';
import { offerAvailable, purchasableOffers, startingChoice } from '@/lib/packs';

export async function generateMetadata({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = resolveLocale(query.lang);
  const product = await getProduct(slug).catch((error: unknown) => {
    // Unknown slug: answer 404 before the page starts streaming.
    if (error instanceof CatalogNotFoundError) notFound();
    return null;
  });
  if (product === null) return {};
  const title = text(product.title, locale);
  const description = text(product.description, locale).slice(0, 180);
  // The preview states the lowest current price, who sells it and cash on delivery.
  const lowest = Math.min(
    ...purchasableOffers(product.offers).map((offer) => startingChoice(offer).priceMinor),
  );
  const sellers = [...new Set(product.offers.map((offer) => offer.seller.name))];
  const line = productShareLine(locale, formatMoney(lowest, locale), sellers);
  const image = shareImage(product.imageUrl);
  const url = sharePath(`/product/${slug}`, locale);
  return {
    title,
    description,
    alternates: {
      canonical: `/product/${slug}`,
      languages: {
        fr: `/product/${slug}`,
        ar: `/product/${slug}?lang=ar`,
        en: `/product/${slug}?lang=en`,
      },
    },
    openGraph: {
      type: 'website',
      siteName: 'atlas dz',
      locale: shareLocale(locale),
      url,
      title,
      description: `${line}. ${description}`.slice(0, 300),
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description: line, images: [image.url] },
    other: {
      'product:price:amount': (lowest / 100).toFixed(2),
      'product:price:currency': 'DZD',
    },
  };
}

const factCopy = {
  fr: {
    codTitle: 'Paiement à la livraison.',
    cod: 'Vous payez le vendeur ou son livreur à la réception, pas Atlas DZ.',
    shippingTitle: 'Livraison par le vendeur.',
    shipping:
      'Une seule livraison par vendeur, au tarif de votre commune, affichée avant de confirmer.',
    related: 'Dans la même catégorie',
  },
  ar: {
    codTitle: 'الدفع عند الاستلام.',
    cod: 'تدفع للبائع أو لمندوبه عند الاستلام، وليس لأطلس DZ.',
    shippingTitle: 'التوصيل من البائع.',
    shipping: 'توصيل واحد لكل بائع حسب تعريفة بلديتك، يظهر قبل التأكيد.',
    related: 'من نفس الفئة',
  },
  en: {
    codTitle: 'Cash on delivery.',
    cod: 'You pay the seller or its courier on receipt, not Atlas DZ.',
    shippingTitle: 'Delivered by the seller.',
    shipping: 'One delivery per seller, at your commune’s rate, shown before you confirm.',
    related: 'In the same category',
  },
} as const;

export default async function ProductPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = resolveLocale(query.lang);
  let product: CatalogProduct;
  try {
    product = await getProduct(slug);
  } catch (error) {
    if (error instanceof CatalogNotFoundError) notFound();
    throw error;
  }
  // Reviews are optional on the page: an outage there must not hide the product.
  const [reviews, related, questions, viewerToken, sponsored, shopRating, shopDeals] =
    await Promise.all([
      getReviews('products', slug).catch(() => null),
      // Real products from the same category; nothing is shown when there are none.
      getProductPage({ category: product.category.slug, limit: 5 })
        .then((page) => page.items.filter((item) => item.slug !== slug).slice(0, 4))
        .catch(() => []),
      // Questions are optional too: an outage hides the section.
      getQuestions(slug).catch(() => null),
      customerToken(),
      getSponsoredProducts('PRODUCT', { category: product.category.slug, except: slug }),
      // The shop's rating by its clients, by its name (owner, 2026-12-18).
      product.offers[0] ? getShopRating(product.offers[0].seller.slug) : null,
      // « Autres promos de cette boutique » (owner, 2026-12-23): its other running promotions.
      product.offers[0]
        ? getProductPage({ seller: product.offers[0].seller.slug, promo: true, limit: 5 })
            .then((page) => page.items.filter((item) => item.slug !== slug).slice(0, 4))
            .catch(() => [])
        : [],
    ]);
  // Signed-in clients add the product to one of their lists (owner, 2026-12-18).
  const lists = viewerToken ? await listWishlists(viewerToken).catch(() => null) : null;
  // Sold out at every seller: offer the back-in-stock alert instead of a dead end.
  const soldOut = !product.offers.some(offerAvailable);
  const token = soldOut ? ((await customerToken()) ?? null) : null;
  const waiting = token ? ((await stockAlertWaiting(token, slug)) ?? false) : false;
  const facts = factCopy[locale];
  const title = text(product.title, locale);
  // Brand, model and the shop of the best offer, shown by the title (redesign R3).
  const brand = product.specs?.find((spec) => spec.key === 'brand')?.value;
  const model = product.specs?.find((spec) => spec.key === 'model')?.value;
  const shop = product.offers[0]?.seller;
  // The bar on phones buys the cheapest offer (canvas 2b).
  const cheapest = [...purchasableOffers(product.offers)].sort(
    (x, y) => startingChoice(x).priceMinor - startingChoice(y).priceMinor,
  )[0];
  const structured = productJsonLd(
    product,
    reviews?.summary ?? null,
    locale,
    process.env['CUSTOMER_WEB_ORIGIN'] ?? '',
  );
  return (
    <SiteChrome locale={locale} pathname={`/product/${slug}`} searchParams={query}>
      {cheapest && (
        <TrackEvent
          event="ViewContent"
          id={product.id}
          valueMinor={startingChoice(cheapest).priceMinor}
        />
      )}
      <script
        type="application/ld+json"
        // Data only (never executed); `<` is escaped so seller text cannot close the tag.
        dangerouslySetInnerHTML={{
          __html: jsonForScript([
            structured,
            breadcrumbJsonLd(process.env['CUSTOMER_WEB_ORIGIN'] ?? '', [
              { name: 'atlas dz', path: '/' },
              {
                name: text(product.category.title, locale),
                path: `/category/${product.category.slug}`,
              },
              { name: title, path: `/product/${product.slug}` },
            ]),
          ]),
        }}
      />
      <RememberViewed slug={product.slug} />
      <div className="page-shell">
        <Breadcrumbs
          locale={locale}
          items={[
            {
              label: text(product.category.title, locale),
              href: localizedHref(`/category/${product.category.slug}`, locale),
            },
            { label: title },
          ]}
        />
        {/* Redesign R3 (canvas approved 2026-12-12): gallery, details, buy box. */}
        <section className="product-detail product-detail--r3">
          <ProductGallery
            photos={[product.imageUrl, ...(product.gallery ?? [])]}
            alt={title}
            label={lang(locale, 'Photos du produit', 'صور المنتج', 'Product photos')}
            zoomLabel={lang(locale, 'Agrandir la photo', 'تكبير الصورة', 'Enlarge photo')}
            closeLabel={lang(locale, 'Fermer', 'إغلاق', 'Close')}
            previousLabel={lang(locale, 'Photo précédente', 'الصورة السابقة', 'Previous photo')}
            nextLabel={lang(locale, 'Photo suivante', 'الصورة التالية', 'Next photo')}
          />
          <div className="product-detail__content product-detail__head">
            {/* Shop line on the left, the product's stars on the right (owner, 2026-12-20). */}
            <div className="product-head-row">
              <p className="product-byline">
                {brand && (
                  <>
                    {lang(locale, 'Marque', 'العلامة', 'Brand')} : <bdi>{brand}</bdi>
                    {shop ? ' · ' : ''}
                  </>
                )}
                {shop && (
                  <Link href={localizedHref(`/store/${shop.slug}`, locale)}>
                    {lang(locale, 'Visiter la boutique', 'زيارة المتجر', 'Visit the shop')}{' '}
                    {shop.name}
                  </Link>
                )}
                {shop && (
                  <>
                    {' · '}
                    <Link
                      href={localizedHref(`/messages/shop/${shop.slug}?product=${slug}`, locale)}
                    >
                      {lang(locale, 'Poser une question', 'اطرح سؤالًا', 'Ask a question')}
                    </Link>
                  </>
                )}
                {shop && shopRating && shopRating.average !== null && (
                  <span className="product-byline__rating">
                    {' '}
                    · {shopRating.average.toFixed(1)} ★ ({shopRating.count})
                  </span>
                )}
              </p>
              {reviews && <RatingBadge summary={reviews.summary} locale={locale} />}
            </div>
            <h1>{title}</h1>
            {model && (
              <p className="product-model">
                {lang(locale, 'Modèle', 'الطراز', 'Model')} : <bdi>{model}</bdi>
              </p>
            )}
            {lists && <AddToList slug={product.slug} lists={lists} locale={locale} />}
            <ShareButton
              title={title}
              locale={locale}
              path={sharePath(`/product/${product.slug}`, locale)}
              origin={process.env['CUSTOMER_WEB_ORIGIN']}
            />
          </div>
          <aside
            id="buybox"
            className="product-buybox"
            aria-label={lang(locale, 'Acheter', 'شراء', 'Buy')}
          >
            <OfferSelector
              offers={product.offers}
              productSlug={product.slug}
              productName={text(product.title, locale)}
              imageUrl={product.imageUrl ?? null}
              locale={locale}
              variants={product.variants ?? []}
              variantKind={product.variantKind ?? null}
              initialVariantId={typeof query.option === 'string' ? query.option : null}
            />
            {soldOut && (
              <StockAlert
                slug={product.slug}
                locale={locale}
                signedIn={token !== null}
                waiting={waiting}
              />
            )}
            {shop && <ShopPanel shop={shop} rating={shopRating} locale={locale} />}
          </aside>
          <div className="product-detail__content product-detail__details">
            <h2 className="product-about__title">
              {lang(locale, 'À propos de cet article', 'حول هذا المنتج', 'About this item')}
            </h2>
            <p className="product-description">{text(product.description, locale)}</p>
            {product.specs && product.specs.length > 0 && (
              <>
                <h2 className="product-about__title">
                  {lang(locale, 'Caractéristiques', 'المواصفات', 'Characteristics')}
                </h2>
                <table className="product-specs-table">
                  <tbody>
                    {product.specs.map((spec) => (
                      <tr key={spec.key}>
                        <th scope="row">{PRODUCT_SPEC_LABELS[spec.key][locale]}</th>
                        <td>
                          <bdi>{spec.value}</bdi>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="product-specs__note">
                  {lang(
                    locale,
                    'Caractéristiques indiquées par le vendeur.',
                    'مواصفات كما ذكرها البائع.',
                    'Characteristics as stated by the seller.',
                  )}
                </p>
              </>
            )}
            {/* Delivery beside the description, so the buy box stays short (owner, 2026-12-18). */}
            <h2 className="product-about__title">
              {lang(locale, 'Livraison et paiement', 'التوصيل والدفع', 'Delivery and payment')}
            </h2>
            <DeliveryEstimate
              locale={locale}
              sellers={[
                ...new Map(
                  product.offers.map((o) => [
                    o.seller.id,
                    // The price lets the free shipping « dès X DA » show for one item.
                    {
                      id: o.seller.id,
                      name: o.seller.name,
                      priceMinor: startingChoice(o).priceMinor,
                    },
                  ]),
                ).values(),
              ]}
            />
            <table className="buybox-facts">
              <tbody>
                <tr>
                  <th scope="row">
                    <Money aria-hidden="true" size={16} />{' '}
                    {lang(locale, 'Paiement', 'الدفع', 'Payment')}
                  </th>
                  <td>
                    {lang(
                      locale,
                      'À la livraison, en espèces',
                      'عند الاستلام نقدًا',
                      'Cash on delivery',
                    )}
                  </td>
                </tr>
                {shop && (
                  <tr>
                    <th scope="row">
                      {lang(locale, 'Vendu et expédié par', 'يبيعه ويشحنه', 'Sold and shipped by')}
                    </th>
                    <td>
                      <Link href={localizedHref(`/store/${shop.slug}`, locale)}>{shop.name}</Link>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <p className="buybox-note">
              <Truck aria-hidden="true" size={18} />
              <span>{facts.shipping}</span>
            </p>
          </div>
        </section>
        <div className="product-lower product-lower--r3">
          {reviews && <ReviewsSection page={reviews} locale={locale} />}
          {questions && (
            <ProductQuestions
              slug={product.slug}
              questions={questions.items}
              locale={locale}
              signedIn={Boolean(viewerToken)}
            />
          )}
          <p className="product-lower__note">
            {lang(
              locale,
              'Le délai de préparation ne correspond pas au délai de livraison. Les options de livraison dépendent du vendeur et de votre adresse.',
              'مدة التحضير ليست موعد الوصول. يحدد البائع خيارات التوصيل حسب العنوان.',
              'Preparation time is not delivery time. Delivery options depend on the seller and your address.',
            )}
          </p>
          <ReportProduct slug={product.slug} locale={locale} signedIn={Boolean(viewerToken)} />
        </div>
        <SponsoredProducts
          items={sponsored}
          locale={locale}
          title={lang(
            locale,
            'Produits similaires · sponsorisés',
            'منتجات مشابهة · مموّلة',
            'Similar products · sponsored',
          )}
        />
        {shopDeals.length > 0 && (
          <section className="related-products" aria-labelledby="shop-deals-title">
            <h2 id="shop-deals-title">
              {lang(
                locale,
                'Autres promos de cette boutique',
                'عروض أخرى من هذا المتجر',
                'More deals from this shop',
              )}
            </h2>
            <ProductGrid products={shopDeals} locale={locale} showEnds />
          </section>
        )}
        {related.length > 0 && (
          <section className="related-products" aria-labelledby="related-title">
            <h2 id="related-title">{facts.related}</h2>
            <ProductGrid products={related} locale={locale} />
          </section>
        )}
      </div>
    </SiteChrome>
  );
}
