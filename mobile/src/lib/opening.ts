import { useSyncExternalStore } from 'react';

/**
 * Whether the opening screen (Fennou's animation, once per launch) has gone, for whatever must not
 * cover it, such as the commune question at first opening.
 */
let over = false;
const waiting = new Set<() => void>();

export function openingOver(): boolean {
  return over;
}

export function endOpening(): void {
  if (over) return;
  over = true;
  for (const tell of [...waiting]) tell();
}

export function onOpeningOver(tell: () => void): () => void {
  waiting.add(tell);
  return () => {
    waiting.delete(tell);
  };
}

export function useOpeningOver(): boolean {
  return useSyncExternalStore(onOpeningOver, openingOver, openingOver);
}
