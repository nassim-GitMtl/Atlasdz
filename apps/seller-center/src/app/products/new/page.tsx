import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ProductForm } from '@/components/product-forms';
import { OfferForm } from '@/components/forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { UuidSchema } from '@atlas/contracts';
import {
  getCatalogProduct,
  getProductSubmission,
  listProductCategories,
  listOfferProducts,
  searchCatalog,
} from '@/lib/api';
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
  // « Vous vendez déjà ce produit ? » (owner, 2026-12-11): search the published catalogue first.
  const words = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '';
  const catalogSlug = typeof query.catalog === 'string' ? query.catalog : undefined;
  // « Dupliquer » (owner, 2026-12-11): a new product starting from one of the shop's.
  const copyId = UuidSchema.safeParse(query.copy);
  const copyOf = copyId.success
    ? await getProductSubmission(token, copyId.data).catch(() => undefined)
    : undefined;
  const creating = query.new === '1' || copyOf !== undefined;
  const found = words ? await searchCatalog(token, words).catch(() => null) : undefined;
  const chosen = catalogSlug
    ? await Promise.all([getCatalogProduct(token, catalogSlug), listOfferProducts(token)])
        .then(([product, own]) => {
          // The offer form takes the product without its offers.
          const entry = Object.fromEntries(
            Object.entries(product).filter(([key]) => key !== 'offers'),
          ) as Omit<typeof product, 'offers'>;
          return {
            entry,
            own: own.items.some((item) => item.id === product.id),
          };
        })
        .catch(() => null)
    : undefined;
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
      ) : catalogSlug ? (
        chosen ? (
          <section className="form-panel">
            <h2>{localized(chosen.entry.title, locale)}</h2>
            <p className="muted">
              {lang(
                locale,
                'Vous vendez ce produit : indiquez votre prix, votre stock et votre délai. La fiche existe déjà ; votre offre est vérifiée par l’équipe Atlas DZ.',
                'أنت تبيع هذا المنتج: حدد سعرك ومخزونك ومدة التحضير. البطاقة موجودة؛ يراجع فريق Atlas DZ عرضك.',
                'You sell this product: set your price, stock and preparation time. The page already exists; the Atlas DZ team checks your offer.',
              )}
            </p>
            <OfferForm
              products={[chosen.entry]}
              locale={locale}
              preselectedProductId={chosen.entry.id}
              fromCatalog={!chosen.own}
            />
          </section>
        ) : (
          <section className="panel">
            <p role="status">
              {lang(
                locale,
                'Ce produit n’est plus disponible. Cherchez-en un autre ou créez un nouveau produit.',
                'هذا المنتج لم يعد متاحًا. ابحث عن غيره أو أنشئ منتجًا جديدًا.',
                'This product is no longer available. Search another one or create a new product.',
              )}
            </p>
            <Link className="button secondary" href={href('/products/new', locale)}>
              {t.back}
            </Link>
          </section>
        )
      ) : !creating ? (
        <section className="form-panel catalog-first">
          <h2>
            {lang(
              locale,
              'Vous vendez déjà ce produit ?',
              'هل تبيع هذا المنتج بالفعل؟',
              'Do you already sell this product?',
            )}
          </h2>
          <p className="muted">
            {lang(
              locale,
              'S’il est déjà sur Atlas DZ, ajoutez seulement votre prix et votre stock : pas de fiche à écrire.',
              'إن كان موجودًا على Atlas DZ، أضف سعرك ومخزونك فقط: دون كتابة بطاقة.',
              'If it is already on Atlas DZ, just add your price and stock: no page to write.',
            )}
          </p>
          <form className="catalog-search" action="/products/new">
            <input type="hidden" name="lang" value={locale} />
            <label htmlFor="catalog-q" className="sr-only">
              {lang(locale, 'Rechercher un produit', 'ابحث عن منتج', 'Search a product')}
            </label>
            <input
              id="catalog-q"
              name="q"
              defaultValue={words}
              maxLength={100}
              placeholder={lang(
                locale,
                'Marque, modèle ou nom du produit',
                'العلامة أو الطراز أو اسم المنتج',
                'Brand, model or product name',
              )}
            />
            <button className="button" type="submit">
              {lang(locale, 'Rechercher', 'بحث', 'Search')}
            </button>
          </form>
          {found === null && (
            <p className="notice error">
              {lang(locale, 'Recherche indisponible.', 'البحث غير متاح.', 'Search unavailable.')}
            </p>
          )}
          {found && found.items.length === 0 && (
            <p className="muted">
              {lang(
                locale,
                'Aucun produit trouvé : créez-le ci-dessous.',
                'لم يُعثر على منتج: أنشئه أدناه.',
                'No product found: create it below.',
              )}
            </p>
          )}
          {found && found.items.length > 0 && (
            <ul className="catalog-results">
              {found.items.slice(0, 12).map((product) => {
                const brand = product.specs?.find((spec) => spec.key === 'brand')?.value;
                const shops = new Set(product.offers.map((offer) => offer.seller.id)).size;
                return (
                  <li key={product.id}>
                    <img loading="lazy" src={product.imageUrl} alt="" width={64} height={64} />
                    <span className="catalog-result-text">
                      <strong>{localized(product.title, locale)}</strong>
                      <span className="muted">
                        {brand ? `${brand} · ` : ''}
                        {lang(
                          locale,
                          `${shops} boutique${shops > 1 ? 's' : ''}`,
                          `${shops} متجر`,
                          `${shops} shop${shops > 1 ? 's' : ''}`,
                        )}
                      </span>
                    </span>
                    <Link
                      className="button secondary"
                      href={`${href('/products/new', locale)}&catalog=${encodeURIComponent(product.slug)}`}
                    >
                      {lang(locale, 'Je vends celui-ci', 'أبيع هذا', 'I sell this one')}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link className="button" href={`${href('/products/new', locale)}&new=1`}>
            {lang(
              locale,
              'Non, créer un nouveau produit →',
              'لا، إنشاء منتج جديد ←',
              'No, create a new product →',
            )}
          </Link>
        </section>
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
            {...(copyOf ? { copyOf } : {})}
          />
        </>
      )}
      <p className="muted">{t.listingLimit}</p>
    </Shell>
  );
}
