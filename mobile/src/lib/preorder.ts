import { fill, formatDate } from './format';
import type { Strings } from './strings';
import type { Locale, Preorder, SellerOrder } from './types';

/** Delivery may be free while the preorder deposit is still due. */
export function requestedPreorderDepositMinor(
  items: readonly {
    readonly lineSubtotalMinor: number | null;
    readonly preorder?: { readonly depositPercent?: number | null } | null;
  }[],
  totalMinor?: number,
): number | null {
  let deposit = 0;
  for (const item of items) {
    if (!item.preorder) continue;
    const percent = item.preorder.depositPercent;
    if (percent == null || item.lineSubtotalMinor === null) return null;
    deposit += (item.lineSubtotalMinor * percent) / 100;
  }
  const rounded = Math.ceil(deposit / 100) * 100;
  return totalMinor === undefined ? rounded : Math.min(rounded, totalMinor);
}

/** "Livraison estimée sous 20 à 35 jours · Provenance : Turquie". */
export function preorderText(preorder: Preorder, t: Strings['preorder']): string {
  const window = fill(t.window, { min: preorder.minDays, max: preorder.maxDays });
  return [
    window,
    preorder.origin ? fill(t.origin, { origin: preorder.origin }) : null,
    preorder.depositPercent ? fill(t.deposit, { n: preorder.depositPercent }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The widest window among pre-order items: what the buyer accepts at checkout. */
export function preorderSpan(
  items: readonly { readonly preorder?: Preorder | null | undefined }[],
): { readonly min: number; readonly max: number } | null {
  const terms = items.flatMap((item) => (item.preorder ? [item.preorder] : []));
  if (terms.length === 0) return null;
  return {
    min: Math.min(...terms.map((term) => term.minDays)),
    max: Math.max(...terms.map((term) => term.maxDays)),
  };
}

/** Estimated delivery dates of a pre-order placed at `placedAt`. */
export function preorderDates(
  placedAt: string,
  preorder: Preorder,
  t: Strings['preorder'],
  locale: Locale,
): string {
  const at = (days: number) =>
    formatDate(new Date(new Date(placedAt).getTime() + days * 86_400_000).toISOString(), locale);
  return fill(t.between, { from: at(preorder.minDays), to: at(preorder.maxDays) });
}

/** Seller form → API value: null (in stock), the terms, or 'invalid'. */
export function parsePreorder(
  enabled: boolean,
  min: string,
  max: string,
  origin: string,
  /** Deposit asked in % (owner, 2026-12-20): required, 5 to 100. */
  deposit: string,
): Preorder | null | 'invalid' {
  if (!enabled) return null;
  const days = (value: string) => (/^\d{1,3}$/.test(value.trim()) ? Number(value.trim()) : NaN);
  const minDays = days(min);
  const maxDays = days(max);
  const from = origin.trim();
  if (!(minDays >= 1 && maxDays <= 180 && maxDays >= minDays)) return 'invalid';
  if (from.length === 1 || from.length > 60) return 'invalid';
  const depositPercent = days(deposit);
  if (!(depositPercent >= 5 && depositPercent <= 100)) return 'invalid';
  return { minDays, maxDays, origin: from === '' ? null : from, depositPercent };
}

/** Whether a seller order holds pre-order items (owner, 2026-12-20). */
export const isPreorderOrder = (order: SellerOrder) =>
  order.snapshot.items.some((item) => item.preorder);

/** The deposit asked on the offer, in centimes rounded up to whole DA (null when none). */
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

/** The Précommandes tab: waiting for acceptance, on the import list, or arrived. */
export function preorderTab(order: SellerOrder): 'ACCEPT' | 'IMPORT' | 'ARRIVED' {
  if (order.status === 'AWAITING_SELLER') return 'ACCEPT';
  return order.preorderImport?.stage === 'ARRIVED' ? 'ARRIVED' : 'IMPORT';
}

/**
 * The import step an accepted pre-order still waits for, or null: it cannot ship before it
 * arrived in Algeria (the API refuses).
 */
export function importStep(order: SellerOrder): 'BOUGHT' | 'ARRIVED' | null {
  if (order.status !== 'ACCEPTED') return null;
  const stage = order.preorderImport?.stage;
  return stage === 'TO_BUY' ? 'BOUGHT' : stage === 'BOUGHT' ? 'ARRIVED' : null;
}
