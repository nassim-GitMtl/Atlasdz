import { shopPage } from '@/lib/shop-links';
import {
  MAX_GALLERY_PHOTOS,
  PRODUCT_SPEC_LABELS,
  VARIANT_KIND_LABELS,
  type ProductSpec,
  type ProductSubmission,
} from '@atlas/contracts';
import Link from 'next/link';
import Image from 'next/image';
import { Package } from '@phosphor-icons/react/dist/ssr';
import { EmptyState } from './status-badge';
import { Fragment } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from './shell';
import { ServiceState } from './states';
import { ProductPhotoForm, ProductPhotos, ProposalPhotos, RemovePhotoButton } from './auth-forms';
import { getModerationSettings, listOffers, listProductSubmissions } from '@/lib/api';
import { AutoApproveForm } from './auto-approve-form';
import { ProductActions } from './product-actions';
import { href, lang, localeFrom, type Locale, type SearchParams, localized } from '@/lib/i18n';
import { productsCopy } from '@/lib/products-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';
import {
  productListing,
  normalizeProductSearch,
  type ProductListOffer,
  type ProductView,
} from '@/lib/product-list';
import { money } from '@/lib/i18n';

/** Product cards shown at once on Mes produits (more with « Afficher plus »). */
const PAGE_SIZE = 24;

function PendingSellingDetails({
  submission,
  locale,
}: {
  readonly submission: ProductSubmission;
  readonly locale: Locale;
}) {
  const offer = submission.initialOffer;
  if (!offer || submission.status !== 'PENDING_REVIEW') return null;
  const price = new Intl.NumberFormat(locale, {
    numberingSystem: 'latn',
    maximumFractionDigits: 2,
  }).format(offer.priceMinor / 100);
  return (
    <p className="product-listing-draft">
      <strong>
        <bdi>
          {price} {locale === 'ar' ? 'دج' : 'DA'}
        </bdi>
      </strong>
      {' · '}
      {lang(locale, 'Stock enregistré', 'المخزون المحفوظ', 'Saved stock')}:{' '}
      <bdi>{offer.availableQuantity}</bdi>
      {submission.variants?.labels.length
        ? lang(locale, ' par variante', ' لكل خيار', ' per variant')
        : ''}
    </p>
  );
}

