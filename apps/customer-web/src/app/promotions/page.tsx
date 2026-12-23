import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { ProductGrid } from '@/components/product-card';
import { SiteChrome } from '@/components/site-chrome';
import { EmptyState } from '@/components/states';
import { Fennou } from '@/components/fennou';
import { getProductPage } from '@/lib/catalog-api';
import { COMMUNE_COOKIE, readCommune } from '@/lib/commune-cookie';
import {
  firstParam,
  lang,
  localizedHref,
  resolveLocale,
  text,
  type Locale,
  type SearchParams,
} from '@/lib/i18n';
import { localeOf, pageMetadata } from '@/lib/page-meta';
import { listPromotions, type PromoSort } from '@/lib/promotions';

export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const locale = await localeOf(searchParams);
  return pageMetadata('/promotions', locale, ['Promotions', 'العروض', 'Deals'], {
    description: lang(
      locale,
      'Les prix réduits en ce moment par les boutiques, avec leur vraie date de fin.',
      'الأسعار المخفّضة حالياً من المتاجر، مع تاريخ انتهائها الحقيقي.',
      'Prices reduced by shops right now, with their real end date.',
    ),
  });
}

const SORTS: readonly PromoSort[] = ['ending', 'percent', 'saving', 'price'];
const MINS = ['10', '25', '50'] as const;

/**
 * « Promotions » (owner, 2026-12-23, canvas AUSBq5b2AN5nG175oMzi8v): every running price
 * promotion, filtered by the real cut, the end, the category, free shipping and the shopper's
 * wilaya. Plain links, so it works without JavaScript.
 */
