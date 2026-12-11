import { CheckCircle, Circle, Clock } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import type { Onboarding, OnboardingStep } from '@atlas/contracts';
import { fill } from '@/lib/dashboard-copy';
import { href, type Locale } from '@/lib/i18n';
import { onboardingCopy, onboardingSteps } from '@/lib/onboarding-copy';

const percent = (o: Onboarding) => Math.round((o.done / o.total) * 100);
/** Where a step's button leads (DETAILS opens the first product to complete). */
function pathOf(step: OnboardingStep) {
  if (step.key === 'DETAILS')
    return step.fixSubmissionId ? `/products/${step.fixSubmissionId}/edit` : '/products';
  return onboardingSteps[step.key].path;
}
/** The first step a shop can act on (approval is only waited for). */
const nextStep = (o: Onboarding) =>
  o.steps.find((s) => !s.done && s.key !== 'APPROVED') ?? o.steps.find((s) => !s.done);

function Bar({ value, label }: { readonly value: number; readonly label: string }) {
  return (
    <div
      className="onboarding-bar"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-label={label}
    >
      <i style={{ width: `${value}%` }} />
    </div>
  );
}

/** Tableau de bord: progress and the next step, until the set-up is complete. */
export function OnboardingCard({
  onboarding,
  locale,
}: {
  readonly onboarding: Onboarding;
  readonly locale: Locale;
}) {
  if (onboarding.done >= onboarding.total) return null;
  const t = onboardingCopy[locale];
  const value = percent(onboarding);
  const next = nextStep(onboarding);
  const nextPath = next ? pathOf(next) : undefined;
  return (
    <section className="onboarding-card" aria-labelledby="onboarding-title">
      <div className="onboarding-card-head">
        <h2 id="onboarding-title">{fill(t.ready, { percent: value })}</h2>
        <span>{fill(t.count, { done: onboarding.done, total: onboarding.total })}</span>
      </div>
      <Bar value={value} label={fill(t.ready, { percent: value })} />
      {next && (
        <p className="onboarding-next">
          {fill(t.next, { step: onboardingSteps[next.key].title[locale] })}
        </p>
      )}
      <div className="onboarding-actions">
        {nextPath && (
          <Link className="button" href={href(nextPath, locale)}>
            {t.continue}
          </Link>
        )}
        <Link className="link-arrow" href={href('/start', locale)}>
          {t.all} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}

/** « Démarrage »: every step with why it matters and its button; done steps fold away. */
export function OnboardingSteps({
  onboarding,
  locale,
}: {
  readonly onboarding: Onboarding;
  readonly locale: Locale;
}) {
  const t = onboardingCopy[locale];
  const value = percent(onboarding);
  const next = nextStep(onboarding);
  return (
    <div className="onboarding">
      <div className="onboarding-summary">
        <strong>
          {onboarding.done >= onboarding.total ? t.finished : fill(t.ready, { percent: value })}
        </strong>
        <span>{fill(t.count, { done: onboarding.done, total: onboarding.total })}</span>
        <Bar value={value} label={fill(t.ready, { percent: value })} />
        {onboarding.done >= onboarding.total && <p>{t.finishedBody}</p>}
      </div>
      <ol className="onboarding-steps">
        {onboarding.steps.map((step) => {
          const words = onboardingSteps[step.key];
          const path = pathOf(step);
          const waiting = step.key === 'APPROVED' && !step.done;
          const detail =
            step.key === 'PRODUCTS' && !step.done
              ? fill(t.onSale, { count: step.count ?? 0 })
              : step.key === 'DETAILS' && !step.done && (step.count ?? 0) > 0
                ? fill(t.toComplete, { count: step.count ?? 0 })
                : null;
          return (
            <li
              key={step.key}
              className={`onboarding-step${step.done ? ' is-done' : ''}${step === next ? ' is-next' : ''}`}
            >
              <span className="onboarding-icon" aria-hidden="true">
                {step.done ? (
                  <CheckCircle size={24} weight="fill" />
                ) : waiting ? (
                  <Clock size={24} weight="bold" />
                ) : (
                  <Circle size={24} weight="bold" />
                )}
              </span>
              <div className="onboarding-body">
                <h3>{words.title[locale]}</h3>
                {step.done ? null : (
                  <>
                    <p>{words.why[locale]}</p>
                    {detail && <p className="onboarding-detail">{detail}</p>}
                    {words.action && path && (
                      <Link
                        className={step === next ? 'button' : 'button secondary'}
                        href={href(path, locale)}
                      >
                        {words.action[locale]}
                      </Link>
                    )}
                  </>
                )}
              </div>
              <span className={`onboarding-state${step.done ? ' is-done' : ''}`}>
                {step.done ? t.done : waiting ? t.waiting : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
