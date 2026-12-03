import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ProductForm } from '@/components/product-forms';
import { OfferForm } from '@/components/forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listProductCategories, listOfferProducts } from '@/lib/api';
import { href, localeFrom, localized, lang, type SearchParams } from '@/lib/i18n';
import { productsCopy } from '@/lib/products-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

/** One workspace for the product and its selling details; approval remains authoritative. */
export default async function NewProduct({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const t = productsCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const offerProducts =
    typeof query.productId === 'string'
      ? await listOfferProducts(token)
          .then((page) => page.items)
          .catch(() => null)
      : undefined;
  const selectedProduct = offerProducts?.find((product) => product.id === query.productId);
  const result = await listProductCategories(token)
    .then((categories) => ({ categories: categories.items, error: undefined }))
    .catch((error: unknown) => ({ categories: [], error }));
  return (
    <Shell locale={locale} currentPath="/products/new" signedIn local={local}>
      <Link className="back-link" href={href('/products', locale)}>
        {t.back}
      </Link>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Ajouter un produit', 'إضافة منتج', 'Add a product')}</h1>
          <p>
            {lang(
              locale,
              'La fiche et la mise en vente, au même endroit.',
              'بطاقة المنتج وبيعه في مكان واحد.',
              'Product details and selling, in one place.',
            )}
          </p>
        </div>
      </div>
      {query.productId && (
        <ol
          className="listing-progress"
          aria-label={lang(locale, 'Création du produit', 'إنشاء المنتج', 'Product creation')}
        >
          <li aria-current={!query.productId ? 'step' : undefined}>
            {lang(locale, '1. Fiche produit', '1. بطاقة المنتج', '1. Product details')}
          </li>
          <li aria-current={query.productId ? 'step' : undefined}>
            {lang(locale, '2. Prix et stock', '2. السعر والمخزون', '2. Price and stock')}
          </li>
        </ol>
      )}
      {query.productId ? (
        selectedProduct ? (
          <section className="form-panel">
            <h2>{localized(selectedProduct.title, locale)}</h2>
            <p className="muted">
              {lang(
                locale,
                'Fiche enregistrée. Définissez maintenant votre prix et votre stock.',
                'تم حفظ البطاقة. حدد الآن السعر والمخزون.',
                'Product saved. Now set your price and stock.',
              )}
            </p>
            <OfferForm
              products={[selectedProduct]}
              locale={locale}
              preselectedProductId={selectedProduct.id}
            />
          </section>
        ) : (
          <section className="panel">
            <p role="status">
              {lang(
                locale,
                'Ce produit n’est pas disponible pour la mise en vente. Retrouvez son statut dans vos produits.',
                'هذا المنتج غير متاح للبيع. راجع حالته في منتجاتك.',
                'This product is not available for listing. Check its status in your products.',
              )}
            </p>
            <Link className="button secondary" href={href('/products', locale)}>
              {t.back}
            </Link>
          </section>
        )
      ) : result.error ? (
        <ServiceState error={result.error} locale={locale} retryPath="/products/new" />
      ) : (
        <>
          <p className="notice">
            {lang(
              locale,
              'Photos, fiche, prix et stock : un seul enregistrement. Si une validation est requise, vos informations restent enregistrées jusqu’à l’accord de l’équipe.',
              'الصور والبطاقة والسعر والمخزون في حفظ واحد. إذا تطلب المنتج مراجعة، تُحفظ معلوماتك حتى موافقة الفريق.',
              'Photos, details, price and stock: one save. If review is required, your information is kept until the team approves.',
            )}
          </p>
          <ProductForm
            singlePage
            locale={locale}
            requestId={randomUUID()}
            categories={result.categories}
          />
        </>
      )}
      <p className="muted">{t.listingLimit}</p>
    </Shell>
  );
}
