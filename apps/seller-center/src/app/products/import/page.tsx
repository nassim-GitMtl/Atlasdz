import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ProductImport } from '@/components/product-import';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listProductCategories } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

/** Catalogue › Importer (owner, 2026-12-20): many products from one spreadsheet. */
export default async function ImportProducts({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const categories = await listProductCategories(token)
    .then((page) => ({ items: page.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/products" signedIn>
      <div className="page-heading">
        <div>
          <Link href={href('/products', locale)}>
            {lang(locale, '← Mes produits', '← منتجاتي', '← My products')}
          </Link>
          <h1>{lang(locale, 'Importer des produits', 'استيراد منتجات', 'Import products')}</h1>
          <p>
            {lang(
              locale,
              'Remplissez le modèle dans Excel ou Google Sheets, déposez-le ici, ajoutez une photo par produit et envoyez-les tous en validation.',
              'املأ النموذج في Excel أو Google Sheets، ضعه هنا، أضف صورة لكل منتج وأرسلها كلها للمراجعة.',
              'Fill the template in Excel or Google Sheets, drop it here, add one photo per product and send them all for approval.',
            )}
          </p>
        </div>
      </div>
      {categories.items ? (
        <ProductImport locale={locale} categories={categories.items} />
      ) : (
        <ServiceState error={categories.error} locale={locale} retryPath="/products/import" />
      )}
    </Shell>
  );
}
