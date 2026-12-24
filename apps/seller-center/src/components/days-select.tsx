import type { ComponentProps } from 'react';
import { lang, type Locale } from '@/lib/i18n';
import { dayCounts } from '@/lib/day-counts';

/** A number of days, chosen in a list and never typed (owner, 2026-12-24). */
export function DaysSelect({
  locale,
  min,
  max,
  optional = false,
  ...select
}: ComponentProps<'select'> & {
  readonly locale: Locale;
  readonly min: number;
  readonly max: number;
  /** Adds an empty first choice. */
  readonly optional?: boolean;
}) {
  const saved = Number(select.value ?? select.defaultValue);
  return (
    <select {...select}>
      {optional && <option value="">—</option>}
      {dayCounts(min, max, saved || undefined).map((n) => (
        <option key={n} value={n}>
          {n === 0
            ? lang(locale, 'Le jour même', 'في نفس اليوم', 'Same day')
            : lang(
                locale,
                n === 1 ? '1 jour' : `${n} jours`,
                n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يومًا`,
                n === 1 ? '1 day' : `${n} days`,
              )}
        </option>
      ))}
    </select>
  );
}

/** « 3 » or « 2-4 » days in a tight table: the shortest and the longest, both chosen in a list. */
export function DaysRangeSelect({
  locale,
  label,
  value,
  onChange,
}: {
  readonly locale: Locale;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const [min = '', max = min] = value.split('-').map((part) => part.trim());
  const write = (from: string, to: string) =>
    onChange(from === '' ? '' : from === to ? from : `${from}-${to}`);
  const choices = (from: number) => (
    <>
      <option value="">—</option>
      {dayCounts(from, 30).map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </>
  );
  return (
    <span className="days-range" dir="ltr">
      <select
        aria-label={`${label} · ${lang(locale, 'au plus tôt', 'على الأقل', 'earliest')}`}
        value={min}
        onChange={(event) => {
          const from = event.target.value;
          write(from, max === '' || Number(max) < Number(from) ? from : max);
        }}
      >
        {choices(1)}
      </select>
      –
      <select
        aria-label={`${label} · ${lang(locale, 'au plus tard', 'على الأكثر', 'latest')}`}
        value={max}
        onChange={(event) =>
          write(event.target.value && (min || event.target.value), event.target.value)
        }
      >
        {choices(Number(min) || 1)}
      </select>
    </span>
  );
}