export async function ProductWorkspace({
  searchParams,
  review = false,
}: {
  readonly searchParams: Promise<SearchParams>;
  readonly review?: boolean;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const t = productsCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const path = review ? '/moderation/products' : '/products';
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const status =
    typeof params.status === 'string' &&
    ['APPROVED', 'PENDING_REVIEW', 'REJECTED', 'all'].includes(params.status)
      ? params.status
      : review
        ? 'PENDING_REVIEW'
        : 'all';
  const page =
    typeof params.page === 'string' && /^[1-9]\d{0,4}$/.test(params.page)
      ? Math.min(Number(params.page), 10000)
      : 1;
  const result = await Promise.all([
    listProductSubmissions(token, review, status, page),
    // The seller's offers tell which approved products are already for sale.
    review ? Promise.resolve({ items: [] }) : listOffers(token),
  ])
    .then(([submissions, offers]) => ({
      submissions: submissions.items,
      offers: offers.items,
      error: undefined,
    }))
    .catch((error: unknown) => ({ submissions: [], offers: [], error }));
  if (!review && params.new === '1') redirect(href('/products/new', locale));
  const settings = review ? await getModerationSettings(token).catch(() => null) : null;
  const query = typeof params.q === 'string' ? params.q.slice(0, 100).trim() : '';
  const shown = result.submissions.filter(
    (s) =>
      (status === 'all' || s.status === status) &&
      (!query ||
        localized(s.title, locale).toLocaleLowerCase().includes(query.toLocaleLowerCase())),
  );
  if (!review)
    return (
      <Shell locale={locale} currentPath={path} signedIn local={local}>
        {result.error ? (
          <ServiceState error={result.error} locale={locale} retryPath={path} />
        ) : (
          <SellerProducts
            locale={locale}
            submissions={result.submissions}
            offers={result.offers}
            query={query}
            view={typeof params.view === 'string' ? params.view : ''}
            submitted={params.submitted === '1'}
            approved={params.approved === '1'}
            done={typeof params.done === 'string' ? params.done : ''}
            failed={typeof params.action === 'string' ? params.action : ''}
            category={typeof params.category === 'string' ? params.category : ''}
            limit={
              typeof params.n === 'string' && /^[1-9]\d{0,2}$/.test(params.n)
                ? Math.min(Number(params.n), 100)
                : PAGE_SIZE
            }
          />
        )}
      </Shell>
    );
  return (
    <Shell locale={locale} currentPath={path} signedIn local={local}>
      {result.error ? (
        <ServiceState error={result.error} locale={locale} retryPath={path} />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h1>{review ? t.review : t.title}</h1>
              <p>{review ? t.reviewBody : t.body}</p>
            </div>
          </div>
          {settings && (
            <details className="panel moderation-settings">
              <summary>
                {lang(
                  locale,
                  'Réglages de validation automatique',
                  'إعدادات الموافقة التلقائية',
                  'Automatic approval settings',
                )}
              </summary>
              <AutoApproveForm locale={locale} on={settings.autoApprove} />
            </details>
          )}
          <p className="muted">
            {result.submissions.length}{' '}
            {lang(
              locale,
              'résultat(s) sur cette page',
              'نتيجة في هذه الصفحة',
              'result(s) on this page',
            )}
          </p>
          {(params.submitted === '1' || params.reviewed === '1') && (
            <p role="status" className="notice success">
              {review ? t.reviewed : t.submitted}
            </p>
          )}
          <nav
            className="product-controls__tabs"
            aria-label={lang(locale, 'Statut de modération', 'حالة المراجعة', 'Moderation status')}
          >
            {(['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'all'] as const).map((value) => (
              <Link
                key={value}
                className="product-chip"
                aria-current={status === value ? 'page' : undefined}
                href={`${href(path, locale)}&status=${value}`}
              >
                {value === 'all' ? lang(locale, 'Tous', 'الكل', 'All') : t[value]}
              </Link>
            ))}
          </nav>
          <p className="muted">
            {lang(
              locale,
              '100 résultats par page. En attente : les plus anciennes propositions en premier. Recherche sur la page affichée.',
              '100 نتيجة لكل صفحة. المقترحات المعلقة الأقدم أولاً. البحث في الصفحة المعروضة.',
              '100 results per page. Pending submissions: oldest first. Search covers the displayed page.',
            )}
          </p>
          <form key={`${status}-${page}-${query}`} className="product-filters" method="get">
            <input type="hidden" name="lang" value={locale} />
            <label className="sr-only" htmlFor="product-q">
              {lang(locale, 'Rechercher un produit', 'البحث عن منتج', 'Search products')}
            </label>
            <input
              id="product-q"
              name="q"
              type="search"
              maxLength={100}
              defaultValue={query}
              placeholder={lang(
                locale,
                'Rechercher un produit',
                'البحث عن منتج',
                'Search products',
              )}
            />
            <label className="sr-only" htmlFor="product-status">
              {lang(locale, 'Statut', 'الحالة', 'Status')}
            </label>
            <select id="product-status" name="status" defaultValue={status}>
              <option value="all">
                {lang(locale, 'Tous les statuts', 'كل الحالات', 'All statuses')}
              </option>
              {(['PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const).map((s) => (
                <option key={s} value={s}>
                  {t[s]}
                </option>
              ))}
            </select>
            <button className="button secondary" type="submit">
              {lang(locale, 'Filtrer', 'تصفية', 'Filter')}
            </button>
            {(query || status) && (
              <Link href={href(path, locale)}>
                {lang(locale, 'Réinitialiser', 'إعادة ضبط', 'Reset')}
              </Link>
            )}
          </form>
          {result.submissions.length === 0 ? (
            <section className="panel">
              <EmptyState icon={Package} title={t.empty} />
            </section>
          ) : (
            <div className="review-grid">
              {shown.length === 0 && (
                <EmptyState
                  icon={Package}
                  title={lang(
                    locale,
                    'Aucun produit ne correspond',
                    'لا توجد منتجات مطابقة',
                    'No matching products',
                  )}
                />
              )}
              {shown.map((s) => (
                <article className="review-card product-submission" key={s.id}>
                  <div className="product-submission__image">
                    {s.imageUrl || s.proposalPhotos?.[0]?.url ? (
                      <Image
                        src={s.imageUrl || s.proposalPhotos?.[0]?.url || ''}
                        alt=""
                        width={160}
                        height={144}
                      />
                    ) : (
                      <Package size={40} aria-hidden="true" />
                    )}
                  </div>
                  <span
                    className={`badge badge--${s.status === 'APPROVED' ? 'good' : s.status === 'REJECTED' ? 'bad' : 'wait'}`}
                  >
                    {t[s.status]}
                  </span>
                  <h2 style={{ overflowWrap: 'anywhere' }}>{localized(s.title, locale)}</h2>
                  <p>{localized(s.category.title, locale)}</p>
                  <Link className="button" href={href(`/moderation/products/${s.id}`, locale)}>
                    {lang(locale, 'Ouvrir et examiner', 'فتح ومراجعة', 'Open and inspect')}
                  </Link>
                  <details className="moderation-card-details">
                    <summary>
                      {lang(locale, 'Aperçu rapide', 'معاينة سريعة', 'Quick preview')}
                    </summary>
                    {s.revisionOfSubmissionId && <p className="notice">{t.revision}</p>}
                    {s.previous && (
                      <details>
                        <summary>{t.previous}</summary>
                        {written(s.previous).map((lang) => (
                          <div key={lang} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
                            {s.previous?.title[lang] && (
                              <h3 style={{ overflowWrap: 'anywhere' }}>
                                {s.previous?.title[lang]}
                              </h3>
                            )}
                            <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                              {s.previous?.description[lang]}
                            </p>
                          </div>
                        ))}
                        <SpecList specs={s.previous.specs} locale={locale} title={t.specsReview} />
                        <OptionList
                          variants={s.previous.variants}
                          locale={locale}
                          title={t.optionsReview}
                        />
                      </details>
                    )}
                    <details>
                      <summary>{t.details}</summary>
                      {written(s).map((lang) => (
                        <div key={lang} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
                          {s.title[lang] && (
                            <h3 style={{ overflowWrap: 'anywhere' }}>{s.title[lang]}</h3>
                          )}
                          <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                            {s.description[lang]}
                          </p>
                        </div>
                      ))}
                      <SpecList specs={s.specs} locale={locale} title={t.specsReview} />
                      <OptionList variants={s.variants} locale={locale} title={t.optionsReview} />
                    </details>
                    {s.reviewReason && (
                      <p
                        className="notice"
                        style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                      >
                        {s.reviewReason}
                      </p>
                    )}
                    {!review && s.canRevise && (
                      <Link
                        className="button secondary"
                        href={href(`/products/${s.id}/edit`, locale)}
                      >
                        {t.edit}
                      </Link>
                    )}
                    {s.revisionOfSubmissionId === null && s.status !== 'APPROVED' && (
                      // Staff see the proposal's photos; the seller adds them while it is pending.
                      <ProposalPhotos
                        locale={locale}
                        submissionId={s.id}
                        photos={s.proposalPhotos ?? []}
                        editable={!review && s.status === 'PENDING_REVIEW'}
                        pending={s.status === 'PENDING_REVIEW'}
                      />
                    )}
                    {review ? (
                      <>
                        <PendingSellingDetails submission={s} locale={locale} />
                        <small className="mono">{s.sellerId}</small>
                      </>
                    ) : (
                      s.productId && (
                        <>
                          <Link
                            className="button"
                            href={`${href('/offers/new', locale)}&productId=${s.productId}`}
                          >
                            {t.createOffer}
                          </Link>
                          {s.revisionOfSubmissionId === null && (
                            <details className="product-photo-settings">
                              <summary>
                                {lang(locale, 'Gérer les photos', 'إدارة الصور', 'Manage photos')}
                              </summary>
                              <ProductPhotos
                                locale={locale}
                                productId={s.productId}
                                imageUrl={s.imageUrl}
                                gallery={s.gallery ?? []}
                              />
                              <ProductPhotoForm locale={locale} productId={s.productId} />
                              <RemovePhotoButton locale={locale} productId={s.productId} />
                              {(s.gallery?.length ?? 0) < MAX_GALLERY_PHOTOS && (
                                <ProductPhotoForm locale={locale} productId={s.productId} gallery />
                              )}
                            </details>
                          )}
                        </>
                      )
                    )}
                  </details>
                </article>
              ))}
            </div>
          )}
          <nav
            className="product-pagination"
            aria-label={lang(locale, 'Pages de modération', 'صفحات المراجعة', 'Moderation pages')}
          >
            {page > 1 && (
              <Link
                className="button secondary"
                href={`${href(path, locale)}&status=${status}&page=${page - 1}`}
              >
                {lang(locale, 'Précédent', 'السابق', 'Previous')}
              </Link>
            )}
            <span>
              {lang(locale, 'Page', 'الصفحة', 'Page')} {page}
            </span>
            {result.submissions.length === 100 && page < 10000 && (
              <Link
                className="button secondary"
                href={`${href(path, locale)}&status=${status}&page=${page + 1}`}
              >
                {lang(locale, 'Suivant', 'التالي', 'Next')}
              </Link>
            )}
          </nav>
        </>
      )}
    </Shell>
  );
}

/** Characteristics as the seller stated them, for the seller and for staff review. */
/** Proposed options (sizes, colours, styles) as the buyer will choose them. */
export function OptionList({
  variants,
  locale,
  title,
}: {
  readonly variants: ProductSubmission['variants'];
  readonly locale: Locale;
  readonly title: string;
}) {
  if (!variants?.labels.length) return null;
  return (
    <>
      <h3>{title}</h3>
      <p>
        {VARIANT_KIND_LABELS[variants.kind][locale]} :{' '}
        {variants.labels.map((label) => (
          <span key={label} className="chip" style={{ marginInlineEnd: 6 }}>
            {label}
          </span>
        ))}
      </p>
    </>
  );
}

export function SpecList({
  specs,
  locale,
  title,
}: {
  readonly specs: readonly ProductSpec[] | undefined;
  readonly locale: Locale;
  readonly title: string;
}) {
  if (!specs?.length) return null;
  return (
    <>
      <h3>{title}</h3>
      <dl className="kv-list">
        {specs.map((spec) => (
          <Fragment key={spec.key}>
            <dt>{PRODUCT_SPEC_LABELS[spec.key][locale]}</dt>
            <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{spec.value}</dd>
          </Fragment>
        ))}
      </dl>
    </>
  );
}

/** Languages the seller wrote: French and Arabic always, English when given. */
export function written(texts: {
  readonly title: { readonly en?: string | undefined };
  readonly description: { readonly en?: string | undefined };
}): ('fr' | 'ar' | 'en')[] {
  return texts.title.en || texts.description.en ? ['fr', 'ar', 'en'] : ['fr', 'ar'];
}

type Views = ProductView;

/**
 * The seller's products as cards (approved canvas A1g2GQbpfaTNDd4M1LYtke): photo, status, the
 * French and Arabic names, and the next thing to do: put it on sale, see its offer, see the
 * proposal while it is checked, or correct and send it again.
 */
function SellerProducts({
  locale,
  submissions,
  offers,
  query,
  view: requested,
  submitted,
  approved,
  done,
  failed,
  category: requestedCategory,
  limit,
}: {
  readonly locale: Locale;
  /** How many cards to show (« Afficher plus » adds PAGE_SIZE): the page stays light on 3G. */
  readonly limit: number;
  readonly submissions: readonly ProductSubmission[];
  readonly offers: readonly ProductListOffer[];
  readonly query: string;
  readonly view: string;
  readonly submitted: boolean;
  readonly approved: boolean;
  /** « Masquer » / « Remettre en vente » / « Supprimer » just done (hide, show, delete). */
  readonly done: string;
  /** Why that action failed (conflict, unavailable…). */
  readonly failed: string;
  readonly category: string;
}) {
  const t = productsCopy[locale];
  const listings = new Map(submissions.map((s) => [s.id, productListing(s, offers)]));
  const infoOf = (s: ProductSubmission) => listings.get(s.id) ?? productListing(s, offers);
  const kindOf = (s: ProductSubmission) => infoOf(s).view;
  const categories = [...new Map(submissions.map((s) => [s.category.id, s.category])).values()];
  const category = categories.some((item) => item.id === requestedCategory)
    ? requestedCategory
    : '';
  const views: readonly { view: Views; label: string }[] = [
    { view: 'all', label: lang(locale, 'Tous', 'الكل', 'All') },
    { view: 'sell', label: lang(locale, 'À mettre en vente', 'جاهزة للبيع', 'Ready to sell') },
    { view: 'review', label: lang(locale, 'En vérification', 'قيد المراجعة', 'Being checked') },
    { view: 'selling', label: lang(locale, 'En vente', 'معروضة للبيع', 'On sale') },
    { view: 'attention', label: lang(locale, 'À traiter', 'تحتاج متابعة', 'Needs attention') },
    { view: 'refused', label: lang(locale, 'Refusés', 'مرفوضة', 'Refused') },
  ];
  const view: Views = views.find((v) => v.view === requested)?.view ?? 'all';
  const status: Readonly<
    Record<ReturnType<typeof productListing>['state'], { label: string; tone: string }>
  > = {
    sell: { label: lang(locale, 'Validé', 'مقبول', 'Approved'), tone: 'good' },
    review: {
      label: lang(locale, 'En vérification', 'قيد المراجعة', 'Being checked'),
      tone: 'wait',
    },
    selling: { label: lang(locale, 'En vente', 'معروض للبيع', 'On sale'), tone: 'live' },
    refused: { label: lang(locale, 'Refusé', 'مرفوض', 'Refused'), tone: 'bad' },
    offerReview: {
      label: lang(locale, 'Offre en vérification', 'العرض قيد المراجعة', 'Offer under review'),
      tone: 'wait',
    },
    outOfStock: {
      label: lang(locale, 'Stock épuisé', 'نفد المخزون', 'Out of stock'),
      tone: 'wait',
    },
    paused: { label: lang(locale, 'Offre suspendue', 'عرض معلّق', 'Offer suspended'), tone: 'bad' },
    hidden: {
      label: lang(locale, 'Masqué de la boutique', 'مخفي من المتجر', 'Hidden from the shop'),
      tone: 'wait',
    },
    offerRejected: {
      label: lang(locale, 'Offre refusée', 'عرض مرفوض', 'Offer rejected'),
      tone: 'bad',
    },
  };
  const shown = submissions.filter(
    (s) =>
      (view === 'all' || kindOf(s) === view) &&
      (!category || s.category.id === category) &&
      (!query ||
        [
          s.title.fr,
          s.title.ar,
          s.title.en ?? '',
          s.id,
          s.productId ?? '',
          localized(s.category.title, locale),
        ].some((title) => normalizeProductSearch(title).includes(normalizeProductSearch(query)))),
  );
  const viewHref = (v: Views) =>
    `${href('/products', locale)}${v === 'all' ? '' : `&view=${v}`}${query ? `&q=${encodeURIComponent(query)}` : ''}${category ? `&category=${encodeURIComponent(category)}` : ''}`;
  return (
    <div className="seller-products">
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Mes produits', 'منتجاتي', 'My products')}</h1>
          <p>
            {lang(
              locale,
              'Retrouvez vos produits, leurs offres et les prochaines actions à effectuer.',
              'تابع منتجاتك وعروضها والإجراءات المطلوبة.',
              'Manage your products, their offers and what needs your attention.',
            )}
          </p>
        </div>
        <div className="heading-actions">
          <Link className="button secondary" href={href('/products/import', locale)}>
            {lang(locale, 'Importer un fichier', 'استيراد ملف', 'Import a file')}
          </Link>
          <Link className="button" href={href('/products/new', locale)}>
            + {lang(locale, 'Ajouter un produit', 'إضافة منتج', 'Add product')}
          </Link>
        </div>
      </div>
      {submitted && (
        <p role="status" className="notice success">
          {t.submitted}
        </p>
      )}
      {['hide', 'show', 'delete'].includes(done) && (
        <p role="status" className="notice success">
          {done === 'hide'
            ? lang(
                locale,
                'Produit masqué : il n’apparaît plus dans votre boutique.',
                'تم إخفاء المنتج: لم يعد يظهر في متجرك.',
                'Product hidden: it no longer shows in your shop.',
              )
            : done === 'show'
              ? lang(
                  locale,
                  'Produit remis en vente.',
                  'أُعيد عرض المنتج للبيع.',
                  'Product back on sale.',
                )
              : lang(locale, 'Produit supprimé.', 'تم حذف المنتج.', 'Product deleted.')}
        </p>
      )}
      {failed !== '' && (
        <p role="alert" className="notice error">
          {failed === 'conflict'
            ? lang(
                locale,
                'Ce produit a changé entre-temps. Actualisez la page et réessayez.',
                'تغيّر هذا المنتج في الأثناء. حدّث الصفحة وأعد المحاولة.',
                'This product changed meanwhile. Refresh the page and try again.',
              )
            : lang(
                locale,
                'L’action n’a pas abouti. Réessayez dans quelques instants.',
                'لم يكتمل الإجراء. أعد المحاولة بعد قليل.',
                'The action did not go through. Try again in a moment.',
              )}
        </p>
      )}
      {approved && (
        <p role="status" className="notice success">
          {lang(
            locale,
            'Produit validé automatiquement. Retrouvez son offre et son statut ci-dessous.',
            'تم قبول المنتج تلقائيًا. تابع عرضه وحالته أدناه.',
            'Product approved automatically. Find its offer and status below.',
          )}
        </p>
      )}
      <div className="product-toolbar">
        <nav className="product-chips" aria-label={lang(locale, 'Filtrer', 'تصفية', 'Filter')}>
          {views.map((v) => (
            <Link
              key={v.view}
              href={viewHref(v.view)}
              className="product-chip"
              aria-current={v.view === view ? 'page' : undefined}
            >
              {v.label}
              <span>
                {v.view === 'all'
                  ? submissions.length
                  : submissions.filter((s) => kindOf(s) === v.view).length}
              </span>
            </Link>
          ))}
        </nav>
        <form
          key={`${view}-${query}-${category}`}
          className="product-filters seller-product-filters"
          method="get"
        >
          <input type="hidden" name="lang" value={locale} />
          {view !== 'all' && <input type="hidden" name="view" value={view} />}
          <label className="sr-only" htmlFor="product-q">
            {lang(locale, 'Rechercher un produit', 'البحث عن منتج', 'Search products')}
          </label>
          <input
            id="product-q"
            name="q"
            type="search"
            maxLength={100}
            defaultValue={query}
            placeholder={lang(locale, 'Rechercher', 'بحث', 'Search')}
          />
          <label className="sr-only" htmlFor="seller-product-category">
            {lang(locale, 'Catégorie', 'الفئة', 'Category')}
          </label>
          <select id="seller-product-category" name="category" defaultValue={category}>
            <option value="">
              {lang(locale, 'Toutes les catégories', 'كل الفئات', 'All categories')}
            </option>
            {categories.map((c) => (
              <option value={c.id} key={c.id}>
                {localized(c.title, locale)}
              </option>
            ))}
          </select>
          <button type="submit" className="button secondary">
            {lang(locale, 'Filtrer', 'تصفية', 'Filter')}
          </button>
          {(query || category || view !== 'all') && (
            <Link href={href('/products', locale)}>
              {lang(locale, 'Réinitialiser', 'إعادة ضبط', 'Reset')}
            </Link>
          )}
        </form>
      </div>
      <p className="product-result-count" role="status">
        {shown.length} / {submissions.length}{' '}
        {lang(locale, 'produits affichés', 'منتج معروض', 'products shown')}
      </p>
      {submissions.length === 0 ? (
        <section className="panel">
          <EmptyState icon={Package} title={t.empty} />
          <Link className="button" href={href('/products/new', locale)}>
            + {t.newProduct}
          </Link>
        </section>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={Package}
          title={lang(
            locale,
            'Aucun produit ne correspond',
            'لا توجد منتجات مطابقة',
            'No matching products',
          )}
        />
      ) : (
        <div className="product-cards seller-product-list">
          {shown.slice(0, limit).map((s) => {
            const kind = kindOf(s);
            const info = infoOf(s);
            const offer = info.primary;
            const photo = s.imageUrl || s.proposalPhotos?.[0]?.url || null;
            const photoCount =
              (s.gallery?.length ?? 0) + (s.imageUrl ? 1 : (s.proposalPhotos?.length ?? 0));
            const meta = [
              localized(s.category.title, locale),
              s.variants?.labels.length
                ? `${VARIANT_KIND_LABELS[s.variants.kind][locale]} : ${s.variants.labels.join(', ')}`
                : photoCount > 0
                  ? lang(
                      locale,
                      `${photoCount} photo${photoCount > 1 ? 's' : ''}`,
                      `${photoCount} صورة`,
                      `${photoCount} photo${photoCount > 1 ? 's' : ''}`,
                    )
                  : null,
            ].filter(Boolean);
            return (
              <article className="product-card" key={s.id}>
                <div className="product-card__photo">
                  {photo ? (
                    <Image src={photo} alt="" width={320} height={180} />
                  ) : (
                    // No photo yet (approved 2026-12-17): first letter, and a way to add one.
                    <span className="photo-tile">
                      <span aria-hidden="true">
                        {localized(s.title, locale).trim().charAt(0).toUpperCase()}
                      </span>
                      {s.canRevise && (
                        <Link href={href(`/products/${s.id}/edit`, locale)}>
                          {lang(locale, 'Ajouter une photo', 'إضافة صورة', 'Add a photo')}
                        </Link>
                      )}
                    </span>
                  )}
                </div>
                <div className="product-card__body">
                  <div className="product-card__identity">
                    <span
                      className={`product-card__status product-card__status--${status[info.state].tone}`}
                    >
                      {status[info.state].label}
                    </span>
                    <h2 dir="auto">{localized(s.title, locale)}</h2>
                    <p
                      lang={locale === 'ar' ? 'fr' : 'ar'}
                      dir={locale === 'ar' ? 'ltr' : 'rtl'}
                      className="product-card__ar"
                    >
                      {locale === 'ar' ? s.title.fr : s.title.ar}
                    </p>
                    <p className="muted">{meta.join(' · ')}</p>
                  </div>
                  <div className="product-card__inventory">
                    {info.minPrice !== null ? (
                      <>
                        <span>
                          {lang(locale, 'Prix de vos offres', 'أسعار عروضك', 'Your offer prices')}
                        </span>
                        <strong>
                          <bdi>
                            {money(info.minPrice, locale)}
                            {info.maxPrice !== info.minPrice && info.maxPrice !== null
                              ? ` – ${money(info.maxPrice, locale)}`
                              : ''}
                          </bdi>
                        </strong>
                        <span>
                          {lang(locale, 'Stock déclaré', 'المخزون المصرح به', 'Declared stock')}:{' '}
                          <bdi>{info.stock}</bdi> · {info.attached.length}{' '}
                          {lang(locale, 'offre(s)', 'عرض', 'offer(s)')}
                        </span>
                      </>
                    ) : s.initialOffer && s.status === 'PENDING_REVIEW' ? (
                      <>
                        <span>
                          {lang(locale, 'À la validation', 'عند الموافقة', 'On approval')}
                        </span>
                        <PendingSellingDetails submission={s} locale={locale} />
                      </>
                    ) : (
                      <>
                        <span>
                          {lang(
                            locale,
                            'Aucune offre associée',
                            'لا يوجد عرض مرتبط',
                            'No offer attached',
                          )}
                        </span>
                        <strong>—</strong>
                      </>
                    )}
                  </div>
                  {s.revisionOfSubmissionId && <p className="notice">{t.revision}</p>}
                  {s.reviewReason && <p className="product-card__reason">{s.reviewReason}</p>}
                  <div className="product-card__actions">
                    {kind === 'sell' && s.productId && (
                      <Link
                        className="button"
                        href={`${href('/offers/new', locale)}&productId=${s.productId}`}
                      >
                        {lang(locale, 'Mettre en vente', 'اعرضه للبيع', 'Put on sale')}
                      </Link>
                    )}
                    {s.status === 'APPROVED' && offer && (
                      <Link className="button secondary" href={href(`/offers/${offer.id}`, locale)}>
                        {lang(locale, 'Gérer l’offre', 'إدارة العرض', 'Manage offer')}
                      </Link>
                    )}
                    {s.status === 'APPROVED' && s.productId && (
                      <a
                        className="button secondary"
                        href={shopPage(`/product/p-${s.productId}`, locale)}
                        target="_blank"
                        rel="noopener"
                      >
                        {lang(locale, 'Voir la page', 'عرض الصفحة', 'View page')} ↗
                      </a>
                    )}
                    {/* « Dupliquer » (owner, 2026-12-11): a similar product (colour, size). */}
                    <Link
                      className="button secondary"
                      href={`${href('/products/new', locale)}&copy=${s.id}`}
                    >
                      {lang(locale, 'Dupliquer', 'نسخ', 'Duplicate')}
                    </Link>
                    <ProductActions
                      locale={locale}
                      submissionId={s.id}
                      title={localized(s.title, locale)}
                      offers={info.attached
                        .filter((offer) => offer.status === 'APPROVED' || offer.status === 'PAUSED')
                        .map((offer) => ({
                          id: offer.id,
                          version: offer.rowVersion,
                          hidden: offer.status === 'PAUSED',
                        }))}
                    />
                    {kind === 'refused' && s.canRevise && (
                      <Link className="button" href={href(`/products/${s.id}/edit`, locale)}>
                        {lang(
                          locale,
                          'Corriger et renvoyer',
                          'صحّح وأعد الإرسال',
                          'Correct and resend',
                        )}
                      </Link>
                    )}
                  </div>
                  <details
                    className="product-card__more"
                    open={kind === 'review' && (s.proposalPhotos?.length ?? 0) === 0}
                  >
                    <summary>
                      {kind === 'review'
                        ? lang(locale, 'Voir la proposition', 'عرض المقترح', 'See the proposal')
                        : t.details}
                    </summary>
                    {written(s).map((language) => (
                      <div key={language} lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
                        {s.title[language] && (
                          <h3 style={{ overflowWrap: 'anywhere' }}>{s.title[language]}</h3>
                        )}
                        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                          {s.description[language]}
                        </p>
                      </div>
                    ))}
                    <SpecList specs={s.specs} locale={locale} title={t.specsReview} />
                    <OptionList variants={s.variants} locale={locale} title={t.optionsReview} />
                    {kind !== 'refused' && s.canRevise && (
                      <Link
                        className="button secondary"
                        href={href(`/products/${s.id}/edit`, locale)}
                      >
                        {t.edit}
                      </Link>
                    )}
                    {info.attached.length > 1 && (
                      <Link className="button secondary" href={href('/offers', locale)}>
                        {lang(
                          locale,
                          'Gérer toutes les offres et variantes',
                          'إدارة جميع العروض والخيارات',
                          'Manage all offers and variants',
                        )}
                      </Link>
                    )}
                    {s.revisionOfSubmissionId === null && s.status !== 'APPROVED' && (
                      // The seller adds photos to the proposal while it is being checked.
                      <ProposalPhotos
                        locale={locale}
                        submissionId={s.id}
                        photos={s.proposalPhotos ?? []}
                        editable={s.status === 'PENDING_REVIEW'}
                        pending={s.status === 'PENDING_REVIEW'}
                      />
                    )}
                    {s.productId && s.revisionOfSubmissionId === null && (
                      <div className="product-photo-settings">
                        <h3>{lang(locale, 'Gérer les photos', 'إدارة الصور', 'Manage photos')}</h3>
                        <ProductPhotos
                          locale={locale}
                          productId={s.productId}
                          imageUrl={s.imageUrl}
                          gallery={s.gallery ?? []}
                        />
                        <ProductPhotoForm locale={locale} productId={s.productId} />
                        <RemovePhotoButton locale={locale} productId={s.productId} />
                        {(s.gallery?.length ?? 0) < MAX_GALLERY_PHOTOS && (
                          <ProductPhotoForm locale={locale} productId={s.productId} gallery />
                        )}
                      </div>
                    )}
                  </details>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {shown.length > limit && (
        <div className="product-more">
          <Link
            className="button secondary"
            href={`${viewHref(view)}&n=${limit + PAGE_SIZE}`}
            scroll={false}
          >
            {lang(locale, 'Afficher plus', 'عرض المزيد', 'Show more')} ({shown.length - limit})
          </Link>
        </div>
      )}
      <p className="muted">
        {lang(
          locale,
          'Affichage des 100 produits et 100 offres les plus récents. Les prix et stocks regroupent les offres chargées.',
          'تُعرض أحدث 100 منتج و100 عرض. تجمع الأسعار والمخزونات العروض المحملة.',
          'Showing the latest 100 products and 100 offers. Prices and stock aggregate loaded offers.',
        )}
      </p>
    </div>
  );
}
