/** Days are « yyyy-mm-dd » and months « yyyy-mm », with no time of day: no time zone surprises. */
const DAY = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, count: number) =>
  new Date(time(day) + count * DAY).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) => Math.round((time(to) - time(from)) / DAY);

export function addMonths(month: string, count: number): string {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 7);
}

/** The month's days in weeks from Sunday (Algeria), with empty cells before the 1st. */
export function monthCells(month: string): (string | null)[] {
  const first = `${month}-01`;
  const length = daysBetween(first, `${addMonths(month, 1)}-01`);
  return [
    ...Array.from({ length: new Date(time(first)).getUTCDay() }, () => null),
    ...Array.from({ length }, (_, index) => addDays(first, index)),
  ];
}

/** Numbers of days to choose from: each one to 30, then the usual longer delays. */
export function dayCounts(min: number, max: number, current?: number): number[] {
  const all = new Set([
    ...Array.from({ length: 31 }, (_, n) => n),
    ...[35, 40, 45, 60, 75, 90, 120, 150, 180],
    max,
    ...(current === undefined ? [] : [current]),
  ]);
  return [...all].filter((n) => n >= min && n <= max).sort((a, b) => a - b);
}
