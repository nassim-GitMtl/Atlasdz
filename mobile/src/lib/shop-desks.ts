import { say } from './notification-copy';
import type { Locale, ShopDesks } from './types';

/** The offices the customer picked, one per shop of the order (livraison simple, 2026-12-22). */
export function deskChoicesFor(
  selected: Readonly<Record<string, string>>,
  sellerIds: readonly string[],
): { sellerId: string; deskId: string }[] {
  return sellerIds.flatMap((sellerId) => {
    const deskId = selected[sellerId];
    return deskId ? [{ sellerId, deskId }] : [];
  });
}

/** The line above a shop's offices: none in the commune, or none in the wilaya at all. */
export function deskNotice(
  scope: ShopDesks['scope'],
  commune: string,
  wilaya: string,
  locale: Locale,
): string | null {
  if (scope === 'WILAYA')
    return say(locale, [
      `Pas de bureau à ${commune}. Voici les bureaux les plus proches dans la wilaya de ${wilaya}.`,
      `لا يوجد مكتب في ${commune}. إليك أقرب المكاتب في ولاية ${wilaya}.`,
      `No office in ${commune}. Here are the nearest offices in ${wilaya}.`,
    ]);
  if (scope === 'NONE')
    return say(locale, [
      'Pas de bureau dans cette wilaya',
      'لا يوجد مكتب في هذه الولاية',
      'No office in this wilaya',
    ]);
  return null;
}
