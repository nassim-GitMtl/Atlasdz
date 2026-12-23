'use client';
import { keepFields } from '@/lib/keep-fields';
import { useActionState, useState } from 'react';
import type { DeliveryContact, OrderEditReason, ShopOrderSource } from '@atlas/contracts';
import {
  createShopOrderAction,
  editShopOrderAction,
  type ShopOrderState,
} from '@/app/orders/actions';
import { lang, money, type Locale } from '@/lib/i18n';
import { parseDinars } from '@/lib/quick-edit';
import {
  EDIT_REASONS,
  SHOP_SOURCES,
  cleanPhone,
  orderTotals,
  stockChange,
  type DeliveryPlace,
  type ShopDiscount,
  type ShopLine,
  type ShopOrderOffer,
} from '@/lib/shop-order';

/** The order as the edit form starts it. */
export interface EditableOrder {
  readonly id: string;
  readonly version: number;
  readonly lines: readonly (ShopLine & { readonly title: string })[];
  readonly discount: ShopDiscount;
  readonly feeMinor: number;
  readonly contact: DeliveryContact;
  readonly placeName: string;
  readonly itemsEditable: boolean;
}
interface Line {
  readonly key: string;
  readonly offerId: string;
  readonly title: string;
  readonly packSize: number;
  readonly quantity: number;
  /** Dinars as typed. */
  readonly price: string;
  readonly state: 'kept' | 'added' | 'removed';
}

const dinars = (minor: number) =>
  minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
const fee = (text: string) => (text.trim() === '' || text.trim() === '0' ? 0 : parseDinars(text));
const piecePrice = (offer: ShopOrderOffer | undefined, packSize: number) =>
  packSize === 1
    ? offer?.priceMinor
    : offer?.packs.find((pack) => pack.size === packSize)?.priceMinor;

function sourceLabel(locale: Locale, source: ShopOrderSource) {
  const labels = {
    PHONE: ['Téléphone', 'الهاتف', 'Phone'],
    WHATSAPP: ['WhatsApp', 'واتساب', 'WhatsApp'],
    INSTAGRAM: ['Instagram', 'إنستغرام', 'Instagram'],
    FACEBOOK: ['Facebook', 'فيسبوك', 'Facebook'],
    STORE: ['En boutique', 'في المحل', 'In the shop'],
  } as const;
  const [fr, ar, en] = labels[source];
  return lang(locale, fr, ar, en);
}
export function editReasonLabel(locale: Locale, reason: OrderEditReason) {
  const labels = {
    CUSTOMER_REQUEST: ['Demande du client', 'طلب الزبون', 'Customer request'],
    OUT_OF_STOCK: ['Produit épuisé', 'منتج نفد', 'Out of stock'],
    GOODWILL: ['Geste commercial', 'بادرة تجارية', 'Goodwill gesture'],
    CORRECTION: ['Correction', 'تصحيح', 'Correction'],
    OTHER: ['Autre', 'أخرى', 'Other'],
  } as const;
  const [fr, ar, en] = labels[reason];
  return lang(locale, fr, ar, en);
}
function problem(locale: Locale, state: ShopOrderState) {
  if (!state.error) return null;
  switch (state.reason) {
    case 'ORDER_STOCK_INSUFFICIENT':
      return lang(
        locale,
        'Stock insuffisant pour un des produits : baissez la quantité ou mettez le stock à jour.',
        'المخزون غير كافٍ لأحد المنتجات: قلّل الكمية أو حدّث المخزون.',
        'Not enough stock for one of the products: lower the quantity or update the stock.',
      );
    case 'ORDER_OFFER_UNAVAILABLE':
      return lang(
        locale,
        'Un des produits n’est plus en vente (ou ce pack n’existe plus).',
        'أحد المنتجات لم يعد معروضًا للبيع (أو هذه الحزمة لم تعد موجودة).',
        'One of the products is no longer on sale (or that pack no longer exists).',
      );
    case 'ORDER_EDIT_CLOSED':
      return lang(
        locale,
        'Les produits et les prix ne changent plus une fois le colis envoyé ; l’adresse jusqu’à la livraison.',
        'لا تتغير المنتجات والأسعار بعد إرسال الطرد؛ والعنوان حتى التسليم.',
        'Products and prices no longer change once the parcel is sent; the address until delivery.',
      );
    case 'DELIVERY_UNAVAILABLE':
      return lang(
        locale,
        'Vous ne livrez pas cette commune de cette façon : vérifiez vos tarifs de livraison.',
        'أنت لا توصل إلى هذه البلدية بهذه الطريقة: راجع أسعار التوصيل.',
        'You do not deliver to this commune that way: check your delivery rates.',
      );
    case 'DEPOSIT_REQUIRED':
      return lang(
        locale,
        'Le total ne peut pas descendre sous l’acompte déjà reçu.',
        'لا يمكن أن يقل المجموع عن العربون المستلم.',
        'The total cannot go below the deposit already received.',
      );
  }
  if (state.error === 'conflict')
    return lang(
      locale,
      'La commande a changé entre-temps : rechargez la page.',
      'تغيّر الطلب في الأثناء: أعد تحميل الصفحة.',
      'The order changed meanwhile: reload the page.',
    );
  if (state.error === 'invalid')
    return lang(
      locale,
      'Vérifiez les champs : nom, téléphone, commune, au moins un produit et des prix valides.',
      'تحقق من الحقول: الاسم، الهاتف، البلدية، منتج واحد على الأقل وأسعار صحيحة.',
      'Check the fields: name, phone, commune, at least one product and valid prices.',
    );
  return lang(
    locale,
    'Service indisponible, réessayez.',
    'الخدمة غير متاحة، أعد المحاولة.',
    'Service unavailable, try again.',
  );
}

