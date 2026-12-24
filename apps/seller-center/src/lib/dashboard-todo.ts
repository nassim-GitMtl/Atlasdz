import type { SellerOrder } from '@atlas/contracts';

/** « À faire maintenant » on the seller home (owner, 2026-12-22, mockup approved). */
export type TodoTile = {
  readonly key: 'accept' | 'ship' | 'returns' | 'messages' | 'stock';
  readonly count: number;
  readonly warn: boolean;
  readonly detail?: string;
};

/** The cards from real counts; one that could not be read (null) or has nothing is left out. */
export function todoTiles(input: {
  readonly toAccept: number;
  readonly toShip: number;
  readonly unread: number | null;
  /** Parcels to collect (owner, 2026-12-24): shown only when there are some. */
  readonly returns?: { readonly returning: number; readonly late: number } | null;
  readonly lowStock: readonly { readonly title: string; readonly left: number }[];
}): TodoTile[] {
  const tiles: TodoTile[] = [
    { key: 'accept', count: input.toAccept, warn: false },
    { key: 'ship', count: input.toShip, warn: false },
  ];
  if (input.returns && input.returns.returning > 0)
    tiles.push({
      key: 'returns',
      count: input.returns.returning,
      warn: input.returns.late > 0,
    });
  if (input.unread !== null) tiles.push({ key: 'messages', count: input.unread, warn: false });
  const first = input.lowStock[0];
  if (first)
    tiles.push({ key: 'stock', count: input.lowStock.length, warn: true, detail: first.title });
  return tiles;
}

/** Colour family of an order's status pill. */
export function orderTone(
  status: SellerOrder['status'],
): 'blue' | 'amber' | 'violet' | 'green' | 'grey' {
  if (status === 'AWAITING_SELLER') return 'blue';
  if (status === 'ACCEPTED' || status === 'PREPARING') return 'amber';
  if (status === 'SHIPPED' || status === 'DELIVERY_REPORTED') return 'violet';
  if (status === 'DELIVERED') return 'green';
  return 'grey';
}

const TODO_PAGES: Record<TodoTile['key'], [path: string, tab?: string]> = {
  accept: ['/orders', 'accept'],
  ship: ['/orders', 'ship'],
  returns: ['/returns'],
  messages: ['/messages'],
  stock: ['/offers'],
};

/** Where a card leads, in the chosen language (`?lang=` first, as every Seller Center link). */
export function todoHref(key: TodoTile['key'], locale: 'fr' | 'ar' | 'en'): string {
  const [path, tab] = TODO_PAGES[key];
  return `${path}?lang=${locale}${tab ? `&tab=${tab}` : ''}`;
}
