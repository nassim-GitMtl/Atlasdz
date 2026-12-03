import { randomUUID } from 'node:crypto';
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
import { WorkspaceSummary } from './workspace-summary';
import { EmptyState } from './status-badge';
import { Fragment } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from './shell';
import { ServiceState } from './states';
import { ProductForm, ProductReviewForm } from './product-forms';
import { ProductPhotoForm, ProductPhotos, ProposalPhotos, RemovePhotoButton } from './auth-forms';
import { listProductCategories, listProductSubmissions } from '@/lib/api';
import { href, lang, localeFrom, type Locale, type SearchParams, localized } from '@/lib/i18n';
import { productsCopy } from '@/lib/products-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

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
  const result = await Promise.all([
    listProductSubmissions(token, review),
    review ? Promise.resolve({ items: [] }) : listProductCategories(token),
  ])
    .then(([submissions, categories]) => ({
      submissions: submissions.items,
      categories: categories.items,
      error: undefined,
    }))
    .catch((error: unknown) => ({ submissions: [], categories: [], error }));
  const query = typeof params.q === 'string' ? params.q.slice(0, 100).trim() : '';
  const status =
    typeof params.status === 'string' &&
    ['APPROVED', 'PENDING_REVIEW', 'REJECTED'].includes(params.status)
      ? params.status
      : '';
  const shown = result.submissions.filter(
    (s) =>
      (!status || s.status === status) &&
      (!query ||
        localized(s.title, locale).toLocaleLowerCase().includes(query.toLocaleLowerCase())),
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
          <WorkspaceSummary
            items={[
              {
                label: lang(locale, 'Propositions', 'المقترحات', 'Submissions'),
                value: result.submissions.length,
              },
              {
                label: lang(locale, 'En attente', 'قيد الانتظار', 'Pending'),
                value: result.submissions.filter((s) => s.status === 'PENDING_REVIEW').length,
                tone: 'wait',
              },
              {
                label: lang(locale, 'Approuvées', 'مقبولة', 'Approved'),
                value: result.submissions.filter((s) => s.status === 'APPROVED').length,
                tone: 'good',
              },
            ]}
          />
          {(params.submitted === '1' || params.reviewed === '1') && (
            <p role="status" className="notice success">
              {review ? t.reviewed : t.submitted}
            </p>
          )}
          {!review && (
            <details
              className="product-create panel"
              open={result.submissions.length === 0 || params.new === '1'}
            >
              <summary>
                <span>{t.newProduct}</span>
                <span className="muted">
                  {lang(
                    locale,
                    'Photos, informations et variantes',
                    'صور ومعلومات وخيارات',
                    'Photos, details and variants',
                  )}
                </span>
              </summary>
              <div className="product-create__body">
                <ProductForm
                  locale={locale}
                  requestId={randomUUID()}
                  categories={result.categories}
                />
              </div>
            </details>
          )}
          <p>{t.listingLimit}</p>
          <form className="product-filters" method="get">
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
              <option value="">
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
                  {s.revisionOfSubmissionId && <p className="notice">{t.revision}</p>}
                  {s.previous && (
                    <details open={review}>
                      <summary>{t.previous}</summary>
                      {written(s.previous).map((lang) => (
                        <div key={lang} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
                          {s.previous?.title[lang] && (
                            <h3 style={{ overflowWrap: 'anywhere' }}>{s.previous?.title[lang]}</h3>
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
                  <details open={review}>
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
                      <small className="mono">{s.sellerId}</small>
                      <ProductReviewForm locale={locale} submission={s} decision="APPROVED" />
                      <ProductReviewForm locale={locale} submission={s} decision="REJECTED" />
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
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </Shell>
  );
}

/** Characteristics as the seller stated them, for the seller and for staff review. */
/** Proposed options (sizes, colours, styles) as the buyer will choose them. */
function OptionList({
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

function SpecList({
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
function written(texts: {
  readonly title: { readonly en?: string | undefined };
  readonly description: { readonly en?: string | undefined };
}): ('fr' | 'ar' | 'en')[] {
  return texts.title.en || texts.description.en ? ['fr', 'ar', 'en'] : ['fr', 'ar'];
}
