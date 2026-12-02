import { liveCheckoutEnabled } from '@/lib/orders-copy';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { DeliveryRateForm } from '@/components/delivery-rate-form';
import {
  SellerApiError,
  latestRateImport,
  listCouriers,
  listDeliveryDestinations,
  listDeliveryRates,
} from '@/lib/api';
import { CourierAccounts } from '@/components/courier-forms';
import { CourierRates } from '@/components/courier-rates';
import { href, lang, localeFrom, type SearchParams, localized, intlLocale } from '@/lib/i18n';
import { deliveryCopy } from '@/lib/delivery-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';
import type { DeliveryDestination } from '@atlas/contracts';
/** Courier price imports read the courier for a few seconds per step. */
export const maxDuration = 30;

export default async function Delivery({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const t = deliveryCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  // Optional: an outage (or a team member without access) hides the courier card only.
  const couriersPromise = listCouriers(token)
    .then((data) => data.items)
    .catch(() => null);
  const result = await Promise.all([listDeliveryDestinations(token), listDeliveryRates(token)])
    .then(([destinations, rates]) => ({
      destinations: destinations.items,
      rates: rates.items,
      error: undefined,
    }))
    .catch((error: unknown) => ({ destinations: undefined, rates: undefined, error }));
  const wilayas = [
    ...new Map(
      (result.destinations ?? []).flatMap((d) =>
        d.wilaya ? [[d.wilaya.id, d.wilaya] as const] : [],
      ),
    ).values(),
  ];
  const selected =
    typeof params.wilaya === 'string' &&
    (params.wilaya === 'test' || wilayas.some((w) => w.id === params.wilaya))
      ? params.wilaya
      : (wilayas[0]?.id ?? 'test');
  const wilaya = wilayas.find((w) => w.id === selected);
  const couriers = await couriersPromise;
  // Optional too: the last courier price import, shown with the courier card.
  const rateImport =
    couriers && couriers.length > 0
      ? await latestRateImport(token)
          .then((data) => data.item)
          .catch(() => null)
      : null;
  const destinations = (result.destinations ?? []).filter((d) =>
    wilaya ? d.wilaya?.id === wilaya.id : !d.wilaya,
  );
  const query = typeof params.q === 'string' ? params.q.slice(0, 100).trim() : '';
  const normalize = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const shown = destinations.filter((d) =>
    normalize(`${d.name.fr} ${d.name.ar}`).includes(normalize(query)),
  );
  const baseRate = result.rates?.find((r) => r.destination.id === wilaya?.id);
  const baseDestination: DeliveryDestination | undefined =
    wilaya && destinations[0]
      ? {
          ...wilaya,
          datasetVersionId: destinations[0].datasetVersionId,
          dataClass: 'reference',
          kind: 'WILAYA',
        }
      : undefined;
  const activeCommunes = (result.destinations ?? []).filter((destination) => {
    const rate = result.rates?.find((item) => item.destination.id === destination.id);
    if (!rate) return false;
    if (!rate.useWilayaRate) return rate.enabled;
    return Boolean(
      result.rates?.find((item) => item.destination.id === destination.wilaya?.id && item.enabled),
    );
  }).length;
  return (
    <Shell locale={locale} currentPath="/delivery" signedIn local={local}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{lang(locale, 'Couverture', 'التغطية', 'Coverage')}</span>
          <h1>{t.title}</h1>
          <p>{t.body}</p>
        </div>
      </div>
      <p className="notice delivery-rule" role="note">
        <strong>
          {lang(
            locale,
            'Toutes les communes sont désactivées par défaut.',
            'كل البلديات معطّلة افتراضيًا.',
            'All communes are disabled by default.',
          )}
        </strong>{' '}
        {lang(
          locale,
          'Une commune devient commandable uniquement après son activation avec un tarif valide.',
          'لا تصبح البلدية متاحة للطلب إلا بعد تفعيلها بسعر صالح.',
          'A commune becomes orderable only after it is activated with a valid rate.',
        )}
      </p>
      <div
        className="delivery-stats"
        aria-label={lang(locale, 'Résumé de la couverture', 'ملخص التغطية', 'Coverage summary')}
      >
        <div>
          <span>{lang(locale, 'Communes actives', 'البلديات النشطة', 'Active communes')}</span>
          <strong>{activeCommunes}</strong>
        </div>
        <div>
          <span>{lang(locale, 'Désactivées', 'معطّلة', 'Disabled')}</span>
          <strong>
            {Math.max(
              0,
              (result.destinations ?? []).filter((d) => d.wilaya).length - activeCommunes,
            )}
          </strong>
        </div>
        <div>
          <span>{lang(locale, 'Wilayas', 'الولايات', 'Wilayas')}</span>
          <strong>{wilayas.length}</strong>
        </div>
      </div>
      <details className="delivery-secondary">
        <summary>
          {lang(
            locale,
            'Transporteurs et import de tarifs',
            'الناقلون واستيراد الأسعار',
            'Couriers and rate imports',
          )}
        </summary>
        <p className="notice">{liveCheckoutEnabled() ? t.liveNotice : t.notice}</p>
        {couriers && (
          <CourierAccounts
            accounts={couriers}
            wilayas={wilayas
              .filter((w) => /^[0-9]{2}$/.test(w.code))
              .map((w) => ({ code: w.code, name: localized(w.name, locale) }))}
            locale={locale}
          />
        )}
        {couriers && couriers.length > 0 && (
          <CourierRates
            locale={locale}
            couriers={couriers.map((c) => ({ provider: c.provider, host: c.host ?? null }))}
            wilayas={wilayas
              .filter((w) => /^[0-9]{2}$/.test(w.code))
              .map((w) => ({ code: w.code, name: localized(w.name, locale) }))}
            initial={rateImport}
          />
        )}
      </details>
      {result.destinations ? (
        <section className="delivery-workspace">
          {result.destinations.length === 0 && <p role="status">{t.missing}</p>}
          <aside className="delivery-sidebar">
            <h2>
              {lang(locale, 'Wilayas et communes', 'الولايات والبلديات', 'Wilayas and communes')}
            </h2>
            <form method="get" className="delivery-filter">
              <input type="hidden" name="lang" value={locale} />
              <label htmlFor="delivery-wilaya">{t.wilaya}</label>
              <select id="delivery-wilaya" name="wilaya" defaultValue={selected}>
                {wilayas.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {localized(w.name, locale)}
                  </option>
                ))}
                {result.destinations.some((d) => !d.wilaya) && (
                  <option value="test">{t.testLocations}</option>
                )}
              </select>
              <label htmlFor="delivery-search">{t.search}</label>
              <input
                id="delivery-search"
                name="q"
                type="search"
                maxLength={100}
                defaultValue={query}
              />
              <button className="button" type="submit">
                {t.show}
              </button>
            </form>
          </aside>
          <div className="delivery-main">
            <div className="panel-head">
              <div>
                <h2>
                  {wilaya ? `${wilaya.code} — ${localized(wilaya.name, locale)}` : t.testLocations}
                </h2>
                <span>
                  {destinations.length} {t.communes}
                </span>
              </div>
            </div>
            {baseDestination && (
              <details className="base-rate-panel">
                <summary>{t.baseRate}</summary>
                <p>
                  {lang(
                    locale,
                    'Ce tarif ne couvre que les communes que vous activez explicitement.',
                    'لا يشمل هذا السعر إلا البلديات التي تفعّلها صراحةً.',
                    'This rate covers only communes you explicitly activate.',
                  )}
                </p>
                <DeliveryRateForm
                  key={baseDestination.id}
                  destination={baseDestination}
                  rate={baseRate}
                  locale={locale}
                />
              </details>
            )}
            {shown.length === 0 && (
              <p className="panel-empty" role="status">
                {t.noResults}
              </p>
            )}
            <div className="delivery-table" role="list">
              {shown.map((destination) => {
                const rate = result.rates.find((r) => r.destination.id === destination.id);
                const inherited = Boolean(destination.wilaya && rate?.useWilayaRate);
                const effective = inherited ? baseRate : rate;
                return (
                  <details className="delivery-row" key={destination.id} role="listitem">
                    <summary>
                      <strong>{localized(destination.name, locale)}</strong>
                      <span className={`badge ${effective?.enabled ? 'badge--good' : ''}`}>
                        {effective?.enabled ? t.active : t.inactive}
                      </span>
                      <span className="delivery-row__rate">
                        {effective?.enabled ? (
                          <>
                            {new Intl.NumberFormat(intlLocale(locale), {
                              style: 'currency',
                              currency: 'DZD',
                            }).format(effective.shippingFeeMinor / 100)}
                            {effective.deliveryDays &&
                              ` · ${t.daysShort(effective.deliveryDays.min, effective.deliveryDays.max)}`}
                          </>
                        ) : (
                          '—'
                        )}
                      </span>
                      <span className="delivery-row__action">{t.configure}</span>
                    </summary>
                    <div className="delivery-row__form">
                      <DeliveryRateForm
                        key={destination.id}
                        destination={destination}
                        rate={rate}
                        baseRate={baseRate}
                        locale={locale}
                      />
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        </section>
      ) : result.error instanceof SellerApiError && result.error.reason === 'CHECKOUT_DISABLED' ? (
        // Not an outage: this copy runs with orders switched off (e.g. the online test copy).
        <p className="notice" role="status">
          {lang(
            locale,
            'Les tarifs de livraison ne sont pas réglables sur cette copie : les commandes y sont désactivées. Ils le seront sur la plateforme ouverte.',
            'لا يمكن ضبط أسعار التوصيل في هذه النسخة: الطلبات معطّلة فيها. ستكون متاحة في المنصة المفتوحة.',
            'Delivery rates cannot be set on this copy: orders are switched off here. They will be on the open platform.',
          )}
        </p>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/delivery" />
      )}
    </Shell>
  );
}
