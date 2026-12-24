// Which products of the cart are ordered now (owner, 2026-12-24): all of them at first, and any
// can be taken away to be ordered later. The others stay in the cart.
interface Line {
  readonly offerId: string;
  readonly state: string;
}

export const chosenLines = <T extends Line>(
  lines: readonly T[],
  later: ReadonlySet<string>,
): readonly T[] => lines.filter((line) => line.state === 'AVAILABLE' && !later.has(line.offerId));

/** The `only` parameter of the order page; null when the whole cart is ordered. */
export const onlyParam = (lines: readonly Line[], chosen: readonly Line[]): string | null =>
  chosen.length === lines.length ? null : chosen.map((line) => line.offerId).join(',');

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function readOnly(value: string | undefined): readonly string[] | null {
  const ids = (value ?? '').split(',').filter((id) => ID.test(id));
  return ids.length > 0 ? ids : null;
}

/** The cart's address with one product ticked or taken away (kept in `later`). */
export function toggleLater(later: ReadonlySet<string>, offerId: string): string {
  const next = new Set(later);
  if (!next.delete(offerId)) next.add(offerId);
  return [...next].join(',');
}
