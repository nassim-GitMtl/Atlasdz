import type { SellerOrder } from '@atlas/contracts';

export function orderNextStep(status: SellerOrder['status']) {
  switch (status) {
    case 'AWAITING_SELLER':
      return 'ACCEPT';
    case 'ACCEPTED':
      return 'PREPARE';
    case 'PREPARING':
      return 'SHIP';
    case 'SHIPPED':
      return 'REPORT_DELIVERY';
    case 'DELIVERY_REPORTED':
      return 'WAIT';
    case 'DELIVERED':
      return 'DONE';
    default:
      return 'CLOSED';
  }
}
