import type { RevenueReport } from '@atlas/contracts';
import { intlLocale, lang, money, type Locale } from '@/lib/i18n';

/**
 * Revenue by month, stacked by source (validated palette: commission #0d9488, promotions
 * #2957f5, plans #c2410c). One axis; a legend, a tooltip on hover or keyboard focus, and the
 * same figures as a table.
 */
const SOURCES = [
  { key: 'commissionMinor', color: '#0d9488', label: ['Commission', 'العمولة', 'Commission'] },
  { key: 'promotionsMinor', color: '#2957f5', label: ['Mises en avant', 'الإبراز', 'Promotions'] },
  { key: 'planMinor', color: '#c2410c', label: ['Formules Pro', 'باقات Pro', 'Pro plans'] },
] as const;

/** A round top for the axis: 1, 2 or 5 × a power of ten, in dinars. */
function niceTop(maxMinor: number) {
  // At least 1 000 DA, so small months never show fractions of a dinar on the axis.
  const dinars = Math.max(1000, maxMinor / 100);
  const power = 10 ** Math.floor(Math.log10(dinars));
  const step = [1, 2, 5, 10].map((m) => m * power).find((v) => v >= dinars) ?? 10 * power;
  return step * 100;
}

export function RevenueChart({
  months,
  locale,
}: {
  readonly months: RevenueReport['months'];
  readonly locale: Locale;
}) {
  const total = (m: RevenueReport['months'][number]) =>
    m.commissionMinor + m.promotionsMinor + m.planMinor;
  const top = niceTop(Math.max(0, ...months.map(total)));
  const name = (m: string) =>
    new Date(`${m}-15T12:00:00Z`).toLocaleDateString(intlLocale(locale), {
      month: 'short',
      year: months.length > 6 ? '2-digit' : undefined,
    });
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((f) => Math.round(top * f));
  const empty = months.every((m) => total(m) === 0);
  return (
    <figure className="revenue-chart">
      <ul className="revenue-chart__legend">
        {SOURCES.map((s) => (
          <li key={s.key}>
            <span aria-hidden="true" style={{ background: s.color }} />
            {lang(locale, s.label[0], s.label[1], s.label[2])}
          </li>
        ))}
      </ul>
      {empty && (
        <p className="revenue-chart__empty" role="status">
          {lang(
            locale,
            'Aucun revenu sur la période pour l’instant : les barres apparaîtront avec les premiers relevés.',
            'لا إيرادات في هذه الفترة بعد: ستظهر الأعمدة مع أول الكشوف.',
            'No revenue in this period yet: bars appear with the first statements.',
          )}
        </p>
      )}
      <div className="revenue-chart__plot">
        <div className="revenue-chart__axis" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t}>{money(t, locale)}</span>
          ))}
        </div>
        <div
          className="revenue-chart__bars"
          style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}
        >
          {months.map((m) => (
            <div
              key={m.month}
              className="revenue-chart__col"
              tabIndex={0}
              role="img"
              aria-label={`${name(m.month)}${m.estimate ? ` (${lang(locale, 'estimation', 'تقدير', 'estimate')})` : ''} : ${money(total(m), locale)} — ${SOURCES.map((s) => `${lang(locale, s.label[0], s.label[1], s.label[2])} ${money(m[s.key], locale)}`).join(', ')}`}
            >
              <div className="revenue-chart__stack">
                {[...SOURCES].reverse().map((s, i) =>
                  m[s.key] > 0 ? (
                    <span
                      key={s.key}
                      className={i === 0 ? 'is-top' : undefined}
                      style={{
                        height: `${(m[s.key] / top) * 100}%`,
                        background: s.color,
                        opacity: m.estimate ? 0.7 : 1,
                      }}
                    />
                  ) : null,
                )}
              </div>
              <div className="revenue-chart__tip" role="tooltip">
                <strong>
                  {name(m.month)}
                  {m.estimate && ` · ${lang(locale, 'estimation', 'تقدير', 'estimate')}`}
                </strong>
                {SOURCES.map((s) => (
                  <span key={s.key}>
                    {lang(locale, s.label[0], s.label[1], s.label[2])} : {money(m[s.key], locale)}
                  </span>
                ))}
                <span>
                  Total : <b>{money(total(m), locale)}</b>
                </span>
              </div>
            </div>
          ))}
        </div>
        <span />
        <div
          className="revenue-chart__months"
          style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}
          aria-hidden="true"
        >
          {months.map((m) => (
            <span key={m.month}>{name(m.month)}</span>
          ))}
        </div>
      </div>
      <details className="revenue-chart__table">
        <summary>
          {lang(
            locale,
            'Voir le tableau des chiffres',
            'عرض جدول الأرقام',
            'Show the figures table',
          )}
        </summary>
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label={lang(locale, 'Revenus par mois', 'الإيرادات حسب الشهر', 'Revenue by month')}
        >
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{lang(locale, 'Mois', 'الشهر', 'Month')}</th>
                {SOURCES.map((s) => (
                  <th scope="col" className="num" key={s.key}>
                    {lang(locale, s.label[0], s.label[1], s.label[2])}
                  </th>
                ))}
                <th scope="col" className="num">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month}>
                  <th scope="row">
                    {name(m.month)}
                    {m.estimate && ` (${lang(locale, 'estimation', 'تقدير', 'estimate')})`}
                  </th>
                  {SOURCES.map((s) => (
                    <td className="num" key={s.key}>
                      {money(m[s.key], locale)}
                    </td>
                  ))}
                  <td className="num strong">{money(total(m), locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
