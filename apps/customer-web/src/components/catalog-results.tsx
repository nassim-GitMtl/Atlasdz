import { SlidersHorizontal } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';

import type { CatalogCategoryList } from '@atlas/contracts';

import type { ProductPage } from '@/lib/catalog-api';
import { FAST_HANDLING_DAYS, parseSort, refineParams, type Refine } from '@/lib/catalog-view';
import { copy, localizedHref, text, type Locale } from '@/lib/i18n';

import { AutoSubmitSelect } from './auto-submit-select';
import { CommuneFilter } from './commune-filter';
import { EmptyState } from './states';
import { ProductGrid } from './product-card';
import { ImportRequestCard } from './import-request-card';

interface CatalogResultsProps {
  /** One page, already sorted and filtered by the API across the whole catalogue. */
  readonly results: ProductPage;
  readonly categories: CatalogCategoryList['items'];
  readonly availableOnly: boolean;
  /** Price range in whole dinars, as entered. */
  readonly minPrice?: number | undefined;
  readonly maxPrice?: number | undefined;
  /** The minimum entered was above the maximum: the two were swapped. */
  readonly priceSwapped?: boolean;
  /** Only products a seller delivers to this commune. */
  readonly commune?: string | undefined;
  /** Brand, delivery, offer and stars filters (owner, 2026-12-20). */
  readonly refine: Refine;
  readonly category?: string | undefined;
  readonly locale: Locale;
  readonly query?: string | undefined;
  readonly sort?: string | undefined;
  readonly title: string;
}

