import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/page-meta';
import { ArrowRight } from '@phosphor-icons/react/dist/ssr';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { COMMUNE_COOKIE, readCommune } from '@/lib/commune-cookie';
import { pretty } from '@/lib/place-name';
import { ProductGrid } from '@/components/product-card';
import { ProductPhoto } from '@/components/product-photo';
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

const FEATURED_ORDER = ['beaute-soins', 'electronique', 'maison-cuisine', 'mode-vetements'];
const featuredRank = (slug: string) => {
  const rank = FEATURED_ORDER.indexOf(slug);
  return rank === -1 ? FEATURED_ORDER.length : rank;
};

export default async function HomePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const c = editorial[locale];
  const [page, categories, sponsored, shops, flash] = await Promise.all([
    getProductPage({ limit: 12 }, 'homepage'),
    getCategories(),
    // Paid placements (approved canvas EDjqPJg5qiN7FN6SWesqmN), always marked "Sponsorisé".
    getSponsoredProducts('HOME'),
    getFeaturedShops(),
    // Flash sales (owner, 2026-12-18): promotions ending within 48 hours, soonest first.
    getProductPage({ flash: true, limit: 6 }).catch(() => null),
  ]);
  // « Près de chez vous » (owner, 2026-12-19): from the commune chosen on this browser.
  const home = readCommune((await cookies()).get(COMMUNE_COOKIE)?.value);
  const [freeNear, localShops] = home
    ? await Promise.all(
        (['FREE_SHIPPING', 'LOCAL_SHOPS'] as const).map((near) =>
          getProductPage({ deliversTo: home.id, near, limit: 6 }).catch(() => null),
        ),
      )
    : [null, null];
  // Redesign R2 (canvas approved 2026-12-12): four department tiles with real product photos,
  // then rows in white cards. Only real data: no invented "best sellers".
  const departments = [...categories]
    .filter((category) => category.productCount > 0)
    .sort(
      (a, b) =>
        b.productCount - a.productCount ||
        featuredRank(a.slug) - featuredRank(b.slug) ||
        a.slug.localeCompare(b.slug),
    )
    .slice(0, 4);
  const [tiles, newest] = await Promise.all([
    Promise.all(
      departments.map((category) =>
        getProductPage({ category: category.slug, limit: 4 }, 'homepage')
          .then((result) => ({ category, products: result.items }))
          .catch(() => ({ category, products: [] })),
      ),
    ),
    Promise.all(
      departments.slice(0, 2).map((category) =>
        getProductPage({ category: category.slug, sort: 'newest', limit: 6 }, 'homepage')
          .then((result) => ({ category, products: result.items }))
          .catch(() => ({ category, products: [] })),
      ),
    ),
  ]);
  const deals = page.items
    .filter((product) =>
      product.offers.some((offer) => offer.autoDiscount || offer.regularPriceMinor),
    )
    .slice(0, 6);
  const sellerCenter = process.env['SELLER_CENTER_ORIGIN'];
  return (
    <SiteChrome locale={locale} pathname="/" searchParams={params}>
      <div className="home-shell home-shell--r2">
        <h1 className="sr-only">{c.title}</h1>
        <p className="home-payment">{c.title}</p>
        {tiles.length > 0 && (
          <section
            className="home-tiles"
            aria-label={lang(locale, 'Rayons', 'الأقسام', 'Departments')}
          >
            {tiles.map(({ category, products }) => (
              <Link
                key={category.slug}
                className="home-tile"
                href={localizedHref(`/category/${category.slug}`, locale)}
              >
                <h2>{text(category.title, locale)}</h2>
                <div className="home-tile__grid">
                  {(products.length ? products : [null]).slice(0, 4).map((product, index) =>
                    product ? (
                      <span className="home-tile__part" key={product.slug}>
                        <ProductPhoto
                          src={product.imageUrl}
                          alt=""
                          width={240}
                          height={240}
                          sizes="(max-width: 760px) 40vw, 12vw"
                        />
                        <span>{text(product.title, locale)}</span>
                      </span>
                    ) : (
                      <span className="home-tile__part" key={index}>
                        <Image src={categoryImage(category.slug)} alt="" width={240} height={240} />
                      </span>
                    ),
                  )}
                </div>
                <span className="home-tile__cta">
                  {lang(locale, 'Découvrir', 'اكتشف', 'Discover')} {text(category.title, locale)}
                </span>
              </Link>
            ))}
          </section>
        )}
        {/* Paid placement, as sold to sellers (canvas 3aACCQeZwK9xED3GoxDK39). */}
        <FeaturedShops shops={shops} locale={locale} />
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
        {flash && flash.items.length > 0 && (
          <HomeRow
            id="flash-title"
            title={lang(locale, 'Ventes flash', 'تخفيضات خاطفة', 'Flash sales')}
            hint={lang(
              locale,
              'Se terminent dans moins de 48 heures',
              'تنتهي في أقل من 48 ساعة',
              'Ending within 48 hours',
            )}
            more={flash.total > flash.items.length ? localizedHref('/flash', locale) : null}
            locale={locale}
          >
            <ProductGrid locale={locale} products={flash.items} />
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
              `Dès un article, vers ${pretty(home?.name ?? '')}`,
              `ابتداءً من منتج واحد، إلى ${pretty(home?.name ?? '')}`,
              `From one item, to ${pretty(home?.name ?? '')}`,
            )}
            more={null}
            locale={locale}
          >
            <ProductGrid locale={locale} products={freeNear.items} />
          </HomeRow>
        )}
        {localShops && localShops.items.length > 0 && (
          <HomeRow
            id="near-shops-title"
            title={lang(
              locale,
              'Boutiques de votre wilaya',
              'متاجر ولايتك',
              'Shops in your wilaya',
            )}
            hint={lang(
              locale,
              'Expédié depuis votre wilaya',
              'يُشحن من ولايتك',
              'Shipped from your wilaya',
            )}
            more={null}
            locale={locale}
          >
            <ProductGrid locale={locale} products={localShops.items} />
          </HomeRow>
        )}
        {deals.length > 0 && (
          <HomeRow
            id="deals-title"
            title={lang(locale, 'Promotions du jour', 'عروض اليوم', 'Today’s deals')}
            hint={lang(
              locale,
              'Prix en promotion et remises des boutiques',
              'أسعار مخفّضة وتخفيضات المتاجر',
              'Promotion prices and shop discounts',
            )}
            more={localizedHref('/search', locale)}
            locale={locale}
          >
            <ProductGrid locale={locale} products={deals} />
          </HomeRow>
        )}
        {newest
          .filter((row) => row.products.length > 0)
          .map((row) => (
            <HomeRow
              key={row.category.slug}
              id={`new-${row.category.slug}`}
              title={lang(
                locale,
                `Nouveautés en ${text(row.category.title, locale)}`,
                `جديد ${text(row.category.title, locale)}`,
                `New in ${text(row.category.title, locale)}`,
              )}
              more={localizedHref(`/category/${row.category.slug}`, locale)}
              locale={locale}
            >
              <ProductGrid locale={locale} products={row.products} />
            </HomeRow>
          ))}
        <HomeRow
          id="catalog-title"
          title={`${c.all} · ${page.total}`}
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

/** A white card row with its title and « Voir plus » (redesign R2). */
function HomeRow({
  id,
  title,
  hint,
  more,
  locale,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly hint?: string;
  readonly more: string | null;
  readonly locale: 'fr' | 'ar' | 'en';
  readonly children: ReactNode;
}) {
  return (
    <section className="home-row" aria-labelledby={id}>
      <div className="home-row__head">
        <h2 id={id}>{title}</h2>
        {hint && <span>{hint}</span>}
        {more && (
          <Link href={more}>
            {lang(locale, 'Voir plus', 'عرض المزيد', 'See more')}
            <ArrowRight aria-hidden="true" size={16} className="flip-rtl" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
