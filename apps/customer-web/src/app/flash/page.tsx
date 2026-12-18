import type { Metadata } from 'next';
import { ProductGrid } from '@/components/product-card';
import { SiteChrome } from '@/components/site-chrome';
import { EmptyState } from '@/components/states';
import { getProductPage } from '@/lib/catalog-api';
import { lang, resolveLocale, type SearchParams } from '@/lib/i18n';
import { localeOf, pageMetadata } from '@/lib/page-meta';

export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const locale = await localeOf(searchParams);
  return pageMetadata('/flash', locale, ['Ventes flash', 'تخفيضات خاطفة', 'Flash sales'], {
    description: lang(
      locale,
      'Les promotions qui se terminent dans moins de 48 heures.',
      'التخفيضات التي تنتهي في أقل من 48 ساعة.',
      'Promotions ending within 48 hours.',
    ),
  });
}

/** « Ventes flash » (owner, 2026-12-18): promotions in stock ending within 48 hours, soonest first. */
export default async function FlashSales({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = resolveLocale(query.lang);
  const page = await getProductPage({ flash: true, limit: 48 });
  return (
    <SiteChrome locale={locale} pathname="/flash" searchParams={query}>
      <div className="page-shell favorites-page">
        <h1>{lang(locale, 'Ventes flash', 'تخفيضات خاطفة', 'Flash sales')}</h1>
        <p>
          {lang(
            locale,
            'Des prix en promotion qui se terminent dans moins de 48 heures : les plus proches de la fin d’abord.',
            'أسعار مخفّضة تنتهي في أقل من 48 ساعة: الأقرب إلى الانتهاء أولاً.',
            'Promotion prices ending within 48 hours: the soonest first.',
          )}
        </p>
        {page.items.length > 0 ? (
          <ProductGrid locale={locale} products={page.items} />
        ) : (
          <EmptyState locale={locale} />
        )}
      </div>
    </SiteChrome>
  );
}
