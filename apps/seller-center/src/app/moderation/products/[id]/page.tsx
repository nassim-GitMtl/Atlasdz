import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect, notFound } from 'next/navigation';
import { UuidSchema } from '@atlas/contracts';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { ModerationGallery } from '@/components/moderation-gallery';
import { ProductReviewForm } from '@/components/product-forms';
import { OptionList, SpecList, written } from '@/components/product-workspace';
import { getReviewSubmission } from '@/lib/api';
import { getCategories } from '@/lib/admin';
import { AdminProductEditor } from '@/components/admin-product-editor';
import { accessToken } from '@/lib/session';
import { localAccountsEnabled } from '@/lib/security';
import { href, lang, localeFrom, localized, money, type SearchParams } from '@/lib/i18n';
import { productsCopy } from '@/lib/products-copy';

export default async function ProductInspection({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) notFound();
  const search = await searchParams;
  const locale = localeFrom(search.lang);
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await getReviewSubmission(token, id)
    .then((submission) => ({ submission, error: undefined }))
    .catch((error: unknown) => ({ submission: undefined, error }));
  const s = result.submission;
  // Staff edit everything on a published product (owner, 2026-12-11).
  const editable = s?.status === 'APPROVED' && s.productId ? s.productId : null;
  const listed = editable
    ? ((await getCategories(token).catch(() => null))?.items ?? [])
        .filter((c) => c.status === 'ACTIVE' && c.restrictionClass === 'STANDARD')
        .map((c) => ({
          id: c.id,
          title:
            locale === 'ar'
              ? c.title.ar
              : locale === 'en'
                ? (c.title.en ?? c.title.fr)
                : c.title.fr,
        }))
    : [];
  // The product's own category always stays a choice, so saving never moves it silently.
  const categories =
    s && editable && !listed.some((c) => c.id === s.category.id)
      ? [{ id: s.category.id, title: localized(s.category.title, locale) }, ...listed]
      : listed;
  const tr = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const t = productsCopy[locale];
  const photos = s
    ? [
        ...new Set(
          [
            s.imageUrl,
            ...(s.gallery ?? []).map((p) => p.url),
            ...(s.proposalPhotos ?? []).map((p) => p.url),
          ].filter((url): url is string => Boolean(url)),
        ),
      ]
    : [];
  return (
    <Shell locale={locale} currentPath="/moderation/products" signedIn local={local}>
      <Link href={href('/moderation/products', locale)}>
        {tr('Retour aux produits', 'العودة إلى المنتجات', 'Back to products')}
      </Link>
      {!s ? (
        <ServiceState
          error={result.error}
          locale={locale}
          retryPath={`/moderation/products/${id}`}
        />
      ) : (
        <>
          {search.reviewed === '1' && (
            <p role="status" className="notice success">
              {t.reviewed}
            </p>
          )}
          <div className="page-heading">
            <div>
              <h1 dir="auto">{localized(s.title, locale)}</h1>
              <p>{localized(s.category.title, locale)}</p>
            </div>
            <span
              className={`badge badge--${s.status === 'APPROVED' ? 'good' : s.status === 'REJECTED' ? 'bad' : 'wait'}`}
            >
              {t[s.status]}
            </span>
          </div>
          <div className="moderation-inspection">
            <div className="moderation-content">
              <ModerationGallery
                photos={photos}
                title={localized(s.title, locale)}
                locale={locale}
              />
              <section className="panel moderation-description">
                <h2>{tr('Contenu du produit', 'محتوى المنتج', 'Product content')}</h2>
                {written(s).map((language) => (
                  <section key={language} lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
                    <h3>{s.title[language]}</h3>
                    <p>
                      {s.description[language] ||
                        tr('Description non fournie', 'لم يُقدم وصف', 'No description supplied')}
                    </p>
                  </section>
                ))}
                <SpecList specs={s.specs} locale={locale} title={t.specsReview} />
                <OptionList variants={s.variants} locale={locale} title={t.optionsReview} />
              </section>
              {s.previous && (
                <details className="panel moderation-description">
                  <summary>{t.previous}</summary>
                  {written(s.previous).map((language) => (
                    <section key={language} lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
                      <h3>{s.previous?.title[language]}</h3>
                      <p>{s.previous?.description[language]}</p>
                    </section>
                  ))}
                  <SpecList specs={s.previous.specs} locale={locale} title={t.specsReview} />
                  <OptionList
                    variants={s.previous.variants}
                    locale={locale}
                    title={t.optionsReview}
                  />
                </details>
              )}
              {editable && categories.length > 0 && (
                <section className="panel" aria-labelledby="admin-edit-product">
                  <h2 id="admin-edit-product">
                    {tr('Modifier le produit', 'تعديل المنتج', 'Edit the product')}
                  </h2>
                  <p className="muted">
                    {tr(
                      'Vos changements sont publiés tout de suite et enregistrés au journal ; la boutique les voit dans ses produits.',
                      'تُنشر تعديلاتك فورًا وتُسجَّل في السجل؛ يراها المتجر في منتجاته.',
                      'Your changes are published at once and recorded in the audit log; the shop sees them in its products.',
                    )}
                  </p>
                  <AdminProductEditor
                    locale={locale}
                    productId={editable}
                    submission={s}
                    categories={categories}
                  />
                </section>
              )}
            </div>
            <aside className="moderation-decision">
              <section className="panel">
                <h2>{tr('Dossier de modération', 'ملف المراجعة', 'Moderation record')}</h2>
                <dl className="moderation-meta">
                  <dt>{tr('Proposition', 'المقترح', 'Submission')}</dt>
                  <dd>
                    <bdi>{s.id}</bdi>
                  </dd>
                  <dt>{tr('Version', 'الإصدار', 'Version')}</dt>
                  <dd>{s.rowVersion}</dd>
                  <dt>{tr('Vendeur', 'البائع', 'Seller')}</dt>
                  <dd>
                    <Link href={href(`/admin/sellers/${s.sellerId}`, locale)}>
                      {tr('Ouvrir le dossier vendeur', 'فتح ملف البائع', 'Open seller record')}
                    </Link>
                    <br />
                    <bdi>{s.sellerId}</bdi>
                  </dd>
                  {s.productId && (
                    <>
                      <dt>{tr('Produit catalogue', 'منتج الكتالوج', 'Catalog product')}</dt>
                      <dd>
                        <bdi>{s.productId}</bdi>
                      </dd>
                    </>
                  )}
                </dl>
                {s.initialOffer && (
                  <div className="notice">
                    <strong>{money(s.initialOffer.priceMinor, locale)}</strong>
                    <p>
                      {tr(
                        'Stock initial déclaré',
                        'المخزون الأولي المصرح به',
                        'Declared initial stock',
                      )}
                      : {s.initialOffer.availableQuantity}
                      {s.variants?.labels.length
                        ? tr(' par variante', ' لكل خيار', ' per variant')
                        : ''}
                    </p>
                    <small>
                      {tr(
                        'Valeurs déclarées à la création, pas le stock actuel.',
                        'القيم المصرح بها عند الإنشاء، وليست المخزون الحالي.',
                        'Values submitted at creation, not current stock.',
                      )}
                    </small>
                  </div>
                )}
              </section>
              <section className="panel">
                <h2>{tr('Décision', 'القرار', 'Decision')}</h2>
                {s.reviewReason && <p className="notice moderation-reason">{s.reviewReason}</p>}
                {s.status === 'PENDING_REVIEW' ? (
                  <>
                    <p>
                      {tr(
                        'Vérifiez les photos, les textes et les variantes avant de décider.',
                        'تحقق من الصور والنصوص والخيارات قبل اتخاذ القرار.',
                        'Check photos, content and variants before deciding.',
                      )}
                    </p>
                    <ProductReviewForm locale={locale} submission={s} />
                  </>
                ) : (
                  <p>
                    {tr(
                      'Décision enregistrée. Ce dossier reste consultable. Pour une intervention sur un produit publié, ouvrez le dossier vendeur.',
                      'تم تسجيل القرار. يبقى الملف متاحًا للمراجعة. لإدارة منتج منشور، افتح ملف البائع.',
                      'Decision recorded. This record remains available. To manage a published product, open the seller record.',
                    )}
                  </p>
                )}
              </section>
              <section className="panel moderation-followup">
                <h2>{tr('Actions de suivi', 'إجراءات المتابعة', 'Follow-up actions')}</h2>
                <p>
                  {tr(
                    'Les outils du dossier vendeur permettent de modifier les conditions, suspendre ou rétablir les offres et retirer un produit. Chaque action reste soumise à vos permissions.',
                    'تتيح أدوات ملف البائع تعديل الشروط وتعليق العروض أو استعادتها وإزالة منتج. تخضع كل عملية لصلاحياتك.',
                    'Seller tools let you edit terms, suspend or restore offers, and remove a product. Every action remains permission-checked.',
                  )}
                </p>
                <Link
                  className="button secondary"
                  href={`${href(`/admin/sellers/${s.sellerId}`, locale)}&tab=products`}
                >
                  {tr('Gérer les offres', 'إدارة العروض', 'Manage offers')}
                </Link>
                {s.productId && (
                  <Link
                    className="button secondary"
                    href={`${href(`/admin/sellers/${s.sellerId}`, locale)}&tab=products`}
                  >
                    {tr(
                      'Gérer le produit et les photos',
                      'إدارة المنتج والصور',
                      'Manage product and photos',
                    )}
                  </Link>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </Shell>
  );
}
