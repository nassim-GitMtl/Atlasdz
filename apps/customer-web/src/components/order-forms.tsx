'use client';
import { wayFeeMinor, type ShopFee } from '@/lib/shop-fee';
import { keepFields } from '@/lib/keep-fields';
import type { ParcelChoice } from './courier-picker';
import { Fennou } from './fennou';
import { useActionState, useEffect, useState } from 'react';
import type { DeliveryContact, DeliveryDestination, ShopDesks } from '@atlas/contracts';
import { noDeskText, ShopDeskList } from './shop-desks';
import {
  cancelAction,
  placeAction,
  quoteAction,
  confirmDeliveryAction,
} from '@/app/orders/actions';
import { orderText } from '@/lib/orders-copy';
import { rememberCommune } from '@/lib/commune-cookie';
import { lang, localizedHref, type Locale, contentLocale } from '@/lib/i18n';
import { preorderCopy } from '@/lib/preorder';
import { formatMoney } from '@/lib/catalog-view';
import { deliveryDaysLabel, deliveryDaysNote, type DeliveryDays } from '@/lib/delivery-days';
import { joinName, splitName } from '@/lib/contact-name';
import { noOfficeNote } from '@/lib/no-office-note';

const feeCopy = {
  fr: {
    title: 'Livraison vers cette commune',
    loading: 'Calcul des frais…',
    error: 'Frais momentanément indisponibles : ils seront calculés au récapitulatif.',
    unavailable: 'Ne livre pas cette commune',
    blocked:
      'Un vendeur ne livre pas cette commune : retirez ses articles du panier ou choisissez une autre commune.',
    mode: 'Mode de livraison',
    home: 'À domicile',
    stopDesk: 'Retrait au bureau du transporteur (stop desk)',
    stopDeskHint:
      'Vous retirez le colis au bureau du transporteur dans votre wilaya et payez à ce moment-là. Le vendeur choisit le bureau et vous l’indique sur la commande.',
  },
  en: {
    title: 'Delivery to this commune',
    loading: 'Calculating fees…',
    error: 'Fees briefly unavailable: they will be calculated at review.',
    unavailable: 'Does not deliver to this commune',
    blocked:
      'A seller does not deliver to this commune: remove its items from the cart or choose another commune.',
    mode: 'Delivery method',
    home: 'To your door',
    stopDesk: 'Pickup at the courier office (stop desk)',
    stopDeskHint:
      'You collect the parcel at the courier’s office in your wilaya and pay there. The seller picks the office and shows it on the order.',
  },
  ar: {
    title: 'التوصيل إلى هذه البلدية',
    loading: 'جارٍ حساب الرسوم…',
    error: 'الرسوم غير متاحة حاليًا، وستُحسب في الملخص.',
    unavailable: 'لا يوصل إلى هذه البلدية',
    blocked: 'أحد البائعين لا يوصل إلى هذه البلدية: احذف منتجاته من السلة أو اختر بلدية أخرى.',
    mode: 'طريقة التوصيل',
    home: 'إلى المنزل',
    stopDesk: 'الاستلام من مكتب شركة التوصيل (stop desk)',
    stopDeskHint:
      'تستلم الطرد من مكتب شركة التوصيل في ولايتك وتدفع عند الاستلام. يختار البائع المكتب ويُظهره في الطلب.',
  },
} as const;
type Fee = ShopFee & { deliveryDays?: DeliveryDays | null };

