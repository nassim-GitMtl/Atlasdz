import { SIMPLE_ORDER_STEPS, simpleOrderStep, type SellerOrder } from '@atlas/contracts';
import { lang, type Locale } from '@/lib/i18n';

type Step = (typeof SIMPLE_ORDER_STEPS)[number] | 'PROBLEM';
export const stepLabel = (step: Step, locale: Locale) =>
  ({
    NEW: lang(locale, 'Nouvelle', 'جديد', 'New'),
    ACCEPTED: lang(locale, 'Acceptée', 'مقبول', 'Accepted'),
    SHIPPED: lang(locale, 'Expédiée', 'مشحون', 'Shipped'),
    DELIVERED: lang(locale, 'Livrée', 'مُسلَّم', 'Delivered'),
    PROBLEM: lang(locale, 'Problème', 'مشكلة', 'Problem'),
  })[step];

/**
 * The order's simple steps (owner, 2026-12-10): Nouvelle → Acceptée → Expédiée → Livrée, or
 * Problème with what happened.
 */
export function OrderSteps({
  status,
  locale,
  detail,
}: {
  readonly status: SellerOrder['status'];
  readonly locale: Locale;
  /** The detailed status in words (shown under the steps). */
  readonly detail: string;
}) {
  const step = simpleOrderStep(status);
  if (step === 'PROBLEM')
    return (
      <div className="order-steps order-steps--problem" role="status">
        <span className="badge badge--bad">{stepLabel('PROBLEM', locale)}</span>
        <span>{detail}</span>
      </div>
    );
  const index = SIMPLE_ORDER_STEPS.indexOf(step);
  return (
    <div className="order-steps">
      <ol>
        {SIMPLE_ORDER_STEPS.map((name, i) => (
          <li
            key={name}
            className={i < index ? 'is-done' : i === index ? 'is-current' : ''}
            aria-current={i === index ? 'step' : undefined}
          >
            <span className="order-steps__dot" aria-hidden="true">
              {i < index ? '✓' : i + 1}
            </span>
            <span>{stepLabel(name, locale)}</span>
          </li>
        ))}
      </ol>
      <p className="muted">{detail}</p>
    </div>
  );
}
