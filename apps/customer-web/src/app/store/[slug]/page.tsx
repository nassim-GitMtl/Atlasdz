import { ShopWhatsapp } from '@/components/shop-whatsapp';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { CatalogSeller } from '@atlas/contracts';
import { Storefront } from '@phosphor-icons/react/dist/ssr';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { ProductGrid } from '@/components/product-card';
import { ProductPhoto } from '@/components/product-photo';
import { SiteChrome } from '@/components/site-chrome';
import { ReviewsSection } from '@/components/reviews-section';
import { EmptyState } from '@/components/states';
import { CatalogNotFoundError, getProductPage, getReviews, getSeller } from '@/lib/catalog-api';
import { getShopRating } from '@/lib/reviews-api';
import { FollowButton } from '@/components/follow-button';
import { customerToken } from '@/lib/cart-api';
import { followerCount, listFollows } from '@/lib/follows-api';
import {
  copy,
  localizedHref,
  intlLocale,
  lang,
  resolveLocale,
  text,
  type SearchParams,
} from '@/lib/i18n';
import type { Metadata } from 'next';
import { shareImage, shareLocale, sharePath } from '@/lib/share-meta';
import { StoreBlock } from '@/components/content-menu';
import { ShareButton } from '@/components/share-button';
import { VerifiedBadge } from '@/components/verified-badge';

