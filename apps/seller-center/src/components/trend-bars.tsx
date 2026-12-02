/**
 * One measure per day as thin bars (one axis, one series: the title names it, no legend).
 * Each bar has its own tooltip; the numbers are also given as a table.
 */
export function TrendBars({
  id,
  title,
  days,
  values,
  format,
  dayLabel,
  showTable,
}: {
  readonly id: string;
  readonly title: string;
  readonly days: readonly string[];
  readonly values: readonly number[];
  readonly format: (value: number) => string;
  readonly dayLabel: (day: string) => string;
  readonly showTable: string;
}) {
  const width = 600;
  const height = 140;
  const top = 18;
  const max = Math.max(1, ...values);
  const slot = width / Math.max(1, values.length);
  // Thin bars with a 2 px gap; a short period does not make them fat.
  const bar = Math.max(8, Math.min(24, slot - 2));
  const total = values.reduce((sum, value) => sum + value, 0);
  return (
    <figure className="trend" aria-labelledby={`${id}-title`}>
      <figcaption id={`${id}-title`}>
        <strong>{title}</strong> <span className="muted">{format(total)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title}: ${format(total)}`}>
        <line x1="0" x2={width} y1={height} y2={height} className="trend-axis" />
        {values.map((value, index) => {
          const h = value === 0 ? 0 : Math.max(3, ((height - top) * value) / max);
          const x = index * slot + (slot - bar) / 2;
          const day = days[index] ?? '';
          return (
            <g key={day}>
              <rect
                x={index * slot}
                y={top}
                width={slot}
                height={height - top}
                className="trend-hit"
              >
                <title>{`${dayLabel(day)} : ${format(value)}`}</title>
              </rect>
              {h > 0 && (
                <path
                  className="trend-bar"
                  d={`M${x},${height} V${height - h + 4} q0,-4 4,-4 h${bar - 8} q4,0 4,4 V${height} Z`}
                >
                  <title>{`${dayLabel(day)} : ${format(value)}`}</title>
                </path>
              )}
            </g>
          );
        })}
      </svg>
      <div className="trend-labels" aria-hidden="true">
        <span>{dayLabel(days[0] ?? '')}</span>
        {total > 0 && <span>max {format(max)}</span>}
        <span>{dayLabel(days.at(-1) ?? '')}</span>
      </div>
      <details>
        <summary>{showTable}</summary>
        <table className="data-table">
          <tbody>
            {days.map((day, index) => (
              <tr key={day}>
                <th scope="row">{dayLabel(day)}</th>
                <td className="num">{format(values[index] ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
