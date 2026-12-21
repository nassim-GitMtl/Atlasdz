import { lang } from '@/lib/i18n';
import { localeOf } from '@/lib/page-meta';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { CatalogResults } from '@/components/catalog-results';
import { SiteChrome } from '@/components/site-chrome';
import { getCategories, getProductPage, getSponsoredProducts } from '@/lib/catalog-api';
import { SponsoredProducts } from '@/components/sponsored';
import {
  parseCommune,
  parsePriceRange,
  parseRefine,
  parseSort,
  refineFilters,
} from '@/lib/catalog-view';
import { copy, firstParam, resolveLocale, type SearchParams } from '@/lib/i18n';

/** Result pages are for shoppers, not search engines (categories are the indexable lists). */
export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const locale = await localeOf(searchParams);
  return {
    title: lang(locale, 'Recherche', 'بحث', 'Search'),
    robots: { index: false, follow: true },
  };
}

export default async function SearchPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const query = firstParam(params.query)?.trim();
  const category = firstParam(params.category)?.trim();
  const seller = firstParam(params.seller)?.trim();
  const sort = firstParam(params.sort);
  const availableOnly = firstParam(params.available) === '1';
  const {
    minPrice,
    maxPrice,
    swapped: priceSwapped,
  } = parsePriceRange(firstParam(params.min), firstParam(params.max));
  const commune = parseCommune(firstParam(params.commune));
  const refine = parseRefine((key) => firstParam(params[key]));
  const pageNumber = Math.min(1000, Math.max(1, Number(firstParam(params.page)) || 1));
  const [results, categories, sponsored] = await Promise.all([
    getProductPage({
      query,
      category,
      seller,
      sort: parseSort(sort),
      available: availableOnly,
      ...(minPrice !== undefined ? { minPrice: minPrice * 100 } : {}),
      ...(maxPrice !== undefined ? { maxPrice: maxPrice * 100 } : {}),
      ...(commune ? { deliversTo: commune } : {}),
      ...refineFilters(refine),
      page: pageNumber,
    }),
    getCategories(query).catch(() => []),
    // Paid placements (at most 2, marked "Sponsorisé") on the first page of a search.
    query && pageNumber === 1 ? getSponsoredProducts('SEARCH', { query }) : Promise.resolve([]),
  ]);
  const t = copy[locale];
  const title = query ? `${t.resultsFor} « ${query} »` : t.allProducts;

  return (
    <SiteChrome locale={locale} pathname="/search" searchParams={params} searchValue={query}>
      <div className="page-shell">
        <Breadcrumbs locale={locale} items={[{ label: title }]} />
        <SponsoredProducts items={sponsored} locale={locale} />
        <CatalogResults
          results={results}
          categories={categories}
          availableOnly={availableOnly}
          minPrice={minPrice}
          maxPrice={maxPrice}
          priceSwapped={priceSwapped}
          commune={commune}
          refine={refine}
          category={category}
          locale={locale}
          query={query}
          sort={sort}
          title={title}
        />
      </div>
    </SiteChrome>
  );
}
