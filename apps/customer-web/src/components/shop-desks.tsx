'use client';

import type { ShopDesks } from '@atlas/contracts';
import { useEffect, useState } from 'react';
import type { Locale } from '@/lib/i18n';

const copy = {
  fr: {
    wilaya: (commune: string, wilaya: string) =>
      `Pas de bureau à ${commune}. Voici les bureaux les plus proches dans la wilaya de ${wilaya}.`,
    none: 'Pas de bureau dans cette wilaya',
    pick: 'Choisissez votre bureau',
  },
  ar: {
    wilaya: (commune: string, wilaya: string) =>
      `لا يوجد مكتب في ${commune}. إليك أقرب المكاتب في ولاية ${wilaya}.`,
    none: 'لا يوجد مكتب في هذه الولاية',
    pick: 'اختر مكتبك',
  },
  en: {
    wilaya: (commune: string, wilaya: string) =>
      `No office in ${commune}. Here are the nearest offices in ${wilaya}.`,
    none: 'No office in this wilaya',
    pick: 'Choose your office',
  },
} as const;

export const noDeskText = (locale: Locale) => copy[locale].none;

/**
 * One shop's Yalidine offices for the customer's commune (livraison simple, approved mockup
 * 2026-12-22). The radios are required, so the form waits for a pick; nothing shows when the
 * shop is not on Yalidine (it tells the office, as before).
 */
export function ShopDeskList({
  sellerId,
  title,
  destinationId,
  commune,
  wilaya,
  locale,
  hidden,
  onLoaded,
}: {
  sellerId: string;
  title: string | null;
  destinationId: string;
  commune: string;
  wilaya: string;
  locale: Locale;
  /** Home delivery chosen: kept read, not shown nor required. */
  hidden: boolean;
  onLoaded: (desks: ShopDesks) => void;
}) {
  const key = `${sellerId}:${destinationId}`;
  const [read, setRead] = useState<{ key: string; desks: ShopDesks } | null>(null);
  const desks = read?.key === key ? read.desks : null;
  useEffect(() => {
    let alive = true;
    const query = new URLSearchParams({ sellerId, destinationId });
    fetch(`/delivery-desks?${query.toString()}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('desks'))))
      .catch((): ShopDesks => ({ connected: false, scope: 'NONE', items: [] }))
      .then((found: ShopDesks) => {
        if (!alive) return;
        setRead({ key, desks: found });
        onLoaded(found);
      });
    return () => {
      alive = false;
    };
    // onLoaded changes every render; the list depends on the shop and commune only.
  }, [key, sellerId, destinationId]);
  if (hidden || !desks?.connected || desks.items.length === 0) return null;
  const c = copy[locale];
  return (
    <fieldset className="delivery-mode shop-desks">
      <legend>{title ? `${c.pick} — ${title}` : c.pick}</legend>
      {desks.scope === 'WILAYA' && (
        <p className="shop-desks__notice">{c.wilaya(commune, wilaya)}</p>
      )}
      {desks.items.map((desk) => (
        <label key={desk.id} className="mode-card">
          <input type="radio" name={`desk-${sellerId}`} value={desk.id} required />
          <span className="mode-card__name">{desk.name}</span>
          <small className="mode-card__hint">
            {desk.address ? `${desk.communeName} · ${desk.address}` : desk.communeName}
          </small>
        </label>
      ))}
    </fieldset>
  );
}
