'use client';

import type { DeliveryOption } from '@atlas/contracts';
import { useEffect, useState } from 'react';
import { formatMoney } from '@/lib/catalog-view';
import { lang, type Locale } from '@/lib/i18n';

type Desk = {
  readonly id: string;
  readonly name: string;
  readonly address: string | null;
  readonly communeName: string | null;
  readonly inCommune: boolean;
};

/** One shop's way of delivering: its own delivery, or one of Atlas DZ's couriers. */
export type ParcelChoice =
  | { readonly kind: 'SHOP' }
  | { readonly kind: 'COURIER'; readonly option: DeliveryOption; readonly deskId: string | null };

const key = (option: DeliveryOption) => `${option.accountId}|${option.mode}`;
/** The default courier option: the cheapest home delivery, else the first (an office). */
const fallback = (all: readonly DeliveryOption[]) => all.find((o) => o.mode === 'HOME') ?? all[0];
/** A courier's offices near the customer's commune. */
const fetchDesks = (accountId: string, destinationId: string): Promise<Desk[]> =>
  fetch(`/delivery-desks?${new URLSearchParams({ accountId, destinationId }).toString()}`)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error('desks'))))
    .then((data: { items: Desk[] }) => data.items);

/**
 * Checkout (approved canvas MoS7GT6tssXtYbMmMePeVo): for each shop's parcel, the shop's own
 * delivery (when it delivers there) and every Atlas DZ courier that reaches the commune, with
 * its final price; the cheapest is marked. An office choice opens that courier's offices.
 * Sends hidden `courier` fields (sellerId|accountId|mode|office) with the order form.
 */
