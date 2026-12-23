import { isFlashSale } from '@atlas/contracts';
import { FlashCountdown } from './flash-countdown';
import { formatMoney } from '@/lib/catalog-view';
import { intlLocale, lang, type Locale } from '@/lib/i18n';
import { promoPercent } from '@/lib/promotions';

/**
 * The product page's promotion block (owner, 2026-12-23, canvas QMz1gBAU1oMFZ5rHyQ6cPY): the cut,
 * the shop's own regular price, the saving and the real end, then the price after it.
 */
export function PromoPanel({
  priceMinor,
  regularPriceMinor,
  afterMinor,
  endsAt,
  locale,
}: {
  readonly priceMinor: number;
  readonly regularPriceMinor?: number | null | undefined;
  /** The price after the promotion when it differs from the struck price (a recent raise). */
  readonly afterMinor?: number | null | undefined;
  readonly endsAt?: string | null | undefined;
  readonly locale: Locale;
}) {
  const cut = promoPercent({ priceMinor, regularPriceMinor });
  if (cut === null || !regularPriceMinor) return null;
  const until = endsAt
    ? new Intl.DateTimeFormat(intlLocale(locale), {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'Africa/Algiers',
      }).format(new Date(endsAt))
    : null;
  const regular = formatMoney(regularPriceMinor, locale);
  const after = formatMoney(afterMinor ?? regularPriceMinor, locale);
  return (
    <section className="promo-panel" aria-label={lang(locale, 'Promotion', 'عرض', 'Deal')}>
      <div className="promo-panel__band">
        <strong>{lang(locale, 'Promotion limitée', 'عرض محدود', 'Limited-time deal')}</strong>
        {endsAt && isFlashSale(endsAt) ? (
          <FlashCountdown endsAt={endsAt} locale={locale} />
        ) : until ? (
          <small>{lang(locale, `jusqu’au ${until}`, `حتى ${until}`, `until ${until}`)}</small>
        ) : null}
      </div>
      <div className="promo-panel__body">
        <p className="promo-panel__price">
          <span>−{cut} %</span>
          <strong dir="ltr">{formatMoney(priceMinor, locale)}</strong>
        </p>
        <p>
          {lang(
            locale,
            'Prix habituel de la boutique : ',
            'السعر المعتاد للمتجر: ',
            'Shop’s usual price: ',
          )}
          <s>
            <bdi>{regular}</bdi>
          </s>
          {' · '}
          {lang(locale, 'vous économisez ', 'توفّر ', 'you save ')}
          <b>
            <bdi>{formatMoney(regularPriceMinor - priceMinor, locale)}</bdi>
          </b>
        </p>
        {until && (
          <p className="promo-panel__after">
            {lang(
              locale,
              `Prix en promotion jusqu’au ${until}, puis ${after}.`,
              `السعر المخفّض حتى ${until}، ثم ${after}.`,
              `Sale price until ${until}, then ${after}.`,
            )}
          </p>
        )}
      </div>
    </section>
  );
}
