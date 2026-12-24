import { ownTracking, trackingLink } from '@atlas/contracts';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { CallShop } from '@/components/call-shop';
import { ReturnSummary } from '@/components/return-panel';
import { AdminApiError, getAdminOrder, getAdminReturn } from '@/lib/admin';
import { adminOrdersCopy, statusTone } from '@/lib/admin-orders-copy';
import {
  href,
  lang,
  localeFrom,
  localized,
  money,
  type SearchParams,
  withPack,
  withVariant,
} from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One order on the staff desk: timeline, items, buyer delivery details, shop (read-only). */
export default async function AdminOrder({
  params,
  searchParams,
}: {
  readonly params: Promise<{ sellerOrderId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ sellerOrderId }, query] = await Promise.all([params, searchParams]);
  const locale = localeFrom(query.lang);
  const t = adminOrdersCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  if (!UUID.test(sellerOrderId)) notFound();
  const result = await getAdminOrder(token, sellerOrderId)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  if (result.error instanceof AdminApiError && result.error.code === 'invalid') notFound();
  const back =
    result.data?.order.status === 'DELIVERY_FAILED'
      ? await getAdminReturn(token, sellerOrderId).catch(() => null)
      : null;
  const statusLabel = (status: string) => t.statuses[status as keyof typeof t.statuses] ?? status;
  return (
    <Shell locale={locale} currentPath="/admin/orders" signedIn>
      <p>
        <Link href={href('/admin/orders', locale)}>← {t.back}</Link>
      </p>
      {result.data === undefined ? (
        <ServiceState
          error={result.error}
          locale={locale}
          retryPath={`/admin/orders/${sellerOrderId}`}
        />
      ) : (
        (() => {
          const { order, seller, buyerEmail, late } = result.data;
          const parcelLink =
            order.shipment &&
            trackingLink(order.shipment.carrier, order.shipment.trackingReference, order.id);
          const contact = order.deliveryContact;
          return (
            <>
              <div className="page-heading">
                <div>
                  <h1>
                    {t.order} <bdi>{order.id.slice(0, 8)}</bdi>
                  </h1>
                  <p>
                    {orderDate(order.createdAt, locale)} ·{' '}
                    <Link href={href(`/admin/sellers/${seller.id}`, locale)}>{seller.name}</Link>
                  </p>
                </div>
                <div>
                  <span className={`badge badge--${statusTone(order.status)}`}>
                    {statusLabel(order.status)}
                  </span>{' '}
                  {late && <span className="badge badge--bad">{t.late}</span>}{' '}
                  {order.dataClass !== 'live' && <span className="badge">{t.test}</span>}
                </div>
              </div>
              {order.status === 'AWAITING_SELLER' && (
                <section className="panel panel--pad return-panel">
                  <h2>
                    {lang(
                      locale,
                      'La boutique n’a pas encore répondu',
                      'لم يرد المتجر بعد',
                      'The shop has not answered yet',
                    )}
                  </h2>
                  <p>
                    {t.deadline} : {orderDate(order.acceptanceDeadline, locale)}
                  </p>
                  <CallShop
                    phone={seller.phone}
                    email={seller.email}
                    order={{
                      id: order.id,
                      totalMinor: order.snapshot.totalMinor,
                      acceptanceDeadline: order.acceptanceDeadline,
                    }}
                    origin={process.env['SELLER_WEB_ORIGIN'] ?? 'https://vendeur.atlasdz.shop'}
                    locale={locale}
                  />
                </section>
              )}
              {back && (
                <section className="panel panel--pad return-panel">
                  <h2>{lang(locale, 'Retour du colis', 'إرجاع الطرد', 'Parcel return')}</h2>
                  <ReturnSummary value={back} locale={locale} />
                </section>
              )}
              <div className="admin-grid">
                <section className="panel panel--pad" aria-labelledby="order-items">
                  <h2 id="order-items" className="panel-title">
                    {t.items}
                  </h2>
                  <ul className="plain-list">
                    {order.snapshot.items.map((item, index) => (
                      <li key={`${item.offerId}-${index}`}>
                        <span>
                          {withPack(
                            withVariant(localized(item.title, locale), item.variantLabel),
                            item.packSize,
                            locale,
                          )}{' '}
                          × {item.quantity}
                        </span>
                        <bdi>{money(item.unitPriceMinor * item.quantity, locale)}</bdi>
                      </li>
                    ))}
                  </ul>
                  <dl className="kv-list">
                    <dt>{t.subtotal}</dt>
                    <dd>
                      <bdi>{money(order.snapshot.itemsSubtotalMinor, locale)}</bdi>
                    </dd>
                    <dt>{t.delivery}</dt>
                    <dd>
                      <bdi>{money(order.snapshot.shippingFeeMinor, locale)}</bdi>
                    </dd>
                    {order.snapshot.discount && (
                      <>
                        <dt>
                          {t.discount} ({order.snapshot.discount.code})
                        </dt>
                        <dd>
                          <bdi>−{money(order.snapshot.discount.amountMinor, locale)}</bdi>
                        </dd>
                      </>
                    )}
                    <dt>{t.total}</dt>
                    <dd>
                      <strong>
                        <bdi>{money(order.snapshot.totalMinor, locale)}</bdi>
                      </strong>
                    </dd>
                    {order.status === 'AWAITING_SELLER' && (
                      <>
                        <dt>{t.deadline}</dt>
                        <dd>{orderDate(order.acceptanceDeadline, locale)}</dd>
                      </>
                    )}
                    {order.rejectionReason && (
                      <>
                        <dt>{t.rejection}</dt>
                        <dd>{order.rejectionReason}</dd>
                      </>
                    )}
                  </dl>
                </section>
                <section className="panel panel--pad" aria-labelledby="order-buyer">
                  <h2 id="order-buyer" className="panel-title">
                    {t.contact}
                  </h2>
                  <dl className="kv-list">
                    {contact && (
                      <>
                        <dt>{t.buyer}</dt>
                        <dd>{contact.recipientName}</dd>
                        <dt>{t.phone}</dt>
                        <dd dir="ltr">{contact.phone}</dd>
                        <dt>{t.delivery}</dt>
                        <dd>
                          {[contact.addressLine, contact.city].filter(Boolean).join(', ') || '—'}
                        </dd>
                      </>
                    )}
                    <dt>{t.email}</dt>
                    <dd dir="ltr">{buyerEmail ?? '—'}</dd>
                    {order.shipment && (
                      <>
                        <dt>{t.shipment}</dt>
                        <dd>
                          {order.shipment.carrier}
                          {ownTracking(order.id, order.shipment) && (
                            <>
                              {' '}
                              · <span dir="ltr">{order.shipment.trackingReference}</span>
                            </>
                          )}
                          {parcelLink && (
                            <>
                              {' '}
                              ·{' '}
                              <a href={parcelLink.url} target="_blank" rel="noopener noreferrer">
                                {lang(locale, 'Suivre mon colis', 'تتبع طردي', 'Track my parcel')}
                              </a>
                            </>
                          )}
                        </dd>
                      </>
                    )}
                    {order.courierStatus && (
                      <>
                        <dt>{t.courier}</dt>
                        <dd>
                          {order.courierStatus.provider} · {order.courierStatus.status}
                        </dd>
                      </>
                    )}
                    {order.courierPickup && (
                      <>
                        <dt>{t.pickup}</dt>
                        <dd>
                          {order.courierPickup.name}
                          {order.courierPickup.address ? `, ${order.courierPickup.address}` : ''}
                        </dd>
                      </>
                    )}
                  </dl>
                  <p>
                    <Link href={href(`/admin/sellers/${seller.id}`, locale)}>{t.openShop}</Link>
                  </p>
                </section>
              </div>
              <section className="panel panel--pad" aria-labelledby="order-timeline">
                <h2 id="order-timeline" className="panel-title">
                  {t.timeline}
                </h2>
                <ol className="plain-list">
                  {order.history.map((entry) => (
                    <li key={entry.version}>
                      <strong>
                        {entry.reason === 'TRACKING_CHANGED'
                          ? lang(locale, 'Suivi mis à jour', 'تم تحديث التتبع', 'Tracking updated')
                          : statusLabel(entry.status)}
                      </strong>
                      <span>
                        {orderDate(entry.occurredAt, locale)} · {t.by[entry.attribution]}
                        {/* Reason codes are already said by the status; a seller's text is shown. */}
                        {entry.reason && !/^[A-Z_]+$/.test(entry.reason)
                          ? ` — ${entry.reason}`
                          : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            </>
          );
        })()
      )}
    </Shell>
  );
}
