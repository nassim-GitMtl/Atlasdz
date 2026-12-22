import type { SellerOrder } from '@atlas/contracts';

/** Steps as in the app (owner, 2026-12-22): Toutes, À accepter, À expédier, En route, Terminées. */
export const ORDER_TABS = ['all', 'accept', 'ship', 'shipped', 'closed'] as const;
export type OrderTab = (typeof ORDER_TABS)[number];

const TAB_STATUSES: Record<Exclude<OrderTab, 'all'>, readonly SellerOrder['status'][]> = {
  accept: ['AWAITING_SELLER'],
  ship: ['ACCEPTED', 'PREPARING'],
  shipped: ['SHIPPED', 'DELIVERY_REPORTED'],
  closed: ['DELIVERED', 'DELIVERY_FAILED', 'REJECTED', 'CANCELLED', 'EXPIRED'],
};

/** Orders still in progress: the inbox loads all of them, whatever their age. */
export const OPEN_STATUSES = [
  ...TAB_STATUSES.accept,
  ...TAB_STATUSES.ship,
  ...TAB_STATUSES.shipped,
];

/** History is read 100 orders at a time, at most 10 pages (1,000 orders) on one screen. */
export const HISTORY_PAGE = 100;
export const MAX_HISTORY_PAGES = 10;

/** `?pages=` from the address: how many history pages to show (1 to 10). */
export const parsePages = (value: unknown): number => {
  const pages = typeof value === 'string' && /^\d{1,2}$/.test(value) ? Number(value) : 1;
  return Math.min(Math.max(pages, 1), MAX_HISTORY_PAGES);
};

/** The tab named in the address; « todo » (before the split) opens « À accepter ». */
export const parseTab = (value: unknown): OrderTab | undefined =>
  value === 'todo'
    ? 'accept'
    : ORDER_TABS.includes(value as OrderTab)
      ? (value as OrderTab)
      : undefined;

/** Without a tab in the address: the first step that has orders, else all of them. */
export const defaultTab = (counts: Record<OrderTab, number>): OrderTab =>
  counts.accept > 0 ? 'accept' : counts.ship > 0 ? 'ship' : 'all';

const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Orders in a tab that match a search on the customer name, phone (digits only), order number
 * or product title. Pending decisions are prioritised by deadline in the action inbox only.
 */
export function filterOrders(
  orders: readonly SellerOrder[],
  tab: OrderTab,
  query: string,
): { items: SellerOrder[]; counts: Record<OrderTab, number> } {
  const needle = fold(query.trim());
  const digits = query.replace(/\D/g, '');
  const matches = (order: SellerOrder) => {
    if (needle === '') return true;
    const contact = order.deliveryContact;
    if (contact && fold(contact.recipientName).includes(needle)) return true;
    if (contact && digits.length >= 3 && contact.phone.replace(/\D/g, '').includes(digits))
      return true;
    if (order.id.startsWith(needle)) return true;
    return order.snapshot.items.some((item) =>
      [item.title.fr, item.title.ar, item.title.en ?? ''].some((title) =>
        fold(title).includes(needle),
      ),
    );
  };
  const found = orders.filter(matches);
  const inTab = (order: SellerOrder, which: OrderTab) =>
    which === 'all' || TAB_STATUSES[which].includes(order.status);
  const items = found.filter((order) => inTab(order, tab));
  if (tab === 'accept')
    items.sort((a, b) => {
      const awaiting =
        Number(b.status === 'AWAITING_SELLER') - Number(a.status === 'AWAITING_SELLER');
      return (
        awaiting ||
        (a.status === 'AWAITING_SELLER' && b.status === 'AWAITING_SELLER'
          ? a.acceptanceDeadline.localeCompare(b.acceptanceDeadline)
          : 0)
      );
    });
  return {
    items,
    counts: {
      all: found.length,
      accept: found.filter((order) => inTab(order, 'accept')).length,
      ship: found.filter((order) => inTab(order, 'ship')).length,
      shipped: found.filter((order) => inTab(order, 'shipped')).length,
      closed: found.filter((order) => inTab(order, 'closed')).length,
    },
  };
}
