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
// An order the shop edited can be cancelled until it ships (owner, 2026-12-22).
export const canCancel = (status: Status, preorderStage?: string, edited = false) =>
  status === 'AWAITING_SELLER' ||
  (status === 'ACCEPTED' && preorderStage === 'TO_BUY') ||
  (edited && !preorderStage && (status === 'ACCEPTED' || status === 'PREPARING'));
export const canConfirmReceipt = (status: Status) => status === 'DELIVERY_REPORTED';
