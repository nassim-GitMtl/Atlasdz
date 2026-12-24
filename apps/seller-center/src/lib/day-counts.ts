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
