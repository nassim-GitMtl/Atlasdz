import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  ConnectCourierForm,
  CourierEnabledForm,
  CourierRefreshForm,
  CourierRemoveForm,
  DeliveryFeesForm,
} from '@/components/delivery-admin-forms';
import { DeliveryTabs } from '@/components/delivery-tabs';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getPlatformCouriers } from '@/lib/admin';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

/** Admin › Livraison › Transporteurs (approved canvas MoS7GT6tssXtYbMmMePeVo). */
export default async function DeliveryCouriers({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await getPlatformCouriers(token)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const data = result.data;
  return (
    <Shell locale={locale} currentPath="/admin/delivery" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Transporteurs', 'الناقلون', 'Couriers')}</h1>
          <p>
            {lang(
              locale,
              'Les comptes de référence Atlas DZ chez chaque transporteur (grille des prix). Les clients voient les transporteurs reliés par chaque boutique, à ses prix : c’est la boutique qui encaisse.',
              'حسابات Atlas DZ المرجعية لدى كل ناقل (شبكة الأسعار). يرى الزبائن الناقلين الذين ربطهم كل متجر بأسعاره: المتجر هو من يحصّل.',
              'Atlas DZ’s reference accounts at each courier (price grid). Customers see the couriers each shop connected, at its prices: the shop collects.',
            )}
          </p>
        </div>
        <DeliveryTabs locale={locale} current="couriers" />
      </div>
      {!data ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/delivery" />
      ) : (
        <>
          {data.pickupWilayas === 0 && (
            <p className="notice" role="note">
              {lang(
                locale,
                'Aucune boutique n’a encore indiqué sa commune d’expédition : les prix ne peuvent être lus qu’à partir de la wilaya d’une boutique (Seller Center › Livraison).',
                'لم يحدد أي متجر بلدية الشحن بعد: لا تُقرأ الأسعار إلا انطلاقًا من ولاية متجر (فضاء البائع › التوصيل).',
                'No shop has set its pickup commune yet: prices can only be read from a shop’s wilaya (Seller Center › Delivery).',
              )}
            </p>
          )}
          <section className="panel">
            {data.accounts.length === 0 ? (
              <p className="panel-empty">
                {lang(
                  locale,
                  'Aucun transporteur connecté. Connectez le premier ci-dessous.',
                  'لا يوجد ناقل مربوط. اربط الأول أدناه.',
                  'No courier connected. Connect the first one below.',
                )}
              </p>
            ) : (
              <div
                className="table-scroll"
                tabIndex={0}
                role="region"
                aria-label={lang(locale, 'Transporteurs', 'الناقلون', 'Couriers')}
              >
                <table className="data-table delivery-couriers">
                  <thead>
                    <tr>
                      <th scope="col">{lang(locale, 'Transporteur', 'الناقل', 'Courier')}</th>
                      <th scope="col">{lang(locale, 'Compte', 'الحساب', 'Account')}</th>
                      <th scope="col" className="num">
                        {lang(locale, 'Couverture', 'التغطية', 'Coverage')}
                      </th>
                      <th scope="col">
                        {lang(locale, 'Dernière lecture', 'آخر قراءة', 'Last read')}
                      </th>
                      <th scope="col">{lang(locale, 'Clients', 'الزبائن', 'Customers')}</th>
                      <th scope="col" className="num">
                        {lang(locale, 'Actions', 'إجراءات', 'Actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.accounts.map((account) => (
                      <tr key={account.id}>
                        <td>
                          <span className="courier-cell">
                            <strong>{account.name}</strong>
                            <small>
                              {account.provider === 'ecotrack'
                                ? `${account.host} · ${lang(locale, 'prix par wilaya', 'سعر لكل ولاية', 'price per wilaya')}`
                                : lang(
                                    locale,
                                    'Prix par commune · bureaux',
                                    'سعر لكل بلدية · مكاتب',
                                    'Price per commune · offices',
                                  )}
                            </small>
                          </span>
                        </td>
                        <td>
                          {account.status === 'FAILED' ? (
                            <span className="badge badge--bad" title={account.failure ?? undefined}>
                              {lang(locale, 'Échec', 'فشل', 'Failed')}
                            </span>
                          ) : account.reading ? (
                            <span className="badge badge--wait">
                              {lang(locale, 'Lecture en cours', 'جارٍ القراءة', 'Reading')}
                            </span>
                          ) : (
                            <span className="badge badge--good">
                              {lang(locale, 'Connecté', 'مربوط', 'Connected')}
                            </span>
                          )}
                          {account.failure && (
                            <small className="courier-failure">{account.failure}</small>
                          )}
                        </td>
                        <td className="num">
                          {account.provider === 'ecotrack'
                            ? lang(
                                locale,
                                `${account.wilayas} wilayas`,
                                `${account.wilayas} ولاية`,
                                `${account.wilayas} wilayas`,
                              )
                            : lang(
                                locale,
                                `${account.communes} communes · ${account.desks} bureaux`,
                                `${account.communes} بلدية · ${account.desks} مكتب`,
                                `${account.communes} communes · ${account.desks} offices`,
                              )}
                        </td>
                        <td>{account.syncedAt ? orderDate(account.syncedAt, locale) : '—'}</td>
                        <td>
                          {account.enabled ? (
                            <span className="badge badge--good">
                              {lang(locale, 'Proposé', 'معروض', 'Offered')}
                            </span>
                          ) : (
                            <span className="badge badge--plain">
                              {lang(locale, 'Non proposé', 'غير معروض', 'Not offered')}
                            </span>
                          )}
                        </td>
                        <td className="num">
                          <span className="courier-actions">
                            <CourierEnabledForm
                              id={account.id}
                              enabled={account.enabled}
                              locale={locale}
                            />
                            <CourierRefreshForm id={account.id} locale={locale} />
                            <CourierRemoveForm id={account.id} locale={locale} />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <div className="delivery-panels">
            <section className="panel panel--pad" aria-labelledby="connect-courier">
              <h2 id="connect-courier">
                {lang(locale, 'Connecter un transporteur', 'ربط ناقل', 'Connect a courier')}
              </h2>
              <ConnectCourierForm locale={locale} />
            </section>
            <section className="panel panel--pad" aria-labelledby="delivery-fees">
              <h2 id="delivery-fees">
                {lang(
                  locale,
                  'Prix affichés aux clients',
                  'الأسعار المعروضة للزبائن',
                  'Prices shown to customers',
                )}
              </h2>
              <DeliveryFeesForm locale={locale} fees={data.fees} />
            </section>
          </div>
        </>
      )}
    </Shell>
  );
}
