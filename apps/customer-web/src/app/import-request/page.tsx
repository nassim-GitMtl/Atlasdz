import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteChrome } from '@/components/site-chrome';
import { getImportShop } from '@/lib/catalog-api';
import { lang, resolveLocale, type SearchParams } from '@/lib/i18n';
import { ImportRequestForm } from './import-request-form';

export const metadata: Metadata = { title: 'Demander une importation', robots: { index: false } };

/** « Demander une importation » (owner, 2026-12-21): goes to the import shop's messages. */
export default async function ImportRequestPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const shop = await getImportShop();
  if (!shop) notFound();
  return (
    <SiteChrome locale={locale} pathname="/import-request" searchParams={params}>
      <section className="page-container order-page">
        <h1>
          {lang(locale, 'Demander une importation', 'اطلب استيراد منتج', 'Request an import')}
        </h1>
        <p>
          {lang(
            locale,
            `Décrivez le produit : ${shop.name} vous répond dans vos Messages avec un prix, un délai et l’acompte.`,
            `صف المنتج: يرد عليك ${shop.name} في رسائلك بالسعر والمدة والعربون.`,
            `Describe the product: ${shop.name} answers in your Messages with a price, a delay and the deposit.`,
          )}
        </p>
        <ImportRequestForm locale={locale} />
      </section>
    </SiteChrome>
  );
}
