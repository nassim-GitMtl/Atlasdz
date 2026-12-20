import { AirplaneTilt } from '@phosphor-icons/react/dist/ssr';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { MicroImportDecision } from '@/components/micro-import-decision';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getMicroImportProfiles } from '@/lib/admin';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

/** Admin › Micro-importation: shops' documents to verify (decree 25-170). */
export default async function MicroImportAdmin({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await getMicroImportProfiles(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  const waiting = result.items?.filter((item) => item.status === 'PENDING') ?? [];
  const decided = result.items?.filter((item) => item.status !== 'PENDING') ?? [];
  return (
    <Shell locale={locale} currentPath="/admin/micro-import" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Micro-importation', 'الاستيراد المصغّر', 'Micro-importation')}</h1>
          <p>
            {lang(
              locale,
              'Comparez la carte auto-entrepreneur avec les numéros déclarés avant de vérifier. Le badge n’apparaît qu’après votre vérification.',
              'قارن بطاقة المقاول الذاتي بالأرقام المصرّح بها قبل التحقق. لا تظهر الشارة إلا بعد تحققك.',
              'Compare the auto-entrepreneur card with the declared numbers before verifying. The badge only shows after you verify.',
            )}
          </p>
        </div>
      </div>
      {!result.items ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/micro-import" />
      ) : (
        <>
          <h2 className="micro-import-heading">
            {lang(locale, 'Profils à vérifier', 'ملفات للتحقق', 'Profiles to verify')} (
            {waiting.length})
          </h2>
          {waiting.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon={AirplaneTilt}
                title={lang(locale, 'Rien à vérifier.', 'لا شيء للتحقق.', 'Nothing to verify.')}
              />
            </section>
          ) : (
            waiting.map((item) => (
              <section className="panel panel--pad profile-change" key={item.sellerId}>
                <div className="panel-head">
                  <h2>{item.name}</h2>
                  {item.submittedAt && (
                    <small>
                      {lang(locale, 'Envoyé le', 'أُرسل في', 'Sent on')}{' '}
                      {orderDate(item.submittedAt, locale)}
                    </small>
                  )}
                </div>
                <dl className="micro-import-facts">
                  <dt>{lang(locale, 'Carte', 'البطاقة', 'Card')}</dt>
                  <dd>{item.cardNumber}</dd>
                  <dt>NIF</dt>
                  <dd>{item.taxId}</dd>
                  <dt>{lang(locale, 'Autorisation', 'الرخصة', 'Authorisation')}</dt>
                  <dd>{item.authorisation}</dd>
                  <dt>BEA</dt>
                  <dd>•••• {item.beaLast4}</dd>
                </dl>
                <p>
                  <a
                    href={`/admin/micro-import/photo/${item.sellerId}`}
                    target="_blank"
                    rel="noopener"
                  >
                    {lang(
                      locale,
                      'Voir la photo de la carte',
                      'عرض صورة البطاقة',
                      'See the card photo',
                    )}{' '}
                    ↗
                  </a>
                </p>
                <MicroImportDecision sellerId={item.sellerId} locale={locale} />
              </section>
            ))
          )}
          {decided.length > 0 && (
            <section className="panel panel--pad">
              <h2>{lang(locale, 'Déjà décidés', 'تم البت فيها', 'Already decided')}</h2>
              <ul className="micro-import-decided">
                {decided.map((item) => (
                  <li key={item.sellerId}>
                    <strong>{item.name}</strong>{' '}
                    <span
                      className={`badge ${item.status === 'VERIFIED' ? 'badge--good' : 'badge--bad'}`}
                    >
                      {item.status === 'VERIFIED'
                        ? lang(locale, 'Vérifié', 'موثَّق', 'Verified')
                        : lang(locale, 'Refusé', 'مرفوض', 'Refused')}
                    </span>
                    {item.decidedAt && <small> {orderDate(item.decidedAt, locale)}</small>}
                    {item.status === 'REFUSED' && item.reason && <small> « {item.reason} »</small>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Shell>
  );
}
