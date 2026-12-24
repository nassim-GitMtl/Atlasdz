import { PreorderSteps } from '@/components/preorder-steps';
import { OrderSteps } from '@/components/order-steps';
import { TrackParcel } from '@/components/track-parcel';
import {
  FAILURE_LABELS,
  failureReasonOf,
  ownTracking,
  shopDelivers,
  shopPhoneLocal,
  trackingLink,
  type SellerOrder,
} from '@atlas/contracts';
import { OrderConfirmBox } from '@/components/order-confirm-box';
import { ShopWhatsapp } from '@/components/shop-whatsapp';
import { OrderEdits } from '@/components/order-edits';
import { Fennou } from '@/components/fennou';
import Link from 'next/link';
import {
  COURIER_STAGE_LABELS,
  DELIVERY_AUTO_CONFIRM_DAYS,
  UuidSchema,
  isPlaceholderEmail,
} from '@atlas/contracts';
import { SiteChrome } from '@/components/site-chrome';
import { ReorderForm } from '@/components/reorder-form';
import { OrderForm } from '@/components/order-forms';
import { ReviewForm, ShopRatingForm } from '@/components/review-form';
import { reviewCopy } from '@/lib/review-copy';
import { SellerSummary, OrderError, DeliveryContactSummary } from '@/components/order-summary';
import { customerToken } from '@/lib/cart-api';
import { getFollowLink, getOrder, OrderApiError } from '@/lib/orders-api';
import { TrackEvent } from '@/components/track-event';
import { getAccount } from '@/lib/account-api';
import { FollowLink } from '@/components/follow-link';
import { getOrderReviews, getShopRatingState } from '@/lib/reviews-api';
import { liveCheckoutEnabled, orderText, orderDate } from '@/lib/orders-copy';
import { orderProgress } from '@/lib/order-progress';
import { formatMoney } from '@/lib/catalog-view';
import {
  intlLocale,
  localizedHref,
  type Locale,
  type SearchParams,
  lang,
  resolveLocale,
} from '@/lib/i18n';

/** « Confirmez votre commande » on the order (2026-12-12); off since 2026-12-20 (owner). */
const ASK_CLIENT_CONFIRMATION: boolean = false;

/** The day a reported delivery is confirmed automatically (7 days after the shop's report). */
function autoConfirmOn(
  history: readonly { status: string; occurredAt: string }[],
  locale: Locale,
): string {
  const reported = [...history].reverse().find((h) => h.status === 'DELIVERY_REPORTED');
  const at = new Date(reported?.occurredAt ?? Date.now());
  at.setDate(at.getDate() + DELIVERY_AUTO_CONFIRM_DAYS);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Algiers',
  }).format(at);
}
/** The customer's side of a parcel that goes back to the shop: nothing owed, and a way to object. */
function NotDelivered({ order, locale }: { readonly order: SellerOrder; readonly locale: Locale }) {
  const reason = failureReasonOf(order.history);
  const deposit = order.preorderImport?.depositMinor ?? 0;
  return (
    <div className="notice" role="status">
      <p>
        {lang(
          locale,
          'Le colis n’a pas été livré et retourne à la boutique. Vous n’avez rien à payer.',
          'لم يُسلَّم الطرد ويعود إلى المتجر. لا يُستحق عليك أي دفع.',
          'The parcel was not delivered and goes back to the shop. You owe nothing.',
        )}
      </p>
      {reason && (
        <p>
          {lang(locale, 'Raison indiquée', 'السبب المذكور', 'Reason given')} :{' '}
          {lang(
            locale,
            FAILURE_LABELS[reason].fr,
            FAILURE_LABELS[reason].ar,
            FAILURE_LABELS[reason].en,
          )}
        </p>
      )}
      {deposit > 0 && (
        <p>
          {lang(
            locale,
            'Votre acompte est chez la boutique, voyez avec elle',
            'عربونك لدى المتجر، تواصل معه',
            'Your deposit is with the shop, ask them about it',
          )}{' '}
          : <strong>{formatMoney(deposit, locale)}</strong>
        </p>
      )}
      <p>
        <Link href={localizedHref(`/messages/${order.id}`, locale)}>
          {lang(
            locale,
            'Ce n’est pas exact ? Écrire à la boutique',
            'هذا غير صحيح؟ راسل المتجر',
            'Not right? Message the shop',
          )}
        </Link>
      </p>
    </div>
  );
}