export function OrderForm({
  kind,
  id = '',
  version = 1,
  locale,
  destinations = [],
  live = false,
  guest = false,
  only,
  preorder = null,
  sellers = [],
  place = null,
  initial = null,
  summary = null,
}: {
  readonly kind: 'quote' | 'place' | 'cancel' | 'receipt';
  readonly id?: string;
  readonly version?: number;
  readonly locale: Locale;
  readonly destinations?: readonly DeliveryDestination[];
  readonly live?: boolean;
  /** Signed out: the email is asked with the delivery details and creates the account. */
  readonly guest?: boolean;
  /** « Acheter »: the one cart offer ordered alone. */
  readonly only?: string | undefined;
  /** Pre-order items in the cart: the buyer must accept this delivery window. */
  readonly preorder?: { readonly min: number; readonly max: number } | null;
  /** Sellers in the cart: their delivery fee to the chosen commune is shown before review. */
  readonly sellers?: readonly {
    readonly id: string;
    readonly name: string;
    readonly subtotalMinor?: number;
  }[];
  /**
   * One-page checkout: the cart beside the fields, the total with delivery and the button that
   * places the order at once (no separate review step).
   */
  readonly summary?: {
    readonly depositMinor?: number | null;
    readonly lines: readonly {
      readonly key: string;
      readonly name: string;
      readonly sellerName: string;
      readonly quantity: number;
      readonly lineMinor: number;
      readonly imageUrl: string | null;
    }[];
    readonly subtotalMinor: number;
    /** What the running promotions save on these items (owner, 2026-12-23). */
    readonly savedMinor?: number;
  } | null;
  /** The commune the shopper chose earlier on the site (cookie), when there is no last order. */
  readonly place?: { readonly destinationId: string; readonly wilayaId: string } | null;
  /** Details of the customer's last order, offered again (always editable). */
  readonly initial?: {
    readonly contact: DeliveryContact;
    readonly destinationId: string;
    readonly wilayaId: string;
    /** The way chosen last time (owner, 2026-12-18), where the shops offer it. */
    readonly mode?: 'HOME' | 'STOP_DESK';
  } | null;
}) {
  // Kept in state: React resets uncontrolled fields after a refused action.
  const [coupon, setCoupon] = useState('');
  const [contact, setContact] = useState<DeliveryContact>(
    initial?.contact ?? { recipientName: '', phone: '' },
  );
  // First and last name, both required (owner, 2026-12-20), sent as one delivery name.
  const [names, setNames] = useState(() => splitName(initial?.contact.recipientName ?? ''));
  const [state, action, pending] = useActionState(
    kind === 'quote'
      ? quoteAction
      : kind === 'place'
        ? placeAction
        : kind === 'receipt'
          ? confirmDeliveryAction
          : cancelAction,
    {},
  );
  const t = orderText(locale, live);
  const start = initial ?? place;
  const [wilayaId, setWilayaId] = useState(start?.wilayaId ?? '');
  const [destinationId, setDestinationId] = useState(start?.destinationId ?? '');
  const [fees, setFees] = useState<readonly Fee[] | 'loading' | 'error' | null>(
    start && sellers.length > 0 ? 'loading' : null,
  );
  // A commune carried over (last order, or chosen earlier on the site): its fees show at once.
  const firstDestination = start?.destinationId ?? '';
  const sellerKey = sellers.map((s) => s.id).join(',');
  useEffect(() => {
    if (!firstDestination || !sellerKey) return;
    let alive = true;
    const query = new URLSearchParams({ destinationId: firstDestination, sellerIds: sellerKey });
    fetch(`/delivery-fees?${query.toString()}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('fees'))))
      .then((data: { items: Fee[] }) => alive && setFees(data.items))
      .catch(() => alive && setFees('error'));
    return () => {
      alive = false;
    };
  }, [firstDestination, sellerKey]);
  const c = feeCopy[locale];
  const loadFees = (id: string) => {
    if (!id || sellers.length === 0) return setFees(null);
    setFees('loading');
    const query = new URLSearchParams({
      destinationId: id,
      sellerIds: sellers.map((s) => s.id).join(','),
    });
    fetch(`/delivery-fees?${query.toString()}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('fees'))))
      .then((data: { items: Fee[] }) => setFees(data.items))
      .catch(() => setFees('error'));
  };
  const [mode, setMode] = useState<'HOME' | 'STOP_DESK'>(initial?.mode ?? 'HOME');
  const feeOf = (sellerId: string) =>
    Array.isArray(fees) ? fees.find((fee) => fee.sellerId === sellerId) : undefined;
  const homeBlocked = Array.isArray(fees) && fees.some((fee) => !fee.available);
  // Stop desk is offered for the order only if every seller of the cart offers it.
  const stopDeskOffered =
    Array.isArray(fees) &&
    sellers.length > 0 &&
    sellers.every((seller) => typeof feeOf(seller.id)?.stopDeskFeeMinor === 'number');
  // The shop's own Yalidine offices (livraison simple, 2026-12-22), read per shop and commune.
  const [deskRead, setDeskRead] = useState<Readonly<Record<string, ShopDesks>>>({});
  // A shop on Yalidine without any office in the wilaya: home delivery only.
  const noDesk = sellers.some((seller) => {
    const desks = deskRead[`${seller.id}:${destinationId}`];
    return desks?.connected === true && desks.scope === 'NONE';
  });
  const chosenMode =
    stopDeskOffered && !noDesk && (homeBlocked || mode === 'STOP_DESK') ? 'STOP_DESK' : 'HOME';
  // Each shop's parcel: its own delivery (home or office mode above) or an Atlas DZ courier.
  // Clients only pick home or office (owner, 2026-12-12); no Atlas DZ courier per parcel.
  const parcels: Readonly<Record<string, ParcelChoice>> = {};
  // A shop's fee for one way of delivery, after its free shipping (the quote applies it too).
  const shopFeeFor = (sellerId: string, mode: 'HOME' | 'STOP_DESK'): number | null =>
    wayFeeMinor(
      feeOf(sellerId),
      sellers.find((seller) => seller.id === sellerId)?.subtotalMinor ?? 0,
      mode,
    );
  const shopFee = (sellerId: string) => shopFeeFor(sellerId, chosenMode);
  // Each way's total as the client will pay it: free shipping included (owner, 2026-12-17).
  const modeTotal = (mode: 'HOME' | 'STOP_DESK') =>
    sellers.reduce((sum, seller) => sum + (shopFeeFor(seller.id, mode) ?? 0), 0);
  // Free at the office: the home price shown is the difference (owner, 2026-12-24).
  const onlyDifference = sellers.some((seller) => {
    const home = shopFeeFor(seller.id, 'HOME');
    const usual = feeOf(seller.id)?.shippingFeeMinor ?? null;
    return home !== null && usual !== null && home > 0 && home < usual;
  });
  const priceOrFree = (amount: number) =>
    amount === 0 ? lang(locale, 'Gratuite', 'مجاني', 'Free') : formatMoney(amount, locale);
  const byCourier = (sellerId: string) => {
    const choice = parcels[sellerId];
    return choice?.kind === 'COURIER' ? choice : null;
  };
  // Blocked: a parcel with no way to travel, or an office chosen without a desk.
  const blocked =
    Array.isArray(fees) &&
    sellers.some((seller) => {
      const courier = byCourier(seller.id);
      if (courier) return courier.option.mode === 'DESK' && courier.deskId === null;
      return shopFee(seller.id) === null;
    });
  // The "no delivery" message only when a parcel truly has no way (not a desk still to pick).
  const noWay =
    Array.isArray(fees) &&
    sellers.some((seller) => !byCourier(seller.id) && shopFee(seller.id) === null);
  // Delivery for the chosen ways (shop delivery or courier per parcel), shown with the total.
  const chosenDelivery = sellers.reduce(
    (sum, seller) => sum + (byCourier(seller.id)?.option.priceMinor ?? shopFee(seller.id) ?? 0),
    0,
  );
  const wilayas = [
    ...new Map(
      destinations.flatMap((d) => (d.wilaya ? [[d.wilaya.id, d.wilaya] as const] : [])),
    ).values(),
  ];
  const visibleDestinations = destinations.filter(
    (d) => wilayas.length === 0 || (wilayaId === 'test' ? !d.wilaya : d.wilaya?.id === wilayaId),
  );
  return (
    <form
      action={action}

      onSubmit={keepFields(action)}
      className={summary ? 'order-form checkout-layout' : 'order-form'}
    >
      {/* While the order is being sent: Fennou packs it. Success is only ever shown by the
          next page, once the server has confirmed the order. */}
      {pending && (kind === 'quote' || kind === 'place') ? (
        <div className="checkout-fennou" role="status">
          <Fennou variant="checkout" size={88} />
          <span>{t.busy}</span>
        </div>
      ) : null}
      <input type="hidden" name="lang" value={locale} />
      {summary && <input type="hidden" name="direct" value="1" />}
      {summary && live && <input type="hidden" name="acceptTerms" value="yes" />}
      <input type="hidden" name="version" value={version} />
      {kind === 'quote' && only && <input type="hidden" name="only" value={only} />}
      <input type="hidden" name={kind === 'place' ? 'quoteId' : 'sellerOrderId'} value={id} />
      {kind === 'quote' && initial && (
        <p className="cart-notice">
          {locale === 'ar'
            ? 'معلومات طلبك الأخير، يمكنك تعديلها.'
            : locale === 'en'
              ? 'Details from your last order; change them if needed.'
              : 'Coordonnées de votre dernière commande, modifiables si besoin.'}
        </p>
      )}
      {kind === 'quote' && (
        <>
          {wilayas.length > 0 && (
            <>
              <label htmlFor="checkout-wilaya">{t.wilaya}</label>
              <select
                id="checkout-wilaya"
                required
                value={wilayaId}
                onChange={(e) => {
                  setWilayaId(e.target.value);
                  setDestinationId('');
                  setFees(null);
                }}
              >
                <option value="" disabled>
                  {t.chooseWilaya}
                </option>
                {wilayas.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name[contentLocale(locale)]}
                  </option>
                ))}
                {destinations.some((d) => !d.wilaya) && (
                  <option value="test">{t.testLocations}</option>
                )}
              </select>
            </>
          )}
          <label htmlFor="checkout-destination">{t.destination}</label>
          <select
            id="checkout-destination"
            name="destinationId"
            required
            value={destinationId}
            onChange={(e) => {
              setDestinationId(e.target.value);
              setMode('HOME');
              loadFees(e.target.value);
              // Remembered for the next visit (prices on product pages, this form preselected).
              const chosen = destinations.find((d) => d.id === e.target.value);
              if (chosen) rememberCommune(chosen.id, chosen.name[contentLocale(locale)]);
            }}
            disabled={wilayas.length > 0 && !wilayaId}
            aria-describedby="destination-hint"
          >
            <option value="" disabled>
              {t.chooseDestination}
            </option>
            {visibleDestinations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name[contentLocale(locale)]}
              </option>
            ))}
          </select>
          <p id="destination-hint">{t.destinationHint}</p>
          {fees && (
            <div className="fee-preview" aria-live="polite">
              <strong>{c.title}</strong>
              {fees === 'loading' || fees === 'error' ? (
                <p>{fees === 'loading' ? c.loading : c.error}</p>
              ) : (
                <ul>
                  {sellers.map((seller) => {
                    const fee = fees.find((item) => item.sellerId === seller.id);
                    const courier = byCourier(seller.id);
                    if (courier)
                      return (
                        <li key={seller.id}>
                          <span>
                            {seller.name} · {courier.option.courier}
                          </span>
                          <strong>
                            <bdi>{formatMoney(courier.option.priceMinor, locale)}</bdi>
                          </strong>
                        </li>
                      );
                    return (
                      <li key={seller.id} className={fee?.available ? undefined : 'is-unavailable'}>
                        <span>{seller.name}</span>
                        <strong>
                          {fee?.available && fee.shippingFeeMinor !== null ? (
                            shopFee(seller.id) === 0 && fee.freeShipping ? (
                              lang(locale, 'Gratuite', 'مجاني', 'Free')
                            ) : (
                              <bdi>
                                {formatMoney(shopFee(seller.id) ?? fee.shippingFeeMinor, locale)}
                              </bdi>
                            )
                          ) : (
                            c.unavailable
                          )}
                        </strong>
                        {fee?.available && fee.deliveryDays && (
                          <small className="fee-days">
                            {deliveryDaysLabel(fee.deliveryDays, locale)}
                          </small>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {fees !== 'loading' &&
                fees !== 'error' &&
                fees.some((f) => f.available && f.deliveryDays) && (
                  <p>{deliveryDaysNote(locale)}</p>
                )}
              {noWay && (
                <p role="alert" className="cart-feedback">
                  {c.blocked}
                </p>
              )}
            </div>
          )}
          {/* The shop picks the courier when it accepts (owner, 2026-12-12): no courier here. */}
          {stopDeskOffered && (
            <fieldset className="delivery-mode">
              <legend>{c.mode}</legend>
              {/* Two tappable cards (approved 2026-12-17). */}
              <label className="mode-card">
                <input
                  type="radio"
                  name="deliveryMode"
                  value="HOME"
                  checked={chosenMode === 'HOME'}
                  disabled={homeBlocked}
                  onChange={() => setMode('HOME')}
                />
                <span className="mode-card__name">{c.home}</span>
                {!homeBlocked && (
                  <bdi className="mode-card__price">{priceOrFree(modeTotal('HOME'))}</bdi>
                )}
                {!homeBlocked && !noDesk && onlyDifference && (
                  <small className="mode-card__hint">
                    {lang(
                      locale,
                      'Vous payez seulement la différence avec le bureau.',
                      'تدفع فقط الفرق مع المكتب.',
                      'You pay only the difference with the office.',
                    )}
                  </small>
                )}
              </label>
              <label className="mode-card">
                <input
                  type="radio"
                  name="deliveryMode"
                  value="STOP_DESK"
                  checked={chosenMode === 'STOP_DESK'}
                  disabled={noDesk}
                  onChange={() => setMode('STOP_DESK')}
                />
                <span className="mode-card__name">{c.stopDesk}</span>
                {noDesk ? (
                  <small className="mode-card__hint">{noDeskText(locale)}</small>
                ) : (
                  <>
                    <bdi className="mode-card__price">{priceOrFree(modeTotal('STOP_DESK'))}</bdi>
                    {sellers.some(
                      (seller) => !deskRead[`${seller.id}:${destinationId}`]?.connected,
                    ) && <small className="mode-card__hint">{c.stopDeskHint}</small>}
                  </>
                )}
              </label>
            </fieldset>
          )}
          {stopDeskOffered &&
            destinationId &&
            sellers.map((seller) => {
              const place = destinations.find((d) => d.id === destinationId);
              return (
                <ShopDeskList
                  key={`${seller.id}:${destinationId}`}
                  sellerId={seller.id}
                  title={sellers.length > 1 ? seller.name : null}
                  destinationId={destinationId}
                  commune={place?.name[contentLocale(locale)] ?? ''}
                  wilaya={place?.wilaya?.name[contentLocale(locale)] ?? ''}
                  locale={locale}
                  hidden={chosenMode !== 'STOP_DESK'}
                  onLoaded={(found) =>
                    setDeskRead((all) => ({ ...all, [`${seller.id}:${destinationId}`]: found }))
                  }
                />
              );
            })}
          {/* Home delivery alone, still shown (owner, 2026-12-19). */}
          {!stopDeskOffered && Array.isArray(fees) && fees.length > 0 && !homeBlocked && (
            <fieldset className="delivery-mode">
              <legend>{c.mode}</legend>
              <label className="mode-card">
                <input type="radio" name="deliveryMode" value="HOME" checked readOnly />
                <span className="mode-card__name">{c.home}</span>
                <bdi className="mode-card__price">{priceOrFree(modeTotal('HOME'))}</bdi>
              </label>
              <p className="mode-card__hint">
                {noOfficeNote(
                  sellers
                    .filter((seller) => typeof feeOf(seller.id)?.stopDeskFeeMinor !== 'number')
                    .map((seller) => seller.name),
                  locale,
                )}
              </p>
            </fieldset>
          )}
          <fieldset
            className="delivery-contact-fields"
            aria-describedby="contact-hint"
            disabled={pending}
          >
            <legend>{t.deliveryContact}</legend>
            <p id="contact-hint">{t.contactHint}</p>
            <div className="name-pair">
              {(['first', 'last'] as const).map((part) => (
                <label key={part} htmlFor={`checkout-${part}-name`}>
                  {part === 'first'
                    ? lang(locale, 'Prénom', 'الاسم', 'First name')
                    : lang(locale, 'Nom', 'اللقب', 'Last name')}
                  <input
                    id={`checkout-${part}-name`}
                    name={`${part}Name`}
                    dir="auto"
                    autoComplete={part === 'first' ? 'given-name' : 'family-name'}
                    required
                    minLength={2}
                    maxLength={59}
                    value={names[part]}
                    onChange={(event) => setNames({ ...names, [part]: event.target.value })}
                  />
                </label>
              ))}
            </div>
            <input type="hidden" name="recipientName" value={joinName(names.first, names.last)} />
            {([['phone', 7, 16]] as const).map(([field, min, max]) => (
              <label key={field} htmlFor={`checkout-${field}`}>
                {t[field]}
                <input
                  id={`checkout-${field}`}
                  name={field}
                  type={field === 'phone' ? 'tel' : 'text'}
                  dir={field === 'phone' ? 'ltr' : 'auto'}
                  // The browser fills them in again next time.
                  autoComplete={field === 'phone' ? 'tel' : 'name'}
                  required
                  minLength={min}
                  maxLength={max}
                  // An Algerian mobile, so the shop can reach the client on WhatsApp (owner,
                  // 2026-12-20): 05, 06 or 07 then 8 digits, or +213 / 213 then 9 digits.
                  pattern={field === 'phone' ? '(\\+?213|0)[5-7][0-9]{8}' : undefined}
                  aria-describedby={field === 'phone' ? 'contact-phone-hint' : undefined}
                  value={contact[field] ?? ''}
                  onChange={(event) => setContact({ ...contact, [field]: event.target.value })}
                />
                {field === 'phone' && (
                  <span id="contact-phone-hint" className="auth-hint">
                    {t.phoneHint}
                  </span>
                )}
              </label>
            ))}
            {/* WhatsApp updates on for every order (owner, 2026-12-22): the customer is told here. */}
            <p className="auth-hint checkout-whatsapp">
              {lang(
                locale,
                'Suivi de la commande par WhatsApp à ce numéro.',
                'متابعة الطلب عبر واتساب على هذا الرقم.',
                'Order updates on WhatsApp at this number.',
              )}
            </p>
            {guest && (
              <label htmlFor="checkout-email">
                {t.guestEmail}
                <input
                  id="checkout-email"
                  name="email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  inputMode="email"
                  maxLength={254}
                  aria-describedby="checkout-email-hint"
                />
                <span id="checkout-email-hint" className="auth-hint">
                  {t.guestEmailHint}{' '}
                  <a href={localizedHref('/login', locale, { next: '/cart' })}>{t.guestSignIn}</a>
                </span>
              </label>
            )}
            <details className="checkout-more" open={Boolean(contact.note)}>
              <summary>
                +{' '}
                {lang(
                  locale,
                  'Ajouter une note pour le livreur',
                  'إضافة ملاحظة لعامل التوصيل',
                  'Add a note for the courier',
                )}
              </summary>
              <label htmlFor="checkout-note">
                <span className="sr-only">{t.note}</span>
                <input
                  id="checkout-note"
                  name="note"
                  type="text"
                  dir="auto"
                  autoComplete="off"
                  maxLength={200}
                  aria-describedby="checkout-note-hint"
                  value={contact.note ?? ''}
                  onChange={(event) => setContact({ ...contact, note: event.target.value })}
                />
                <span id="checkout-note-hint" className="auth-hint">
                  {t.noteHint}
                </span>
              </label>
            </details>
          </fieldset>
          <details className="checkout-more" open={Boolean(coupon)}>
            <summary>+ {t.couponLabel}</summary>
            <label htmlFor="checkout-coupon" className="checkout-coupon">
              {t.couponLabel}
              <input
                id="checkout-coupon"
                name="coupon"
                type="text"
                dir="ltr"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={20}
                pattern="[A-Za-z0-9]{4,20}"
                aria-describedby="checkout-coupon-hint"
                value={coupon}
                onChange={(event) => setCoupon(event.target.value)}
              />
              <span id="checkout-coupon-hint" className="auth-hint">
                {t.couponHint}
              </span>
            </label>
          </details>
          {destinations.length === 0 && <p role="status">{t.noDestinations}</p>}
          {preorder && (
            <label className="terms-check preorder-accept">
              <input type="checkbox" name="acceptPreorder" value="yes" required />{' '}
              {preorderCopy[locale].accept(preorder.min, preorder.max)}
            </label>
          )}
        </>
      )}
      {kind === 'cancel' && <p>{t.cancelHint}</p>}
      {kind === 'receipt' && (
        <label>
          <input type="checkbox" name="confirmReceipt" value="yes" required /> {t.receiptConfirm}
        </label>
      )}
      {kind === 'place' && live && (
        // No box to tick: confirming the order is the acceptance, stated next to the button.
        <p className="terms-check">
          <input type="hidden" name="acceptTerms" value="yes" />
          {t.acceptTerms}{' '}
          <a href={localizedHref('/legal/conditions', locale)} target="_blank" rel="noreferrer">
            {t.termsLink}
          </a>
          .
        </p>
      )}
      {summary ? (
        <aside className="checkout-summary">
          <h2>{t.yourOrder}</h2>
          <ul>
            {summary.lines.map((line) => (
              <li key={line.key}>
                {line.imageUrl ? (
                  <img loading="lazy" src={line.imageUrl} alt="" width={52} height={52} />
                ) : (
                  <span className="checkout-summary__thumb" aria-hidden="true" />
                )}
                <span>
                  <strong>{line.name}</strong>
                  <small>
                    {line.sellerName} · ×{line.quantity}
                  </small>
                </span>
                <bdi>{formatMoney(line.lineMinor, locale)}</bdi>
              </li>
            ))}
          </ul>
          <dl>
            <dt>{t.itemsTotal}</dt>
            <dd>
              <bdi>{formatMoney(summary.subtotalMinor, locale)}</bdi>
            </dd>
            <dt>{t.deliveryTotal}</dt>
            <dd>
              {Array.isArray(fees) && !blocked ? (
                <bdi>{formatMoney(chosenDelivery, locale)}</bdi>
              ) : (
                <small>{t.deliveryPending}</small>
              )}
            </dd>
            {/* "Total" only once the delivery is priced: until then it is a subtotal. */}
            <dt className="checkout-summary__total">
              {preorder
                ? lang(locale, 'Total de la commande', 'إجمالي الطلب', 'Order total')
                : Array.isArray(fees) && !blocked
                  ? t.payOnDelivery
                  : t.subtotalNoDelivery}
            </dt>
            <dd className="checkout-summary__total">
              <bdi>
                {formatMoney(
                  summary.subtotalMinor + (Array.isArray(fees) && !blocked ? chosenDelivery : 0),
                  locale,
                )}
              </bdi>
            </dd>
          </dl>
          {(summary.savedMinor ?? 0) > 0 && (
            <p className="cart-saving">
              {lang(locale, 'Vous économisez', 'أنت توفّر', 'You save')}{' '}
              <bdi>{formatMoney(summary.savedMinor ?? 0, locale)}</bdi>{' '}
              {lang(locale, 'grâce aux promotions', 'بفضل العروض', 'with promotions')}
            </p>
          )}
          {preorder && (
            <div className="preorder-note">
              <p>
                <strong>
                  {lang(
                    locale,
                    'Acompte à verser avant acceptation',
                    'العربون المطلوب قبل القبول',
                    'Deposit required before acceptance',
                  )}{' '}
                  :{' '}
                </strong>
                {summary.depositMinor == null
                  ? lang(
                      locale,
                      'À confirmer avec la boutique',
                      'يُؤكَّد مع المتجر',
                      'Confirm with the shop',
                    )
                  : formatMoney(
                      Math.min(summary.depositMinor, summary.subtotalMinor + chosenDelivery),
                      locale,
                    )}
              </p>
              {summary.depositMinor != null && Array.isArray(fees) && !blocked && (
                <p>
                  <strong>
                    {lang(
                      locale,
                      'Solde à la livraison après acompte',
                      'الباقي عند التسليم بعد العربون',
                      'Balance on delivery after deposit',
                    )}{' '}
                    :{' '}
                  </strong>
                  {formatMoney(
                    Math.max(0, summary.subtotalMinor + chosenDelivery - summary.depositMinor),
                    locale,
                  )}
                </p>
              )}
              <p>
                {lang(
                  locale,
                  'Versez l’acompte directement à la boutique. La livraison gratuite ne supprime pas l’acompte.',
                  'ادفع العربون مباشرة للمتجر. التوصيل المجاني لا يلغي العربون.',
                  'Pay the deposit directly to the shop. Free delivery does not remove the deposit.',
                )}
              </p>
            </div>
          )}
          <button
            className={`button ${kind === 'cancel' ? 'button--secondary' : 'button--primary'}`}
            disabled={
              pending ||
              state.cancelled ||
              state.confirmed ||
              (kind === 'quote' && (destinations.length === 0 || blocked))
            }
            type="submit"
          >
            {pending
              ? t.busy
              : kind === 'quote'
                ? summary
                  ? t.confirmNow
                  : t.checkout
                : kind === 'place'
                  ? t.confirm
                  : kind === 'receipt'
                    ? t.receipt
                    : t.cancel}
          </button>
          {state.error && (
            <div role="alert" className="cart-feedback">
              <p>{t[state.error]}</p>
              {state.error === 'unverified' ? (
                <a href={localizedHref('/verify-email', locale)}>{t.resendVerification}</a>
              ) : state.error === 'phoneRequired' ? (
                <a href={localizedHref('/account', locale)}>{t.accountLink}</a>
              ) : state.error === 'codLimit' ? (
                <a href={localizedHref('/orders', locale)}>{t.title}</a>
              ) : (
                <a href={localizedHref(state.error === 'auth' ? '/login' : '/cart', locale)}>
                  {state.error === 'auth' ? t.login : t.cart}
                </a>
              )}
            </div>
          )}
          {live && (
            <p className="checkout-summary__terms">
              {t.acceptTerms}{' '}
              <a href={localizedHref('/legal/conditions', locale)} target="_blank" rel="noreferrer">
                {t.termsLink}
              </a>
              .
            </p>
          )}
          <ul className="checkout-summary__promises">
            {!preorder && <li>{t.promiseCash}</li>}
            <li>{t.promiseSellers}</li>
            {!preorder && <li>{t.promiseCancel}</li>}
          </ul>
        </aside>
      ) : null}
      {summary && (
        // Phone: the amount and the button stay in sight at the bottom while the form scrolls.
        <div className="checkout-bar">
          <span>
            <small>
              {preorder
                ? lang(locale, 'Total de la commande', 'إجمالي الطلب', 'Order total')
                : Array.isArray(fees) && !blocked
                  ? t.payOnDelivery
                  : t.subtotalNoDelivery}
            </small>
            <strong>
              <bdi>
                {formatMoney(
                  summary.subtotalMinor + (Array.isArray(fees) && !blocked ? chosenDelivery : 0),
                  locale,
                )}
              </bdi>
            </strong>
          </span>
          <button
            className="button button--primary"
            disabled={pending || destinations.length === 0 || blocked}
            type="submit"
          >
            {pending ? t.busy : t.confirmNow}
          </button>
        </div>
      )}
      {summary ? null : (
        <>
          <button
            className={`button ${kind === 'cancel' ? 'button--secondary' : 'button--primary'}`}
            disabled={
              pending ||
              state.cancelled ||
              state.confirmed ||
              (kind === 'quote' && (destinations.length === 0 || blocked))
            }
            type="submit"
          >
            {pending
              ? t.busy
              : kind === 'quote'
                ? t.checkout
                : kind === 'place'
                  ? t.confirm
                  : kind === 'receipt'
                    ? t.receipt
                    : t.cancel}
          </button>
          {state.error && (
            <div role="alert" className="cart-feedback">
              <p>{t[state.error]}</p>
              {state.error === 'unverified' ? (
                <a href={localizedHref('/verify-email', locale)}>{t.resendVerification}</a>
              ) : state.error === 'phoneRequired' ? (
                <a href={localizedHref('/account', locale)}>{t.accountLink}</a>
              ) : state.error === 'codLimit' ? (
                <a href={localizedHref('/orders', locale)}>{t.title}</a>
              ) : (
                <a href={localizedHref(state.error === 'auth' ? '/login' : '/cart', locale)}>
                  {state.error === 'auth' ? t.login : t.cart}
                </a>
              )}
            </div>
          )}
        </>
      )}
      {state.cancelled && <p role="status">{t.cancelled}</p>}
    </form>
  );
}
