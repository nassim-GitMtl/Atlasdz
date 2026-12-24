import { ForYou } from '@/components/for-you';
import { HomeBanners } from '@/components/home-banners';
import { HomeRow } from '@/components/home-row';
import { FennouSeason } from '@/components/fennou-season';
import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/page-meta';
import { Airplane, CaretRight } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { COMMUNE_COOKIE, readCommune } from '@/lib/commune-cookie';
import { pretty } from '@/lib/place-name';
import { ProductGrid } from '@/components/product-card';
import { ProductPhoto } from '@/components/product-photo';
import { RecentStrip } from '@/components/recent-strip';
import { jsonForScript, websiteJsonLd } from '@/lib/structured-data';
import { SiteChrome } from '@/components/site-chrome';
import { EmptyState } from '@/components/states';
import { bestOffer, formatMoney } from '@/lib/catalog-view';
import { homeSlides, SMALL_PRICE_MINOR } from '@/lib/home-feed';
import { startingChoice } from '@/lib/packs';
import { listPromotions } from '@/lib/promotions';
import {
  getCategories,
  getFeaturedShops,
  getImportShop,
  getProductPage,
  getSponsoredProducts,
} from '@/lib/catalog-api';
import { FeaturedShops, SponsoredProducts } from '@/components/sponsored';
import { lang, localizedHref, resolveLocale, text, type SearchParams } from '@/lib/i18n';

export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const locale = await localeOf(searchParams);
  return pageMetadata('/', locale, null, {
    description: lang(
      locale,
      'Achetez chez des vendeurs algériens et payez à la livraison. Vérifiez les tarifs et la disponibilité pour votre commune.',
      'اشترِ من بائعين جزائريين وادفع عند الاستلام. تحقق من الأسعار وتوفر التوصيل إلى بلديتك.',
      'Buy from Algerian sellers and pay cash on delivery. Check rates and availability for your commune.',
    ),
  });
}

const FEATURED_ORDER = ['beaute-soins', 'electronique', 'maison-cuisine', 'mode-vetements'];
const featuredRank = (slug: string) => {
  const rank = FEATURED_ORDER.indexOf(slug);
  return rank === -1 ? FEATURED_ORDER.length : rank;
};
/** The app's « Nos univers » colours. */
const UNIVERSE_TINTS = ['#fbdfe8', '#ffe7bd', '#d5f0e4', '#dfe5fb'] as const;