/** The carrier's own page, or nothing (unknown carrier, no number, the shop delivers). */
function ParcelLink({
  sellerOrderId,
  shipment,
  locale,
}: {
  readonly sellerOrderId: string;
  readonly shipment: { readonly carrier: string; readonly trackingReference: string };
  readonly locale: Locale;
}) {
  const link = trackingLink(shipment.carrier, shipment.trackingReference, sellerOrderId);
  return link ? (
    <TrackParcel link={link} number={shipment.trackingReference} locale={locale} />
  ) : null;
}

export default async function OrderDetail({
  params,
  searchParams,
}: {
  readonly params: Promise<{ orderId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { orderId } = await params;
  const query = await searchParams;
  const locale = resolveLocale(query.lang);
  const t = orderText(locale, liveCheckoutEnabled());
  const path = `/orders/${orderId}`;
  const token = await customerToken();
  const result = await (async () => {
    if (!token) throw new OrderApiError('auth');
    if (!UuidSchema.safeParse(orderId).success) throw new OrderApiError('missing');
    return getOrder(token, orderId);
  })()
    .then((order) => ({ order, error: undefined }))
    .catch((error: unknown) => ({ order: undefined, error }));
  // Delivered parts of the order can be rated; a failure only hides the rating forms.
  const reviews = new Map(
    await Promise.all(
      (result.order?.sellerOrders ?? [])
        .filter((seller) => ['DELIVERY_REPORTED', 'DELIVERED'].includes(seller.status))
        .map(
          async (seller) =>
            [
              seller.id,
              token ? await getOrderReviews(token, seller.id).catch(() => null) : null,
            ] as const,
        ),
    ),
  );
  // The shop itself is rated too (owner, 2026-12-18), once the order is delivered.
  const shopRatings = new Map(
    await Promise.all(
      [...reviews.keys()].map(
        async (id) =>
          [id, token ? await getShopRatingState(token, id).catch(() => null) : null] as const,
      ),
    ),
  );
  // Ordered without an email: the private link is the way back to this order.
  const follow =
    token && result.order
      ? await getAccount(token)
          .then((account) =>
            isPlaceholderEmail(account.email) ? getFollowLink(token, orderId, locale) : null,
          )
          .then((link) => link?.url ?? null)
          .catch(() => null)
      : null;
  const rate = reviewCopy[locale];
  return (
    <SiteChrome locale={locale} pathname={path} searchParams={query}>
      <section className="page-container order-page">
        <Link href={localizedHref('/orders', locale)}>{t.title}</Link>
        {/* One Fennou at most: a cheer right after ordering (the server confirmed it, since
            the order is shown), else the scooter while a parcel is on its way. */}
        {query.placed === '1' && result.order ? (
          <Fennou variant="order-confirmed" size={88} className="order-page__fennou" />
        ) : result.order?.sellerOrders.some((seller) => seller.status === 'SHIPPED') ? (
          <Fennou variant="delivery-tracking" size={80} className="order-page__fennou" />
        ) : null}
        <h1>{query.placed === '1' && result.order ? t.received : t.detail}</h1>
        <p className="cart-notice">{t.notice}</p>
        {follow && <FollowLink url={follow} locale={locale} />}
        {result.order ? (
          <>
            <p className="order-id">
              <bdi>{orderId}</bdi>
            </p>
            <p>
              {t.originalTotal}:{' '}
              <strong>
                <bdi>{formatMoney(result.order.quote.totalMinor, locale)}</bdi>
              </strong>
            </p>
            <p role="status">{t[orderProgress(result.order.sellerOrders)]}</p>
            {/* Off since 2026-12-20 (owner): ordering is the confirmation. */}
            {ASK_CLIENT_CONFIRMATION &&
              result.order.sellerOrders.some(
                (seller) =>
                  seller.status === 'AWAITING_SELLER' &&
                  seller.customerConfirmation &&
                  seller.customerConfirmation.confirmedAt === null &&
                  !seller.customerConfirmation.disowned,
              ) && (
                <OrderConfirmBox
                  orderId={orderId}
                  locale={locale}
                  total={formatMoney(result.order.quote.totalMinor, locale)}
                />
              )}
            {query.placed === '1' && (
              <TrackEvent
                event="Purchase"
                id={orderId}
                valueMinor={result.order.quote.totalMinor}
              />
            )}
            <ReorderForm orderId={orderId} locale={locale} />
            <div className="order-groups">
              <DeliveryContactSummary
                contact={result.order.quote.deliveryContact}
                locale={locale}
              />
              {result.order.sellerOrders.map((seller) => (
                <article className="order-card" key={seller.id}>
                  <OrderSteps status={seller.status} locale={locale} detail={t[seller.status]} />
                  <SellerSummary
                    snapshot={seller.snapshot}
                    locale={locale}
                    placedAt={seller.createdAt}
                  />
                  <OrderEdits seller={seller} locale={locale} />
                  {seller.carrier && (
                    // The courier the shop chose when accepting (owner, 2026-12-12).
                    <p className="order-card__carrier">
                      {lang(locale, 'Expédié avec', 'يُشحن مع', 'Shipped with')}{' '}
                      <strong>
                        {seller.carrier.choice.kind === 'SHOP'
                          ? lang(
                              locale,
                              'la livraison de la boutique',
                              'توصيل المتجر',
                              'the shop’s own delivery',
                            )
                          : seller.carrier.label}
                      </strong>
                    </p>
                  )}
                  <p className="order-card__contact">
                    <Link
                      className="button button--primary"
                      href={localizedHref(`/messages/${seller.id}`, locale)}
                    >
                      {lang(locale, 'Écrire à la boutique', 'راسل المتجر', 'Message the shop')}
                    </Link>{' '}
                    {(seller.sellerPhones ?? []).map((phone, index) => (
                      <a
                        key={phone}
                        className="button button--secondary shop-call"
                        href={`tel:+${phone}`}
                      >
                        {lang(locale, 'Appeler la boutique', 'اتصل بالمتجر', 'Call the shop')}
                        {(seller.sellerPhones?.length ?? 0) > 1 ? ` (${index + 1})` : ''}{' '}
                        <bdi dir="ltr">{shopPhoneLocal(phone)}</bdi>
                      </a>
                    ))}{' '}
                    <ShopWhatsapp
                      number={seller.sellerWhatsapp}
                      locale={locale}
                      message={lang(
                        locale,
                        `Bonjour, à propos de ma commande Atlas DZ n° ${seller.id.slice(0, 8)}.`,
                        `السلام عليكم، بخصوص طلبي في أطلس دي زد رقم ${seller.id.slice(0, 8)}.`,
                        `Hello, about my Atlas DZ order no. ${seller.id.slice(0, 8)}.`,
                      )}
                    />{' '}
                    <Link href={`${localizedHref('/support', locale)}&sellerOrderId=${seller.id}`}>
                      {lang(locale, 'Demander un retour', 'طلب إرجاع', 'Request a return')}
                    </Link>
                  </p>
                  <p>
                    {t.seller}: <bdi className="order-id">{seller.id}</bdi>
                  </p>
                  <Link href={localizedHref(`/orders/${orderId}/print/${seller.id}`, locale)}>
                    {lang(
                      locale,
                      'Imprimer le récapitulatif (vendeur, articles, total)',
                      'طباعة ملخص الطلب (البائع، المنتجات، المجموع)',
                      'Print the summary (seller, items, total)',
                    )}
                  </Link>
                  <p>
                    {t.deadline}:{' '}
                    <time dateTime={seller.acceptanceDeadline}>
                      {orderDate(seller.acceptanceDeadline, locale)}
                    </time>
                  </p>
                  {seller.snapshot.items.some((item) => item.preorder) &&
                    !['REJECTED', 'CANCELLED', 'EXPIRED'].includes(seller.status) && (
                      <PreorderSteps order={seller} locale={locale} />
                    )}
                  {/* An accepted pre-order can be cancelled until the shop bought it. */}
                  {(seller.status === 'AWAITING_SELLER' ||
                    (seller.status === 'ACCEPTED' && seller.preorderImport?.stage === 'TO_BUY') ||
                    // An order the shop edited can be cancelled until it ships (2026-12-22).
                    (Boolean(seller.edits?.length) &&
                      !seller.preorderImport &&
                      !seller.shipment &&
                      (seller.status === 'ACCEPTED' || seller.status === 'PREPARING'))) && (
                    <OrderForm
                      live={liveCheckoutEnabled()}
                      kind="cancel"
                      id={seller.id}
                      version={seller.version}
                      locale={locale}
                    />
                  )}
                  {seller.status === 'DELIVERY_FAILED' && (
                    // The parcel goes back to the shop (owner, 2026-12-24).
                    <NotDelivered order={seller} locale={locale} />
                  )}
                  {seller.rejectionReason && (
                    <p>
                      {t.reason}: {t[seller.rejectionReason]}
                    </p>
                  )}
                  {seller.shipment && (
                    <>
                      <p>
                        {shopDelivers(seller.shipment.carrier)
                          ? lang(
                              locale,
                              'Livré par la boutique',
                              'التوصيل من طرف المتجر',
                              'Delivered by the shop',
                            )
                          : `${t.carrier}: ${seller.shipment.carrier}`}
                      </p>
                      {ownTracking(seller.id, seller.shipment) && (
                        <p>
                          {t.tracking}: <bdi>{seller.shipment.trackingReference}</bdi>
                        </p>
                      )}
                      <ParcelLink
                        sellerOrderId={seller.id}
                        shipment={seller.shipment}
                        locale={locale}
                      />
                    </>
                  )}
                  {seller.courierStatus && (
                    // The courier's own reading, never a promise from Atlas DZ or the seller.
                    <p className="courier-status" role="status">
                      {lang(
                        locale,
                        'Selon le transporteur',
                        'حسب شركة التوصيل',
                        'According to the courier',
                      )}{' '}
                      (
                      <time dateTime={seller.courierStatus.readAt}>
                        {orderDate(seller.courierStatus.readAt, locale)}
                      </time>
                      ){lang(locale, ' : ', ' : ', ': ')}
                      <strong>
                        <bdi>
                          {seller.courierStatus.stage === 'OTHER'
                            ? seller.courierStatus.status
                            : COURIER_STAGE_LABELS[seller.courierStatus.stage][locale]}
                        </bdi>
                      </strong>
                    </p>
                  )}
                  {seller.pickupOffice && (
                    // The office the shop chose, with its map (owner, 2026-12-19).
                    <p className="courier-pickup">
                      {lang(
                        locale,
                        'À retirer au bureau',
                        'يُستلم من المكتب',
                        'Collect at the office',
                      )}
                      {lang(locale, ' : ', ' : ', ': ')}
                      <strong>
                        <bdi>{seller.pickupOffice.name}</bdi>
                      </strong>
                      {seller.pickupOffice.address && (
                        <>
                          {' — '}
                          <bdi>{seller.pickupOffice.address}</bdi>
                        </>
                      )}
                      {seller.pickupOffice.mapsUrl && (
                        <>
                          {' · '}
                          <a
                            href={seller.pickupOffice.mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {lang(
                              locale,
                              'Itinéraire Google Maps',
                              'الموقع على خرائط Google',
                              'Directions on Google Maps',
                            )}
                          </a>
                        </>
                      )}
                    </p>
                  )}
                  {seller.courierPickup && !seller.pickupOffice && (
                    // Stop desk: the seller chose this office with the customer's agreement.
                    <p className="courier-pickup">
                      {lang(
                        locale,
                        'À retirer au bureau du transporteur',
                        'يُستلم من مكتب شركة التوصيل',
                        'Collect at the courier office',
                      )}
                      {lang(locale, ' : ', ' : ', ': ')}
                      <strong>
                        <bdi>{seller.courierPickup.name}</bdi>
                      </strong>
                      {seller.courierPickup.address && (
                        <>
                          {' — '}
                          <bdi>{seller.courierPickup.address}</bdi>
                        </>
                      )}
                    </p>
                  )}
                  {seller.status === 'DELIVERY_REPORTED' && (
                    // Confirmed automatically 7 days after the shop's report (owner, 2026-12-11).
                    <p className="muted">
                      {lang(
                        locale,
                        `Sans réponse de votre part, la réception sera confirmée automatiquement le ${autoConfirmOn(seller.history, locale)}. Un problème ? Ouvrez une demande dans Aide et retours.`,
                        `إن لم تؤكد، سيُؤكَّد الاستلام تلقائيًا في ${autoConfirmOn(seller.history, locale)}. هل هناك مشكلة؟ افتح طلبًا في المساعدة والإرجاع.`,
                        `Without your answer, receipt is confirmed automatically on ${autoConfirmOn(seller.history, locale)}. A problem? Open a request in Help and returns.`,
                      )}
                    </p>
                  )}
                  {seller.status === 'DELIVERY_REPORTED' && (
                    <OrderForm
                      live={liveCheckoutEnabled()}
                      kind="receipt"
                      id={seller.id}
                      version={seller.version}
                      locale={locale}
                    />
                  )}
                  <h3>{t.history}</h3>
                  <ol className="order-history">
                    {seller.history.map((entry) => (
                      <li key={entry.version}>
                        <strong>
                          {entry.reason === 'TRACKING_CHANGED'
                            ? lang(
                                locale,
                                'Suivi mis à jour',
                                'تم تحديث التتبع',
                                'Tracking updated',
                              )
                            : t[entry.status]}
                        </strong>
                        <p>
                          {t[entry.attribution]} ·{' '}
                          <time dateTime={entry.occurredAt}>
                            {orderDate(entry.occurredAt, locale)}
                          </time>
                        </p>
                      </li>
                    ))}
                  </ol>
                  {shopRatings.get(seller.id)?.canRate && result.order && (
                    <section className="order-reviews" aria-label={rate.shopTitle}>
                      <ShopRatingForm
                        orderId={result.order.id}
                        sellerOrderId={seller.id}
                        shopName={seller.snapshot.sellerName}
                        rating={shopRatings.get(seller.id)?.rating ?? null}
                        locale={locale}
                      />
                    </section>
                  )}
                  {reviews.get(seller.id)?.canReview && result.order && (
                    <section className="order-reviews" aria-label={rate.title}>
                      <h3>{rate.title}</h3>
                      <p className="auth-hint">{rate.hint}</p>
                      {reviews.get(seller.id)?.items.map((item) => (
                        <ReviewForm
                          key={item.productId}
                          orderId={result.order.id}
                          sellerOrderId={seller.id}
                          item={item}
                          locale={locale}
                        />
                      ))}
                    </section>
                  )}
                </article>
              ))}
            </div>
            <Link className="button button--secondary" href={localizedHref('/search', locale)}>
              {t.browse}
            </Link>
          </>
        ) : (
          <OrderError error={result.error} locale={locale} path={path} />
        )}
      </section>
    </SiteChrome>
  );
}
