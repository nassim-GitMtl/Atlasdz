'use client';

import type { CatalogProduct } from '@atlas/contracts';
import { useEffect, useState } from 'react';
import { RECENT_KEY, readList } from '@/lib/device-lists';
import { favouriteCategory } from '@/lib/home-feed';
import { lang, localizedHref, text, type Locale } from '@/lib/i18n';
import { HomeRow } from './home-row';
import { ProductGrid } from './product-card';

const products = (url: string) =>
  fetch(url)
    .then((response) => (response.ok ? response.json() : { items: [] }))
    .then((data: { items: CatalogProduct[] }) => data.items);

/**
 * « Pour vous », as in the app: products of the category this browser looks at most. The list of
 * what was viewed stays here; nothing shows before the first products are seen.
 */
export function ForYou({ locale }: { readonly locale: Locale }) {
  const [row, setRow] = useState<{
    category: CatalogProduct['category'];
    items: CatalogProduct[];
  } | null>(null);
  useEffect(() => {
    const slugs = readList(RECENT_KEY, 12);
    if (slugs.length === 0) return;
    let alive = true;
    void (async () => {
      const seen = await products(
        `/favorites/products?slugs=${slugs.map(encodeURIComponent).join(',')}`,
      );
      const category = favouriteCategory(
        slugs.flatMap((slug) => seen.filter((item) => item.slug === slug)),
      );
      if (!category) return;
      const items = await products(`/for-you?category=${encodeURIComponent(category.slug)}`);
      if (alive && items.length > 1) setRow({ category, items });
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!row) return null;
  const name = text(row.category.title, locale);
  return (
    <HomeRow
      id="for-you-title"
      title={lang(locale, 'Pour vous', 'مختارات لك', 'For you')}
      hint={`${lang(locale, 'Parce que vous regardez', 'لأنك تتصفح', 'Because you look at')} ${name}`}
      more={localizedHref(`/category/${row.category.slug}`, locale)}
      locale={locale}
    >
      <ProductGrid locale={locale} products={row.items} rail />
    </HomeRow>
  );
}
