import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { productsFor } from '@/components/account-lists';
import { ProductGrid } from '@/components/product-card';
import { SiteChrome } from '@/components/site-chrome';
import { lang, resolveLocale, type SearchParams } from '@/lib/i18n';
import { sharedWishlist } from '@/lib/wishlists-api';

export const metadata: Metadata = { robots: { index: false } };

/** A list shared by its link (owner, 2026-12-18): its name and products, never who made it. */
export default async function SharedList({
  params,
  searchParams,
}: {
  readonly params: Promise<{ token: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  if (!/^[A-Za-z0-9_-]{22,64}$/.test(token)) notFound();
  const list = await sharedWishlist(token);
  if (!list) notFound();
  const locale = resolveLocale(query.lang);
  const products = await productsFor(list.slugs);
  return (
    <SiteChrome locale={locale} pathname="/l" searchParams={query}>
      <div className="page-shell favorites-page">
        <p className="eyebrow">{lang(locale, 'Liste partagée', 'قائمة مشتركة', 'Shared list')}</p>
        <h1>{list.name}</h1>
        {products.length > 0 ? (
          <ProductGrid products={products} locale={locale} />
        ) : (
          <p className="muted">
            {lang(
              locale,
              'Aucun de ces produits n’est en vente pour le moment.',
              'لا يُعرض أي من هذه المنتجات للبيع حاليًا.',
              'None of these products is on sale right now.',
            )}
          </p>
        )}
      </div>
    </SiteChrome>
  );
}
