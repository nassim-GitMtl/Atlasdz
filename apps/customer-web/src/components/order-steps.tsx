import { SIMPLE_ORDER_STEPS, simpleOrderStep, type SimpleOrderStep } from '@atlas/contracts';
import { lang, type Locale } from '@/lib/i18n';

export const stepLabel = (step: SimpleOrderStep, locale: Locale) =>
  ({
    NEW: lang(locale, 'Envoyée', 'مُرسل', 'Sent'),
    ACCEPTED: lang(locale, 'Acceptée', 'مقبول', 'Accepted'),
    SHIPPED: lang(locale, 'Expédiée', 'مشحون', 'Shipped'),
    DELIVERED: lang(locale, 'Livrée', 'مُسلَّم', 'Delivered'),
    PROBLEM: lang(locale, 'Problème', 'مشكلة', 'Problem'),
  })[step];

/** A shop parcel's simple steps (owner, 2026-12-10), with the detailed status in words. */
export function OrderSteps({
  status,
  locale,
  detail,
}: {
  readonly status: Parameters<typeof simpleOrderStep>[0];
  readonly locale: Locale;
  readonly detail: string;
}) {
  const step = simpleOrderStep(status);
  if (step === 'PROBLEM')
    return (
      <div className="order-steps order-steps--problem" role="status">
        <span className="status-badge status-badge--bad">{stepLabel('PROBLEM', locale)}</span>
        <span>{detail}</span>
      </div>
    );
  const index = SIMPLE_ORDER_STEPS.indexOf(step);
  return (
    <div className="order-steps" role="status">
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
      <p className="order-steps__detail">{detail}</p>
    </div>
  );
}
