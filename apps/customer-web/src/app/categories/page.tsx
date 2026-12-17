import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/page-meta';
import Link from 'next/link';
import { SiteChrome } from '@/components/site-chrome';
import { categoryIcon } from '@/components/category-bar';
import { getCategories } from '@/lib/catalog-api';
import { lang, localizedHref, resolveLocale, text, type SearchParams } from '@/lib/i18n';

export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  return pageMetadata('/categories', await localeOf(searchParams), [
    'Catégories',
    'الفئات',
    'Categories',
  ]);
}

/** Catégories (phone tab, approved 2026-12-10): every category with its icon and products. */
export default async function Categories({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = resolveLocale(query.lang);
  const categories = (await getCategories().catch(() => [])).sort((a, b) =>
    text(a.title, locale).localeCompare(text(b.title, locale), locale),
  );
  return (
    <SiteChrome locale={locale} pathname="/categories" searchParams={query}>
      <section className="page-container categories-page">
        <h1>{lang(locale, 'Catégories', 'الفئات', 'Categories')}</h1>
        <ul className="category-menu__grid categories-page__grid">
          <li>
            <Link href={localizedHref('/search', locale)}>
              <span className="category-menu__icon" aria-hidden="true">
                ▦
              </span>
              <span className="category-menu__name">
                {lang(locale, 'Tout le catalogue', 'كل الكتالوج', 'The whole catalogue')}
              </span>
              <span className="category-menu__count">
                {lang(locale, 'Tous les produits', 'كل المنتجات', 'Every product')}
              </span>
            </Link>
          </li>
          {categories.map((category) => {
            const Icon = categoryIcon(category.slug);
            return (
              <li key={category.slug}>
                <Link href={localizedHref(`/category/${category.slug}`, locale)}>
                  <span className="category-menu__icon" aria-hidden="true">
                    <Icon size={22} weight="duotone" />
                  </span>
                  <span className="category-menu__name">{text(category.title, locale)}</span>
                  <span className="category-menu__count">
                    {category.productCount === 1
                      ? lang(locale, '1 produit', 'منتج واحد', '1 product')
                      : `${category.productCount} ${lang(locale, 'produits', 'منتجات', 'products')}`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </SiteChrome>
  );
}
