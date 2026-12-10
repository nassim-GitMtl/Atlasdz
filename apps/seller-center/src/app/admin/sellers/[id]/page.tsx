import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  AccountActionForm,
  AutoApproveForm,
  DeliveryRateForm,
  SellerBillingForm,
  AdjustCreditForm,
  OfferTermsForm,
  SellerProfileForm,
  SellerStatusForm,
  SellerVerificationPanel,
} from '@/components/admin-forms';
import { verificationCopy } from '@/lib/verification-copy';
import { sellerLegalRequired } from '@/lib/seller-legal';
import { Shell } from '@/components/shell';
import { statusLabel } from '@/lib/status-labels';
import { ServiceState } from '@/components/states';
import { AdminApiError, getSellerDetail, getSellerPerformance } from '@/lib/admin';
import { getModerationSettings } from '@/lib/api';
import { getSellerBillingAdmin, getSellerCredit, getSellerTerms } from '@/lib/admin';
import {
  GiftPromotionForm,
  placeName,
  SellerTermsForm,
  SubscriptionDecisionForm,
} from '@/components/seller-terms-forms';
import { PromotionDecisionForm } from '@/components/admin-forms';
import { CreditHistory } from '@/components/credit-history';
import { PerformanceTable } from '@/components/performance-table';
import { performanceCopy } from '@/lib/performance-copy';
import { accountsCopy } from '@/lib/accounts-copy';
import { href, lang, localeFrom, money, type SearchParams, localized } from '@/lib/i18n';
import { orderDate, orderText } from '@/lib/orders-copy';
import { accessToken, accountKind, isAdministrator } from '@/lib/session';

const tone = (status: string) =>
  status === 'DELIVERED' || status === 'APPROVED'
    ? 'good'
    : ['CANCELLED', 'REJECTED', 'EXPIRED', 'DELIVERY_FAILED', 'SUSPENDED'].includes(status)
      ? 'bad'
      : 'wait';

