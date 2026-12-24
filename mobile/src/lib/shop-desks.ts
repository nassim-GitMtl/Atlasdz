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

/** Why the office is not offered: a parcel per shop, and these only bring it home here. */
export function noOfficeNote(names: readonly string[], locale: Locale): string | null {
  if (names.length === 0) return null;
  const shops = names.join(', ');
  return say(locale, [
    `Retrait au bureau indisponible ici : ${shops} ${names.length > 1 ? 'livrent' : 'livre'} seulement à domicile.`,
    `الاستلام من المكتب غير متاح هنا: ${shops} يوصل إلى المنزل فقط.`,
    `Office pickup is not available here: ${shops} only ${names.length > 1 ? 'deliver' : 'delivers'} to the home.`,
  ]);
}
