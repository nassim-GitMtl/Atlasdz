import { intlLocale, type Locale } from '@/lib/i18n';
import { verifiedLabel, verifiedMeaning } from '@/lib/verified-seller';

/**
 * "Verified seller" chip, shown only when staff recorded the register and NIF check
 * (`verifiedAt`). `detailed` adds the meaning and the check date below (store page); elsewhere
 * the meaning is the chip's tooltip and accessible description.
 */
export function VerifiedBadge({
  locale,
  verifiedAt,
  detailed = false,
}: {
  readonly locale: Locale;
  readonly verifiedAt: string | null | undefined;
  readonly detailed?: boolean;
}) {
  if (!verifiedAt) return null;
  const date = detailed
    ? new Intl.DateTimeFormat(intlLocale(locale), {
        dateStyle: 'long',
        timeZone: 'Africa/Algiers',
      }).format(new Date(verifiedAt))
    : null;
  const meaning = verifiedMeaning(locale, date);
  return (
    <>
      <span className="verified-badge" title={meaning}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14">
          <path
            d="M8 1.2 9.8 2.6l2.3-.1.7 2.2 1.9 1.3-.8 2.1.8 2.1-1.9 1.3-.7 2.2-2.3-.1L8 14.8l-1.8-1.4-2.3.1-.7-2.2L1.3 10l.8-2.1-.8-2.1 1.9-1.3.7-2.2 2.3.1Z"
            fill="currentColor"
          />
          <path
            d="m5.3 8.2 1.9 1.9 3.6-3.8"
            fill="none"
            stroke="#fff"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {verifiedLabel(locale)}
        {!detailed && <span className="sr-only"> — {meaning}</span>}
      </span>
      {detailed && <p className="verified-note">{meaning}</p>}
    </>
  );
}
