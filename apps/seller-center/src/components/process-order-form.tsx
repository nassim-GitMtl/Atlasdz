'use client';
import { useActionState } from 'react';
import type { SellerOrder } from '@atlas/contracts';
import { processOrderAction } from '@/app/orders/actions';
import { copy, href, intlLocale, lang, type Locale } from '@/lib/i18n';
import { orderText } from '@/lib/orders-copy';
import { orderNextStep } from '@/lib/order-next-step';
import { fill } from '@/lib/dashboard-copy';
import { DELIVERY_AUTO_CONFIRM_DAYS } from '@atlas/contracts';
/** When a reported delivery is confirmed automatically (7 days after the shop's report). */
function autoConfirmDate(order: SellerOrder, locale: Locale) {
  const reported = [...order.history].reverse().find((h) => h.status === 'DELIVERY_REPORTED');
  const at = new Date(reported?.occurredAt ?? Date.now());
  at.setDate(at.getDate() + DELIVERY_AUTO_CONFIRM_DAYS);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Algiers',
  }).format(at);
}
export function ProcessOrderForm({
  order,
  locale,
  shipDefaults,
}: {
  readonly order: SellerOrder;
  readonly locale: Locale;
  /** From the courier parcel, when one was created: the seller only confirms. */
  readonly shipDefaults?:
    { readonly carrier: string; readonly trackingReference: string } | undefined;
}) {
  const [state, action, pending] = useActionState(processOrderAction, {});
  const live = order.dataClass === 'live';
  const t = orderText(locale, live);
  const next = orderNextStep(order.status);
  if (next === 'DONE' || next === 'CLOSED') return null;
  return (
    <form action={action} className="order-reject-form">
      <input name="sellerOrderId" type="hidden" value={order.id} />
      <input name="version" type="hidden" value={order.version} />
      <input name="dataClass" type="hidden" value={order.dataClass} />
      <input name="status" type="hidden" value={order.status} />
      {/* One click per step (owner, 2026-12-10); refusing keeps its own confirmation. */}
      <input name="confirm" type="hidden" value="yes" />
      {next === 'SHIP' && (
        <>
          <p>{t.shippingHint}</p>
          <label htmlFor="test-carrier">{t.carrier}</label>
          <input
            id="test-carrier"
            name="carrier"
            required
            minLength={2}
            maxLength={80}
            defaultValue={
              shipDefaults?.carrier ??
              order.snapshot.courier?.name ??
              (live
                ? lang(locale, 'Livraison par la boutique', 'توصيل المتجر', 'Shop delivery')
                : undefined)
            }
            placeholder={live ? undefined : 'TEST Carrier'}
          />
          <label htmlFor="test-tracking">
            {t.tracking}{' '}
            <small className="muted">
              {lang(
                locale,
                '(facultatif : sinon la référence de la commande)',
                '(اختياري: وإلا مرجع الطلب)',
                '(optional: else the order reference)',
              )}
            </small>
          </label>
          <input
            id="test-tracking"
            name="trackingReference"
            minLength={3}
            maxLength={80}
            pattern="[A-Za-z0-9_\-]+"
            defaultValue={shipDefaults?.trackingReference}
            placeholder={live ? undefined : 'TEST-001'}
          />
        </>
      )}
      {next === 'CONFIRM_DELIVERY' && (
        <>
          <p>{fill(t.autoConfirm, { date: autoConfirmDate(order, locale) })}</p>
          <label className="check-line">
            <input type="checkbox" name="verified" value="yes" required />
            {t.confirmVerified}
          </label>
        </>
      )}
      <button className="button" name="action" value={next} type="submit" disabled={pending}>
        {pending ? t.busy : t[next]}
      </button>
      {next === 'REPORT_DELIVERY' && (
        <button
          className="button secondary"
          name="action"
          value="REPORT_DELIVERY_FAILED"
          type="submit"
          disabled={pending}
        >
          {t.REPORT_DELIVERY_FAILED}
        </button>
      )}
      {state.error && (
        <div className="notice error" role="alert">
          <p>{copy[locale][state.error]}</p>
          <a href={href(state.error === 'unauthorized' ? '/login' : `/orders/${order.id}`, locale)}>
            {state.error === 'unauthorized' ? copy[locale].reconnect : copy[locale].retry}
          </a>
        </div>
      )}
    </form>
  );
}
