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
import { ProductReviewForm } from './product-forms';
import { ProductPhotoForm, ProductPhotos, ProposalPhotos, RemovePhotoButton } from './auth-forms';
import { getModerationSettings, listOffers, listProductSubmissions } from '@/lib/api';
import { AutoApproveForm } from './admin-forms';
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
          {settings && <AutoApproveForm locale={locale} on={settings.autoApprove} />}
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

type Views = 'all' | 'sell' | 'review' | 'selling' | 'refused';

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
}: {
  readonly locale: Locale;
  readonly submissions: readonly ProductSubmission[];
  readonly offers: readonly { readonly id: string; readonly productId: string }[];
  readonly query: string;
  readonly view: string;
  readonly submitted: boolean;
  readonly approved: boolean;
}) {
  const t = productsCopy[locale];
  const offerOf = (s: ProductSubmission) =>
    s.productId ? offers.find((offer) => offer.productId === s.productId) : undefined;
  const kindOf = (s: ProductSubmission): Exclude<Views, 'all'> =>
    s.status === 'PENDING_REVIEW'
      ? 'review'
      : s.status === 'REJECTED'
        ? 'refused'
        : offerOf(s)
          ? 'selling'
          : 'sell';
  const views: readonly { view: Views; label: string }[] = [
    { view: 'all', label: lang(locale, 'Tous', 'الكل', 'All') },
    { view: 'sell', label: lang(locale, 'À mettre en vente', 'جاهزة للبيع', 'Ready to sell') },
    { view: 'review', label: lang(locale, 'En vérification', 'قيد المراجعة', 'Being checked') },
    { view: 'selling', label: lang(locale, 'En vente', 'معروضة للبيع', 'On sale') },
    { view: 'refused', label: lang(locale, 'Refusés', 'مرفوضة', 'Refused') },
  ];
  const view: Views = views.find((v) => v.view === requested)?.view ?? 'all';
  const status: Readonly<Record<Exclude<Views, 'all'>, { label: string; tone: string }>> = {
    sell: { label: lang(locale, 'Validé', 'مقبول', 'Approved'), tone: 'good' },
    review: {
      label: lang(locale, 'En vérification', 'قيد المراجعة', 'Being checked'),
      tone: 'wait',
    },
    selling: { label: lang(locale, 'En vente', 'معروض للبيع', 'On sale'), tone: 'live' },
    refused: { label: lang(locale, 'Refusé', 'مرفوض', 'Refused'), tone: 'bad' },
  };
  const shown = submissions.filter(
    (s) =>
      (view === 'all' || kindOf(s) === view) &&
      (!query ||
        [s.title.fr, s.title.ar, s.title.en ?? ''].some((title) =>
          title.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
        )),
  );
  const viewHref = (v: Views) =>
    `${href('/products', locale)}${v === 'all' ? '' : `&view=${v}`}${query ? `&q=${encodeURIComponent(query)}` : ''}`;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Mes produits', 'منتجاتي', 'My products')}</h1>
          <p>
            {lang(
              locale,
              'Proposez un produit ; une fois validé par l’équipe, mettez-le en vente en un clic.',
              'اقترح منتجًا؛ بعد موافقة الفريق، اعرضه للبيع بنقرة واحدة.',
              'Propose a product; once the team approves it, put it on sale in one click.',
            )}
          </p>
        </div>
        <div className="heading-actions">
          <Link className="button" href={href('/products/new', locale)}>
            + {t.newProduct}
          </Link>
        </div>
      </div>
      {submitted && (
        <p role="status" className="notice success">
          {t.submitted}
        </p>
      )}
      {approved && (
        <p role="status" className="notice success">
          {lang(
            locale,
            'Produit validé automatiquement : mettez-le en vente avec « Mettre en vente ».',
            'تمت الموافقة على المنتج تلقائيًا: اعرضه للبيع عبر « اعرضه للبيع ».',
            'Product approved automatically: put it on sale with “Put on sale”.',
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
        <form className="product-filters" method="get">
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
        </form>
      </div>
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
        <div className="product-cards">
          {shown.map((s) => {
            const kind = kindOf(s);
            const offer = offerOf(s);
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
                    <Package size={40} aria-hidden="true" />
                  )}
                  <span
                    className={`product-card__status product-card__status--${status[kind].tone}`}
                  >
                    {status[kind].label}
                  </span>
                </div>
                <div className="product-card__body">
                  <h2 dir="auto">{s.title.fr}</h2>
                  <p lang="ar" dir="rtl" className="product-card__ar">
                    {s.title.ar}
                  </p>
                  <p className="muted">{meta.join(' · ')}</p>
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
                    {kind === 'selling' && offer && (
                      <Link className="button secondary" href={href(`/offers/${offer.id}`, locale)}>
                        {lang(locale, 'Voir l’offre', 'عرض العرض', 'See the offer')}
                      </Link>
                    )}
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
                    {kind !== 'refused' && s.canRevise && (
                      <Link className="link-button" href={href(`/products/${s.id}/edit`, locale)}>
                        {t.edit}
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
      <p className="muted">{t.listingLimit}</p>
    </>
  );
}
