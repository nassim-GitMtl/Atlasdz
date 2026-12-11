import { ArrowRight } from '@phosphor-icons/react/dist/ssr';
import Image from 'next/image';
import Link from 'next/link';
import { ProductGrid } from '@/components/product-card';
import { RecentStrip } from '@/components/recent-strip';
import { jsonForScript, websiteJsonLd } from '@/lib/structured-data';
import { SiteChrome } from '@/components/site-chrome';
import { EmptyState } from '@/components/states';
import { categoryImage } from '@/lib/catalog-view';
import {
  getCategories,
  getFeaturedShops,
  getProductPage,
  getSponsoredProducts,
} from '@/lib/catalog-api';
import { FeaturedShops, SponsoredProducts } from '@/components/sponsored';
import { copy, lang, localizedHref, resolveLocale, text, type SearchParams } from '@/lib/i18n';

const editorial = {
  fr: {
    title: 'Achetez chez des vendeurs algériens, payez à la livraison',
    body: 'Chaque vendeur prépare et livre sa commande, au tarif de votre commune',
    phones: 'Smartphones et écouteurs',
    beauty: 'Le rituel beauté',
    kitchen: 'Le coin cuisine',
    all: 'Tout le catalogue',
  },
  en: {
    title: 'Buy from Algerian sellers, pay on delivery',
    body: 'Each seller prepares and delivers its order, at your commune’s rate',
    phones: 'Smartphones and earbuds',
    beauty: 'The beauty routine',
    kitchen: 'The kitchen corner',
    all: 'All products',
  },
  ar: {
    title: 'اشترِ من بائعين جزائريين وادفع عند الاستلام',
    body: 'كل بائع يحضّر ويوصل طلبه، بسعر التوصيل إلى بلديتك',
    phones: 'هواتف ذكية وسماعات',
    beauty: 'روتين الجمال',
    kitchen: 'ركن المطبخ',
    all: 'كل الكتالوج',
  },
} as const;

/** Editorial headings shared by a real category and its demo twin. */
const FEATURED_THEME: Record<string, 'phones' | 'beauty' | 'kitchen'> = {
  electronique: 'phones',
  phones: 'phones',
  'beaute-soins': 'beauty',
  beauty: 'beauty',
  'maison-cuisine': 'kitchen',
  kitchen: 'kitchen',
};
const FEATURED_ORDER = ['beaute-soins', 'electronique', 'maison-cuisine', 'mode-vetements'];
const featuredRank = (slug: string) => {
  const rank = FEATURED_ORDER.indexOf(slug);
  return rank === -1 ? FEATURED_ORDER.length : rank;
};

function productCount(count: number, locale: 'fr' | 'ar' | 'en'): string {
  if (count === 0) return locale === 'ar' ? 'قريبًا' : locale === 'en' ? 'Coming soon' : 'Bientôt';
  if (locale === 'fr') return `${count} produit${count > 1 ? 's' : ''}`;
  if (locale === 'en') return `${count} product${count > 1 ? 's' : ''}`;
  if (count === 1) return 'منتج واحد';
  if (count === 2) return 'منتجان';
  return count <= 10 ? `${count} منتجات` : `${count} منتجًا`;
}

export default async function HomePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const t = copy[locale];
  const c = editorial[locale];
  const [page, categories, sponsored, shops] = await Promise.all([
    getProductPage({ limit: 12 }),
    getCategories(),
    // Paid placements (approved canvas EDjqPJg5qiN7FN6SWesqmN), always marked "Sponsorisé".
    getSponsoredProducts('HOME'),
    getFeaturedShops(),
  ]);
  // Three departments in pictures: the busiest first, then the usual favourites (real
  // categories, or the demo ones when they are the ones selling).
  const featured = [...categories]
    .sort(
      (a, b) =>
        b.productCount - a.productCount ||
        featuredRank(a.slug) - featuredRank(b.slug) ||
        a.slug.localeCompare(b.slug),
    )
    .slice(0, 3)
    .map((category) => {
      const theme = FEATURED_THEME[category.slug];
      return { ...category, heading: theme ? c[theme] : text(category.title, locale) };
    });
  return (
    <SiteChrome locale={locale} pathname="/" searchParams={params}>
      <div className="home-shell">
        {/* Paid placement first, as sold to sellers (canvas 3aACCQeZwK9xED3GoxDK39). */}
        <FeaturedShops shops={shops} locale={locale} />
        <section className="discovery" aria-labelledby="hero-title">
          <div className="discovery-heading">
            <div>
              <h1 id="hero-title">{c.title}</h1>
              <p>{c.body}</p>
            </div>
            <Link className="section-link" href={localizedHref('/search', locale)}>
              {t.allOffers}
              <ArrowRight aria-hidden="true" size={18} />
            </Link>
          </div>
          <div className="discovery-tiles">
            {featured.map((category, index) => (
              <Link
                className={`discovery-tile discovery-tile--${category.slug} ${index === 0 ? 'discovery-tile--lead' : ''}`}
                href={localizedHref(`/category/${category.slug}`, locale)}
                key={category.slug}
              >
                <Image
                  src={categoryImage(category.slug)}
                  alt=""
                  width={600}
                  height={600}
                  priority
                  sizes={
                    index === 0 ? '(max-width: 760px) 100vw, 45vw' : '(max-width: 760px) 50vw, 25vw'
                  }
                />
                <div className="discovery-tile__copy">
                  <span>
                    {index === 0
                      ? `${text(category.title, locale)} · ${productCount(category.productCount, locale)}`
                      : productCount(category.productCount, locale)}
                  </span>
                  <h2>{index === 0 ? category.heading : text(category.title, locale)}</h2>
                  {index === 0 && (
                    <span className="discovery-arrow">
                      <ArrowRight aria-hidden="true" size={22} weight="bold" />
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonForScript(
              websiteJsonLd(process.env['CUSTOMER_WEB_ORIGIN'] ?? '', 'atlas dz'),
            ),
          }}
        />
        <RecentStrip locale={locale} />
        <SponsoredProducts
          items={sponsored}
          locale={locale}
          title={lang(locale, 'Produits sponsorisés', 'منتجات مموّلة', 'Sponsored products')}
        />
        {(() => {
          // « Promotions du jour » (owner, 2026-12-11): only products with a real running
          // promotion price or a shop's automatic discount.
          const deals = page.items
            .filter((product) =>
              product.offers.some((offer) => offer.autoDiscount || offer.regularPriceMinor),
            )
            .slice(0, 8);
          return deals.length ? (
            <section className="home-section home-section--products" aria-labelledby="deals-title">
              <div className="section-heading">
                <h2 id="deals-title">
                  {lang(locale, 'Promotions du jour', 'عروض اليوم', 'Today’s deals')}
                </h2>
              </div>
              <ProductGrid locale={locale} products={deals} />
            </section>
          ) : null;
        })()}
        <section className="home-section home-section--products" aria-labelledby="catalog-title">
          <div className="section-heading">
            <h2 id="catalog-title">
              {c.all} <span className="result-count">· {page.total}</span>
            </h2>
          </div>
          {page.items.length ? (
            <ProductGrid locale={locale} products={page.items} />
          ) : (
            <EmptyState locale={locale} />
          )}
          {page.total > page.items.length && (
            <Link
              className="button button--secondary catalog-more"
              href={localizedHref('/search', locale)}
            >
              {t.allOffers}
              <ArrowRight aria-hidden="true" size={18} />
            </Link>
          )}
        </section>
      </div>
    </SiteChrome>
  );
}
