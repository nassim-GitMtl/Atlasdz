import type { SellerOrder } from '@atlas/contracts';

/** Whether a seller order holds pre-order items (owner, 2026-12-20). */
export const isPreorder = (order: SellerOrder) =>
  order.snapshot.items.some((item) => item.preorder);

/** The deposit asked on the offer, in centimes rounded to whole DA (null when none was set). */
export function askedDeposit(order: SellerOrder): number | null {
  let asked = 0;
  let any = false;
  for (const item of order.snapshot.items) {
    const percent = item.preorder?.depositPercent;
    if (!percent) continue;
    any = true;
    asked += (item.unitPriceMinor * item.quantity * percent) / 100;
  }
  return any ? Math.min(Math.ceil(asked / 100) * 100, order.snapshot.totalMinor) : null;
}

/** Waiting for acceptance, on the import list (to buy, bought) or arrived. */
export function preorderTab(order: SellerOrder): 'ACCEPT' | 'IMPORT' | 'ARRIVED' {
  if (order.status === 'AWAITING_SELLER') return 'ACCEPT';
  return order.preorderImport?.stage === 'ARRIVED' ? 'ARRIVED' : 'IMPORT';
}
