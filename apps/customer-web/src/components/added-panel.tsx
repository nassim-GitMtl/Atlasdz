'use client';
import { Check, X } from '@phosphor-icons/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CartSummary } from '@/app/cart/actions';
import { Fennou } from '@/components/fennou';
import { formatMoney } from '@/lib/catalog-view';
import { savedCommune } from '@/lib/commune-cookie';
import { lang, localizedHref, type Locale } from '@/lib/i18n';
import { wayFeeMinor, type ShopFee } from '@/lib/shop-fee';

const copy = {
  fr: {
    title: 'Ajouté au panier',
    close: 'Fermer',
    soldBy: 'Vendu et livré par',
    quantity: 'Quantité',
    items: (n: number) => `Panier (${n} article${n > 1 ? 's' : ''})`,
    delivery: (place: string) => `Livraison à ${place}`,
    deliveryLater: 'Livraison',
    deliveryHint: 'au tarif de votre commune, à l’étape suivante',
    unavailable: 'ne livre pas encore cette commune',
    loading: 'Calcul…',
    total: 'Total',
    subtotal: 'Sous-total, livraison en plus',
    cash: 'Paiement à la livraison, en espèces.',
    order: 'Commander',
    cart: 'Voir le panier',
    keep: 'Continuer mes achats',
  },
  en: {
    title: 'Added to cart',
    close: 'Close',
    soldBy: 'Sold and delivered by',
    quantity: 'Quantity',
    items: (n: number) => `Cart (${n} item${n > 1 ? 's' : ''})`,
    delivery: (place: string) => `Delivery to ${place}`,
    deliveryLater: 'Delivery',
    deliveryHint: 'at your commune’s rate, next step',
    unavailable: 'does not deliver to this commune yet',
    loading: 'Calculating…',
    total: 'Total',
    subtotal: 'Subtotal, delivery extra',
    cash: 'Cash on delivery.',
    order: 'Order',
    cart: 'View cart',
    keep: 'Keep shopping',
  },
  ar: {
    title: 'أُضيف إلى السلة',
    close: 'إغلاق',
    soldBy: 'يبيعه ويوصله',
    quantity: 'الكمية',
    items: (n: number) => `السلة (${n})`,
    delivery: (place: string) => `التوصيل إلى ${place}`,
    deliveryLater: 'التوصيل',
    deliveryHint: 'بسعر بلديتك، في الخطوة التالية',
    unavailable: 'لا يوصل إلى هذه البلدية بعد',
    loading: 'جارٍ الحساب…',
    total: 'المجموع',
    subtotal: 'المجموع الفرعي، دون التوصيل',
    cash: 'الدفع نقدًا عند الاستلام.',
    order: 'اطلب الآن',
    cart: 'عرض السلة',
    keep: 'مواصلة التسوق',
  },
} as const;

