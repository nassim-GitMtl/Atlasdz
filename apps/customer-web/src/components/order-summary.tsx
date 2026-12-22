import { ProductPhoto } from './product-photo';
import Link from 'next/link';
import type { DeliveryContact, SellerOrderSnapshot } from '@atlas/contracts';
import { formatMoney } from '@/lib/catalog-view';
import { localizedHref, type Locale, contentLocale, lang, withPack, withVariant } from '@/lib/i18n';
import { OrderApiError } from '@/lib/orders-api';
import { liveCheckoutEnabled, orderText } from '@/lib/orders-copy';
import { preorderCopy, preorderDates, preorderText } from '@/lib/preorder';
export function DeliveryContactSummary({
  contact,
  locale,
}: {
  readonly contact?: DeliveryContact | undefined;
  readonly locale: Locale;
}) {
  const t = orderText(locale, liveCheckoutEnabled());
  return (
    <section className="order-card delivery-contact-summary">
      <h2>{t.deliveryContact}</h2>
      {contact ? (
        <dl>
          {(['recipientName', 'phone', 'addressLine', 'city', 'note'] as const)
            .filter((field) => contact[field])
            .map((field) => (
              <div key={field}>
                <dt>{field === 'note' ? t.noteShown : t[field]}</dt>
                <dd>
                  <bdi dir={field === 'phone' ? 'ltr' : 'auto'}>{contact[field]}</bdi>
                </dd>
              </div>
            ))}
        </dl>
      ) : (
        <p>{t.contactMissing}</p>
      )}
    </section>
  );
}
export function SellerSummary({
  snapshot,
  locale,
  placedAt,
}: {
  readonly snapshot: SellerOrderSnapshot;
  readonly locale: Locale;
  /** Order date: pre-order items then show estimated delivery dates. */
  readonly placedAt?: string;
}) {
  const t = orderText(locale, liveCheckoutEnabled());
  return (
    <>
      <h2>{snapshot.sellerName}</h2>
      {snapshot.deliveryRate && (
        <>
          <p>
            {t.destination}: {snapshot.deliveryRate.destination.name[contentLocale(locale)]}
          </p>
          {snapshot.courier ? (
            <p className="stop-desk-mode">
              {snapshot.courier.desk
                ? lang(
                    locale,
                    `Livré par ${snapshot.courier.name}, à retirer au bureau : ${snapshot.courier.desk.name}${snapshot.courier.desk.address ? `, ${snapshot.courier.desk.address}` : ''}.`,
                    `يوصله ${snapshot.courier.name}، الاستلام من المكتب: ${snapshot.courier.desk.name}${snapshot.courier.desk.address ? `، ${snapshot.courier.desk.address}` : ''}.`,
                    `Delivered by ${snapshot.courier.name}, to collect at the office: ${snapshot.courier.desk.name}${snapshot.courier.desk.address ? `, ${snapshot.courier.desk.address}` : ''}.`,
                  )
                : lang(
                    locale,
                    `Livré à domicile par ${snapshot.courier.name}.`,
                    `يوصله ${snapshot.courier.name} إلى المنزل.`,
                    `Delivered to your door by ${snapshot.courier.name}.`,
                  )}
            </p>
          ) : snapshot.deliveryRate.desk ? (
            // The office the customer picked (livraison simple, 2026-12-22).
            <p className="stop-desk-mode">
              {lang(
                locale,
                `À retirer au bureau : ${snapshot.deliveryRate.desk.name}${snapshot.deliveryRate.desk.address ? `, ${snapshot.deliveryRate.desk.address}` : ''}.`,
                `الاستلام من المكتب: ${snapshot.deliveryRate.desk.name}${snapshot.deliveryRate.desk.address ? `، ${snapshot.deliveryRate.desk.address}` : ''}.`,
                `To collect at the office: ${snapshot.deliveryRate.desk.name}${snapshot.deliveryRate.desk.address ? `, ${snapshot.deliveryRate.desk.address}` : ''}.`,
              )}
            </p>
          ) : (
            snapshot.deliveryRate.mode === 'STOP_DESK' && (
              <p className="stop-desk-mode">
                {lang(
                  locale,
                  'Retrait au bureau du transporteur dans votre wilaya (stop desk) : le vendeur vous indique le bureau.',
                  'الاستلام من مكتب شركة التوصيل في ولايتك (stop desk): يُعلمك البائع بالمكتب.',
                  'Pickup at the courier office in your wilaya (stop desk): the seller tells you which office.',
                )}
              </p>
            )
          )}
          <p>
            {t.codCollector}:{' '}
            {snapshot.deliveryRate.codCollector === 'SELLER' ? t.codSeller : t.codCourier}
          </p>
        </>
      )}
      <ul className="order-items">
        {snapshot.items.map((item) => (
          <li key={item.offerId}>
            <ProductPhoto src={item.imageUrl} width={72} height={72} alt="" />
            <div>
              <h3>
                {withPack(
                  withVariant(item.title[contentLocale(locale)], item.variantLabel),
                  item.packSize,
                  locale,
                )}
              </h3>
              <p>
                {t.quantity}: {item.quantity} · {t.unit}:{' '}
                <bdi>{formatMoney(item.unitPriceMinor, locale)}</bdi>
              </p>
              {item.preorder ? (
                <p className="preorder-note">
                  <strong className="preorder-badge">{preorderCopy[locale].badge}</strong>{' '}
                  {placedAt
                    ? preorderDates(placedAt, item.preorder, locale)
                    : preorderText(item.preorder, locale)}
                </p>
              ) : (
                <p>
                  {t.handling}: {item.handlingDays}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <dl className="order-totals">
        <div>
          <dt>{t.subtotal}</dt>
          <dd>
            <bdi>{formatMoney(snapshot.itemsSubtotalMinor, locale)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t.shipping}</dt>
          <dd>
            {snapshot.freeShipping ? (
              lang(locale, 'Gratuite', 'مجاني', 'Free')
            ) : (
              <bdi>{formatMoney(snapshot.shippingFeeMinor, locale)}</bdi>
            )}
          </dd>
        </div>
        {snapshot.discount && (
          <div className="order-totals__discount">
            <dt>
              {t.discount}{' '}
              {snapshot.discount.automatic ? (
                lang(locale, 'automatique', 'تلقائي', 'automatic')
              ) : (
                <bdi dir="ltr">{snapshot.discount.code}</bdi>
              )}
              {snapshot.discount.percentOff !== null && ` (−${snapshot.discount.percentOff} %)`}
            </dt>
            <dd>
              <bdi>−{formatMoney(snapshot.discount.amountMinor, locale)}</bdi>
            </dd>
          </div>
        )}
        <div>
          <dt>{t.total}</dt>
          <dd>
            <bdi>{formatMoney(snapshot.totalMinor, locale)}</bdi>
          </dd>
        </div>
      </dl>
    </>
  );
}
export function OrderError({
  error,
  locale,
  path,
}: {
  readonly error: unknown;
  readonly locale: Locale;
  readonly path: string;
}) {
  const t = orderText(locale, liveCheckoutEnabled());
  const code = error instanceof OrderApiError ? error.code : 'unavailable';
  return (
    <div className="cart-empty" role="status">
      <p>{t[code]}</p>
      <a
        className="button button--secondary"
        href={localizedHref(code === 'auth' ? '/login' : path, locale)}
      >
        {code === 'auth' ? t.login : t.retry}
      </a>
      <Link href={localizedHref('/cart', locale)}>{t.cart}</Link>
    </div>
  );
}