export function CourierPicker({
  sellers,
  destinationId,
  shopFee,
  locale,
  onChange,
}: {
  readonly sellers: readonly { readonly id: string; readonly name: string }[];
  readonly destinationId: string;
  /** The shop's own fee for the chosen mode (null: it does not deliver there). */
  readonly shopFee: (sellerId: string) => number | null;
  readonly locale: Locale;
  readonly onChange: (choices: Readonly<Record<string, ParcelChoice>>) => void;
}) {
  const [options, setOptions] = useState<Record<string, DeliveryOption[]> | 'loading' | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [desks, setDesks] = useState<Record<string, Desk[] | 'loading' | 'error'>>({});
  const [deskOf, setDeskOf] = useState<Record<string, string>>({});
  const sellerKey = sellers.map((s) => s.id).join(',');

  useEffect(() => {
    if (!destinationId || !sellerKey) return;
    let alive = true;
    const query = new URLSearchParams({ destinationId, sellerIds: sellerKey });
    fetch(`/delivery-options?${query.toString()}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('options'))))
      .then((data: { sellers: Record<string, DeliveryOption[]> }) => {
        if (!alive) return;
        setOptions(data.sellers);
        setPicked({});
        setDeskOf({});
        // An office as the default (nothing else offered): its offices are listed at once.
        for (const [sellerId, all] of Object.entries(data.sellers)) {
          const first = fallback(all);
          if (first?.mode !== 'DESK') continue;
          const id = first.accountId;
          setDesks((known) => ({ ...known, [id]: 'loading' }));
          fetchDesks(id, destinationId)
            .then((items) => {
              if (!alive) return;
              setDesks((known) => ({ ...known, [id]: items }));
              const desk = items[0];
              if (desk)
                setDeskOf((known) => ({ ...known, [sellerId]: known[sellerId] ?? desk.id }));
            })
            .catch(() => alive && setDesks((known) => ({ ...known, [id]: 'error' })));
        }
      })
      .catch(() => alive && setOptions(null));
    return () => {
      alive = false;
    };
  }, [destinationId, sellerKey]);

  const list = (sellerId: string) =>
    options && options !== 'loading' ? (options[sellerId] ?? []) : [];
  // Default: the shop's own delivery where it delivers, else the cheapest home delivery (an
  // office only when nothing else is offered: its offices load with the options).
  const current = (sellerId: string) => {
    const first = fallback(list(sellerId));
    return picked[sellerId] ?? (shopFee(sellerId) !== null || !first ? 'SHOP' : key(first));
  };
  const choices: Record<string, ParcelChoice> = {};
  for (const seller of sellers) {
    const value = current(seller.id);
    const option = list(seller.id).find((o) => key(o) === value);
    choices[seller.id] = option
      ? {
          kind: 'COURIER',
          option,
          deskId: option.mode === 'DESK' ? (deskOf[seller.id] ?? null) : null,
        }
      : { kind: 'SHOP' };
  }
  const signature = JSON.stringify(choices);
  useEffect(() => {
    onChange(JSON.parse(signature) as Record<string, ParcelChoice>);
  }, [signature, onChange]);

  const loadDesks = (sellerId: string, option: DeliveryOption) => {
    const id = option.accountId;
    if (desks[id] && desks[id] !== 'error') return;
    setDesks((all) => ({ ...all, [id]: 'loading' }));
    fetchDesks(id, destinationId)
      .then((items) => {
        setDesks((all) => ({ ...all, [id]: items }));
        const first = items[0];
        if (first) setDeskOf((all) => ({ ...all, [sellerId]: all[sellerId] ?? first.id }));
      })
      .catch(() => setDesks((all) => ({ ...all, [id]: 'error' })));
  };

  if (!destinationId || !options || options === 'loading') return null;
  if (sellers.every((seller) => list(seller.id).length === 0)) return null;

  return (
    <div className="courier-picker">
      {sellers.map((seller) => {
        const own = shopFee(seller.id);
        const couriers = list(seller.id);
        const value = current(seller.id);
        const cheapest = couriers[0];
        const chosen = choices[seller.id];
        const desksFor =
          chosen?.kind === 'COURIER' && chosen.option.mode === 'DESK'
            ? desks[chosen.option.accountId]
            : undefined;
        return (
          <fieldset key={seller.id} className="courier-picker__parcel">
            <legend>
              {lang(locale, 'Livraison du colis de', 'توصيل طرد', 'Delivery of the parcel from')}{' '}
              <strong>{seller.name}</strong>
            </legend>
            {own !== null && (
              <label className="courier-option">
                <input
                  type="radio"
                  name={`parcel-${seller.id}`}
                  checked={value === 'SHOP'}
                  onChange={() => setPicked((all) => ({ ...all, [seller.id]: 'SHOP' }))}
                />
                <span className="courier-option__body">
                  <span className="courier-option__name">
                    {lang(
                      locale,
                      'Livraison par la boutique',
                      'توصيل المتجر',
                      'Shop’s own delivery',
                    )}
                  </span>
                </span>
                <bdi className="courier-option__price">{formatMoney(own, locale)}</bdi>
              </label>
            )}
            {couriers.map((option) => (
              <label className="courier-option" key={key(option)}>
                <input
                  type="radio"
                  name={`parcel-${seller.id}`}
                  checked={value === key(option)}
                  onChange={() => {
                    setPicked((all) => ({ ...all, [seller.id]: key(option) }));
                    if (option.mode === 'DESK') loadDesks(seller.id, option);
                  }}
                />
                <span className="courier-option__body">
                  <span className="courier-option__name">
                    {option.courier}
                    {cheapest && key(cheapest) === key(option) && couriers.length > 1 && (
                      <span className="courier-option__badge">
                        {lang(locale, 'Le moins cher', 'الأرخص', 'Cheapest')}
                      </span>
                    )}
                  </span>
                  <span className="courier-option__mode">
                    {option.mode === 'DESK'
                      ? lang(
                          locale,
                          'Au bureau du transporteur',
                          'في مكتب الناقل',
                          'At the courier’s office',
                        )
                      : lang(locale, 'À domicile', 'إلى المنزل', 'To your door')}
                  </span>
                </span>
                <bdi className="courier-option__price">
                  {formatMoney(option.priceMinor, locale)}
                </bdi>
              </label>
            ))}
            {chosen?.kind === 'COURIER' && chosen.option.mode === 'DESK' && (
              <label className="courier-desk">
                {lang(locale, 'Bureau de retrait', 'مكتب الاستلام', 'Pickup office')}
                {desksFor === 'loading' || desksFor === undefined ? (
                  <span className="muted">
                    {lang(locale, 'Chargement…', 'جارٍ التحميل…', 'Loading…')}
                  </span>
                ) : desksFor === 'error' || desksFor.length === 0 ? (
                  <span role="alert">
                    {lang(
                      locale,
                      'Aucun bureau disponible : choisissez la livraison à domicile.',
                      'لا يوجد مكتب متاح: اختر التوصيل إلى المنزل.',
                      'No office available: choose home delivery.',
                    )}
                  </span>
                ) : (
                  <select
                    value={deskOf[seller.id] ?? ''}
                    onChange={(event) =>
                      setDeskOf((all) => ({ ...all, [seller.id]: event.target.value }))
                    }
                    required
                  >
                    {desksFor.map((desk) => (
                      <option key={desk.id} value={desk.id}>
                        {desk.name}
                        {desk.address ? ` — ${desk.address}` : ''}
                        {desk.inCommune ? '' : desk.communeName ? ` (${desk.communeName})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </label>
            )}
            {chosen?.kind === 'COURIER' &&
              (chosen.option.mode === 'HOME' || chosen.deskId !== null) && (
                <input
                  type="hidden"
                  name="courier"
                  value={[
                    seller.id,
                    chosen.option.accountId,
                    chosen.option.mode,
                    chosen.deskId ?? '',
                  ].join('|')}
                />
              )}
          </fieldset>
        );
      })}
      <p className="courier-picker__note">
        {lang(
          locale,
          'Transporteurs de la boutique, prix depuis sa wilaya jusqu’à votre commune, frais Atlas DZ compris. Vous payez le livreur à la réception.',
          'ناقلو المتجر، السعر من ولايته إلى بلديتك شاملًا رسوم Atlas DZ. تدفع لعامل التوصيل عند الاستلام.',
          'The shop’s couriers, priced from its wilaya to your commune, Atlas DZ fee included. You pay the courier on delivery.',
        )}
      </p>
    </div>
  );
}
