// Seller « Compte » hub (redesign 2026-12-22): set-up progress, next step and which tiles show.
// Legal details are not asked (owner, 2026-12-22): LEGAL never counts and is never suggested.

export type OnboardingStep = { readonly key: string; readonly done: boolean };
export type NextStep = 'PROFILE' | 'PHONE' | 'DELIVERY' | 'PRODUCTS' | 'DETAILS';
export type HubTileKey =
  | 'profile'
  | 'logo'
  | 'phones'
  | 'socials'
  | 'delivery'
  | 'holiday'
  | 'promotions'
  | 'coupons'
  | 'preorders'
  | 'returns'
  | 'accounts'
  | 'promote'
  | 'billing'
  | 'team';

const NOT_COUNTED = new Set(['APPROVED', 'LEGAL']);
const ORDER: readonly NextStep[] = ['PROFILE', 'PHONE', 'DELIVERY', 'PRODUCTS', 'DETAILS'];

export function setupProgress(steps: readonly OnboardingStep[]): { done: number; total: number } {
  const counted = steps.filter((step) => !NOT_COUNTED.has(step.key));
  return { done: counted.filter((step) => step.done).length, total: counted.length };
}

export function nextStep(steps: readonly OnboardingStep[]): NextStep | null {
  return ORDER.find((key) => steps.some((step) => step.key === key && !step.done)) ?? null;
}

/** Same rules as the former Compte list: shop settings are the owner's; selling tools once approved. */
export function hubTiles(seller: { readonly role: string; readonly status: string }): HubTileKey[] {
  if (seller.role === 'STAFF') return ['delivery', 'preorders', 'returns'];
  const approved = seller.status === 'APPROVED';
  const tiles: HubTileKey[] = ['profile'];
  if (approved || seller.status === 'PENDING_REVIEW') tiles.push('logo');
  tiles.push('phones', 'socials', 'delivery', 'holiday');
  if (approved) tiles.push('promotions', 'coupons');
  tiles.push('preorders', 'returns');
  if (approved) tiles.push('accounts', 'promote', 'billing', 'team');
  return tiles;
}
