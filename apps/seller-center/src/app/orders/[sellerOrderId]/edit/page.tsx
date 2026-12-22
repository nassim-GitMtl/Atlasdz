import Link from 'next/link';
import { UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { editReasonLabel, ShopOrderForm } from '@/components/shop-order-form';
import { getOrderParcel, getSellerOrder, listOfferProducts, listOffers } from '@/lib/api';
import {
  href,
  lang,
  localeFrom,
  localized,
  money,
  withVariant,
  type SearchParams,
} from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';
import { contactEditable, itemsEditable, orderLines, orderOffers } from '@/lib/shop-order';

/** « Modifier la commande » (owner, 2026-12-22): until shipping, the address until delivery. */
export default async function EditShopOrder({
  params,
  searchParams,
}: {
  readonly params: Promise<{ sellerOrderId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { sellerOrderId } = await params;
  const locale = localeFrom((await searchParams).lang);
  if (!UuidSchema.safeParse(sellerOrderId).success) notFound();
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const path = `/orders/${sellerOrderId}`;
  const result = await Promise.all([
    getSellerOrder(token, sellerOrderId),
    listOffers(token),
    listOfferProducts(token),
    getOrderParcel(token, sellerOrderId)
      .then((data) => data.parcel)
      .catch(() => null),
  ])
    .then(([order, offers, products, parcel]) => ({
      order,
      offers: orderOffers(offers.items, products.items, locale),
      parcel,
      error: undefined,
    }))
    .catch((error: unknown) => ({ order: undefined, offers: [], parcel: null, error }));
  const order = result.order;
  const snapshot = order?.snapshot;
  return (
    <Shell locale={locale} currentPath={path} signedIn local={local}>
      <Link href={href(path, locale)}>
        ← {lang(locale, 'Commande', 'الطلب', 'Order')} <bdi>#{sellerOrderId.slice(0, 8)}</bdi>
      </Link>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Modifier la commande', 'تعديل الطلب', 'Edit the order')}</h1>
        </div>
      </div>
      {result.error || !order || !snapshot ? (
        <ServiceState error={result.error} locale={locale} retryPath={`${path}/edit`} />
      ) : !contactEditable(order) ? (
        <p className="notice">
          {lang(
            locale,
            'Cette commande est terminée : elle ne peut plus changer.',
            'هذا الطلب منتهٍ: لا يمكن تغييره بعد الآن.',
            'This order is closed: it can no longer change.',
          )}
        </p>
      ) : (
        <>
          <ShopOrderForm
            locale={locale}
            offers={result.offers}
            order={{
              id: order.id,
              version: order.version,
              lines: orderLines(order).map((line, index) => {
                const item = snapshot.items[index];
                return {
                  ...line,
                  title: item
                    ? withVariant(localized(item.title, locale), item.variantLabel)
                    : line.offerId.slice(0, 8),
                };
              }),
              discount: snapshot.shopDiscount
                ? snapshot.shopDiscount.percentOff === null
                  ? { kind: 'AMOUNT', value: snapshot.shopDiscount.amountMinor }
                  : { kind: 'PERCENT', value: snapshot.shopDiscount.percentOff }
                : null,
              feeMinor: snapshot.shippingFeeMinor,
              contact: order.deliveryContact ?? { recipientName: '', phone: '' },
              placeName: snapshot.deliveryRate
                ? `${localized(snapshot.deliveryRate.destination.name, locale)} · ${
                    snapshot.deliveryRate.mode === 'STOP_DESK'
                      ? lang(locale, 'au bureau', 'في المكتب', 'at the office')
                      : lang(locale, 'à domicile', 'إلى المنزل', 'to the door')
                  }`
                : '',
              itemsEditable: itemsEditable(order, result.parcel !== null),
            }}
          />
          {order.edits && order.edits.length > 0 && (
            <section className="form-panel shop-order__history">
              <h2>
                {lang(
                  locale,
                  'Historique des modifications',
                  'سجل التعديلات',
                  'History of changes',
                )}
              </h2>
              <ol>
                {[...order.edits].reverse().map((edit) => (
                  <li key={edit.revision}>
                    <time dateTime={edit.editedAt}>{orderDate(edit.editedAt, locale)}</time> ·{' '}
                    {editReasonLabel(locale, edit.reason)} ·{' '}
                    <bdi>
                      {money(edit.previousTotalMinor, locale)} → {money(edit.totalMinor, locale)}
                    </bdi>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </Shell>
  );
}
