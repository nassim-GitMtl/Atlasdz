import { Storefront } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EmptyState } from '@/components/status-badge';
import { SellerReviewForm } from '@/components/auth-forms';
import { legalCopy } from '@/lib/legal';
import { sellerLegalRequired } from '@/lib/seller-legal';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listSellerApplications } from '@/lib/auth';
import { authCopy } from '@/lib/auth-copy';
import { href, lang, localeFrom, type SearchParams, intlLocale } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

export default async function SellerApplications({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const t = authCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await listSellerApplications(token).catch((error: unknown) => ({ error }));
  const items = 'error' in result ? [] : result.items;
  // The file being read: the one asked for, else the first waiting.
  const selected = items.find((seller) => seller.sellerId === params.id) ?? items[0];
  const day = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium' });
  // Legal identity and document checks: only when switched on (lib/seller-legal.ts).
  const legalOn = sellerLegalRequired();
  const complete = lang(locale, 'Dossier complet', 'ملف كامل', 'Complete file');
  const missing = lang(
    locale,
    'Identité légale manquante',
    'الهوية القانونية ناقصة',
    'Legal identity missing',
  );
  const pending = lang(locale, 'En attente', 'قيد المراجعة', 'Pending review');
  const about = lang(locale, 'Présentation', 'التعريف', 'About');
  const legalTitle = lang(
    locale,
    'Identité légale (loi 18-05)',
    'الهوية القانونية (القانون 18-05)',
    'Legal identity (law 18-05)',
  );
  return (
    <Shell locale={locale} currentPath="/moderation/sellers" signedIn>
      {'error' in result ? (
        <ServiceState error={result.error} locale={locale} retryPath="/moderation/sellers" />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h1>
                {t.sellersTitle}
                <span className="page-count">{result.items.length}</span>
              </h1>
              <p>{t.sellersBody}</p>
            </div>
          </div>
          {params.reviewed === '1' && (
            <p role="status" className="notice success">
              {t.reviewed}
            </p>
          )}
          {result.items.length === 0 || !selected ? (
            <section className="panel">
              <EmptyState icon={Storefront} title={t.noSellers} />
            </section>
          ) : (
            <div className="queue-split">
              <ul className="queue-list" aria-label={t.sellersTitle}>
                {result.items.map((seller) => (
                  <li key={seller.sellerId}>
                    <Link
                      href={`${href('/moderation/sellers', locale)}&id=${seller.sellerId}#seller-file`}
                      aria-current={seller.sellerId === selected.sellerId ? 'true' : undefined}
                    >
                      <span className="row-top">
                        <strong>{seller.name}</strong>
                        <small>{day.format(new Date(seller.createdAt))}</small>
                      </span>
                      <small dir="ltr">{seller.email}</small>
                      {legalOn && (
                        <span className={`badge badge--${seller.legal ? 'good' : 'bad'}`}>
                          {seller.legal ? complete : missing}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              <article className="panel" aria-labelledby="seller-file">
                <header className="file-head">
                  <span className="entity">
                    <span className="entity-mark" aria-hidden="true">
                      {selected.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span>
                      <h2 id="seller-file">{selected.name}</h2>
                      <p dir="ltr">
                        {selected.email} · /{selected.slug} ·{' '}
                        {day.format(new Date(selected.createdAt))}
                      </p>
                    </span>
                  </span>
                  <span className="badge badge--wait">{pending}</span>
                </header>
                <div className="file-grid">
                  <section aria-labelledby="seller-about">
                    <h3 id="seller-about">{about}</h3>
                    <p lang="fr" dir="ltr">
                      {selected.descriptionFr}
                    </p>
                    <p lang="ar" dir="rtl">
                      {selected.descriptionAr}
                    </p>
                  </section>
                  {legalOn && (
                    <section aria-labelledby="seller-legal">
                      <h3 id="seller-legal">{legalTitle}</h3>
                      {selected.legal ? (
                        <dl className="kv-list">
                          <dt>{legalCopy[locale].legalName}</dt>
                          <dd>{selected.legal.legalName}</dd>
                          <dt>{legalCopy[locale][selected.legal.registerKind]}</dt>
                          <dd dir="ltr">{selected.legal.registerNumber}</dd>
                          <dt>NIF</dt>
                          <dd dir="ltr">{selected.legal.taxId}</dd>
                          <dt>{legalCopy[locale].address}</dt>
                          <dd>{selected.legal.address}</dd>
                          <dt>{legalCopy[locale].phone}</dt>
                          <dd dir="ltr">{selected.legal.phone}</dd>
                          <dt>{legalCopy[locale].email}</dt>
                          <dd dir="ltr">{selected.legal.email}</dd>
                        </dl>
                      ) : (
                        <p className="notice error">
                          {lang(
                            locale,
                            'Identité légale non renseignée (loi 18-05) : la validation est impossible tant que le vendeur ne l’a pas complétée dans « Statut de la boutique ». Vous pouvez refuser avec un motif.',
                            'الهوية القانونية غير مكتملة (القانون 18-05): لا يمكن القبول حتى يكملها البائع في «حالة المتجر». يمكنك الرفض مع ذكر السبب.',
                            'Legal identity missing (law 18-05): approval is impossible until the seller completes it under “Shop status”. You can refuse with a reason.',
                          )}
                        </p>
                      )}
                    </section>
                  )}
                </div>
                <div className="file-body">
                  <SellerReviewForm
                    key={selected.sellerId}
                    locale={locale}
                    sellerId={selected.sellerId}
                    checks={legalOn}
                  />
                </div>
              </article>
            </div>
          )}
        </>
      )}
    </Shell>
  );
}
