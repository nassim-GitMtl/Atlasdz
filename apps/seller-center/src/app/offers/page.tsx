import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listOffers, listOfferProducts } from '@/lib/api';
import { sellerAccount } from '@/lib/auth';
import {
  copy,
  href,
  localeFrom,
  money,
  type SearchParams,
  localized,
  lang,
  intlLocale,
  withVariant,
} from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

export default async function Offers({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const t = copy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  // A shop on holiday is reminded here (optional: an outage only hides the reminder).
  const holidayUntil = await sellerAccount(token)
    .then((account) => account.holidayUntil ?? null)
    .catch(() => null);
  const result = await Promise.all([listOffers(token), listOfferProducts(token)])
    .then(([offers, products]) => ({
      offers: offers.items,
      products: products.items,
      error: undefined,
    }))
    .catch((error: unknown) => ({ offers: [], products: [], error }));
  return (
    <Shell locale={locale} currentPath="/offers" signedIn local={local}>
      {result.error ? (
        <ServiceState error={result.error} locale={locale} retryPath="/offers" />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <span className="eyebrow">{t.workspace}</span>
              <h1>{t.offerTitle}</h1>
              <p>{t.offerBody}</p>
            </div>
            <div className="heading-actions">
              {result.offers.length > 0 && (
                <Link className="button secondary" href={href('/offers/quick', locale)}>
                  {lang(locale, 'Mise à jour rapide', 'تحديث سريع', 'Quick update')}
                </Link>
              )}
              {result.offers.length > 0 && (
                <a className="button secondary" href="/offers/export" download>
                  {lang(locale, 'Exporter (CSV)', 'تصدير (CSV)', 'Export (CSV)')}
                </a>
              )}
              <Link className="button" href={href('/offers/new', locale)}>
                <span aria-hidden="true">＋</span>
                {t.newOffer}
              </Link>
            </div>
          </div>
          {holidayUntil && (
            <p role="status" className="notice">
              {lang(
                locale,
                'Mode congé : vos offres sont masquées jusqu’au ',
                'وضع العطلة: عروضك مخفية حتى ',
                'Holiday mode: your offers are hidden until ',
              )}
              {new Date(holidayUntil).toLocaleDateString(intlLocale(locale), {
                dateStyle: 'long',
                timeZone: 'Africa/Algiers',
              })}
              .{' '}
              <Link href={href('/account', locale)}>
                {lang(locale, 'Rouvrir', 'إعادة الفتح', 'Reopen')}
              </Link>
            </p>
          )}
          {params.created === '1' && (
            <p role="status" className="notice success">
              {t.submitted}
            </p>
          )}
          {params.updated === '1' && (
            <p role="status" className="notice success">
              {t.updatedOffer}
            </p>
          )}
          <div className="stats">
            <div className="stat">
              <span>{t.total}</span>
              <strong>{result.offers.length}</strong>
            </div>
            <div className="stat">
              <span>{t.live}</span>
              <strong>{result.offers.filter((offer) => offer.status === 'APPROVED').length}</strong>
            </div>
            <div className="stat">
              <span>{t.pending}</span>
              <strong>
                {result.offers.filter((offer) => offer.status === 'PENDING_REVIEW').length}
              </strong>
            </div>
          </div>
          <section className="offers-panel">
            <div className="panel-heading">
              <h2>{t.offers}</h2>
              <span className="count-pill">{result.offers.length}</span>
            </div>
            {result.offers.length === 0 ? (
              <div className="empty-state">
                <span className="empty-icon" aria-hidden="true">
                  ＋
                </span>
                <h2>{t.empty}</h2>
                <p>{t.emptyBody}</p>
                <Link className="button" href={href('/offers/new', locale)}>
                  {t.newOffer}
                </Link>
              </div>
            ) : (
              <div className="offer-list">
                {result.offers.map((offer) => {
                  const product = result.products.find((item) => item.id === offer.productId);
                  return (
                    <article className="offer-row" key={offer.id}>
                      <div className="product-marker" aria-hidden="true">
                        {localized(product?.title, locale)?.slice(0, 1) ?? 'A'}
                      </div>
                      <div className="offer-identity">
                        <h3>
                          {withVariant(
                            localized(product?.title, locale) ?? offer.productId,
                            offer.variantLabel,
                          )}
                        </h3>
                        <span
                          className={`badge ${offer.status === 'APPROVED' ? 'approved' : offer.status === 'REJECTED' ? 'badge--bad' : ''}`}
                        >
                          {t[offer.status]}
                        </span>
                        {offer.promotion && (
                          <small className="promo-note">
                            {lang(locale, 'Promotion : ', 'تخفيض: ', 'Sale: ')}
                            {money(offer.promotion.priceMinor, locale)} ·{' '}
                            {new Date(offer.promotion.endsAt).toLocaleDateString(
                              intlLocale(locale),
                              { timeZone: 'Africa/Algiers' },
                            )}
                          </small>
                        )}
                        {offer.waitingCustomers ? (
                          <small className="waiting-note">
                            {lang(
                              locale,
                              `${offer.waitingCustomers} client(s) attendent son retour en stock`,
                              `${offer.waitingCustomers} زبون ينتظر عودته إلى المخزون`,
                              `${offer.waitingCustomers} customer(s) waiting for it to be back`,
                            )}
                          </small>
                        ) : null}
                        {offer.status === 'REJECTED' && offer.rejectionReason && (
                          <small className="reject-reason">{offer.rejectionReason}</small>
                        )}
                        <small className="mono">{offer.id}</small>
                        <Link href={href(`/offers/${offer.id}`, locale)}>{t.editOffer}</Link>
                      </div>
                      <dl className="offer-numbers">
                        <div>
                          <dt>{t.price}</dt>
                          <dd>{money(offer.priceMinor, locale)}</dd>
                        </div>
                        <div>
                          <dt>{t.stock}</dt>
                          <dd>
                            {offer.availableQuantity} <small>{t.units}</small>
                          </dd>
                        </div>
                        <div>
                          <dt>{t.handling}</dt>
                          <dd>
                            {offer.handlingDays} <small>{t.days}</small>
                            {offer.preorder && (
                              <small className="badge">
                                {t.preorder} · {offer.preorder.minDays}–{offer.preorder.maxDays}{' '}
                                {t.days}
                              </small>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t.delivery}</dt>
                          <dd>
                            {offer.deliveryFeeMinor
                              ? money(offer.deliveryFeeMinor, locale)
                              : t.free}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
