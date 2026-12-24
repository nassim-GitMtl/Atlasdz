import type { FailureReason, ParcelReturn } from './types';

type Words = readonly [fr: string, ar: string, en: string];
/** Why a parcel was not delivered (owner, 2026-12-24); same as packages/contracts returns.ts. */
export const FAILURE_REASONS: readonly FailureReason[] = [
  'REFUSED',
  'UNREACHABLE',
  'WRONG_ADDRESS',
  'CARRIER',
  'OTHER',
];
export const FAILURE_LABELS: Record<FailureReason, Words> = {
  REFUSED: ['Colis refusé', 'رُفض الطرد', 'Parcel refused'],
  UNREACHABLE: [
    'Client injoignable ou absent',
    'تعذر الوصول إلى الزبون أو كان غائبًا',
    'Customer unreachable or absent',
  ],
  WRONG_ADDRESS: ['Adresse incorrecte', 'عنوان غير صحيح', 'Wrong address'],
  CARRIER: ['Problème du transporteur', 'مشكلة لدى شركة التوصيل', 'Carrier problem'],
  OTHER: ['Autre raison', 'سبب آخر', 'Another reason'],
};

/** The reason the shop gave, from the order's history; null on older orders. */
export function failureReasonOf(
  history: readonly { readonly status: string; readonly reason: string }[],
): FailureReason | null {
  const failed = [...history].reverse().find((entry) => entry.status === 'DELIVERY_FAILED');
  const code = failed?.reason.replace(/^FAILED_/, '');
  return FAILURE_REASONS.find((reason) => reason === code) ?? null;
}

/** Whole days since the parcel failed. */
export const daysBack = (openedAt: string, now = new Date()) =>
  Math.max(0, Math.floor((now.getTime() - Date.parse(openedAt)) / 86_400_000));

/** Pieces that came back damaged or missing. */
export const damagedPieces = (items: ParcelReturn['items']) =>
  items.reduce((sum, item) => sum + (item.restocked === null ? 0 : item.sent - item.restocked), 0);