export default async function Promotions({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const sort = SORTS.find((s) => s === firstParam(params.tri)) ?? 'ending';
  const min = MINS.find((m) => m === firstParam(params.min));
  const fin = firstParam(params.fin);
  const endsWithinHours = fin === 'jour' ? 24 : fin === 'semaine' ? 168 : undefined;
  const category = firstParam(params.cat);
  const free = firstParam(params.livraison) === 'offerte';
  const local = firstParam(params.proche) === '1';
  const home = local ? readCommune((await cookies()).get(COMMUNE_COOKIE)?.value) : null;

  const page = await getProductPage({
    promo: true,
    limit: 100,
    ...(free ? { freeShipping: true } : {}),
    ...(home ? { deliversTo: home.id, near: 'LOCAL_SHOPS' as const } : {}),
  }).catch(() => null);
  const all = listPromotions(page?.items ?? [], {
    sort,
    ...(min ? { minPercent: Number(min) } : {}),
    ...(endsWithinHours ? { endsWithinHours } : {}),
  });
  const counts = new Map<string, { title: string; n: number }>();
  for (const p of all) {
    const c = counts.get(p.category.slug);
    counts.set(p.category.slug, { title: text(p.category.title, locale), n: (c?.n ?? 0) + 1 });
  }
  const shown = category ? all.filter((p) => p.category.slug === category) : all;

  const current = {
    tri: sort === 'ending' ? undefined : sort,
    min,
    fin,
    cat: category,
    livraison: free ? 'offerte' : undefined,
    proche: local ? '1' : undefined,
  };
  const href = (change: Partial<Record<keyof typeof current, string | undefined>>) =>
    localizedHref('/promotions', locale, { ...current, ...change });
  const chip = (label: string, on: boolean, to: string) => (
    <Link key={to} href={to} className="promo-chip" aria-current={on ? 'true' : undefined}>
      {label}
    </Link>
  );

  return (
    <SiteChrome locale={locale} pathname="/promotions" searchParams={params}>
      <div className="page-shell promo-page">
        <header className="promo-page__head">
          {/* Not with an empty list: that one already has its own Fennou. */}
          {shown.length > 0 ? <Fennou variant="discounts" size={88} /> : null}
          <div>
            <h1>{say('Promotions', 'العروض', 'Deals')}</h1>
            <p>
              {countLine(shown.length, locale)}
              {' · '}
              {say(
                'uniquement des promotions en cours, avec leur vraie date de fin',
                'عروض جارية فقط، مع تاريخ انتهائها الحقيقي',
                'running promotions only, with their real end date',
              )}
            </p>
          </div>
        </header>
        <div className="promo-page__body">
          <nav className="promo-page__filters" aria-label={say('Filtres', 'التصفية', 'Filters')}>
            <h2>{say('Remise', 'التخفيض', 'Discount')}</h2>
            <div>
              {chip(say('Toutes', 'الكل', 'All'), !min, href({ min: undefined }))}
              {MINS.map((m) =>
                chip(`−${m} % ${say('et plus', 'فأكثر', 'or more')}`, min === m, href({ min: m })),
              )}
            </div>
            <h2>{say('Se termine', 'ينتهي', 'Ends')}</h2>
            <div>
              {chip(
                say('Peu importe', 'أي وقت', 'Any time'),
                !endsWithinHours,
                href({ fin: undefined }),
              )}
              {chip(say('Aujourd’hui', 'اليوم', 'Today'), fin === 'jour', href({ fin: 'jour' }))}
              {chip(
                say('Cette semaine', 'هذا الأسبوع', 'This week'),
                fin === 'semaine',
                href({ fin: 'semaine' }),
              )}
            </div>
            {counts.size > 1 && (
              <>
                <h2>{say('Catégorie', 'الفئة', 'Category')}</h2>
                <div>
                  {chip(say('Toutes', 'الكل', 'All'), !category, href({ cat: undefined }))}
                  {[...counts].map(([slug, c]) =>
                    chip(`${c.title} (${c.n})`, category === slug, href({ cat: slug })),
                  )}
                </div>
              </>
            )}
            <h2>{say('Livraison', 'التوصيل', 'Delivery')}</h2>
            <div>
              {chip(
                say('Livraison offerte possible', 'توصيل مجاني ممكن', 'Free delivery possible'),
                free,
                href({ livraison: free ? undefined : 'offerte' }),
              )}
              {chip(
                say('Boutiques de ma wilaya', 'متاجر ولايتي', 'Shops in my wilaya'),
                local,
                href({ proche: local ? undefined : '1' }),
              )}
            </div>
            {local && !home && (
              <p className="promo-page__hint">
                {say(
                  'Choisissez d’abord votre commune en haut de la page.',
                  'اختر بلديتك أولاً في أعلى الصفحة.',
                  'Choose your commune at the top of the page first.',
                )}
              </p>
            )}
          </nav>
          <section className="promo-page__results">
            <div
              className="promo-page__sort"
              role="group"
              aria-label={say('Trier', 'ترتيب', 'Sort')}
            >
              <span>{say('Trier :', 'ترتيب:', 'Sort:')}</span>
              {chip(
                say('Se termine bientôt', 'ينتهي قريباً', 'Ending soon'),
                sort === 'ending',
                href({ tri: undefined }),
              )}
              {chip(
                say('Plus forte remise', 'أكبر تخفيض', 'Biggest discount'),
                sort === 'percent',
                href({ tri: 'percent' }),
              )}
              {chip(
                say('Plus grosse économie', 'أكبر توفير', 'Biggest saving'),
                sort === 'saving',
                href({ tri: 'saving' }),
              )}
              {chip(
                say('Prix croissant', 'السعر تصاعدياً', 'Lowest price'),
                sort === 'price',
                href({ tri: 'price' }),
              )}
            </div>
            {shown.length > 0 ? (
              <ProductGrid locale={locale} products={shown} showEnds />
            ) : (
              <EmptyState locale={locale} />
            )}
          </section>
        </div>
      </div>
    </SiteChrome>
  );
}

function countLine(n: number, locale: Locale) {
  return lang(
    locale,
    `${n} produit${n > 1 ? 's' : ''}`,
    `${n} منتج`,
    `${n} product${n > 1 ? 's' : ''}`,
  );
}