/**
 * « Nouvelle commande » and « Modifier la commande » (owner, 2026-12-22, canvas approved): the
 * shop's own products at the price it chose, its discount and delivery fee, and the summary.
 */
export function ShopOrderForm({
  locale,
  offers,
  places = [],
  order,
}: {
  readonly locale: Locale;
  readonly offers: readonly ShopOrderOffer[];
  readonly places?: readonly DeliveryPlace[];
  readonly order?: EditableOrder;
}) {
  const editing = order !== undefined;
  const [state, action, pending] = useActionState(
    editing ? editShopOrderAction : createShopOrderAction,
    {},
  );
  const [lines, setLines] = useState<Line[]>(
    order?.lines.map((line) => ({
      key: line.offerId,
      offerId: line.offerId,
      title: line.title,
      packSize: line.packSize,
      quantity: line.quantity,
      price: dinars(line.unitPriceMinor),
      state: 'kept',
    })) ?? [],
  );
  const [search, setSearch] = useState('');
  const [discountKind, setDiscountKind] = useState<'AMOUNT' | 'PERCENT'>(
    order?.discount?.kind ?? 'AMOUNT',
  );
  const [discountText, setDiscountText] = useState(
    order?.discount
      ? order.discount.kind === 'PERCENT'
        ? String(order.discount.value)
        : dinars(order.discount.value)
      : '',
  );
  const [first, setFirst] = useState(order?.contact.recipientName ?? '');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState(order?.contact.phone ?? '');
  const [address, setAddress] = useState(order?.contact.addressLine ?? '');
  const [source, setSource] = useState<ShopOrderSource>('PHONE');
  const wilayas = [...new Set(places.map((place) => place.wilaya))];
  const [wilaya, setWilaya] = useState(wilayas[0] ?? '');
  const [placeId, setPlaceId] = useState(
    places.find((place) => place.wilaya === wilayas[0])?.id ?? '',
  );
  const place = places.find((p) => p.id === placeId);
  const [mode, setMode] = useState<'HOME' | 'STOP_DESK'>(
    place?.homeMinor === null ? 'STOP_DESK' : 'HOME',
  );
  const placeFee = (p: DeliveryPlace | undefined, m: 'HOME' | 'STOP_DESK') =>
    (m === 'HOME' ? p?.homeMinor : p?.deskMinor) ?? 0;
  const [feeText, setFeeText] = useState(dinars(editing ? order.feeMinor : placeFee(place, mode)));
  const [note, setNote] = useState('');
  const [reason, setReason] = useState<OrderEditReason | ''>('');

  const choose = (id: string, m = mode) => {
    const next = places.find((p) => p.id === id);
    const usable = m === 'HOME' ? next?.homeMinor !== null : next?.deskMinor !== null;
    const nextMode = usable ? m : m === 'HOME' ? 'STOP_DESK' : 'HOME';
    setPlaceId(id);
    setMode(nextMode);
    setFeeText(dinars(placeFee(next, nextMode)));
  };
  const offerOf = (id: string) => offers.find((offer) => offer.id === id);
  const active = lines.filter((line) => line.state !== 'removed');
  const parsed: ShopLine[] = active.map((line) => ({
    offerId: line.offerId,
    packSize: line.packSize,
    quantity: line.quantity,
    unitPriceMinor: parseDinars(line.price) ?? 0,
  }));
  const discountValue =
    discountText.trim() === ''
      ? null
      : discountKind === 'PERCENT'
        ? Number(discountText)
        : (parseDinars(discountText) ?? null);
  const discount: ShopDiscount =
    discountValue && discountValue > 0 ? { kind: discountKind, value: discountValue } : null;
  const feeMinor = fee(feeText);
  const totals = orderTotals(parsed, discount, feeMinor ?? 0);
  const before = order
    ? orderTotals(order.lines, order.discount, order.feeMinor).totalMinor
    : totals.totalMinor;

  const payload = (() => {
    const items = parsed.map((line) => ({
      offerId: line.offerId,
      quantity: line.quantity,
      unitPriceMinor: line.unitPriceMinor,
      ...(line.packSize > 1 ? { packSize: line.packSize } : {}),
    }));
    const discountInput = discount
      ? discount.kind === 'PERCENT'
        ? { kind: 'PERCENT' as const, percentOff: discount.value }
        : { kind: 'AMOUNT' as const, amountMinor: discount.value }
      : null;
    const contact = {
      recipientName: `${first} ${last}`.trim(),
      phone: cleanPhone(phone),
      ...(address.trim().length >= 5 ? { addressLine: address.trim() } : {}),
    };
    if (!order)
      return {
        source,
        contact,
        destinationId: placeId,
        deliveryMode: mode,
        items,
        ...(discountInput ? { discount: discountInput } : {}),
        ...(feeMinor === undefined ? {} : { shippingFeeMinor: feeMinor }),
        ...(note.trim() ? { note: note.trim() } : {}),
      };
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const original = order.lines.map((line) => ({
      offerId: line.offerId,
      packSize: line.packSize,
      quantity: line.quantity,
      unitPriceMinor: line.unitPriceMinor,
    }));
    const changedItems = !same(original, parsed);
    const changedDiscount = !same(order.discount, discount);
    const changedContact =
      contact.recipientName !== order.contact.recipientName ||
      contact.phone !== order.contact.phone ||
      (contact.addressLine ?? '') !== (order.contact.addressLine ?? '');
    return {
      expectedVersion: order.version,
      reason: reason || undefined,
      ...(order.itemsEditable && changedItems ? { items } : {}),
      ...(order.itemsEditable && changedDiscount ? { discount: discountInput } : {}),
      ...(order.itemsEditable && feeMinor !== undefined && feeMinor !== order.feeMinor
        ? { shippingFeeMinor: feeMinor }
        : {}),
      ...(changedContact ? { contact: { ...order.contact, ...contact } } : {}),
    };
  })();
  // An edit sends something besides its version and reason.
  const changed =
    !editing || Object.keys(payload).some((key) => key !== 'expectedVersion' && key !== 'reason');

  const add = (offer: ShopOrderOffer) => {
    const packSize = offer.sellsUnit ? 1 : (offer.packs[0]?.size ?? 1);
    setSearch('');
    setLines((current) => {
      const existing = current.find((line) => line.offerId === offer.id);
      if (existing)
        return current.map((line) =>
          line.offerId === offer.id
            ? { ...line, state: line.state === 'removed' ? 'kept' : line.state }
            : line,
        );
      return [
        ...current,
        {
          key: offer.id,
          offerId: offer.id,
          title: offer.variantLabel ? `${offer.title} · ${offer.variantLabel}` : offer.title,
          packSize,
          quantity: 1,
          price: dinars(piecePrice(offer, packSize) ?? offer.priceMinor),
          state: 'added',
        },
      ];
    });
  };
  const update = (key: string, change: Partial<Line>) =>
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...change } : line)),
    );
  const remove = (key: string) =>
    setLines((current) =>
      current.flatMap((line) =>
        line.key !== key ? [line] : line.state === 'added' ? [] : [{ ...line, state: 'removed' }],
      ),
    );
  const matches =
    search.trim().length < 1
      ? []
      : offers
          .filter((offer) =>
            `${offer.title} ${offer.variantLabel ?? ''}`
              .toLowerCase()
              .includes(search.trim().toLowerCase()),
          )
          .slice(0, 8);
  const stock = order ? stockChange(order.lines, parsed) : [];
  const titleOf = (offerId: string) =>
    lines.find((line) => line.offerId === offerId)?.title ?? offerId.slice(0, 8);
  const itemsOpen = !order || order.itemsEditable;
  const message = problem(locale, state);

  return (
    <form action={action} onSubmit={keepFields(action)} className="shop-order">
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      {order && <input type="hidden" name="sellerOrderId" value={order.id} />}
      <div className="shop-order__main">
        {editing && (
          <p className="notice">
            {lang(
              locale,
              'Le client verra la modification sur sa commande et recevra une notification.',
              'سيرى الزبون التعديل على طلبه وسيصله إشعار.',
              'The customer will see the change on their order and get a notification.',
            )}
          </p>
        )}
        <section className="form-panel shop-order__panel">
          <h2>
            {editing
              ? lang(locale, 'Adresse et téléphone', 'العنوان والهاتف', 'Address and phone')
              : lang(locale, 'Client', 'الزبون', 'Customer')}
          </h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="so-first">
                {editing
                  ? lang(locale, 'Nom du client', 'اسم الزبون', 'Customer name')
                  : lang(locale, 'Prénom', 'الاسم', 'First name')}
              </label>
              <input
                id="so-first"
                value={first}
                onChange={(e) => setFirst(e.target.value)}
                required
                maxLength={60}
                autoComplete="off"
              />
            </div>
            {!editing && (
              <div className="field">
                <label htmlFor="so-last">{lang(locale, 'Nom', 'اللقب', 'Last name')}</label>
                <input
                  id="so-last"
                  value={last}
                  onChange={(e) => setLast(e.target.value)}
                  maxLength={60}
                  autoComplete="off"
                />
              </div>
            )}
            <div className="field">
              <label htmlFor="so-phone">{lang(locale, 'Téléphone', 'الهاتف', 'Phone')}</label>
              <input
                id="so-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                inputMode="tel"
                dir="ltr"
                maxLength={20}
                pattern="[+0-9 .()\-]{7,20}"
              />
            </div>
            {!editing && (
              <>
                <div className="field">
                  <label htmlFor="so-wilaya">{lang(locale, 'Wilaya', 'الولاية', 'Wilaya')}</label>
                  <select
                    id="so-wilaya"
                    value={wilaya}
                    onChange={(e) => {
                      setWilaya(e.target.value);
                      const firstPlace = places.find((p) => p.wilaya === e.target.value);
                      if (firstPlace) choose(firstPlace.id);
                    }}
                  >
                    {wilayas.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="so-commune">
                    {lang(locale, 'Commune', 'البلدية', 'Commune')}
                  </label>
                  <select
                    id="so-commune"
                    value={placeId}
                    onChange={(e) => choose(e.target.value)}
                    required
                  >
                    {places
                      .filter((p) => p.wilaya === wilaya)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
                <fieldset className="field shop-order__choice">
                  <legend>{lang(locale, 'Livraison', 'التوصيل', 'Delivery')}</legend>
                  {(['HOME', 'STOP_DESK'] as const).map((m) => (
                    <label key={m}>
                      <input
                        type="radio"
                        name="so-mode"
                        checked={mode === m}
                        disabled={
                          m === 'HOME' ? place?.homeMinor === null : place?.deskMinor === null
                        }
                        onChange={() => choose(placeId, m)}
                      />
                      {m === 'HOME'
                        ? lang(locale, 'À domicile', 'إلى المنزل', 'To the door')
                        : lang(
                            locale,
                            'Au bureau du transporteur',
                            'في مكتب الناقل',
                            'At the courier office',
                          )}
                    </label>
                  ))}
                </fieldset>
              </>
            )}
            {editing && (
              <p className="shop-order__hint">
                {lang(locale, 'Livraison : ', 'التوصيل: ', 'Delivery: ')}
                {order.placeName}
              </p>
            )}
            <div className="field shop-order__wide">
              <label htmlFor="so-address">{lang(locale, 'Adresse', 'العنوان', 'Address')}</label>
              <input
                id="so-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={240}
              />
            </div>
          </div>
          {!editing && (
            <fieldset className="shop-order__sources">
              <legend>
                {lang(locale, 'Vente reçue par', 'وصل البيع عبر', 'Sale received by')}
              </legend>
              {SHOP_SOURCES.map((s) => (
                <label key={s} className={`shop-chip${source === s ? ' is-on' : ''}`}>
                  <input
                    type="radio"
                    name="so-source"
                    checked={source === s}
                    onChange={() => setSource(s)}
                  />
                  {sourceLabel(locale, s)}
                </label>
              ))}
            </fieldset>
          )}
        </section>

        <section className="form-panel shop-order__panel">
          <h2>{lang(locale, 'Produits', 'المنتجات', 'Products')}</h2>
          {itemsOpen ? (
            <div className="field shop-order__search">
              <label htmlFor="so-search">
                {lang(locale, 'Ajouter un produit', 'أضف منتجًا', 'Add a product')}
              </label>
              <input
                id="so-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang(
                  locale,
                  'Chercher dans vos produits…',
                  'ابحث في منتجاتك…',
                  'Search your products…',
                )}
                autoComplete="off"
              />
              {matches.length > 0 && (
                <ul className="shop-order__matches">
                  {matches.map((offer) => (
                    <li key={offer.id}>
                      <button type="button" onClick={() => add(offer)}>
                        <span>
                          {offer.title}
                          {offer.variantLabel ? ` · ${offer.variantLabel}` : ''}
                        </span>
                        <small>
                          {money(offer.priceMinor, locale)} ·{' '}
                          {lang(locale, 'Stock : ', 'المخزون: ', 'Stock: ')}
                          {offer.stock}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="notice">
              {lang(
                locale,
                'Le colis est parti : les produits et les prix ne changent plus. L’adresse et le téléphone restent modifiables.',
                'انطلق الطرد: لا تتغير المنتجات والأسعار. يبقى العنوان والهاتف قابلين للتعديل.',
                'The parcel has left: products and prices no longer change. The address and phone still can.',
              )}
            </p>
          )}
          <div className="shop-order__lines" role="table">
            {lines.map((line) => {
              const offer = offerOf(line.offerId);
              const total = (parseDinars(line.price) ?? 0) * line.quantity;
              const removed = line.state === 'removed';
              return (
                <div
                  key={line.key}
                  role="row"
                  className={`shop-order__line${removed ? ' is-removed' : ''}`}
                >
                  <div role="cell" className="shop-order__product">
                    <strong>{line.title}</strong>
                    {line.state === 'added' && editing && (
                      <span className="shop-tag">{lang(locale, 'Ajouté', 'مضاف', 'Added')}</span>
                    )}
                    {offer && (
                      <small>
                        {lang(locale, 'Stock : ', 'المخزون: ', 'Stock: ')}
                        {offer.stock}
                      </small>
                    )}
                  </div>
                  <label role="cell">
                    <span>{lang(locale, 'Option / pack', 'الخيار / الحزمة', 'Option / pack')}</span>
                    <select
                      value={line.packSize}
                      disabled={removed || !itemsOpen}
                      onChange={(e) => {
                        const size = Number(e.target.value);
                        const price = piecePrice(offer, size);
                        update(line.key, {
                          packSize: size,
                          ...(price ? { price: dinars(price) } : {}),
                        });
                      }}
                    >
                      {(offer?.sellsUnit !== false || line.packSize === 1) && (
                        <option value={1}>
                          {lang(locale, '1 pièce', 'قطعة واحدة', '1 piece')}
                        </option>
                      )}
                      {(offer?.packs ?? [{ size: line.packSize }])
                        .filter((pack) => pack.size > 1)
                        .map((pack) => (
                          <option key={pack.size} value={pack.size}>
                            {lang(
                              locale,
                              `Pack de ${pack.size}`,
                              `حزمة من ${pack.size}`,
                              `Pack of ${pack.size}`,
                            )}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label role="cell">
                    <span>{lang(locale, 'Prix (DA)', 'السعر (دج)', 'Price (DA)')}</span>
                    <input
                      value={line.price}
                      onChange={(e) => update(line.key, { price: e.target.value })}
                      inputMode="decimal"
                      dir="ltr"
                      required={!removed}
                      disabled={removed || !itemsOpen}
                      maxLength={12}
                    />
                  </label>
                  <label role="cell">
                    <span>{lang(locale, 'Qté', 'الكمية', 'Qty')}</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={line.quantity}
                      onChange={(e) =>
                        update(line.key, {
                          quantity: Math.min(
                            99,
                            Math.max(1, Math.trunc(Number(e.target.value)) || 1),
                          ),
                        })
                      }
                      disabled={removed || !itemsOpen}
                    />
                  </label>
                  <bdi role="cell" className="shop-order__total">
                    {money(total, locale)}
                  </bdi>
                  {itemsOpen && (
                    <div role="cell">
                      {removed ? (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => update(line.key, { state: 'kept' })}
                          aria-label={lang(locale, 'Remettre', 'استرجاع', 'Restore')}
                        >
                          ↺
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => remove(line.key)}
                          aria-label={lang(locale, 'Retirer', 'إزالة', 'Remove')}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {itemsOpen && (
            <p className="shop-order__hint">
              {lang(
                locale,
                'Le prix est prérempli avec votre prix en ligne ; vous pouvez le changer pour cette commande seulement.',
                'السعر مملوء مسبقًا بسعرك على الموقع؛ يمكنك تغييره لهذا الطلب فقط.',
                'The price is your online price; you can change it for this order only.',
              )}
            </p>
          )}
          {itemsOpen && (
            <div className="form-grid">
              <div className="field">
                <label htmlFor="so-discount">{lang(locale, 'Remise', 'تخفيض', 'Discount')}</label>
                <div className="shop-order__discount">
                  <input
                    id="so-discount"
                    value={discountText}
                    onChange={(e) => setDiscountText(e.target.value)}
                    inputMode="decimal"
                    dir="ltr"
                    maxLength={10}
                  />
                  {(['AMOUNT', 'PERCENT'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={`shop-chip${discountKind === kind ? ' is-on' : ''}`}
                      aria-pressed={discountKind === kind}
                      onClick={() => setDiscountKind(kind)}
                    >
                      {kind === 'AMOUNT' ? lang(locale, 'DA', 'دج', 'DA') : '%'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label htmlFor="so-fee">
                  {lang(
                    locale,
                    'Frais de livraison (DA)',
                    'رسوم التوصيل (دج)',
                    'Delivery fee (DA)',
                  )}
                </label>
                <input
                  id="so-fee"
                  value={feeText}
                  onChange={(e) => setFeeText(e.target.value)}
                  inputMode="decimal"
                  dir="ltr"
                  maxLength={10}
                />
                {!editing && place && (
                  <small>
                    {lang(
                      locale,
                      `Votre tarif pour ${place.name}, ${mode === 'HOME' ? 'à domicile' : 'au bureau'}.`,
                      `سعرك لـ ${place.name}، ${mode === 'HOME' ? 'إلى المنزل' : 'في المكتب'}.`,
                      `Your rate for ${place.name}, ${mode === 'HOME' ? 'to the door' : 'at the office'}.`,
                    )}
                  </small>
                )}
              </div>
              {!editing && (
                <div className="field shop-order__wide">
                  <label htmlFor="so-note">
                    {lang(
                      locale,
                      'Note interne (visible par vous seulement)',
                      'ملاحظة داخلية (تظهر لك فقط)',
                      'Internal note (only you see it)',
                    )}
                  </label>
                  <textarea
                    id="so-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={500}
                    rows={2}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {editing && (
          <section className="form-panel shop-order__panel">
            <fieldset className="shop-order__sources">
              <legend>
                {lang(
                  locale,
                  'Raison (montrée au client)',
                  'السبب (يظهر للزبون)',
                  'Reason (shown to the customer)',
                )}
              </legend>
              {EDIT_REASONS.map((r) => (
                <label key={r} className={`shop-chip${reason === r ? ' is-on' : ''}`}>
                  <input
                    type="radio"
                    name="so-reason"
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    required
                  />
                  {editReasonLabel(locale, r)}
                </label>
              ))}
            </fieldset>
          </section>
        )}
      </div>

      <aside className="form-panel shop-order__summary" aria-live="polite">
        <h2>{lang(locale, 'Récapitulatif', 'الملخص', 'Summary')}</h2>
        <dl>
          <div>
            <dt>
              {lang(locale, 'Articles', 'المنتجات', 'Items')} ({active.length})
            </dt>
            <dd>
              <bdi>{money(totals.itemsMinor, locale)}</bdi>
            </dd>
          </div>
          {totals.discountMinor > 0 && (
            <div>
              <dt>{lang(locale, 'Remise', 'تخفيض', 'Discount')}</dt>
              <dd>
                <bdi>−{money(totals.discountMinor, locale)}</bdi>
              </dd>
            </div>
          )}
          <div>
            <dt>{lang(locale, 'Livraison', 'التوصيل', 'Delivery')}</dt>
            <dd>
              <bdi>{money(feeMinor ?? 0, locale)}</bdi>
            </dd>
          </div>
          <div className="shop-order__collect">
            <dt>{lang(locale, 'À encaisser', 'المبلغ المحصّل', 'To collect')}</dt>
            <dd>
              <bdi>{money(totals.totalMinor, locale)}</bdi>
            </dd>
          </div>
        </dl>
        {editing && (
          <div className="shop-order__change">
            <p>
              {lang(locale, 'Avant → après : ', 'قبل ← بعد: ', 'Before → after: ')}
              <bdi>
                {money(before, locale)} → {money(totals.totalMinor, locale)}
              </bdi>
            </p>
            {stock.map((change) => (
              <p key={change.offerId}>
                {titleOf(change.offerId)} :{' '}
                {lang(
                  locale,
                  `${change.pieces > 0 ? '+' : ''}${change.pieces} en stock`,
                  `${change.pieces > 0 ? '+' : ''}${change.pieces} في المخزون`,
                  `${change.pieces > 0 ? '+' : ''}${change.pieces} in stock`,
                )}
              </p>
            ))}
          </div>
        )}
        <p className="shop-order__hint">
          {editing
            ? lang(
                locale,
                'Modifiable jusqu’à l’envoi du colis.',
                'قابل للتعديل حتى إرسال الطرد.',
                'Can be changed until the parcel is sent.',
              )
            : lang(
                locale,
                'Paiement à la livraison. Le stock est réservé dès la création.',
                'الدفع عند الاستلام. يُحجز المخزون عند الإنشاء.',
                'Cash on delivery. Stock is reserved as soon as it is created.',
              )}
        </p>
        {message && (
          <p className="notice error" role="alert">
            {message}
          </p>
        )}
        <button
          type="submit"
          className="button"
          disabled={pending || !changed || active.length === 0 || (editing && !reason)}
        >
          {editing
            ? lang(locale, 'Enregistrer les modifications', 'حفظ التعديلات', 'Save the changes')
            : lang(locale, 'Créer la commande', 'إنشاء الطلب', 'Create the order')}
        </button>
        {!editing && (
          <p className="shop-order__hint">
            {lang(
              locale,
              'Ensuite : Préparer → Expédier, comme une commande reçue en ligne.',
              'بعد ذلك: التحضير ← الشحن، مثل طلب وصل عبر الموقع.',
              'Then: Prepare → Ship, like an order received online.',
            )}
          </p>
        )}
      </aside>
    </form>
  );
}