export function CatalogResults({
  results,
  categories,
  availableOnly,
  minPrice,
  maxPrice,
  priceSwapped = false,
  commune,
  refine,
  category,
  locale,
  query,
  sort,
  title,
}: CatalogResultsProps) {
  const t = copy[locale];
  const path = category ? `/category/${category}` : '/search';
  const pages = Math.max(1, Math.ceil(results.total / Math.max(1, results.pageSize)));
  // Every filter is a link that keeps the others (redesign R4: applied at once, no button).
  const current = {
    ...(query ? { query } : {}),
    ...(sort ? { sort } : {}),
    ...(availableOnly ? { available: '1' } : {}),
    ...(minPrice !== undefined ? { min: String(minPrice) } : {}),
    ...(maxPrice !== undefined ? { max: String(maxPrice) } : {}),
    ...(commune ? { commune } : {}),
    ...refineParams(refine),
  } as Record<string, string>;
  // Links keep the search, filter and sort; only the page changes.
  const pageHref = (page: number) =>
    localizedHref(path, locale, { ...current, ...(page > 1 ? { page: String(page) } : {}) });
  const withParams = (changes: Record<string, string | null>, base = path) => {
    const next = Object.fromEntries(
      [...Object.entries(current), ...Object.entries(changes)].filter(
        ([key]) => !(key in changes && changes[key] === null),
      ),
    ) as Record<string, string>;
    return localizedHref(base, locale, next);
  };
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const ranges: { label: string; min?: number; max?: number }[] = [
    { label: say('Moins de 3 000 DA', 'أقل من 3000 دج', 'Under 3,000 DA'), max: 3000 },
    {
      label: say('3 000 à 6 000 DA', 'من 3000 إلى 6000 دج', '3,000 to 6,000 DA'),
      min: 3000,
      max: 6000,
    },
    { label: say('Plus de 6 000 DA', 'أكثر من 6000 دج', 'Over 6,000 DA'), min: 6000 },
  ];
  const categoryName = categories.find((item) => item.slug === category);
  // On/off filters: each is a checkbox link that keeps the others.
  const toggles: { key: keyof Refine; param: string; value: string; label: string }[] = [
    {
      key: 'fast',
      param: 'fast',
      value: '1',
      label: say(
        `Expédié en ${FAST_HANDLING_DAYS} jours max`,
        `يُشحن خلال ${FAST_HANDLING_DAYS} أيام كحد أقصى`,
        `Ships within ${FAST_HANDLING_DAYS} days`,
      ),
    },
    {
      key: 'free',
      param: 'free',
      value: '1',
      label: say('Livraison gratuite', 'توصيل مجاني', 'Free delivery'),
    },
    {
      key: 'pickup',
      param: 'pickup',
      value: '1',
      label: say('Retrait en point relais', 'الاستلام من نقطة التسليم', 'Pickup point'),
    },
    {
      key: 'promo',
      param: 'promo',
      value: '1',
      label: say('En promotion', 'في تخفيض', 'On sale'),
    },
    {
      key: 'ready',
      param: 'ready',
      value: '1',
      label: say('Masquer les précommandes', 'إخفاء الطلبات المسبقة', 'Hide pre-orders'),
    },
    {
      key: 'verified',
      param: 'verified',
      value: '1',
      label: say('Vendeur vérifié', 'بائع موثَّق', 'Verified seller'),
    },
    {
      key: 'stars',
      param: 'stars',
      value: '4',
      label: say('4 étoiles et plus', '4 نجوم فأكثر', '4 stars and up'),
    },
  ];
  const toggle = (item: (typeof toggles)[number]) => {
    const on = Boolean(refine[item.key]);
    return (
      <Link
        key={item.param}
        role="checkbox"
        aria-checked={on}
        href={withParams({ [item.param]: on ? null : item.value, page: null })}
      >
        <span className="filter-box" aria-hidden="true">
          {on ? '✓' : ''}
        </span>
        {item.label}
      </Link>
    );
  };
  const byKey = (...keys: (keyof Refine)[]) => toggles.filter((item) => keys.includes(item.key));
  const brandOn = (name: string) =>
    refine.brands.some((brand) => brand.toLowerCase() === name.toLowerCase());
  const brandHref = (name: string) => {
    const next = brandOn(name)
      ? refine.brands.filter((brand) => brand.toLowerCase() !== name.toLowerCase())
      : [...refine.brands, name];
    return withParams({ brand: next.length ? next.join(',') : null, page: null });
  };
  // Chosen brands stay listed even when nothing matches them any more.
  const brandChoices = [
    ...results.brands,
    ...refine.brands
      .filter(
        (brand) => !results.brands.some((item) => item.name.toLowerCase() === brand.toLowerCase()),
      )
      .map((name) => ({ name, count: 0 })),
  ];
  const chips: { label: string; href: string }[] = [
    ...(categoryName
      ? [{ label: text(categoryName.title, locale), href: withParams({}, '/search') }]
      : []),
    ...(availableOnly ? [{ label: t.availableOnly, href: withParams({ available: null }) }] : []),
    ...(minPrice !== undefined || maxPrice !== undefined
      ? [
          {
            label: `${minPrice ?? 0} – ${maxPrice ?? '∞'} DA`,
            href: withParams({ min: null, max: null }),
          },
        ]
      : []),
    ...(commune
      ? [
          {
            label: say('Livré dans ma commune', 'يوصَل إلى بلديتي', 'Delivered to my commune'),
            href: withParams({ commune: null }),
          },
        ]
      : []),
    ...refine.brands.map((brand) => ({
      label: brand,
      href: brandHref(brand),
    })),
    ...toggles
      .filter((item) => refine[item.key])
      .map((item) => ({ label: item.label, href: withParams({ [item.param]: null }) })),
  ];

  return (
    <>
      <header className="browse-heading browse-heading--r4">
        <div>
          <h1>
            {query ? (
              <>
                {t.resultsFor} <bdi className="search-term">« {query} »</bdi>
              </>
            ) : (
              title
            )}
          </h1>
          {results.similar && (
            <p role="status">
              {say(
                'Aucun résultat exact. Voici des produits aux noms proches.',
                'لا توجد نتائج مطابقة. إليك منتجات بأسماء قريبة.',
                'No exact matches. Showing products with similar names.',
              )}
            </p>
          )}
          <p className="result-count">
            <strong>{results.total}</strong> {results.total === 1 ? t.result : t.results}
          </p>
        </div>
        <form className="browse-sort" action={path}>
          <input name="lang" type="hidden" value={locale} />
          {Object.entries(current)
            .filter(([key]) => key !== 'sort')
            .map(([key, value]) => (
              <input key={key} name={key} type="hidden" value={value} />
            ))}
          <span aria-hidden="true">{t.sort}</span>
          <AutoSubmitSelect name="sort" defaultValue={parseSort(sort)} label={t.sort}>
            <option value="recommended">{t.recommended}</option>
            <option value="price-asc">{t.priceLow}</option>
            <option value="price-desc">{t.priceHigh}</option>
            <option value="fastest">{t.fastest}</option>
            <option value="newest">{t.newest}</option>
          </AutoSubmitSelect>
          {/* Phones: products first, the filters are one tap away (R4). */}
          <a className="browse-filters-jump" href="#filters-title">
            {say('Filtres', 'التصفية', 'Filters')}
            {chips.length > 0 ? ` (${chips.length})` : ''}
          </a>
          <noscript>
            <button className="button button--secondary" type="submit">
              {t.apply}
            </button>
          </noscript>
        </form>
      </header>
      <div className="browse-layout">
        <aside className="browse-filters" aria-labelledby="filters-title">
          <h2 className="filter-title" id="filters-title">
            <SlidersHorizontal aria-hidden="true" size={19} weight="bold" />
            {t.filterTitle}
          </h2>
          <nav className="browse-filters__group" aria-label={t.categoryTitle}>
            <h3>{t.categoryTitle}</h3>
            <Link aria-current={category ? undefined : 'true'} href={withParams({}, '/search')}>
              {t.allCategories}
            </Link>
            {categories
              .filter((item) => item.productCount > 0 || category === item.slug)
              .map((item) => (
                <Link
                  aria-current={category === item.slug ? 'true' : undefined}
                  href={withParams({}, `/category/${item.slug}`)}
                  key={item.slug}
                >
                  <span>{text(item.title, locale)}</span>
                  <span className="chip-count">{item.productCount}</span>
                </Link>
              ))}
          </nav>
          <div className="browse-filters__group">
            <h3>{say('Livraison', 'التوصيل', 'Delivery')}</h3>
            <Link
              role="checkbox"
              aria-checked={availableOnly}
              href={withParams({ available: availableOnly ? null : '1' })}
            >
              <span className="filter-box" aria-hidden="true">
                {availableOnly ? '✓' : ''}
              </span>
              {t.availableOnly}
            </Link>
            {byKey('fast', 'free', 'pickup').map(toggle)}
          </div>
          {brandChoices.length > 0 && (
            <div className="browse-filters__group">
              <h3>{say('Marque', 'العلامة', 'Brand')}</h3>
              {brandChoices.map((brand) => (
                <Link
                  key={brand.name}
                  role="checkbox"
                  aria-checked={brandOn(brand.name)}
                  href={brandHref(brand.name)}
                >
                  <span className="filter-box" aria-hidden="true">
                    {brandOn(brand.name) ? '✓' : ''}
                  </span>
                  <bdi>{brand.name}</bdi>
                  {brand.count > 0 && <span className="chip-count">{brand.count}</span>}
                </Link>
              ))}
            </div>
          )}
          <div className="browse-filters__group">
            <h3>{say('Offres', 'العروض', 'Offers')}</h3>
            {byKey('promo', 'ready', 'verified').map(toggle)}
          </div>
          <div className="browse-filters__group">
            <h3>{say('Avis clients', 'آراء الزبائن', 'Customer reviews')}</h3>
            {byKey('stars').map(toggle)}
          </div>
          <div className="browse-filters__group">
            <h3>{say('Prix', 'السعر', 'Price')}</h3>
            {ranges.map((range) => {
              const on = minPrice === range.min && maxPrice === range.max;
              return (
                <Link
                  key={range.label}
                  aria-current={on ? 'true' : undefined}
                  href={withParams(
                    on
                      ? { min: null, max: null }
                      : {
                          min: range.min === undefined ? null : String(range.min),
                          max: range.max === undefined ? null : String(range.max),
                        },
                  )}
                >
                  {range.label}
                </Link>
              );
            })}
          </div>
          <form className="browse-filters__group sort-form" action={path}>
            <h3>{say('Affiner', 'تدقيق', 'Refine')}</h3>
            <input name="lang" type="hidden" value={locale} />
            {query ? <input name="query" type="hidden" value={query} /> : null}
            {sort ? <input name="sort" type="hidden" value={sort} /> : null}
            {Object.entries(current)
              .filter(([key]) => !['query', 'sort', 'min', 'max', 'commune'].includes(key))
              .map(([key, value]) => (
                <input key={key} name={key} type="hidden" value={value} />
              ))}
            <label className="price-bound">
              <span>{t.priceFrom}</span>
              <input
                defaultValue={minPrice}
                inputMode="numeric"
                min={0}
                name="min"
                pattern="[0-9]*"
                type="number"
              />
            </label>
            <label className="price-bound">
              <span>{t.priceTo}</span>
              <input
                defaultValue={maxPrice}
                inputMode="numeric"
                min={0}
                name="max"
                pattern="[0-9]*"
                type="number"
              />
            </label>
            <CommuneFilter value={commune} locale={locale} />
            <button className="button button--secondary" type="submit">
              {t.apply}
            </button>
          </form>
          {/* Phones: back to the products once the filters are chosen. */}
          <a className="button button--primary browse-filters-done" href="#results">
            {say(
              `Voir ${results.total} produit${results.total === 1 ? '' : 's'}`,
              `عرض ${results.total} منتج`,
              `See ${results.total} product${results.total === 1 ? '' : 's'}`,
            )}
          </a>
        </aside>
        <section id="results" className="browse-main" aria-label={title}>
          {/* Visible kind filter (owner, 2026-12-21): all, in stock only, or imports only. */}
          <nav
            className="kind-chips"
            aria-label={say('Type de produits', 'نوع المنتجات', 'Product kind')}
          >
            {(
              [
                ['all', say('Tout', 'الكل', 'All'), { ready: null, import: null }],
                ['ready', say('En stock', 'متوفر', 'In stock'), { ready: '1', import: null }],
                [
                  'import',
                  say('✈️ Import sur commande', '✈️ استيراد حسب الطلب', '✈️ Import to order'),
                  { import: '1', ready: null },
                ],
              ] as const
            ).map(([key, label, changes]) => {
              const on =
                key === 'import'
                  ? refine.imported
                  : key === 'ready'
                    ? refine.ready && !refine.imported
                    : !refine.ready && !refine.imported;
              return (
                <Link
                  key={key}
                  className={on ? 'kind-chip is-on' : 'kind-chip'}
                  aria-current={on ? 'true' : undefined}
                  href={withParams({ ...changes, page: null })}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
          {priceSwapped && (
            <p className="cart-notice" role="status">
              {say(
                'Le prix minimum dépassait le maximum : les deux valeurs ont été inversées.',
                'كان السعر الأدنى أكبر من الأقصى: تم تبديل القيمتين.',
                'The minimum price was above the maximum: the two values were swapped.',
              )}
            </p>
          )}
          {chips.length > 0 && (
            <div className="browse-chips">
              {chips.map((chip) => (
                <Link key={chip.label} className="browse-chip" href={chip.href}>
                  {chip.label} <span aria-hidden="true">✕</span>
                  <span className="sr-only">{say(' (retirer)', ' (إزالة)', ' (remove)')}</span>
                </Link>
              ))}
              <Link
                className="clear-filter"
                href={localizedHref('/search', locale, query ? { query } : {})}
              >
                {say('Tout effacer', 'مسح الكل', 'Clear all')}
              </Link>
            </div>
          )}
          {results.items.length > 0 ? (
            <ProductGrid locale={locale} products={results.items} />
          ) : (
            <EmptyState locale={locale} />
          )}
          {pages > 1 && (
            <nav className="pagination" aria-label={t.pageOf(results.page, pages)}>
              {results.page > 1 ? (
                <Link
                  className="button button--secondary"
                  href={pageHref(results.page - 1)}
                  rel="prev"
                >
                  {t.previousPage}
                </Link>
              ) : (
                <span />
              )}
              <span aria-current="page">{t.pageOf(results.page, pages)}</span>
              {results.page < pages ? (
                <Link
                  className="button button--secondary"
                  href={pageHref(results.page + 1)}
                  rel="next"
                >
                  {t.nextPage}
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
          {/* Under every search, and right under an empty one (owner, 2026-12-23). */}
          <ImportRequestCard locale={locale} query={query} />
        </section>
      </div>
    </>
  );
}
