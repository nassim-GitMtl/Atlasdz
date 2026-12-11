import type { SellerOrder } from '@atlas/contracts';

export function orderNextStep(status: SellerOrder['status']) {
  switch (status) {
    case 'AWAITING_SELLER':
      return 'ACCEPT';
    // Simple steps (owner, 2026-12-10): accepted orders ship in one click (prepared on the way).
    case 'ACCEPTED':
    case 'PREPARING':
      return 'SHIP';
    case 'SHIPPED':
      return 'REPORT_DELIVERY';
    // The customer confirms, or the shop after checking (owner, 2026-12-11).
    case 'DELIVERY_REPORTED':
      return 'CONFIRM_DELIVERY';
    case 'DELIVERED':
      return 'DONE';
    default:
      return 'CLOSED';
  }
}
