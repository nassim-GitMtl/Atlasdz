import type { CartLine } from './types';

/**
 * A « + » added a product (owner, 2026-12-23: « when adding directly, popup the panier and ask to
 * pay or continue »): the popup in app/_layout.tsx listens, whatever the screen.
 */
type Listener = (offerId: string) => void;
let listener: Listener | null = null;

export const announceAdded = (offerId: string) => listener?.(offerId);
export function onAdded(next: Listener): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

export const addedFirst = (items: readonly CartLine[], offerId: string): readonly CartLine[] => [
  ...items.filter((line) => line.offerId === offerId),
  ...items.filter((line) => line.offerId !== offerId),
];

/** Straight to the checkout; the cart first when a line is sold out or is a pre-order. */
export const payPath = (items: readonly CartLine[]): '/checkout' | '/cart' =>
  items.length > 0 && items.every((line) => line.state === 'AVAILABLE' && !line.offer?.preorder)
    ? '/checkout'
    : '/cart';
