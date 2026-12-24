'use client';
import { wayFeeMinor, type ShopFee } from '@/lib/shop-fee';
import type { DeliveryOption } from '@atlas/contracts';
import { useEffect, useState } from 'react';
import { rememberCommune, savedCommune } from '@/lib/commune-cookie';
import { formatMoney } from '@/lib/catalog-view';
import { deliveryDaysLabel, deliveryDaysNote, type DeliveryDays } from '@/lib/delivery-days';
import { contentLocale, lang, type Locale } from '@/lib/i18n';

type Place = {
  id: string;
  name: { fr: string; ar: string };
  wilaya: { id: string; code: string; name: { fr: string; ar: string } } | null;
};
type Fee = ShopFee & { deliveryDays?: DeliveryDays | null };
const KEY = 'atlas.commune';
const copy = {
  fr: {
    open: 'Voir la livraison vers ma commune',
    wilaya: 'Wilaya',
    commune: 'Commune',
    choose: 'Choisir',
    test: 'Destinations de test',
    loading: 'Chargement…',
    error: 'Indisponible pour le moment. Les frais restent affichés au récapitulatif.',
    none: 'Ne livre pas cette commune',
    note: 'Une livraison par vendeur, payée à la réception avec la commande.',
  },
  en: {
    open: 'See delivery to my commune',
    wilaya: 'Wilaya',
    commune: 'Commune',
    choose: 'Choose',
    test: 'Test destinations',
    loading: 'Loading…',
    error: 'Not available right now. Fees still show at review.',
    none: 'Does not deliver to this commune',
    note: 'One delivery per seller, paid on receipt with the order.',
  },
  ar: {
    open: 'عرض التوصيل إلى بلديتي',
    wilaya: 'الولاية',
    commune: 'البلدية',
    choose: 'اختر',
    test: 'وجهات تجريبية',
    loading: 'جارٍ التحميل…',
    error: 'غير متاح حاليًا. تظهر الرسوم في الملخص.',
    none: 'لا يوصل إلى هذه البلدية',
    note: 'توصيل واحد لكل بائع، يُدفع عند الاستلام مع الطلب.',
  },
} as const;

