import Link from 'next/link';
import Image from 'next/image';
import { ownTracking, remainingToCollectMinor, trackingLink, UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { deliveryCopy } from '@/lib/delivery-copy';
import { ServiceState } from '@/components/states';
import { RejectOrderForm } from '@/components/reject-order-form';
import { OrderSteps } from '@/components/order-steps';
import { ReturnPanel } from '@/components/return-panel';
import { ProcessOrderForm, TrackingForm } from '@/components/process-order-form';
import { CustomerSignalPanel } from '@/components/customer-signal';
import { OrderNotes } from '@/components/order-notes';
import { customerSignal } from '@/lib/auth';
import {
  getOrderParcel,
  getSellerOrder,
  listCouriers,
  listOrderNotes,
  listStopDesks,
  getSellerCarriers,
  getReturn,
  listShippingOffices,
} from '@/lib/api';
import { chooseOfficeAction } from '@/app/orders/actions';
import { OrderParcel } from '@/components/courier-forms';
import { carrierName } from '@/lib/courier-copy';
import { stepMessage, whatsappLink, whatsappNumber } from '@/lib/whatsapp';
import {
  href,
  localeFrom,
  money,
  type SearchParams,
  localized,
  lang,
  withPack,
  withVariant,
} from '@/lib/i18n';
import { liveCheckoutEnabled, orderDate, orderText } from '@/lib/orders-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';
import { orderNextStep } from '@/lib/order-next-step';
import { contactEditable, customerDesk, itemsEditable } from '@/lib/shop-order';
export default async function OrderDetail({
  params,
  searchParams,
}: {
  readonly params: Promise<{ sellerOrderId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { sellerOrderId } = await params;
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const t = orderText(locale, liveCheckoutEnabled());
  const path = `/orders/${sellerOrderId}`;
  if (!UuidSchema.safeParse(sellerOrderId).success) notFound();
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const [result, signal, notes, couriers, parcel, carriers] = await Promise.all([
    getSellerOrder(token, sellerOrderId)
      .then((order) => ({ order, error: undefined }))
      .catch((error: unknown) => ({ order: undefined, error })),
    customerSignal(token, sellerOrderId),
    // Optional: an outage hides the follow-up, not the order.
    listOrderNotes(token, sellerOrderId)
      .then((data) => data.items)
      .catch(() => null),
    // Optional too: without them the seller types the carrier and tracking by hand.
    listCouriers(token)
      .then((data) => data.items)
      .catch(() => null),
    getOrderParcel(token, sellerOrderId)
      .then((data) => data.parcel)
      .catch(() => null),
    // The couriers to pick from at acceptance (owner, 2026-12-12); optional.
    getSellerCarriers(token).catch(() => null),
  ]);
  // The shop's offices, for an order collected at an office (owner, 2026-12-19).
  // The office the customer picked at checkout (livraison simple): no shop office to choose.
  const picked = result.order ? customerDesk(result.order.snapshot) : null;
  const pickupOrder =
    !picked &&
    result.order?.snapshot.deliveryRate?.mode === 'STOP_DESK' &&
    ['ACCEPTED', 'PREPARING', 'SHIPPED', 'DELIVERY_FAILED'].includes(result.order.status);
  const offices = pickupOrder
    ? await listShippingOffices(token)
        .then((data) => data.items)
        .catch(() => null)
    : null;
  const parcelAccount = couriers?.find((account) => account.provider === parcel?.provider);
  // Courier offices are read only when needed: the customer chose stop desk at checkout, or the
  // seller asks (the customer prefers it on the phone); open live orders without a parcel.
  const order = result.order;
  const stopDesks =
    order &&
    (query.stopdesk === 'yalidine' || order.snapshot.deliveryRate?.mode === 'STOP_DESK') &&
    order.dataClass === 'live' &&
    (order.status === 'ACCEPTED' || order.status === 'PREPARING') &&
    !parcel &&
    couriers?.some((a) => a.provider === 'yalidine')
      ? await listStopDesks(token, sellerOrderId, 'yalidine')
          .then((data) => data.items)
          .catch(() => 'unavailable' as const)
      : null;
  const shipDefaults = parcel
    ? {
        carrier: carrierName(parcel.provider, parcelAccount?.host ?? null),
        trackingReference: parcel.tracking,
      }
    : order?.carrier
      ? { carrier: order.carrier.label, trackingReference: '' }
      : undefined;
  // The parcel coming back after « Échec de livraison » (owner, 2026-12-24).
  const back =
    order?.status === 'DELIVERY_FAILED'
      ? await getReturn(token, sellerOrderId).catch(() => null)
      : null;
  const parcelLink = order?.shipment
    ? trackingLink(order.shipment.carrier, order.shipment.trackingReference, order.id)
    : null;
  return (
    <Shell locale={locale} currentPath={path} signedIn local={local}>
      <Link href={href('/orders', locale)}>{t.inbox}</Link>
      <div className="page-heading">
        <div>
          <h1>
            {lang(locale, 'Commande', 'طلب', 'Order')} <bdi>#{sellerOrderId.slice(0, 8)}</bdi>
          </h1>
          {order && (
            <p>
              <time dateTime={order.createdAt}>{orderDate(order.createdAt, locale)}</time> ·{' '}
              {order.snapshot.sellerName}
            </p>
          )}
        </div>
      </div>
      <p className="notice order-mode-notice">{t.notice}</p>
      {result.order ? (
        <article className="seller-order-card order-detail-record">
          <OrderSteps
            status={result.order.status}
            locale={locale}
            detail={t[result.order.status]}
          />
          <h2>{result.order.snapshot.sellerName}</h2>
          <nav
            className="order-section-links"
            aria-label={lang(locale, 'Sections de la commande', 'أقسام الطلب', 'Order sections')}
          >
            <a href="#order-next">
              {lang(locale, 'Prochaine étape', 'الخطوة التالية', 'Next step')}
            </a>
            <a href="#order-items">{t.items}</a>
            <a href="#order-customer">{t.deliveryContact}</a>
            <a href="#order-timeline">{t.history}</a>
            <Link href={href(`/messages/${result.order.id}`, locale)}>
              {lang(locale, 'Écrire au client', 'راسل الزبون', 'Message the customer')}
            </Link>
          </nav>
          <section id="order-next" className="order-action-panel">
            <h2>{lang(locale, 'Prochaine étape', 'الخطوة التالية', 'Next step')}</h2>
            {result.order.preorderImport && (
              <p>
                {lang(
                  locale,
                  'Reste à encaisser après acompte',
                  'المبلغ المتبقي بعد العربون',
                  'Balance after deposit',
                )}
              </p>
            )}
            <strong>{money(remainingToCollectMinor(result.order), locale)}</strong>
            {result.order.status === 'AWAITING_SELLER' && (
              <p>
                {t.deadline}:{' '}
                <time dateTime={result.order.acceptanceDeadline}>
                  {orderDate(result.order.acceptanceDeadline, locale)}
                </time>
              </p>
            )}
            {['DONE', 'CLOSED'].includes(orderNextStep(result.order.status)) ? (
              <p>
                {lang(
                  locale,
                  'Aucune étape de traitement vendeur disponible. Consultez l’historique ou le support pour le suivi.',
                  'لا توجد خطوة معالجة متاحة للبائع. راجع السجل أو الدعم للمتابعة.',
                  'No seller processing step is available. Review history or support for follow-up.',
                )}
              </p>
            ) : (
              <ProcessOrderForm
                key={`${result.order.version}-${parcel?.tracking ?? ''}`}
                order={result.order}
                locale={locale}
                shipDefaults={shipDefaults}
                carriers={carriers}
                site={process.env['CUSTOMER_WEB_ORIGIN'] ?? ''}
              />
            )}
            {['ACCEPTED', 'PREPARING'].includes(result.order.status) &&
              result.order.dataClass === 'live' && (
                <a href="#order-parcel">
                  {lang(
                    locale,
                    'Préparer le colis avec un transporteur connecté',
                    'إعداد الطرد مع ناقل متصل',
                    'Prepare the parcel with a connected courier',
                  )}
                </a>
              )}
            {result.order.status === 'AWAITING_SELLER' && (
              <details className="order-rejection">
                <summary>
                  {lang(locale, 'Refuser cette commande', 'رفض هذا الطلب', 'Reject this order')}
                </summary>
                <RejectOrderForm
                  id={sellerOrderId}
                  version={result.order.version}
                  locale={locale}
                  live={result.order.dataClass === 'live'}
                  risky={(signal?.recentFailedDeliveries ?? 0) >= 2}
                />
              </details>
            )}
          </section>
          {signal && result.order.dataClass === 'live' && (
            <CustomerSignalPanel signal={signal} locale={locale} />
          )}
          <Link href={`${href('/support', locale)}&sellerOrderId=${sellerOrderId}`}>
            {lang(
              locale,
              'Demandes d’aide et de retour',
              'طلبات المساعدة والإرجاع',
              'Help and return requests',
            )}
          </Link>
          <p>
            {t.id}: <bdi className="mono">{result.order.id}</bdi>
          </p>
          {/* The shop's own order, and its edits (owner, 2026-12-22). */}
          {(result.order.source || result.order.edits?.length) && (
            <p className="shop-order__badges">
              {result.order.source && (
                <span className="shop-tag">
                  {lang(locale, 'Créée par la boutique', 'أنشأه المتجر', 'Created by the shop')}
                </span>
              )}
              {result.order.edits?.length ? (
                <span className="shop-tag">
                  {lang(locale, 'Modifiée', 'معدّل', 'Edited')} ({result.order.edits.length})
                </span>
              ) : null}
            </p>
          )}
          {contactEditable(result.order) && (
            <Link
              className="button secondary small"
              href={href(`/orders/${sellerOrderId}/edit`, locale)}
            >
              {itemsEditable(result.order, parcel !== null)
                ? lang(locale, 'Modifier la commande', 'تعديل الطلب', 'Edit the order')
                : lang(
                    locale,
                    'Modifier l’adresse ou le téléphone',
                    'تعديل العنوان أو الهاتف',
                    'Edit the address or phone',
                  )}
            </Link>
          )}
          <Link
            className="button secondary small"
            href={href(`/orders/${sellerOrderId}/print`, locale)}
          >
            {lang(
              locale,
              'Imprimer le récapitulatif (à joindre au colis)',
              'طباعة ملخص الطلب (يُرفق بالطرد)',
              'Print the summary (for the parcel)',
            )}
          </Link>
          <h2 id="order-items">{t.items}</h2>
          <ul className="seller-order-items">
            {result.order.snapshot.items.map((item) => (
              <li key={item.offerId}>
                <Image
                  className="order-item-photo"
                  src={item.imageUrl}
                  alt=""
                  width={64}
                  height={64}
                />
                <h3>
                  {withPack(
                    withVariant(localized(item.title, locale), item.variantLabel),
                    item.packSize,
                    locale,
                  )}
                </h3>
                <p className="order-item-line">
                  {lang(locale, 'Qté', 'الكمية', 'Qty')} {item.quantity} ·{' '}
                  <bdi>{money(item.unitPriceMinor, locale)}</bdi>
                </p>
              </li>
            ))}
          </ul>
          {result.order.snapshot.deliveryRate && (
            <div className="notice">
              <p>{localized(result.order.snapshot.deliveryRate.destination.name, locale)}</p>
              {result.order.snapshot.courier && (
                <p>
                  <strong>
                    {lang(
                      locale,
                      `Transporteur choisi par le client : ${result.order.snapshot.courier.name} (compte Atlas DZ), ${result.order.snapshot.courier.desk ? `au bureau ${result.order.snapshot.courier.desk.name}` : 'à domicile'}.`,
                      `الناقل الذي اختاره الزبون: ${result.order.snapshot.courier.name} (حساب Atlas DZ)، ${result.order.snapshot.courier.desk ? `في المكتب ${result.order.snapshot.courier.desk.name}` : 'إلى المنزل'}.`,
                      `Courier chosen by the customer: ${result.order.snapshot.courier.name} (Atlas DZ account), ${result.order.snapshot.courier.desk ? `at the office ${result.order.snapshot.courier.desk.name}` : 'to the door'}.`,
                    )}
                  </strong>{' '}
                  {lang(
                    locale,
                    `Prix du transporteur ${money(result.order.snapshot.courier.courierMinor, locale)} + frais Atlas DZ ${money(result.order.snapshot.courier.feeMinor, locale)}.`,
                    `سعر الناقل ${money(result.order.snapshot.courier.courierMinor, locale)} + رسوم Atlas DZ ${money(result.order.snapshot.courier.feeMinor, locale)}.`,
                    `Courier price ${money(result.order.snapshot.courier.courierMinor, locale)} + Atlas DZ fee ${money(result.order.snapshot.courier.feeMinor, locale)}.`,
                  )}
                </p>
              )}
              {!result.order.snapshot.courier &&
                result.order.snapshot.deliveryRate.mode === 'STOP_DESK' && (
                  <p>
                    <strong>
                      {lang(
                        locale,
                        'Le client a choisi le retrait au bureau du transporteur (stop desk) dans sa wilaya.',
                        'اختار الزبون الاستلام من مكتب شركة التوصيل (stop desk) في ولايته.',
                        'The customer chose to collect at the courier office (stop desk) in their wilaya.',
                      )}
                    </strong>
                    {picked && (
                      <>
                        {' '}
                        {lang(locale, 'Bureau choisi :', 'المكتب المختار:', 'Office picked:')}{' '}
                        <bdi>{picked.name}</bdi>
                        {picked.address && (
                          <>
                            {' · '}
                            <bdi>{picked.address}</bdi>
                          </>
                        )}
                      </>
                    )}
                  </p>
                )}
              <p>
                {deliveryCopy[locale].collector}{' '}
                {deliveryCopy[locale][result.order.snapshot.deliveryRate.codCollector]}
              </p>
            </div>
          )}
          {notes && <OrderNotes sellerOrderId={sellerOrderId} notes={notes} locale={locale} />}
          {(pickupOrder || result.order.pickupOffice) && (
            <section id="order-office" className="delivery-contact-summary">
              <h2>{lang(locale, 'Bureau de retrait', 'مكتب الاستلام', 'Pickup office')}</h2>
              {result.order.pickupOffice ? (
                <p>
                  <strong>{result.order.pickupOffice.name}</strong>
                  {result.order.pickupOffice.address && ` · ${result.order.pickupOffice.address}`}
                  {result.order.pickupOffice.mapsUrl && (
                    <>
                      {' · '}
                      <a
                        href={result.order.pickupOffice.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Google Maps
                      </a>
                    </>
                  )}
                </p>
              ) : (
                <p>
                  {lang(
                    locale,
                    'Choisissez le bureau où le client retirera son colis : il le verra avec le lien Google Maps, et il sera dans le message WhatsApp d’expédition.',
                    'اختر المكتب الذي سيستلم منه الزبون طرده: سيراه مع رابط خرائط Google، وسيكون في رسالة واتساب الإرسال.',
                    'Pick the office where the customer collects the parcel: they see it with its Google Maps link, and it is in the WhatsApp shipping message.',
                  )}
                </p>
              )}
              {pickupOrder && offices && offices.length > 0 && (
                <form action={chooseOfficeAction} className="admin-inline">
                  <input type="hidden" name="sellerOrderId" value={result.order.id} />
                  <select
                    name="officeId"
                    required
                    defaultValue=""
                    aria-label={lang(locale, 'Bureau', 'المكتب', 'Office')}
                  >
                    <option value="" disabled>
                      {lang(locale, 'Choisir un bureau…', 'اختر مكتبًا…', 'Pick an office…')}
                    </option>
                    {offices.map((office) => (
                      <option key={office.id} value={office.id}>
                        {office.name}
                      </option>
                    ))}
                  </select>
                  <button className="button secondary small" type="submit">
                    {result.order.pickupOffice
                      ? lang(locale, 'Changer', 'تغيير', 'Change')
                      : lang(locale, 'Choisir', 'اختيار', 'Choose')}
                  </button>
                </form>
              )}
              {pickupOrder && offices && offices.length === 0 && (
                <p>
                  <Link href={href('/delivery', locale)}>
                    {lang(
                      locale,
                      'Ajoutez vos bureaux d’expédition (Livraison)',
                      'أضف مكاتب الشحن (التوصيل)',
                      'Add your shipping offices (Delivery)',
                    )}
                  </Link>
                </p>
              )}
            </section>
          )}
          <section id="order-customer" className="delivery-contact-summary">
            <h2>{t.deliveryContact}</h2>
            <p>{t.contactHint}</p>
            {result.order.deliveryContact ? (
              <dl>
                {(['recipientName', 'phone', 'addressLine', 'city', 'note'] as const)
                  .filter((field) => result.order?.deliveryContact?.[field])
                  .map((field) => (
                    <div key={field}>
                      <dt>
                        {field === 'note'
                          ? lang(
                              locale,
                              'Indications pour le livreur',
                              'إرشادات لعامل التوصيل',
                              'Notes for the courier',
                            )
                          : t[field]}
                      </dt>
                      <dd>
                        <bdi dir={field === 'phone' ? 'ltr' : 'auto'}>
                          {result.order?.deliveryContact?.[field]}
                        </bdi>
                      </dd>
                    </div>
                  ))}
              </dl>
            ) : (
              <p>{t.contactMissing}</p>
            )}
            {result.order.deliveryContact &&
              // Shown in the confirmation step instead while the shop has not confirmed.
              !(
                result.order.status === 'AWAITING_SELLER' &&
                result.order.customerConfirmation &&
                !result.order.customerConfirmation.shopConfirmedAt
              ) && (
                // The seller's own WhatsApp: the step's message, edited and sent by the seller.
                <p className="whatsapp-confirm">
                  {(['fr', 'ar'] as const).map((language) => {
                    const link = result.order
                      ? whatsappLink(
                          result.order,
                          language,
                          process.env['CUSTOMER_WEB_ORIGIN'] ?? '',
                        )
                      : null;
                    const confirm = result.order?.status === 'AWAITING_SELLER';
                    // Short labels side by side (approved 2026-12-17); the title says what they do.
                    const words: readonly [string, string, string] =
                      language === 'fr'
                        ? ['WhatsApp FR', 'واتساب FR', 'WhatsApp FR']
                        : ['WhatsApp AR', 'واتساب AR', 'WhatsApp AR'];
                    const title: readonly [string, string, string] = confirm
                      ? [
                          `Confirmer par WhatsApp (message en ${language === 'fr' ? 'français' : 'arabe'})`,
                          `التأكيد عبر واتساب (رسالة ${language === 'fr' ? 'بالفرنسية' : 'بالعربية'})`,
                          `Confirm on WhatsApp (message in ${language === 'fr' ? 'French' : 'Arabic'})`,
                        ]
                      : [
                          `Prévenir le client sur WhatsApp (en ${language === 'fr' ? 'français' : 'arabe'})`,
                          `إعلام الزبون عبر واتساب (${language === 'fr' ? 'بالفرنسية' : 'بالعربية'})`,
                          `Tell the customer on WhatsApp (in ${language === 'fr' ? 'French' : 'Arabic'})`,
                        ];
                    if (link)
                      return (
                        <a
                          key={language}
                          className="button secondary small"
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={lang(locale, ...title)}
                          aria-label={lang(locale, ...title)}
                        >
                          {lang(locale, ...words)}
                        </a>
                      );
                    // Greyed out when the number is not a mobile WhatsApp accepts (2026-12-20).
                    return result.order && stepMessage(result.order, language) !== null ? (
                      <span
                        key={language}
                        className="button secondary small"
                        aria-disabled="true"
                        style={{ opacity: 0.5, cursor: 'not-allowed' }}
                      >
                        {lang(locale, ...words)}
                      </span>
                    ) : null;
                  })}
                  {result.order &&
                    stepMessage(result.order, 'fr') !== null &&
                    whatsappNumber(result.order.deliveryContact.phone) === null && (
                      <span className="field-error">
                        {lang(
                          locale,
                          'Numéro non valide pour WhatsApp : appelez le client.',
                          'الرقم غير صالح لواتساب: اتصل بالزبون.',
                          'This number can’t be used on WhatsApp: call the customer.',
                        )}
                      </span>
                    )}
                </p>
              )}
          </section>
          <dl className="seller-order-totals">
            <div>
              <dt>{t.items}</dt>
              <dd>
                <bdi>{money(result.order.snapshot.itemsSubtotalMinor, locale)}</bdi>
              </dd>
            </div>
            <div>
              <dt>{t.shipping}</dt>
              <dd>
                <bdi>{money(result.order.snapshot.shippingFeeMinor, locale)}</bdi>
              </dd>
            </div>
            {result.order.snapshot.discount && (
              <div>
                <dt>
                  {lang(locale, 'Code promo', 'رمز التخفيض', 'Discount code')}{' '}
                  <bdi dir="ltr">{result.order.snapshot.discount.code}</bdi>
                  {result.order.snapshot.discount.percentOff !== null &&
                    ` (−${result.order.snapshot.discount.percentOff} %)`}
                </dt>
                <dd>
                  <bdi>−{money(result.order.snapshot.discount.amountMinor, locale)}</bdi>
                </dd>
              </div>
            )}
            <div>
              <dt>{t.total}</dt>
              <dd>
                <bdi>{money(result.order.snapshot.totalMinor, locale)}</bdi>
              </dd>
            </div>
          </dl>
          {result.order.rejectionReason && (
            <p>
              {t.reason}: {t[result.order.rejectionReason]}
            </p>
          )}
          {result.order.shipment && (
            <>
              <p>
                {t.carrier}: {result.order.shipment.carrier}
              </p>
              {ownTracking(result.order.id, result.order.shipment) && (
                <p>
                  {t.tracking}: <bdi>{result.order.shipment.trackingReference}</bdi>
                </p>
              )}
              {parcelLink && (
                <p>
                  <a href={parcelLink.url} target="_blank" rel="noopener noreferrer">
                    {lang(locale, 'Suivre mon colis', 'تتبع طردي', 'Track my parcel')}
                  </a>
                </p>
              )}
              {result.order.status === 'SHIPPED' && (
                <TrackingForm
                  key={`tracking-${result.order.version}`}
                  order={result.order}
                  locale={locale}
                />
              )}
            </>
          )}
          {back && <ReturnPanel key={`return-${back.stage}`} value={back} locale={locale} />}
          <div id="order-parcel">
            {couriers && (
              <OrderParcel
                order={result.order}
                parcel={parcel}
                accounts={couriers}
                stopDesks={stopDesks}
                locale={locale}
              />
            )}
          </div>
          <h2 id="order-timeline">{t.history}</h2>
          <ol className="order-history">
            {result.order.history.map((entry) => (
              <li key={entry.version}>
                <strong>
                  {entry.reason === 'TRACKING_CHANGED'
                    ? lang(locale, 'Suivi mis à jour', 'تم تحديث التتبع', 'Tracking updated')
                    : t[entry.status]}
                </strong>
                <p>
                  {t[entry.attribution]} ·{' '}
                  <time dateTime={entry.occurredAt}>{orderDate(entry.occurredAt, locale)}</time>
                </p>
              </li>
            ))}
          </ol>
        </article>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath={path} />
      )}
    </Shell>
  );
}
