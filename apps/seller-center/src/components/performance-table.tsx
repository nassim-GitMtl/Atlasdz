import Link from 'next/link';
import type { SellerPerformance } from '@/lib/admin';
import { href, type Locale } from '@/lib/i18n';
import { performanceCopy } from '@/lib/performance-copy';

const percent = (value: number | null, locale: Locale) =>
  value === null
    ? null
    : new Intl.NumberFormat(locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ', {
        style: 'percent',
        maximumFractionDigits: 0,
      }).format(value);

/** Shops' performance, flagged first (staff). `single` drops the shop column. */
export function PerformanceTable({
  items,
  locale,
  single = false,
}: {
  readonly items: readonly SellerPerformance[];
  readonly locale: Locale;
  readonly single?: boolean;
}) {
  const t = performanceCopy[locale];
  return (
    // Focusable and named: keyboards can scroll it on narrow screens.
    <div className="table-scroll" tabIndex={0} role="region" aria-label={t.title}>
      <table className="data-table">
        <thead>
          <tr>
            {!single && <th scope="col">{t.shop}</th>}
            <th scope="col" className="num">
              {t.received}
            </th>
            <th scope="col" className="num">
              {t.acceptance}
            </th>
            <th scope="col" className="num">
              {t.time}
            </th>
            <th scope="col" className="num">
              {t.refused}
            </th>
            <th scope="col" className="num">
              {t.failures}
            </th>
            <th scope="col" className="num">
              {t.rating}
            </th>
            <th scope="col">{t.alerts}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => (
            <tr key={row.sellerId}>
              {!single && (
                <td>
                  <Link href={href(`/admin/sellers/${row.sellerId}`, locale)}>{row.name}</Link>
                </td>
              )}
              <td className="num">{row.received}</td>
              <td className="num">{percent(row.acceptanceRate, locale) ?? t.notEnough}</td>
              <td className="num">
                {row.medianAcceptHours === null ? t.notEnough : t.hours(row.medianAcceptHours)}
              </td>
              <td className="num">
                {row.rejected} / {row.expired}
              </td>
              <td className="num">
                {percent(row.failureRate, locale) ?? t.notEnough}{' '}
                <small className="muted">
                  ({row.failed}/{row.delivered + row.failed})
                </small>
              </td>
              <td className="num">
                {row.rating === null ? t.notEnough : `${row.rating} ★`}{' '}
                <small className="muted">({row.reviews})</small>
              </td>
              <td>
                {row.flags.length === 0 ? (
                  <span className="muted">{t.none}</span>
                ) : (
                  row.flags.map((flag) => (
                    <span key={flag} className="badge badge--bad">
                      {t.flags[flag]}
                    </span>
                  ))
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