/** Product page: each seller's delivery fee to the shopper's commune, before the cart. */
export function DeliveryEstimate({
  sellers,
  locale,
}: {
  readonly sellers: readonly {
    readonly id: string;
    readonly name: string;
    readonly priceMinor?: number;
  }[];
  readonly locale: Locale;
}) {
  const t = copy[locale];
  const [places, setPlaces] = useState<Place[] | 'loading' | 'error' | null>(null);
  const [wilaya, setWilaya] = useState('');
  const [commune, setCommune] = useState('');
  const [fees, setFees] = useState<Fee[] | 'loading' | 'error' | null>(null);
  // Atlas DZ's couriers per shop for the commune (approved canvas MoS7GT6tssXtYbMmMePeVo).
  const [couriers, setCouriers] = useState<Record<string, DeliveryOption[]>>({});

  const loadFees = (id: string, name?: string) => {
    setCommune(id);
    setCouriers({});
    if (!id) return setFees(null);
    fetch(
      `/delivery-options?${new URLSearchParams({ destinationId: id, sellerIds: sellers.map((s) => s.id).join(',') }).toString()}`,
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('options'))))
      .then((data: { sellers: Record<string, DeliveryOption[]> }) => setCouriers(data.sellers))
      .catch(() => setCouriers({}));
    // Remembered site-wide (header, other products, checkout).
    if (name) rememberCommune(id, name);
    setFees('loading');
    const query = new URLSearchParams({
      destinationId: id,
      sellerIds: sellers.map((s) => s.id).join(','),
    });
    fetch(`/delivery-fees?${query.toString()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('fees'))))
      .then((data: { items: Fee[] }) => setFees(data.items))
      .catch(() => setFees('error'));
  };
  const open = () => {
    setPlaces('loading');
    // Only communes where one of this product's sellers delivers.
    const sellerIds = sellers
      .slice(0, 20)
      .map((s) => s.id)
      .join(',');
    fetch(`/delivery-destinations?sellerIds=${sellerIds}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('places'))))
      .then((data: { items: Place[] }) => {
        setPlaces(data.items);
        let saved = savedCommune()?.id ?? '';
        if (!saved)
          try {
            // Chosen before the cookie existed.
            saved = localStorage.getItem(KEY) ?? '';
          } catch {
            saved = '';
          }
        const known = data.items.find((p) => p.id === saved);
        if (known) {
          setWilaya(known.wilaya?.id ?? 'test');
          loadFees(known.id, known.name[contentLocale(locale)]);
        }
      })
      .catch(() => setPlaces('error'));
  };

  // A commune chosen earlier: its prices show without a click.
  useEffect(() => {
    if (savedCommune()) open();
    // Once, on arrival.
  }, []);

  if (places === null)
    return (
      <button
        type="button"
        className="button button--secondary delivery-estimate__open"
        onClick={open}
      >
        {t.open}
      </button>
    );
  if (places === 'loading' || places === 'error')
    return (
      <p className="delivery-estimate" role="status">
        {places === 'loading' ? t.loading : t.error}
      </p>
    );
  const wilayas = [
    ...new Map(
      places.flatMap((p) => (p.wilaya ? [[p.wilaya.id, p.wilaya] as const] : [])),
    ).values(),
  ].sort((a, b) => a.code.localeCompare(b.code));
  const visible = places
    .filter((p) => (wilaya === 'test' ? !p.wilaya : p.wilaya?.id === wilaya))
    .sort((a, b) => a.name[contentLocale(locale)].localeCompare(b.name[contentLocale(locale)]));
  return (
    <div className="delivery-estimate fee-preview">
      <div className="delivery-estimate__fields">
        <label>
          {t.wilaya}
          <select
            value={wilaya}
            onChange={(e) => {
              setWilaya(e.target.value);
              setCommune('');
              setFees(null);
            }}
          >
            <option value="">{t.choose}</option>
            {wilayas.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name[contentLocale(locale)]}
              </option>
            ))}
            {places.some((p) => !p.wilaya) && <option value="test">{t.test}</option>}
          </select>
        </label>
        <label>
          {t.commune}
          <select
            value={commune}
            disabled={!wilaya}
            onChange={(e) => {
              const chosen = visible.find((p) => p.id === e.target.value);
              loadFees(e.target.value, chosen?.name[contentLocale(locale)]);
            }}
          >
            <option value="">{t.choose}</option>
            {visible.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name[contentLocale(locale)]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {fees && (
        <div aria-live="polite">
          {fees === 'loading' || fees === 'error' ? (
            <p>{fees === 'loading' ? t.loading : t.error}</p>
          ) : (
            <ul>
              {sellers.map((seller) => {
                const fee = fees.find((f) => f.sellerId === seller.id);
                return (
                  <li key={seller.id} className={fee?.available ? undefined : 'is-unavailable'}>
                    <span>{seller.name}</span>
                    <strong>
                      {fee?.available && fee.shippingFeeMinor !== null ? (
                        // The shop's free shipping for this wilaya (owner, 2026-12-17).
                        wayFeeMinor(fee, seller.priceMinor ?? 0, 'HOME') === 0 ? (
                          lang(locale, 'Gratuite', 'مجاني', 'Free')
                        ) : (
                          <bdi>
                            {formatMoney(
                              wayFeeMinor(fee, seller.priceMinor ?? 0, 'HOME') ??
                                fee.shippingFeeMinor,
                              locale,
                            )}
                          </bdi>
                        )
                      ) : (
                        t.none
                      )}
                    </strong>
                    {fee?.available &&
                      fee.freeShipping &&
                      fee.freeShipping.minSubtotalMinor > (seller.priceMinor ?? 0) && (
                        <small className="fee-days">
                          {lang(locale, 'Gratuite dès ', 'مجاني ابتداءً من ', 'Free from ')}
                          <bdi>{formatMoney(fee.freeShipping.minSubtotalMinor, locale)}</bdi>
                        </small>
                      )}
                    {typeof fee?.stopDeskFeeMinor === 'number' &&
                      fee.freeShipping?.modes === 'DESK' &&
                      wayFeeMinor(fee, seller.priceMinor ?? 0, 'STOP_DESK') === 0 && (
                        <small className="fee-days">
                          {lang(
                            locale,
                            'Gratuite au bureau ; à domicile, vous payez la différence.',
                            'مجاني في المكتب؛ وإلى المنزل تدفع الفرق.',
                            'Free at the office; at home you pay the difference.',
                          )}
                        </small>
                      )}
                    {fee?.available && fee.deliveryDays && (
                      <small className="fee-days">
                        {deliveryDaysLabel(fee.deliveryDays, locale)}
                      </small>
                    )}
                    {(couriers[seller.id] ?? []).length > 0 && (
                      <ul className="courier-prices">
                        {(couriers[seller.id] ?? []).map((option, index) => (
                          <li key={`${option.accountId}-${option.mode}`}>
                            <span>
                              {option.courier} ·{' '}
                              {option.mode === 'DESK'
                                ? lang(locale, 'au bureau', 'في المكتب', 'office')
                                : lang(locale, 'à domicile', 'إلى المنزل', 'home')}
                            </span>
                            <strong className={index === 0 ? 'is-cheapest' : undefined}>
                              <bdi>{formatMoney(option.priceMinor, locale)}</bdi>
                            </strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p>{t.note}</p>
          {fees !== 'loading' &&
            fees !== 'error' &&
            fees.some((f) => f.available && f.deliveryDays) && <p>{deliveryDaysNote(locale)}</p>}
        </div>
      )}
    </div>
  );
}
