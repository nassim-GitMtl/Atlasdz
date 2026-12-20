import { Breadcrumbs } from '@/components/breadcrumbs';
import { CatalogResults } from '@/components/catalog-results';
import { SiteChrome } from '@/components/site-chrome';
import {
  getCategories,
  getProductPage,
  getSponsoredProducts,
  getCategoryBanner,
} from '@/lib/catalog-api';
import { SponsoredProducts, CategoryBanner } from '@/components/sponsored';
import {
  parseCommune,
  parsePriceRange,
  parseRefine,
  parseSort,
  refineFilters,
} from '@/lib/catalog-view';
import { firstParam, lang, resolveLocale, text, type SearchParams } from '@/lib/i18n';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

export async function generateMetadata({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = resolveLocale(query.lang);
  const categories = await getCategories().catch(() => []);
  const category = categories.find((item) => item.slug === slug);
  // Unknown slug (the list loaded but has no such category): a real 404.
  if (!category && categories.length > 0) notFound();
  if (!category) return {};
  const title = text(category.title, locale);
  const path = `/category/${slug}`;
  return {
    title,
    description: lang(
      locale,
      `${title} : ${category.productCount} produit(s) de vendeurs algériens, payés à la livraison.`,
      `${title}: ${category.productCount} منتج من بائعين جزائريين، الدفع عند الاستلام.`,
      `${title}: ${category.productCount} product(s) from Algerian sellers, cash on delivery.`,
    ),
    alternates: {
      canonical: path,
      languages: { fr: path, ar: `${path}?lang=ar`, en: `${path}?lang=en` },
    },
    // Filtered or sorted variants are not separate pages for search engines.
    ...(firstParam(query.query) ||
    firstParam(query.sort) ||
    firstParam(query.min) ||
    firstParam(query.max)
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ slug }, queryParams] = await Promise.all([params, searchParams]);
  const locale = resolveLocale(queryParams.lang);
  const query = firstParam(queryParams.query)?.trim();
  const sort = firstParam(queryParams.sort);
  const availableOnly = firstParam(queryParams.available) === '1';
  const {
    minPrice,
    maxPrice,
    swapped: priceSwapped,
  } = parsePriceRange(firstParam(queryParams.min), firstParam(queryParams.max));
  const commune = parseCommune(firstParam(queryParams.commune));
  const refine = parseRefine((key) => firstParam(queryParams[key]));
  const pageNumber = Math.min(1000, Math.max(1, Number(firstParam(queryParams.page)) || 1));
  const [results, categories, sponsored, banner] = await Promise.all([
    getProductPage({
      category: slug,
      query,
      sort: parseSort(sort),
      available: availableOnly,
      ...(minPrice !== undefined ? { minPrice: minPrice * 100 } : {}),
      ...(maxPrice !== undefined ? { maxPrice: maxPrice * 100 } : {}),
      ...(commune ? { deliversTo: commune } : {}),
      ...refineFilters(refine),
      page: pageNumber,
    }),
    getCategories().catch(() => []),
    // Paid placements (at most 2, marked "Sponsorisé") on the category's first page.
    pageNumber === 1 ? getSponsoredProducts('CATEGORY', { category: slug }) : Promise.resolve([]),
    pageNumber === 1 ? getCategoryBanner(slug) : Promise.resolve(null),
  ]);
  const category = categories.find((item) => item.slug === slug);
  if (!category && categories.length > 0) notFound();
  const title = category ? text(category.title, locale) : slug.replaceAll('-', ' ');

  return (
    <SiteChrome
      locale={locale}
      pathname={`/category/${slug}`}
      searchParams={queryParams}
      searchValue={query}
    >
      <div className="page-shell">
        <Breadcrumbs locale={locale} items={[{ label: title }]} />
        <CategoryBanner banner={banner} locale={locale} />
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
          category={slug}
          locale={locale}
          query={query}
          sort={sort}
          title={title}
        />
      </div>
    </SiteChrome>
  );
}
