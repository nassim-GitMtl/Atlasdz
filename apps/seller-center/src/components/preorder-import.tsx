'use client';

import type { SellerOrder } from '@atlas/contracts';
import { useActionState } from 'react';
import { preorderStageAction } from '@/app/orders/actions';
import { copy, href, lang, money, type Locale } from '@/lib/i18n';

/**
 * One product on the import list (owner, 2026-12-20): its pre-orders to buy and those bought,
 * ticked and moved forward together (a partial purchase leaves the others where they are).
 */
export function PreorderImportGroup({
  title,
  orders,
  locale,
}: {
  readonly title: string;
  readonly orders: readonly SellerOrder[];
  readonly locale: Locale;
}) {
  const toBuy = orders.filter((order) => order.preorderImport?.stage === 'TO_BUY');
  const bought = orders.filter((order) => order.preorderImport?.stage === 'BOUGHT');
  const pieces = (list: readonly SellerOrder[]) =>
    list.reduce(
      (sum, order) => sum + order.snapshot.items.reduce((n, item) => n + item.quantity, 0),
      0,
    );
  const deposits = orders.reduce(
    (sum, order) => sum + (order.preorderImport?.depositMinor ?? 0),
    0,
  );
  return (
    <section className="panel panel--pad preorder-group">
      <div className="panel-head">
        <h2>{title}</h2>
        <small>
          {orders.length} {lang(locale, 'précommande(s)', 'طلب مسبق', 'pre-order(s)')} ·{' '}
          {lang(locale, 'acomptes', 'العرابين', 'deposits')} {money(deposits, locale)}
        </small>
      </div>
      {toBuy.length > 0 && (
        <StageForm
          orders={toBuy}
          next="BOUGHT"
          heading={`${lang(locale, 'À acheter', 'للشراء', 'To buy')} · ${pieces(toBuy)}`}
          button={lang(locale, 'Marquer « Acheté »', 'تحديد «تم الشراء»', 'Mark « Bought »')}
          locale={locale}
        />
      )}
      {bought.length > 0 && (
        <StageForm
          orders={bought}
          next="ARRIVED"
          heading={`${lang(locale, 'Acheté', 'تم الشراء', 'Bought')} · ${pieces(bought)}`}
          button={lang(
            locale,
            'Marquer « Arrivé en Algérie »',
            'تحديد «وصل إلى الجزائر»',
            'Mark « Arrived in Algeria »',
          )}
          locale={locale}
        />
      )}
    </section>
  );
}

function StageForm({
  orders,
  next,
  heading,
  button,
  locale,
}: {
  readonly orders: readonly SellerOrder[];
  readonly next: 'BOUGHT' | 'ARRIVED';
  readonly heading: string;
  readonly button: string;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(preorderStageAction, {});
  return (
    <form action={action} className="preorder-stage">
      <h3>{heading}</h3>
      <input type="hidden" name="stage" value={next} />
      <ul>
        {orders.map((order) => (
          <li key={order.id}>
            <label className="check-line">
              <input type="checkbox" name="sellerOrderId" value={order.id} defaultChecked />
              <span>
                <a href={href(`/orders/${order.id}`, locale)}>#{order.id.slice(0, 8)}</a>{' '}
                {order.deliveryContact?.recipientName ?? ''} ·{' '}
                {order.snapshot.items.reduce((n, item) => n + item.quantity, 0)} ·{' '}
                {lang(locale, 'acompte', 'عربون', 'deposit')}{' '}
                {money(order.preorderImport?.depositMinor ?? 0, locale)}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button className="button" type="submit" disabled={pending}>
        {button}
      </button>
      {state.error && (
        <p className="notice error" role="alert">
          {copy[locale][state.error]}
        </p>
      )}
    </form>
  );
}
