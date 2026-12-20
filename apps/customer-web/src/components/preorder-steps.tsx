import type { SellerOrder } from '@atlas/contracts';
import { formatMoney } from '@/lib/catalog-view';
import type { Locale } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { preorderCopy } from '@/lib/preorder';

/**
 * A pre-order's way (owner, 2026-12-20): sent, accepted with the deposit, bought, arrived in
 * Algeria; then the usual delivery steps. Amounts are those the shop recorded.
 */
export function PreorderSteps({
  order,
  locale,
}: {
  readonly order: SellerOrder;
  readonly locale: Locale;
}) {
  const t = preorderCopy[locale];
  const imported = order.preorderImport;
  const steps = [
    { key: 'PLACED', at: order.createdAt },
    { key: 'ACCEPTED', at: imported?.acceptedAt ?? null },
    { key: 'BOUGHT', at: imported?.boughtAt ?? null },
    { key: 'ARRIVED', at: imported?.arrivedAt ?? null },
  ] as const;
  return (
    <div className="preorder-steps">
      <ol>
        {steps.map((step) => (
          <li key={step.key} className={step.at ? 'is-done' : ''}>
            <span>{t.steps[step.key]}</span>
            {step.at && <time dateTime={step.at}>{orderDate(step.at, locale)}</time>}
          </li>
        ))}
      </ol>
      {imported && (
        <>
          <p>
            {t.paid}: <strong>{formatMoney(imported.depositMinor, locale)}</strong> · {t.left}:{' '}
            <strong>
              {formatMoney(Math.max(0, order.snapshot.totalMinor - imported.depositMinor), locale)}
            </strong>
          </p>
          <p className="muted">{t.note}</p>
        </>
      )}
    </div>
  );
}