/** The home, row by row as in the app (owner, 2026-12-24). */
export default async function HomePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  // « Livraison gratuite chez vous » (owner, 2026-12-19): from the commune of this browser.
  const home = readCommune((await cookies()).get(COMMUNE_COOKIE)?.value);
  const near = (kind: 'FREE_SHIPPING' | 'LOCAL_SHOPS') =>
    home ? getProductPage({ deliversTo: home.id, near: kind, limit: 8 }).catch(() => null) : null;
  const [page, categories, ads, shops, promos, small, imports, importShop, freeNear, localShops] =
    await Promise.all([
      getProductPage({ limit: 24 }, 'homepage'),
      getCategories(),
      // Paid placements (approved canvas EDjqPJg5qiN7FN6SWesqmN), always marked "Sponsorisé".
      getSponsoredProducts('HOME'),
      getFeaturedShops(),
      getProductPage({ promo: true, limit: 12 }).catch(() => null),
      getProductPage({
        available: true,
        sort: 'price-asc',
        maxPrice: SMALL_PRICE_MINOR,
        limit: 6,
      }).catch(() => null),
      getProductPage({ importOnly: true, limit: 10 }).catch(() => null),
      getImportShop(),
      near('FREE_SHIPPING'),
      near('LOCAL_SHOPS'),
    ]);
  // Real price cuts only, the soonest end first.
  const deals = listPromotions(promos?.items ?? [], { sort: 'ending' });
  const { slides, rest } = homeSlides(ads);
  const smallItems = small?.items ?? [];
  // The four busiest categories, each with four of its real products.
  const departments = [...categories]
    .filter((category) => category.productCount > 0)
    .sort(
      (a, b) =>
        b.productCount - a.productCount ||
        featuredRank(a.slug) - featuredRank(b.slug) ||
        a.slug.localeCompare(b.slug),
    )
    .slice(0, 4);
  const universes = (
    await Promise.all(
      departments.map((category) =>
        getProductPage({ category: category.slug, limit: 4 }, 'homepage')
          .then((result) => ({ category, products: result.items }))
          .catch(() => ({ category, products: [] })),
      ),
    )
  ).filter(({ products }) => products.length > 1);
  const sellerCenter = process.env['SELLER_CENTER_ORIGIN'];
  const place = pretty(home?.name ?? '');
  return (
    <SiteChrome locale={locale} pathname="/" searchParams={params}>
      <div className="home-shell home-shell--app">
        <h1 className="sr-only">
          {lang(
            locale,
            'Achetez chez des vendeurs algériens, payez à la livraison',
            'اشترِ من بائعين جزائريين وادفع عند الاستلام',
            'Buy from Algerian sellers, pay on delivery',
          )}
        </h1>
        <FennouSeason locale={locale} />
        <HomeBanners slides={slides} locale={locale} />
        {deals.length > 0 && (
          <HomeRow
            id="deals-title"
            title={lang(locale, 'Promos du moment', 'عروض الآن', 'Deals right now')}
            more={localizedHref('/promotions', locale)}
            moreLabel={`${lang(locale, 'Tout voir', 'عرض الكل', 'See all')} · ${promos?.total ?? deals.length}`}
            locale={locale}
          >
            <ProductGrid locale={locale} products={deals} rail />
          </HomeRow>
        )}
        {freeNear && freeNear.items.length > 0 && (
          <HomeRow
            id="near-free-title"
            title={lang(
              locale,
              'Livraison gratuite chez vous',
              'توصيل مجاني إليك',
              'Free delivery to you',
            )}
            hint={lang(
              locale,
              `Dès un article, vers ${place}`,
              `ابتداءً من منتج واحد، إلى ${place}`,
              `From one item, to ${place}`,
            )}
            locale={locale}
          >
            <ProductGrid locale={locale} products={freeNear.items} rail />
          </HomeRow>
        )}
        <ForYou locale={locale} />
        {smallItems.length >= 3 && (
          <HomeRow
            id="small-title"
            title={lang(locale, 'Petits prix', 'أسعار صغيرة', 'Small prices')}
            more={localizedHref('/search', locale, { maxPrice: '2000', sort: 'price-asc' })}
            moreLabel={lang(locale, 'Moins de 2 000 DA', 'أقل من 2.000 د.ج', 'Under 2,000 DA')}
            locale={locale}
          >
            <ul className="small-prices">
              {smallItems.slice(0, smallItems.length >= 6 ? 6 : 3).map((product) => (
                <li key={product.id}>
                  <Link prefetch={false} href={localizedHref(`/product/${product.slug}`, locale)}>
                    <ProductPhoto
                      src={product.imageUrl}
                      alt=""
                      width={320}
                      height={320}
                      sizes="(max-width: 760px) 30vw, 200px"
                    />
                    <strong>
                      <bdi>
                        {formatMoney(startingChoice(bestOffer(product)).priceMinor, locale)}
                      </bdi>
                    </strong>
                    <span>{text(product.title, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </HomeRow>
        )}
        {universes.length > 0 && (
          <HomeRow
            id="universes-title"
            title={lang(locale, 'Nos univers', 'أقسامنا', 'Our departments')}
            locale={locale}
          >
            <div className="universes">
              {universes.map(({ category, products }, at) => (
                <Link
                  key={category.slug}
                  className="universe"
                  style={{ background: UNIVERSE_TINTS[at % UNIVERSE_TINTS.length] }}
                  href={localizedHref(`/category/${category.slug}`, locale)}
                >
                  <h3>
                    {text(category.title, locale)}
                    <CaretRight aria-hidden="true" size={18} weight="bold" className="flip-rtl" />
                  </h3>
                  <span className="universe__photos">
                    {products.slice(0, products.length >= 4 ? 4 : 2).map((product) => (
                      <ProductPhoto
                        key={product.id}
                        src={product.imageUrl}
                        alt=""
                        width={240}
                        height={240}
                        sizes="(max-width: 760px) 22vw, 150px"
                      />
                    ))}
                  </span>
                </Link>
              ))}
            </div>
          </HomeRow>
        )}
        {(imports?.items.length ?? 0) > 0 && (
          <HomeRow
            id="imports-title"
            title={lang(locale, 'Importation', 'استيراد', 'Import')}
            hint={lang(
              locale,
              'Sur commande, délai affiché sur chaque produit',
              'حسب الطلب، المدة ظاهرة على كل منتج',
              'Made to order, the delay shows on each product',
            )}
            more={localizedHref('/search', locale, { import: '1' })}
            locale={locale}
          >
            <ProductGrid locale={locale} products={imports?.items ?? []} rail />
          </HomeRow>
        )}
        {importShop && (
          <Link className="import-bar" href={localizedHref('/import-request', locale)}>
            <span className="import-bar__icon" aria-hidden="true">
              <Airplane size={24} weight="fill" />
            </span>
            <span>
              <strong>
                {lang(locale, 'Importer un produit', 'استيراد منتج', 'Import a product')}
              </strong>
              <small>
                {lang(
                  locale,
                  'Un lien ou une description suffit',
                  'رابط أو وصف يكفي',
                  'A link or a few words is enough',
                )}
              </small>
            </span>
            <CaretRight aria-hidden="true" size={20} weight="bold" className="flip-rtl" />
          </Link>
        )}
        {/* Paid placement, as sold to sellers (canvas 3aACCQeZwK9xED3GoxDK39). */}
        <FeaturedShops shops={shops} locale={locale} />
        <SponsoredProducts
          items={rest}
          locale={locale}
          title={lang(locale, 'Produits sponsorisés', 'منتجات مموّلة', 'Sponsored products')}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonForScript(
              websiteJsonLd(process.env['CUSTOMER_WEB_ORIGIN'] ?? '', 'atlas dz'),
            ),
          }}
        />
        {localShops && localShops.items.length > 0 && (
          <HomeRow
            id="near-shops-title"
            title={lang(
              locale,
              'Boutiques de votre wilaya',
              'متاجر ولايتك',
              'Shops in your wilaya',
            )}
            locale={locale}
          >
            <ProductGrid locale={locale} products={localShops.items} rail />
          </HomeRow>
        )}
        <RecentStrip locale={locale} />
        <HomeRow
          id="catalog-title"
          title={`${lang(locale, 'À découvrir', 'اكتشف', 'Discover')} · ${page.total}`}
          more={page.total > page.items.length ? localizedHref('/search', locale) : null}
          locale={locale}
        >
          {page.items.length ? (
            <ProductGrid locale={locale} products={page.items} />
          ) : (
            <EmptyState locale={locale} />
          )}
        </HomeRow>
        <section className="home-cod" aria-labelledby="cod-title">
          <div>
            <h2 id="cod-title">
              {lang(locale, 'Paiement à la livraison', 'الدفع عند الاستلام', 'Cash on delivery')}
            </h2>
            <p>
              {lang(
                locale,
                'Chaque boutique prépare et livre sa commande avec son transporteur. Vous payez à la réception.',
                'كل متجر يحضّر طلبه ويوصله مع شركة التوصيل الخاصة به. تدفع عند الاستلام.',
                'Each shop prepares and ships its order with its courier. You pay on receipt.',
              )}
            </p>
          </div>
          {sellerCenter ? (
            <a className="home-cod__sell" href={`${sellerCenter}/?lang=${locale}`}>
              {lang(locale, 'Vendre sur Atlas DZ', 'بِع على Atlas DZ', 'Sell on Atlas DZ')}
            </a>
          ) : null}
        </section>
      </div>
    </SiteChrome>
  );
}
