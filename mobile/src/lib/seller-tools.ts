import { formatDate, formatMoney, localized } from './format';
import { ownTracking } from './ship';
import type { Strings } from './strings';
import type { Locale, SellerOffer, SellerOrder } from './types';

/** Offers at or below this stock are flagged on the dashboard. */
export const LOW_STOCK = 3;

/** Approved offers running out, the emptiest first. */
export function lowStock(offers: readonly SellerOffer[]): SellerOffer[] {
  return offers
    .filter((offer) => offer.status === 'APPROVED' && offer.availableQuantity <= LOW_STOCK)
    .sort((a, b) => a.availableQuantity - b.availableQuantity);
}

/**
 * Orders still in progress. The API returns only the latest 100 orders by default, so these are
 * asked for separately: an open order never drops off the list, whatever its age.
 */
export const OPEN_ORDER_STATUSES = [
  'AWAITING_SELLER',
  'ACCEPTED',
  'PREPARING',
  'SHIPPED',
  'DELIVERY_REPORTED',
] as const;

/** Past orders are read 100 at a time. */
export const HISTORY_PAGE = 100;

/** The history page after `cursor` (the last order id already shown). */
export const olderOrdersPath = (cursor: string) =>
  `/api/v1/seller/orders?limit=${HISTORY_PAGE}&before=${encodeURIComponent(cursor)}`;

/** The cursor for the next history page, or null when `page` was the last one. */
export const nextCursor = (page: readonly SellerOrder[]) =>
  page.length === HISTORY_PAGE ? (page.at(-1)?.id ?? null) : null;

/**
 * Every open order (up to 500) and the latest 100, each once, newest first; `cursor` continues
 * the history with olderOrdersPath.
 */
export async function loadSellerOrders(
  request: (path: string) => Promise<{ items: SellerOrder[] }>,
): Promise<{ items: SellerOrder[]; cursor: string | null }> {
  const [open, latest] = await Promise.all([
    request(`/api/v1/seller/orders?status=${OPEN_ORDER_STATUSES.join(',')}&limit=500`),
    request(`/api/v1/seller/orders?limit=${HISTORY_PAGE}`),
  ]);
  return { items: mergeOrders(open.items, latest.items), cursor: nextCursor(latest.items) };
}

export function mergeOrders(...lists: readonly (readonly SellerOrder[])[]): SellerOrder[] {
  const byId = new Map<string, SellerOrder>();
  for (const list of lists)
    for (const order of list) if (!byId.has(order.id)) byId.set(order.id, order);
  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Search by customer name, phone digits (3 or more) or the start of the order number. */
export function matchesOrder(order: SellerOrder, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === '') return true;
  const contact = order.deliveryContact;
  const digits = q.replace(/\D/g, '');
  return (
    order.id.toLowerCase().startsWith(q) ||
    (contact?.recipientName.toLowerCase().includes(q) ?? false) ||
    (digits.length >= 3 && (contact?.phone.replace(/\D/g, '').includes(digits) ?? false))
  );
}

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Delivered sales per local day over the last `days` days, oldest first: the same rule as the
 * dashboard's "delivered sales" (orders the customer confirmed), dated by that confirmation.
 */
export function dailySales(
  orders: readonly SellerOrder[],
  now: Date,
  days = 14,
): { readonly day: string; readonly totalMinor: number }[] {
  const totals = new Map<string, number>();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  for (let index = 0; index < days; index += 1) {
    totals.set(dayKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)), 0);
  }
  for (const order of orders) {
    if (order.status !== 'DELIVERED') continue;
    const delivered = order.history.find((entry) => entry.status === 'DELIVERED');
    if (delivered === undefined) continue;
    const key = dayKey(new Date(delivered.occurredAt));
    const total = totals.get(key);
    if (total !== undefined) totals.set(key, total + order.snapshot.totalMinor);
  }
  return [...totals].map(([day, totalMinor]) => ({ day, totalMinor }));
}

/** Plain-text delivery slip for the courier (WhatsApp, SMS or print), in the seller's language. */
export function deliverySlip(order: SellerOrder, t: Strings['slip'], locale: Locale): string {
  const lines = [
    `${t.title} · atlas dz`,
    `${t.order} ${order.id.slice(0, 8).toUpperCase()} · ${formatDate(order.createdAt, locale)}`,
  ];
  const contact = order.deliveryContact;
  if (contact) {
    const destination = order.snapshot.deliveryRate?.destination;
    const place = [
      contact.addressLine,
      contact.city,
      destination ? localized(destination.name, locale) : null,
      destination?.wilaya ? localized(destination.wilaya.name, locale) : null,
    ].filter((part): part is string => typeof part === 'string' && part.length > 0);
    lines.push(
      `${t.recipient} : ${contact.recipientName}`,
      `${t.phone} : ${contact.phone}`,
      `${t.address} : ${place.join(' — ')}`,
    );
  }
  lines.push(`${t.items} :`);
  for (const item of order.snapshot.items) {
    lines.push(
      `- ${localized(item.title, locale)}${item.variantLabel ? ` — ${item.variantLabel}` : ''} × ${item.quantity}${item.preorder ? ` (${t.preorder})` : ''}`,
    );
  }
  const deposit = order.preorderImport?.depositMinor ?? 0;
  if (deposit > 0) lines.push(`${t.deposit} : ${formatMoney(deposit, locale)}`);
  lines.push(
    order.paymentState === 'CASH_ON_DELIVERY'
      ? `${t.collect} : ${formatMoney(Math.max(0, order.snapshot.totalMinor - deposit), locale)}`
      : `${t.collect} : ${t.test}`,
  );
  if (order.shipment) {
    const number = ownTracking(order.id, order.shipment);
    lines.push(`${t.tracking} : ${order.shipment.carrier}${number ? ` ${number}` : ''}`);
  }
  return lines.join('\n');
}

/** Orders confirmed delivered in the last `days` days, and what customers paid for them. */
export function deliveredSince(
  orders: readonly SellerOrder[],
  now: Date,
  days = 30,
): { readonly count: number; readonly totalMinor: number } {
  const since = now.getTime() - days * 86_400_000;
  let count = 0;
  let totalMinor = 0;
  for (const order of orders) {
    if (order.status !== 'DELIVERED') continue;
    const delivered = order.history.find((entry) => entry.status === 'DELIVERED');
    if (delivered === undefined || new Date(delivered.occurredAt).getTime() < since) continue;
    count += 1;
    totalMinor += order.snapshot.totalMinor;
  }
  return { count, totalMinor };
}

/** The soonest acceptance deadline among orders still waiting for the seller. */
export function earliestDeadline(orders: readonly SellerOrder[]): string | null {
  const waiting = orders
    .filter((order) => order.status === 'AWAITING_SELLER')
    .map((order) => order.acceptanceDeadline)
    .sort();
  return waiting[0] ?? null;
}
