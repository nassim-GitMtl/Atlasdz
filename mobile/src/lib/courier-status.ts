import { fill, formatDate } from './format';
import type { Strings } from './strings';
import type { Locale, SellerOrder } from './types';

type CourierStatus = NonNullable<SellerOrder['courierStatus']>;
type CourierPickup = NonNullable<SellerOrder['courierPickup']>;

/** "Collect at the courier office: name — address" (stop desk). */
export function pickupLine(pickup: CourierPickup, t: Strings): string {
  return fill(t.order.courierPickup, {
    office: pickup.address ? `${pickup.name} — ${pickup.address}` : pickup.name,
  });
}

/** "According to the courier (date): stage" — unknown wording is shown as the courier wrote it. */
export function courierLine(status: CourierStatus, t: Strings, locale: Locale): string {
  return fill(t.order.courierStatus, {
    date: formatDate(status.readAt, locale, true),
    stage: status.stage === 'OTHER' ? status.status : t.order.courierStages[status.stage],
  });
}