/** Staff view of one seller account: everything it holds, and every action on it. */
export default async function AdminSeller({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const locale = localeFrom(query.lang);
  const t = accountsCopy[locale];
  const o = orderText(locale, true);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  // Suspending, deleting and closing are the administrator's (team members only approve).
  const admin = (await accountKind()) !== 'staff' || (await isAdministrator());
  const performance = await getSellerPerformance(token, id).catch(() => null);
  const settings = await getModerationSettings(token).catch(() => null);
  const billing = await getSellerBillingAdmin(token, id).catch(() => null);
  const credit = admin ? await getSellerCredit(token, id).catch(() => null) : null;
  const terms = await getSellerTerms(token, id).catch(() => null);
  const result = await getSellerDetail(token, id)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  if (result.error instanceof AdminApiError && result.error.code === 'invalid') notFound();
  const d = result.data;
  const closed = Boolean(d?.seller.closedAt);
  return (
    <Shell locale={locale} currentPath="/admin/sellers" signedIn>
      <Link href={href('/admin/sellers', locale)}>← {t.back}</Link>
      {!d ? (
        <ServiceState error={result.error} locale={locale} retryPath={`/admin/sellers/${id}`} />
      ) : (
        <div className="dashboard">
          <header className="dashboard-head">
            <div>
              <span className="dashboard-date">/{d.seller.slug}</span>
              <h1>{d.seller.name}</h1>
            </div>
            <span className={`badge badge--${closed ? 'bad' : tone(d.seller.status)}`}>
              {closed ? t.closed : statusLabel(d.seller.status, locale).label}
            </span>
          </header>

          {billing && admin && !closed && (
            <section className="panel panel--pad" aria-labelledby="billing">
              <h2 id="billing" className="panel-title">
                {lang(
                  locale,
                  'Abonnement et commission',
                  'الاشتراك والعمولة',
                  'Plan and commission',
                )}
              </h2>
              <p className="muted">
                {lang(locale, 'Mois en cours', 'الشهر الجاري', 'This month')} :{' '}
                {money(billing.current.totalMinor, locale)} · {billing.offerCount}{' '}
                {lang(locale, 'offres', 'عروض', 'offers')}
                {billing.paused
                  ? ` · ${lang(locale, 'en pause (impayé)', 'متوقف (غير مدفوع)', 'paused (unpaid)')}`
                  : ''}
              </p>
              <SellerBillingForm
                locale={locale}
                sellerId={d.seller.sellerId}
                plan={billing.plan}
                commissionBps={billing.sellerCommissionBps ?? null}
              />
            </section>
          )}
          {billing && terms && !closed && (
            // Abonnement et mise en avant (billing restructure, approved 2026-12-10).
            <section className="panel panel--pad terms-panel" aria-labelledby="terms">
              <h2 id="terms" className="panel-title">
                {lang(
                  locale,
                  'Abonnement et mise en avant',
                  'الاشتراك والإبراز',
                  'Plan and promotion',
                )}
              </h2>
              <h3>
                {lang(locale, 'Demandes en attente', 'طلبات في الانتظار', 'Waiting requests')}
              </h3>
              {(() => {
                const sub = billing.subscription;
                const subWaiting =
                  sub &&
                  (sub.status === 'REQUESTED' || (sub.status === 'ACTIVE' && sub.endRequestedAt));
                const promos = billing.promotions.filter((p) => p.status === 'REQUESTED');
                if (!subWaiting && promos.length === 0)
                  return (
                    <p className="muted">
                      {lang(locale, 'Aucune demande.', 'لا توجد طلبات.', 'No requests.')}
                    </p>
                  );
                return (
                  <ul className="plain-list terms-requests">
                    {sub && subWaiting && (
                      <li>
                        <span>
                          <strong>
                            {sub.status === 'REQUESTED'
                              ? lang(locale, 'Passer à Pro', 'الانتقال إلى Pro', 'Switch to Pro')
                              : lang(
                                  locale,
                                  'Revenir au Gratuit',
                                  'العودة إلى المجاني',
                                  'Back to Free',
                                )}
                          </strong>{' '}
                          <small className="muted">
                            {money(sub.monthlyPriceMinor, locale)} /{' '}
                            {lang(locale, 'mois', 'شهر', 'month')}
                          </small>
                        </span>
                        {admin && (
                          <SubscriptionDecisionForm locale={locale} subscriptionId={sub.id} />
                        )}
                      </li>
                    )}
                    {promos.map((p) => (
                      <li key={p.promotionId}>
                        <span>
                          <strong>{placeName(p.kind, locale)}</strong>
                          {p.productTitle ? ` · ${p.productTitle}` : ''}{' '}
                          <small className="muted">
                            {p.days} {lang(locale, 'j', 'يوم', 'd')} · {money(p.priceMinor, locale)}
                          </small>
                        </span>
                        {admin && (
                          <PromotionDecisionForm locale={locale} promotionId={p.promotionId} />
                        )}
                      </li>
                    ))}
                  </ul>
                );
              })()}
              <h3>
                {lang(locale, 'Tarifs de cette boutique', 'أسعار هذا المتجر', 'This shop’s rates')}
              </h3>
              {admin ? (
                <SellerTermsForm locale={locale} sellerId={d.seller.sellerId} terms={terms} />
              ) : (
                <p className="muted">
                  {lang(locale, 'Remise', 'الخصم', 'Discount')} : {terms.discountBps / 100} %
                </p>
              )}
              {admin && (
                <>
                  <h3>{lang(locale, 'Offrir des jours', 'إهداء أيام', 'Offer days')}</h3>
                  <GiftPromotionForm
                    locale={locale}
                    sellerId={d.seller.sellerId}
                    offers={d.offers
                      .filter((offer) => offer.status === 'APPROVED')
                      .map((offer) => ({
                        id: offer.offerId,
                        title: locale === 'ar' ? offer.title.ar : offer.title.fr,
                      }))}
                  />
                </>
              )}
            </section>
          )}
          {credit && (
            <section className="panel panel--pad credit-panel" aria-labelledby="credit">
              <div className="ad-credit__head">
                <h2 id="credit" className="panel-title">
                  {lang(locale, 'Crédit publicitaire', 'الرصيد الإعلاني', 'Advertising credit')}
                </h2>
                <p className="ad-credit__balance">
                  <span>{lang(locale, 'Solde', 'الرصيد', 'Balance')}</span>
                  <strong>{money(credit.balanceMinor, locale)}</strong>
                </p>
              </div>
              <div className="credit-panel__grid">
                <AdjustCreditForm locale={locale} sellerId={id} />
                <div>
                  <div className="credit-panel__history-head">
                    <h3>{lang(locale, 'Historique', 'السجل', 'History')}</h3>
                    {credit.history.length > 0 && (
                      <a href={`/admin/sellers/${id}/credit`} download>
                        {lang(locale, 'Exporter (CSV)', 'تصدير CSV', 'Export (CSV)')}
                      </a>
                    )}
                  </div>
                  <CreditHistory entries={credit.history} locale={locale} />
                </div>
              </div>
            </section>
          )}
          {settings && (
            <AutoApproveForm
              locale={locale}
              sellerId={id}
              on={settings.sellerIds.includes(id)}
              everyone={settings.autoApprove}
            />
          )}
          <div className="admin-grid">
            <section className="panel panel--pad" aria-labelledby="profile">
              <h2 id="profile" className="panel-title">
                {t.profile}
              </h2>
              <dl className="kv-list">
                <dt>{t.created}</dt>
                <dd>{orderDate(d.seller.createdAt, locale)}</dd>
                <dt>{t.coverage}</dt>
                <dd>{d.activeDeliveryRates}</dd>
                {d.seller.suspendedReason && (
                  <>
                    <dt>{t.status}</dt>
                    <dd>{d.seller.suspendedReason}</dd>
                  </>
                )}
              </dl>
              {admin && !closed && (
                <SellerProfileForm
                  locale={locale}
                  sellerId={d.seller.sellerId}
                  name={d.seller.name}
                  descriptionFr={d.seller.description.fr}
                  descriptionAr={d.seller.description.ar}
                />
              )}
              <p>{localized(d.seller.description, locale)}</p>
              {!closed && admin && (
                <SellerStatusForm
                  locale={locale}
                  seller={{
                    sellerId: d.seller.sellerId,
                    slug: d.seller.slug,
                    name: d.seller.name,
                    status: d.seller.status,
                    suspendedReason: d.seller.suspendedReason,
                    createdAt: d.seller.createdAt,
                    approvedOffers: d.offers.filter((x) => x.status === 'APPROVED').length,
                    orders: d.orders.length,
                  }}
                />
              )}
            </section>
            {/* Register and NIF check: only when the legal identity is switched on. */}
            {sellerLegalRequired() && (
              <section className="panel panel--pad" aria-labelledby="verification">
                <h2 id="verification" className="panel-title">
                  {verificationCopy[locale].title}
                </h2>
                <SellerVerificationPanel
                  locale={locale}
                  sellerId={d.seller.sellerId}
                  approved={d.seller.status === 'APPROVED' && !closed}
                  legal={d.seller.legal}
                  verification={d.seller.verification}
                  formatDate={
                    d.seller.verification
                      ? orderDate(d.seller.verification.verifiedAt, locale)
                      : null
                  }
                />
              </section>
            )}
            <section className="panel panel--pad" aria-labelledby="logins">
              <h2 id="logins" className="panel-title">
                {t.users}
              </h2>
              <ul className="plain-list">
                {d.users.map((user) => (
                  <li key={user.userId}>
                    <span>
                      {user.email}
                      <small>
                        {[user.phone, user.status && statusLabel(user.status, locale).label]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="kv">
                <span>{t.orders}</span>
                <strong>
                  {Object.entries(d.orderCounts)
                    .map(([status, count]) => `${o[status as keyof typeof o] ?? status}: ${count}`)
                    .join(' · ') || '0'}
                </strong>
              </p>
            </section>
          </div>

          {performance && performance.items[0] && (
            <section className="panel" aria-labelledby="performance">
              <div className="panel-head">
                <h2 id="performance">{performanceCopy[locale].title}</h2>
              </div>
              <PerformanceTable items={performance.items} locale={locale} single />
            </section>
          )}
          <section className="panel" aria-labelledby="offers">
            <div className="panel-head">
              <h2 id="offers">{t.offers}</h2>
              <span>{d.offers.length}</span>
            </div>
            {d.offers.length === 0 ? (
              <p className="panel-empty">{t.none}</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">{t.product}</th>
                      <th scope="col" className="num">
                        {t.price}
                      </th>
                      <th scope="col" className="num">
                        {t.stock}
                      </th>
                      <th scope="col">{t.status}</th>
                      {admin && <th scope="col">{t.actions}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {d.offers.map((offer) => (
                      <tr key={offer.offerId}>
                        <td>
                          <strong>{localized(offer.title, locale)}</strong>
                          {offer.promotion && (
                            <small className="promo-note">
                              {t.promo} {money(offer.promotion.priceMinor, locale)}
                            </small>
                          )}
                        </td>
                        <td className="num strong">
                          <bdi>{money(offer.priceMinor, locale)}</bdi>
                        </td>
                        <td className="num">{offer.availableQuantity}</td>
                        <td>
                          <span className={`badge badge--${tone(offer.status)}`}>
                            {statusLabel(offer.status, locale).label}
                          </span>
                        </td>
                        {admin && (
                          <td>
                            {offer.version !== undefined && !closed && (
                              <OfferTermsForm
                                locale={locale}
                                offerId={offer.offerId}
                                version={offer.version}
                                price={
                                  offer.priceMinor % 100 === 0
                                    ? String(offer.priceMinor / 100)
                                    : (offer.priceMinor / 100).toFixed(2)
                                }
                                stock={offer.availableQuantity}
                                title={localized(offer.title, locale)}
                              />
                            )}
                            <div className="decision">
                              {offer.status === 'SUSPENDED' ? (
                                !closed && (
                                  <AccountActionForm
                                    action="restore-offer"
                                    id={offer.offerId}
                                    label={t.restore}
                                    locale={locale}
                                  />
                                )
                              ) : (
                                <AccountActionForm
                                  action="suspend-offer"
                                  id={offer.offerId}
                                  label={t.suspend}
                                  locale={locale}
                                />
                              )}
                              <AccountActionForm
                                action="remove-offer"
                                id={offer.offerId}
                                label={t.removeOffer}
                                locale={locale}
                                danger
                                warning={t.removeOfferWarn}
                              />
                              <AccountActionForm
                                action="remove-product"
                                id={offer.productId}
                                label={t.removeProduct}
                                locale={locale}
                                danger
                                warning={t.removeProductWarn}
                              />
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Everything else the shop has: product proposals, discount codes, delivery. */}
          <section className="panel" aria-labelledby="products">
            <div className="panel-head">
              <h2 id="products">
                {lang(locale, 'Produits proposés', 'المنتجات المقترحة', 'Proposed products')}
              </h2>
              <span>{d.products?.length ?? 0}</span>
            </div>
            {!d.products?.length ? (
              <p className="panel-empty">{t.none}</p>
            ) : (
              <ul className="plain-list panel-list">
                {d.products.map((p) => (
                  <li key={p.submissionId}>
                    <span>
                      <strong>{p.title.fr}</strong>{' '}
                      <bdi lang="ar" dir="rtl">
                        {p.title.ar}
                      </bdi>
                      <small>
                        {p.category} · {orderDate(p.createdAt, locale)}
                        {p.reviewReason ? ` · ${p.reviewReason}` : ''}
                      </small>
                    </span>
                    <span className="decision">
                      <span className={`badge badge--${tone(p.status)}`}>
                        {statusLabel(p.status, locale).label}
                      </span>
                      {p.status === 'PENDING_REVIEW' && (
                        <Link href={href('/moderation/products', locale)}>
                          {lang(locale, 'Examiner', 'مراجعة', 'Review')}
                        </Link>
                      )}
                      {admin && p.productId && (
                        <AccountActionForm
                          action="remove-product"
                          id={p.productId}
                          label={t.removeProduct}
                          locale={locale}
                          danger
                          warning={t.removeProductWarn}
                        />
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="admin-grid">
            <section className="panel" aria-labelledby="coupons">
              <div className="panel-head">
                <h2 id="coupons">
                  {lang(locale, 'Codes promo', 'رموز التخفيض', 'Discount codes')}
                </h2>
                <span>{d.coupons?.length ?? 0}</span>
              </div>
              {!d.coupons?.length ? (
                <p className="panel-empty">{t.none}</p>
              ) : (
                <ul className="plain-list panel-list">
                  {d.coupons.map((c) => (
                    <li key={c.couponId}>
                      <span>
                        <strong className="mono">{c.code}</strong> −{c.percentOff} %
                        <small>
                          {lang(locale, 'Utilisé', 'استُعمل', 'Used')} {c.usedCount}
                          {c.maxUses ? ` / ${c.maxUses}` : ''}
                          {c.endsAt ? ` · ${orderDate(c.endsAt, locale)}` : ''}
                        </small>
                      </span>
                      <span className="decision">
                        <span className={`badge badge--${c.active ? 'good' : 'wait'}`}>
                          {c.active
                            ? lang(locale, 'Actif', 'مفعّل', 'On')
                            : lang(locale, 'Désactivé', 'معطّل', 'Off')}
                        </span>
                        {admin && (
                          <>
                            <AccountActionForm
                              action={c.active ? 'coupon-off' : 'coupon-on'}
                              id={c.couponId}
                              label={
                                c.active
                                  ? lang(locale, 'Désactiver', 'تعطيل', 'Turn off')
                                  : lang(locale, 'Activer', 'تفعيل', 'Turn on')
                              }
                              locale={locale}
                            />
                            <AccountActionForm
                              action="delete-coupon"
                              id={c.couponId}
                              label={lang(locale, 'Supprimer', 'حذف', 'Delete')}
                              locale={locale}
                              danger
                              warning={lang(
                                locale,
                                'Le code ne marchera plus ; les commandes passées gardent leur réduction.',
                                'لن يعمل الرمز بعد الآن؛ تحتفظ الطلبات السابقة بتخفيضها.',
                                'The code stops working; past orders keep their discount.',
                              )}
                            />
                          </>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="panel" aria-labelledby="delivery">
              <div className="panel-head">
                <h2 id="delivery">{lang(locale, 'Livraison', 'التوصيل', 'Delivery')}</h2>
                <span>
                  {d.deliveryRates?.filter((r) => r.enabled).length ?? d.activeDeliveryRates}
                </span>
              </div>
              {!d.deliveryRates?.some((r) => r.enabled) ? (
                <p className="panel-empty">{t.none}</p>
              ) : (
                <ul className="plain-list panel-list">
                  {d.deliveryRates
                    .filter((r) => r.enabled)
                    .map((r) => (
                      <li key={r.destinationId}>
                        <span>
                          <strong>{r.name}</strong>
                          <small>
                            {r.kind === 'WILAYA'
                              ? lang(locale, 'Wilaya', 'ولاية', 'Province')
                              : lang(locale, 'Commune', 'بلدية', 'Commune')}{' '}
                            · <bdi>{money(r.shippingFeeMinor, locale)}</bdi>
                          </small>
                        </span>
                        {admin && !closed && (
                          <DeliveryRateForm locale={locale} sellerId={d.seller.sellerId} rate={r} />
                        )}
                      </li>
                    ))}
                </ul>
              )}
              {admin && !closed && d.deliveryRates?.some((r) => !r.enabled) && (
                // Places the shop switched off: kept folded, to switch one on again.
                <details className="admin-edit admin-folded">
                  <summary>
                    {lang(locale, 'Lieux désactivés', 'أماكن معطّلة', 'Places switched off')} (
                    {d.deliveryRates.filter((r) => !r.enabled).length})
                  </summary>
                  <ul className="plain-list panel-list">
                    {d.deliveryRates
                      .filter((r) => !r.enabled)
                      .map((r) => (
                        <li key={r.destinationId}>
                          <span>
                            <strong>{r.name}</strong>
                          </span>
                          <DeliveryRateForm locale={locale} sellerId={d.seller.sellerId} rate={r} />
                        </li>
                      ))}
                  </ul>
                </details>
              )}
            </section>
          </div>

          <div className="admin-grid">
            <section className="panel" aria-labelledby="orders">
              <div className="panel-head">
                <h2 id="orders">{t.orders}</h2>
              </div>
              {d.orders.length === 0 ? (
                <p className="panel-empty">{t.none}</p>
              ) : (
                <ul className="plain-list panel-list">
                  {d.orders.map((order) => (
                    <li key={order.sellerOrderId}>
                      <span>
                        {order.recipient ?? '—'} · <bdi>{money(order.totalMinor, locale)}</bdi>
                        <small>
                          {orderDate(order.createdAt, locale)} ·{' '}
                          <span className="mono">{order.sellerOrderId.slice(0, 8)}</span>
                        </small>
                      </span>
                      <span className={`badge badge--${tone(order.status)}`}>
                        {o[order.status as keyof typeof o] ?? order.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="panel" aria-labelledby="reviews">
              <div className="panel-head">
                <h2 id="reviews">{t.reviews}</h2>
                <span>{d.reviews.length}</span>
              </div>
              {d.reviews.length === 0 ? (
                <p className="panel-empty">{t.none}</p>
              ) : (
                <ul className="plain-list panel-list">
                  {d.reviews.map((review) => (
                    <li key={review.reviewId}>
                      <span>
                        {'★'.repeat(review.rating)} · {review.product}
                        <small>{review.body ?? ''}</small>
                      </span>
                      {admin && (
                        <AccountActionForm
                          action="delete-review"
                          id={review.reviewId}
                          label={t.deleteReview}
                          locale={locale}
                          danger
                          warning={t.deleteReviewWarn}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {!closed && admin && (
            <section className="panel panel--pad danger-zone" aria-labelledby="danger">
              <h2 id="danger" className="panel-title">
                {t.danger}
              </h2>
              <p>{t.dangerBody}</p>
              <AccountActionForm
                action="close-seller"
                id={d.seller.sellerId}
                label={t.danger}
                locale={locale}
                danger
                warning={t.dangerWarn}
              />
            </section>
          )}
        </div>
      )}
    </Shell>
  );
}
