import { ownTracking, shopDelivers } from './ship';

/**
 * Same as packages/contracts/src/tracking-link.ts (the app cannot import it).
 * « Suivre mon colis » (owner, 2026-12-24): the carrier's own tracking page, from the two values
 * the shop typed. Fixed addresses only: a shop never gives its own, which could be a fake site.
 */
export interface TrackingLink {
  readonly url: string;
  /** True: the page opens on this parcel. False: the customer types the number there. */
  readonly direct: boolean;
}

/** An EcoTrack parcel number, whichever company carries it. */
const ECOTRACK = /^EC[A-Z0-9]{4}\d{13}$/;
/** The carriers' own pages, where the customer types the number. */
const PAGES: readonly (readonly [name: RegExp, url: string])[] = [
  [/\byalidine\b/, 'https://yalidine.com/suivre-un-colis/'],
  [/\bzr ?express\b/, 'https://www.zrexpress.net/en/track'],
  [/\bmaystro\b/, 'https://maystro-delivery.com/trackingSD.html'],
  [/\bnoest\b/, 'https://app.noest-dz.com/list/t'],
  [/\bems\b/, 'https://www.ems.dz/'],
  [/\bdhd\b/, 'https://dhd-dz.com/'],
];

/** Null: the shop delivers itself, there is no number of the parcel's own, or no known page. */
export function trackingLink(
  carrier: string,
  trackingReference: string,
  orderId: string,
): TrackingLink | null {
  const number = ownTracking(orderId, { trackingReference });
  if (!number || shopDelivers(carrier)) return null;
  const name = carrier
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
  if (/\banderson\b/.test(name))
    return {
      url: `https://suivi.ecotrack.dz/fr/track/224/${encodeURIComponent(number)}`,
      direct: true,
    };
  if (ECOTRACK.test(number))
    return {
      url: `https://suivi.ecotrack.dz/fr/suivi/${encodeURIComponent(number)}`,
      direct: true,
    };
  const page = PAGES.find(([known]) => known.test(name));
  return page ? { url: page[1], direct: false } : null;
}
