import type { FennouVariant } from './fennou';

/** Bundled with the app; an animation is only decoded when a screen shows it. */
export const FENNOU_ANIMATED: Record<FennouVariant, number> = {
  'app-opening': require('../../assets/fennou/app-opening.webp'),
  'page-loading': require('../../assets/fennou/page-loading.webp'),
  search: require('../../assets/fennou/search.webp'),
  'empty-cart': require('../../assets/fennou/empty-cart.webp'),
  'added-to-cart': require('../../assets/fennou/added-to-cart.webp'),
  checkout: require('../../assets/fennou/checkout.webp'),
  'order-confirmed': require('../../assets/fennou/order-confirmed.webp'),
  'delivery-tracking': require('../../assets/fennou/delivery-tracking.webp'),
  offline: require('../../assets/fennou/offline.webp'),
  'something-went-wrong': require('../../assets/fennou/something-went-wrong.webp'),
  wishlist: require('../../assets/fennou/wishlist.webp'),
  discounts: require('../../assets/fennou/discounts.webp'),
  'pull-to-refresh': require('../../assets/fennou/pull-to-refresh.webp'),
  ramadan: require('../../assets/fennou/ramadan.webp'),
  eid: require('../../assets/fennou/eid.webp'),
  'independence-day': require('../../assets/fennou/independence-day.webp'),
  'match-day': require('../../assets/fennou/match-day.webp'),
};

/** Last pose of each animation: shown when motion is reduced and after a single play. */
export const FENNOU_STILL: Record<FennouVariant, number> = {
  'app-opening': require('../../assets/fennou/still/app-opening.webp'),
  'page-loading': require('../../assets/fennou/still/page-loading.webp'),
  search: require('../../assets/fennou/still/search.webp'),
  'empty-cart': require('../../assets/fennou/still/empty-cart.webp'),
  'added-to-cart': require('../../assets/fennou/still/added-to-cart.webp'),
  checkout: require('../../assets/fennou/still/checkout.webp'),
  'order-confirmed': require('../../assets/fennou/still/order-confirmed.webp'),
  'delivery-tracking': require('../../assets/fennou/still/delivery-tracking.webp'),
  offline: require('../../assets/fennou/still/offline.webp'),
  'something-went-wrong': require('../../assets/fennou/still/something-went-wrong.webp'),
  wishlist: require('../../assets/fennou/still/wishlist.webp'),
  discounts: require('../../assets/fennou/still/discounts.webp'),
  'pull-to-refresh': require('../../assets/fennou/still/pull-to-refresh.webp'),
  ramadan: require('../../assets/fennou/still/ramadan.webp'),
  eid: require('../../assets/fennou/still/eid.webp'),
  'independence-day': require('../../assets/fennou/still/independence-day.webp'),
  'match-day': require('../../assets/fennou/still/match-day.webp'),
};
