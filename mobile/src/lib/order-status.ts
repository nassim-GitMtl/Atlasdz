import type { SellerOrder } from './types';

type Status = SellerOrder['status'];

/** Badge colour for a seller order's status. */
export function statusTone(status: Status): 'neutral' | 'good' | 'bad' | 'wait' {
  if (status === 'DELIVERED') return 'good';
  if (['REJECTED', 'CANCELLED', 'EXPIRED', 'DELIVERY_FAILED'].includes(status)) return 'bad';
  if (status === 'AWAITING_SELLER') return 'wait';
  return 'neutral';
}

/** What the customer may do now (mirrors the shop website and the API's rules). */
// An accepted pre-order can be cancelled until the shop bought it (owner, 2026-12-20).
export const canCancel = (status: Status, preorderStage?: string) =>
  status === 'AWAITING_SELLER' || (status === 'ACCEPTED' && preorderStage === 'TO_BUY');
export const canConfirmReceipt = (status: Status) => status === 'DELIVERY_REPORTED';