export async function generateMetadata({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = resolveLocale(query.lang);
  const seller = await getSeller(slug).catch((error: unknown) => {
    // Unknown slug: answer 404 before the page starts streaming.
    if (error instanceof CatalogNotFoundError) notFound();
    return null;
  });
  if (seller === null) return {};
  const path = `/store/${slug}`;
  const description =
    text(seller.description, locale).slice(0, 180) ||
    lang(
      locale,
      'Boutique sur atlas dz — paiement à la livraison.',
      'متجر على atlas dz — الدفع عند الاستلام.',
      'Shop on atlas dz — cash on delivery.',
    );
  const image = shareImage(seller.logoUrl);
  return {
    title: seller.name,
    description,
    openGraph: {
      type: 'website',
      siteName: 'atlas dz',
      locale: shareLocale(locale),
      url: sharePath(path, locale),
      title: seller.name,
      description,
      images: [image],
    },
    twitter: { card: 'summary', title: seller.name, description, images: [image.url] },
    alternates: {
      canonical: path,
      languages: { fr: path, ar: `${path}?lang=ar`, en: `${path}?lang=en` },
    },
  };
}

export default async function StorePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = resolveLocale(query.lang);
  let seller: CatalogSeller;
  try {
    seller = await getSeller(slug);
  } catch (error) {
    if (error instanceof CatalogNotFoundError) notFound();
    throw error;
  }
  const [products, reviews, shopRating, followers, token] = await Promise.all([
    getProductPage({ seller: slug, limit: 100 }).then((page) => page.items),
    getReviews('sellers', slug).catch(() => null),
    getShopRating(slug),
    followerCount(slug),
    customerToken(),
  ]);
  // Followed by this client? (owner, 2026-12-18)
  const following = token
    ? await listFollows(token)
        .then((items) => items.some((item) => item.shop.slug === slug))
        .catch(() => false)
    : false;
  const t = copy[locale];
  // The shop's own departments, from its products (redesign R6).
  const rayon = typeof query.rayon === 'string' ? query.rayon : undefined;
  const rayons = [
    ...products
      .reduce((all, product) => {
        const found = all.get(product.category.slug);
        all.set(product.category.slug, {
          slug: product.category.slug,
          title: text(product.category.title, locale),
          count: (found?.count ?? 0) + 1,
        });
        return all;
      }, new Map<string, { slug: string; title: string; count: number }>())
      .values(),
  ];
  const shown = rayon ? products.filter((product) => product.category.slug === rayon) : products;
  return (
    <SiteChrome locale={locale} pathname={`/store/${slug}`} searchParams={query}>
      <div className="page-shell">
        <Breadcrumbs locale={locale} items={[{ label: seller.name }]} />
        {seller.proBanner && (
          <aside className="category-sponsor">
            <p>{seller.proBanner}</p>
          </aside>
        )}
        <section className="store-hero">
          <div className="store-avatar">
            {seller.logoUrl ? (
              <span className="store-avatar__logo">
                <ProductPhoto src={seller.logoUrl} alt="" width={96} height={96} />
              </span>
            ) : (
              <Storefront size={56} weight="duotone" aria-hidden="true" />
            )}
          </div>
          <div>
            <p className="eyebrow">{t.sellerStore}</p>
            <h1>{seller.name}</h1>
            <VerifiedBadge locale={locale} verifiedAt={seller.verifiedAt} detailed />
            {/* Redesign R6 (canvas approved 2026-12-12): facts under the name. */}
            <p className="store-meta">
              {products.length} {lang(locale, 'produits', 'منتجات', 'products')}
              {followers
                ? ` · ${followers} ${lang(locale, followers > 1 ? 'abonnés' : 'abonné', 'متابع', followers > 1 ? 'followers' : 'follower')}`
                : ''}
              {/* The shop's own rating by its clients (owner, 2026-12-18), then its items'. */}
              {shopRating && shopRating.average !== null
                ? ` · ${lang(locale, 'Boutique', 'المتجر', 'Shop')} ${shopRating.average.toFixed(1)} ★ (${shopRating.count})`
                : ''}
              {reviews && reviews.summary.average !== null
                ? ` · ${lang(locale, 'Articles', 'المنتجات', 'Items')} ${reviews.summary.average.toFixed(1)} ★ (${reviews.summary.count})`
                : ''}
            </p>
            <ShareButton
              title={seller.name}
              locale={locale}
              path={sharePath(`/store/${seller.slug}`, locale)}
              origin={process.env['CUSTOMER_WEB_ORIGIN']}
            />
            <ShopWhatsapp number={seller.whatsapp} locale={locale} />
            <FollowButton
              shop={seller.slug}
              following={following}
              signedIn={Boolean(token)}
              locale={locale}
            />
            {/* Ask before ordering (owner, 2026-12-18). */}
            <Link
              className="button button--secondary"
              href={localizedHref(`/messages/shop/${seller.slug}`, locale)}
            >
              {lang(locale, 'Écrire à la boutique', 'راسل المتجر', 'Message the shop')}
            </Link>
            <StoreBlock sellerId={seller.id} name={seller.name} locale={locale} />
            {/* Legal details are no longer asked (owner, 2026-12-12): only with the switch on. */}
            {process.env['ATLAS_SELLER_LEGAL_REQUIRED'] === 'true' && seller.legal && (
              <details className="seller-legal">
                <summary>
                  {lang(
                    locale,
                    'Informations légales du vendeur',
                    'المعلومات القانونية للبائع',
                    'Seller legal information',
                  )}
                </summary>
                <dl>
                  <dt>
                    {lang(
                      locale,
                      'Nom ou raison sociale',
                      'الاسم أو التسمية التجارية',
                      'Name or company name',
                    )}
                  </dt>
                  <dd>
                    <bdi>{seller.legal.legalName}</bdi>
                  </dd>
                  <dt>
                    {
                      {
                        COMMERCE: lang(
                          locale,
                          'Registre du commerce',
                          'السجل التجاري',
                          'Commerce register',
                        ),
                        ARTISAN: lang(locale, 'Carte d’artisan', 'بطاقة الحرفي', 'Craftsman card'),
                        AUTO_ENTREPRENEUR: lang(
                          locale,
                          'Carte d’auto-entrepreneur',
                          'بطاقة المقاول الذاتي',
                          'Auto-entrepreneur card',
                        ),
                      }[seller.legal.registerKind]
                    }
                  </dt>
                  <dd>
                    <bdi>{seller.legal.registerNumber}</bdi>
                  </dd>
                  <dt>{lang(locale, 'NIF', 'رقم التعريف الجبائي', 'Tax ID (NIF)')}</dt>
                  <dd>
                    <bdi>{seller.legal.taxId}</bdi>
                  </dd>
                  <dt>{lang(locale, 'Adresse', 'العنوان', 'Address')}</dt>
                  <dd>
                    <bdi>{seller.legal.address}</bdi>
                  </dd>
                  <dt>{lang(locale, 'Téléphone', 'الهاتف', 'Phone')}</dt>
                  <dd>
                    <a href={`tel:${seller.legal.phone}`} dir="ltr">
                      {seller.legal.phone}
                    </a>
                  </dd>
                  <dt>{lang(locale, 'E-mail', 'البريد الإلكتروني', 'Email')}</dt>
                  <dd>
                    <a href={`mailto:${seller.legal.email}`} dir="ltr">
                      {seller.legal.email}
                    </a>
                  </dd>
                </dl>
                <p>
                  {lang(
                    locale,
                    'Informations déclarées par le vendeur (loi 18-05 relative au commerce électronique).',
                    'معلومات صرّح بها البائع (القانون 18-05 المتعلق بالتجارة الإلكترونية).',
                    'Information declared by the seller (Algerian e-commerce law 18-05).',
                  )}
                </p>
              </details>
            )}
            {seller.holidayUntil && (
              <p className="notice" role="status">
                {lang(
                  locale,
                  'Boutique en congé jusqu’au ',
                  'المتجر في عطلة حتى ',
                  'Shop on holiday until ',
                )}
                <strong>
                  {new Date(seller.holidayUntil).toLocaleDateString(intlLocale(locale), {
                    dateStyle: 'long',
                    timeZone: 'Africa/Algiers',
                  })}
                </strong>
                {lang(
                  locale,
                  '. Ses offres reviendront ensuite.',
                  '. ستعود عروضه بعد ذلك.',
                  '. Its offers will be back after that.',
                )}
              </p>
            )}
          </div>
        </section>
        <div className="store-toolbar">
          <nav
            className="store-rayons"
            aria-label={lang(locale, 'Rayons de la boutique', 'أقسام المتجر', 'Shop departments')}
          >
            <Link
              aria-current={rayon ? undefined : 'true'}
              href={localizedHref(`/store/${seller.slug}`, locale)}
            >
              {lang(locale, 'Tout', 'الكل', 'All')} ({products.length})
            </Link>
            {rayons.map((item) => (
              <Link
                key={item.slug}
                aria-current={rayon === item.slug ? 'true' : undefined}
                href={localizedHref(`/store/${seller.slug}`, locale, { rayon: item.slug })}
              >
                {item.title} ({item.count})
              </Link>
            ))}
          </nav>
          <form className="store-search" action="/search" role="search">
            <input type="hidden" name="seller" value={seller.slug} />
            <input type="hidden" name="lang" value={locale} />
            <label className="sr-only" htmlFor="store-q">
              {lang(locale, 'Rechercher dans la boutique', 'البحث في المتجر', 'Search this shop')}
            </label>
            <input
              id="store-q"
              name="query"
              type="search"
              placeholder={lang(
                locale,
                'Rechercher dans cette boutique',
                'ابحث في هذا المتجر',
                'Search this shop',
              )}
            />
          </form>
        </div>
        <h2 className="sr-only">{t.sellerOffers}</h2>
        {shown.length ? (
          <div className="store-products">
            <ProductGrid products={shown} locale={locale} />
          </div>
        ) : (
          <EmptyState locale={locale} />
        )}
        <section className="store-about" aria-labelledby="store-about-title">
          <h2 id="store-about-title">
            {lang(locale, 'À propos de la boutique', 'حول المتجر', 'About the shop')}
          </h2>
          <p>{text(seller.description, locale)}</p>
        </section>
        {reviews && <ReviewsSection page={reviews} locale={locale} showProduct />}
      </div>
    </SiteChrome>
  );
}
