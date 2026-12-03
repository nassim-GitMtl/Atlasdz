/**
 * Sponsored clicks the shop keeps for the buyer's next order (ids only, no personal data): the
 * seller sees which orders a promotion brought. Seven days, ten clicks at most.
 */
export const SPONSORED_COOKIE = 'atlas_sp';
export const SPONSORED_MAX_AGE = 7 * 24 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function readClicks(value: string | undefined): string[] {
  return (value ?? '')
    .split('.')
    .filter((id) => UUID.test(id))
    .slice(-10);
}

export function addClick(value: string | undefined, clickId: string): string {
  return [...readClicks(value).filter((id) => id !== clickId), clickId].slice(-10).join('.');
}