/** The register writes French names in capitals: « MOSTAGANEM » reads « Mostaganem ». */
const pretty = (name: string) =>
  name === name.toUpperCase()
    ? name
        .toLowerCase()
        .replace(
          /(^|[\s'’-])(\p{L})/gu,
          (_, sep: string, letter: string) => sep + letter.toUpperCase(),
        )
    : name;

/**
 * Opens after « Ajouter au panier »: the item, the cart with the delivery to the shopper's
 * commune, and the way on (order now, see the cart, keep shopping). A side panel on a computer,
 * a sheet from the bottom on a phone.
 */
export function AddedPanel({
  locale,
  item,
  cart,
  onClose,
}: {
  readonly locale: Locale;
  readonly item: {
    readonly name: string;
    readonly imageUrl: string | null;
    readonly priceMinor: number;
    readonly sellerName: string;
    readonly regularPriceMinor?: number | null;
  };
  readonly cart: CartSummary;
  readonly onClose: () => void;
}) {
  const t = copy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  const [place] = useState(() => savedCommune());
  // The delivery to the remembered commune is asked at once; "loading" until it answers.
  const [fees, setFees] = useState<ShopFee[] | 'loading' | null>(() =>
    savedCommune() && cart.sellerIds.length > 0 ? 'loading' : null,
  );
  // Fennou cheers the first add of the visit only; later adds keep the plain tick.
  const [cheer, setCheer] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem('fennou-added')) return;
      sessionStorage.setItem('fennou-added', '1');
      setCheer(true);
    } catch {
      // Private mode without storage: the tick is enough.
    }
  }, []);
  useEffect(() => {
    heading.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    if (!place || cart.sellerIds.length === 0) return;
    const query = new URLSearchParams({
      destinationId: place.id,
      sellerIds: cart.sellerIds.slice(0, 20).join(','),
    });
    fetch(`/delivery-fees?${query.toString()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('fees'))))
      .then((data: { items: ShopFee[] }) => setFees(data.items))
      .catch(() => setFees(null));
  }, [place, cart.sellerIds]);
  const known = Array.isArray(fees) ? fees : null;
  const allKnown = known !== null && known.every((fee) => fee.available);
  const delivery =
    known !== null && allKnown
      ? // One shop: its free shipping counts at once. Several: only free from the first item, the
        // cart's amount per shop is not known here (the order page works it out).
        known.reduce(
          (sum, fee) =>
            sum + (wayFeeMinor(fee, known.length === 1 ? cart.subtotalMinor : 0, 'HOME') ?? 0),
          0,
        )
      : null;
  const total = cart.subtotalMinor + (delivery ?? 0);
  // Rendered at the end of the page, so the product page's own styles never reach it.
  return createPortal(
    <div className="added-panel" role="presentation">
      <button
        type="button"
        className="added-panel__backdrop"
        aria-label={t.close}
        onClick={onClose}
      />
      <aside
        className="added-panel__sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="added-title"
      >
        <header className="added-panel__head">
          {cheer ? (
            <Fennou variant="added-to-cart" size={56} className="added-panel__fennou" />
          ) : (
            <span className="added-panel__ok" aria-hidden="true">
              <Check size={16} weight="bold" />
            </span>
          )}
          <h2 id="added-title" ref={heading} tabIndex={-1}>
            {t.title}
          </h2>
          <button
            type="button"
            className="added-panel__close"
            aria-label={t.close}
            onClick={onClose}
          >
            <X size={18} weight="bold" />
          </button>
        </header>
        <div className="added-panel__item">
          {item.imageUrl ? (
            // Catalogue images come from the API origin or the shop's own assets.
            <img loading="eager" src={item.imageUrl} alt="" width={76} height={76} />
          ) : (
            <span className="added-panel__thumb" aria-hidden="true" />
          )}
          <div>
            <strong>{item.name}</strong>
            <small>
              {t.soldBy} {item.sellerName}
            </small>
            <span>
              {t.quantity} : {cart.quantity} · <bdi>{formatMoney(item.priceMinor, locale)}</bdi>
            </span>
            {item.regularPriceMinor && item.regularPriceMinor > item.priceMinor ? (
              <span className="added-panel__saving">
                {lang(locale, 'Promotion : vous économisez', 'عرض: توفّر', 'On sale: you save')}{' '}
                <bdi>{formatMoney(item.regularPriceMinor - item.priceMinor, locale)}</bdi>
                {lang(locale, ' par article', ' لكل قطعة', ' per item')}
              </span>
            ) : null}
          </div>
        </div>
        <dl className="added-panel__sums">
          <dt>{t.items(cart.count)}</dt>
          <dd>
            <bdi>{formatMoney(cart.subtotalMinor, locale)}</bdi>
          </dd>
          <dt>{place ? t.delivery(pretty(place.name)) : t.deliveryLater}</dt>
          <dd>
            {delivery !== null ? (
              <bdi>{formatMoney(delivery, locale)}</bdi>
            ) : fees === 'loading' ? (
              <small aria-live="polite">{t.loading}</small>
            ) : known && !allKnown ? (
              <small>{t.unavailable}</small>
            ) : (
              <small>{t.deliveryHint}</small>
            )}
          </dd>
          {/* "Total" only once the delivery is priced: until then it is a subtotal. */}
          <dt className="added-panel__total">{delivery !== null ? t.total : t.subtotal}</dt>
          <dd className="added-panel__total">
            <bdi>{formatMoney(total, locale)}</bdi>
          </dd>
        </dl>
        <p className="added-panel__cash">{t.cash}</p>
        <div className="added-panel__actions">
          <Link className="button button--primary" href={localizedHref('/checkout', locale)}>
            {t.order}
            {delivery !== null && (
              <>
                {' · '}
                <bdi>{formatMoney(total, locale)}</bdi>
              </>
            )}
          </Link>
          <Link className="button button--secondary" href={localizedHref('/cart', locale)}>
            {t.cart}
          </Link>
          <button type="button" className="added-panel__keep" onClick={onClose}>
            {t.keep}
          </button>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
