'use client';

import { useActionState, useState } from 'react';
import { VARIANT_KIND_LABELS, type CatalogEntry, type SellerOffer } from '@atlas/contracts';
import {
  approveOfferAction,
  rejectOfferAction,
  replyReviewAction,
  createOfferAction,
  updateOfferAction,
  loginAction,
} from '@/app/actions';
import { copy, type Locale, localized } from '@/lib/i18n';
import { emptyOfferValues } from '@/lib/offer-input';

const promoCopy = {
  fr: {
    title: 'Promotion',
    label: 'Prix promotionnel sur une période',
    help: 'Plus bas que votre prix habituel, 90 jours au plus. Les clients voient les deux prix et la date de fin.',
    price: 'Prix promotionnel (DZD)',
    start: 'Premier jour',
    end: 'Dernier jour',
  },
  en: {
    title: 'Promotion',
    label: 'Promotional price for a period',
    help: 'Lower than your usual price, 90 days at most. Customers see both prices and the end date.',
    price: 'Promotional price (DZD)',
    start: 'First day',
    end: 'Last day',
  },
  ar: {
    title: 'تخفيض',
    label: 'سعر مخفض لفترة محددة',
    help: 'أقل من سعرك المعتاد، 90 يومًا كحد أقصى. يرى الزبائن السعرين وتاريخ الانتهاء.',
    price: 'السعر المخفض (دج)',
    start: 'اليوم الأول',
    end: 'اليوم الأخير',
  },
} as const;
const packCopy = {
  fr: {
    title: 'Packs',
    label: 'Vendre aussi en pack',
    help: 'Jusqu’à 3 packs : nombre de pièces et prix du pack. Le stock reste compté en pièces.',
    unit: 'Vendre aussi à l’unité',
    pieces: 'Pièces',
    price: 'Prix du pack (DZD)',
    add: '+ Ajouter un pack',
  },
  en: {
    title: 'Packs',
    label: 'Also sell in packs',
    help: 'Up to 3 packs: number of pieces and pack price. Stock stays counted in pieces.',
    unit: 'Also sell single pieces',
    pieces: 'Pieces',
    price: 'Pack price (DZD)',
    add: '+ Add a pack',
  },
  ar: {
    title: 'الحزم',
    label: 'البيع أيضًا بالحزمة',
    help: 'حتى 3 حزم: عدد القطع وسعر الحزمة. يبقى المخزون محسوبًا بالقطع.',
    unit: 'البيع أيضًا بالقطعة',
    pieces: 'عدد القطع',
    price: 'سعر الحزمة (دج)',
    add: '+ إضافة حزمة',
  },
} as const;
/** yyyy-mm-dd of an instant in Algiers time (UTC+1, no daylight saving). */
const algiersDay = (iso: string) =>
  new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10);

export function OfferForm({
  products,
  locale,
  offer,
  preselectedProductId = '',
  fromCatalog = false,
}: {
  readonly products: readonly CatalogEntry[];
  readonly locale: Locale;
  readonly offer?: SellerOffer;
  readonly preselectedProductId?: string;
  /** The product was chosen in « Vous vendez déjà ce produit ? » (another shop's). */
  readonly fromCatalog?: boolean;
}) {
  const [state, action, pending] = useActionState(
    offer ? updateOfferAction : createOfferAction,
    {},
  );
  const t = copy[locale];
  const values =
    state.values ??
    (offer
      ? {
          productId: offer.productId,
          price: (offer.priceMinor / 100).toFixed(2),
          quantity: String(offer.availableQuantity),
          handlingDays: String(offer.handlingDays),
          deliveryFee: (offer.deliveryFeeMinor / 100).toFixed(2),
          preorder: offer.preorder ? 'yes' : '',
          preorderMin: offer.preorder ? String(offer.preorder.minDays) : '',
          preorderMax: offer.preorder ? String(offer.preorder.maxDays) : '',
          preorderOrigin: offer.preorder?.origin ?? '',
          preorderDeposit: offer.preorder?.depositPercent
            ? String(offer.preorder.depositPercent)
            : '',
          promo: offer.promotion ? 'yes' : '',
          promoPrice: offer.promotion ? (offer.promotion.priceMinor / 100).toFixed(2) : '',
          promoStart: offer.promotion ? algiersDay(offer.promotion.startsAt) : '',
          promoEnd: offer.promotion ? algiersDay(offer.promotion.endsAt) : '',
          packs: offer.packs?.length ? 'yes' : '',
          sellsUnit: offer.sellsUnit === false ? '' : 'yes',
          ...Object.fromEntries(
            (offer.packs ?? []).flatMap((pack, index) => [
              [`pack${index + 1}Size`, String(pack.size)],
              [`pack${index + 1}Price`, (pack.priceMinor / 100).toFixed(2)],
            ]),
          ),
        }
      : { ...emptyOfferValues, productId: preselectedProductId });
  const [preorder, setPreorder] = useState(values.preorder === 'yes');
  // The option list follows the chosen product (sizes, colours, styles).
  const [productId, setProductId] = useState(values.productId);
  const chosen = products.find((product) => product.id === productId);
  const [promo, setPromo] = useState(values.promo === 'yes');
  const [packs, setPacks] = useState(values.packs === 'yes');
  const [packRows, setPackRows] = useState(
    Math.max(
      1,
      [1, 2, 3].filter((n) => (values as Record<string, string | undefined>)[`pack${n}Size`])
        .length,
    ),
  );
  const k = packCopy[locale];
  const p = promoCopy[locale];
  const preorderMin = values.preorderMin ?? '';
  const preorderMax = values.preorderMax ?? '';
  const preorderOrigin = values.preorderOrigin ?? '';
  const preorderDeposit = values.preorderDeposit ?? '';
  return (
    <form action={action} className="offer-form offer-editor">
      {fromCatalog && <input type="hidden" name="fromCatalog" value="yes" />}
      <input type="hidden" name="lang" value={locale} />
      {offer && (
        <>
          <input type="hidden" name="offerId" value={offer.id} />
          <input type="hidden" name="version" value={offer.rowVersion} />
          <details className="editor-help">
            <summary>
              {locale === 'fr'
                ? 'À savoir avant de modifier'
                : locale === 'ar'
                  ? 'قبل تعديل العرض'
                  : 'Before editing your offer'}
            </summary>
            <p>{t.editHelp}</p>
          </details>
        </>
      )}
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error]}
        </p>
      )}
      {!offer && products.length === 1 && productId ? (
        <input type="hidden" name="productId" value={productId} />
      ) : !offer ? (
        <div className="field">
          <label htmlFor="productId">{t.product}</label>
          <select
            id="productId"
            name="productId"
            required
            value={productId}
            onChange={(event) => setProductId(event.target.value)}
          >
            <option value="">{t.selectProduct}</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {localized(product.title, locale)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {!offer && chosen?.variants?.length && chosen.variantKind ? (
        <div className="field">
          <label htmlFor="variantId">{VARIANT_KIND_LABELS[chosen.variantKind][locale]}</label>
          <select
            id="variantId"
            name="variantId"
            required
            key={chosen.id}
            defaultValue={values.productId === chosen.id ? values.variantId : ''}
            aria-describedby="variantId-help"
          >
            <option value="">{t.selectVariant}</option>
            {chosen.variants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.label}
              </option>
            ))}
          </select>
          <small id="variantId-help">{t.variantHelp}</small>
        </div>
      ) : null}
      {offer?.variantLabel ? (
        <p className="notice">
          {t.variantSold} <strong>{offer.variantLabel}</strong>
        </p>
      ) : null}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="price">{t.price}</label>
          <input
            id="price"
            name="price"
            type="text"
            inputMode="decimal"
            required
            maxLength={11}
            defaultValue={values.price}
            placeholder="12500"
            aria-describedby="price-help"
          />
          <small id="price-help">{t.priceHelp}</small>
        </div>
        <div className="field">
          <label htmlFor="quantity">{t.quantity}</label>
          <input
            id="quantity"
            name="quantity"
            type="number"
            min="0"
            max="1000000"
            step="1"
            required
            defaultValue={values.quantity || '0'}
            placeholder="25"
            aria-describedby="quantity-help"
          />
          <small id="quantity-help">{t.quantityHelp}</small>
        </div>
        <div className="field">
          <label htmlFor="handlingDays">{t.handling}</label>
          <input
            id="handlingDays"
            name="handlingDays"
            type="number"
            min="0"
            max="30"
            step="1"
            required
            defaultValue={values.handlingDays || '2'}
            placeholder="2"
            aria-describedby="handling-help"
          />
          <small id="handling-help">{t.handlingHelp}</small>
        </div>
        <fieldset className="field preorder-fields" data-enabled={preorder}>
          <legend>{t.preorder}</legend>
          <label className="option-toggle" htmlFor="preorder">
            <input
              id="preorder"
              name="preorder"
              type="checkbox"
              value="yes"
              checked={preorder}
              onChange={(event) => setPreorder(event.target.checked)}
            />{' '}
            {t.preorderLabel}
          </label>
          <small>{t.preorderHelp}</small>
          {preorder && (
            <>
              <label htmlFor="preorderMin">{t.preorderMin}</label>
              <input
                id="preorderMin"
                name="preorderMin"
                type="number"
                min="1"
                max="180"
                step="1"
                required
                defaultValue={preorderMin}
                placeholder="20"
              />
              <label htmlFor="preorderMax">{t.preorderMax}</label>
              <input
                id="preorderMax"
                name="preorderMax"
                type="number"
                min="1"
                max="180"
                step="1"
                required
                defaultValue={preorderMax}
                placeholder="35"
              />
              <label htmlFor="preorderOrigin">{t.preorderOrigin}</label>
              <input
                id="preorderOrigin"
                name="preorderOrigin"
                type="text"
                maxLength={60}
                defaultValue={preorderOrigin}
                placeholder={t.preorderOriginExample}
              />
              <label htmlFor="preorderDeposit">{t.preorderDeposit}</label>
              <input
                id="preorderDeposit"
                name="preorderDeposit"
                type="number"
                min="5"
                max="100"
                step="1"
                required
                defaultValue={preorderDeposit}
                placeholder="30"
              />
              <small>{t.preorderDepositHelp}</small>
            </>
          )}
        </fieldset>
        <fieldset className="field preorder-fields" data-enabled={promo}>
          <legend>{p.title}</legend>
          <label className="option-toggle" htmlFor="promo">
            <input
              id="promo"
              name="promo"
              type="checkbox"
              value="yes"
              checked={promo}
              onChange={(event) => setPromo(event.target.checked)}
            />{' '}
            {p.label}
          </label>
          <small>{p.help}</small>
          {promo && (
            <>
              <label htmlFor="promoPrice">{p.price}</label>
              <input
                id="promoPrice"
                name="promoPrice"
                type="text"
                inputMode="decimal"
                required
                defaultValue={values.promoPrice ?? ''}
              />
              <label htmlFor="promoStart">{p.start}</label>
              <input
                id="promoStart"
                name="promoStart"
                type="date"
                required
                defaultValue={values.promoStart ?? ''}
              />
              <label htmlFor="promoEnd">{p.end}</label>
              <input
                id="promoEnd"
                name="promoEnd"
                type="date"
                required
                defaultValue={values.promoEnd ?? ''}
              />
            </>
          )}
        </fieldset>
        <fieldset className="field preorder-fields" data-enabled={packs}>
          <legend>{k.title}</legend>
          <label className="option-toggle" htmlFor="packs">
            <input
              id="packs"
              name="packs"
              type="checkbox"
              value="yes"
              checked={packs}
              onChange={(event) => setPacks(event.target.checked)}
            />{' '}
            {k.label}
          </label>
          <small>{k.help}</small>
          {packs && (
            <>
              <label className="option-toggle" htmlFor="sellsUnit">
                <input
                  id="sellsUnit"
                  name="sellsUnit"
                  type="checkbox"
                  value="yes"
                  defaultChecked={values.sellsUnit !== ''}
                />{' '}
                {k.unit}
              </label>
              {[1, 2, 3].slice(0, packRows).map((n) => (
                <div className="pack-row" key={n}>
                  <div>
                    <label htmlFor={`pack${n}Size`}>{k.pieces}</label>
                    <input
                      id={`pack${n}Size`}
                      name={`pack${n}Size`}
                      type="number"
                      min="2"
                      max="999"
                      step="1"
                      required={n === 1}
                      defaultValue={
                        (values as Record<string, string | undefined>)[`pack${n}Size`] ?? ''
                      }
                      placeholder={String(n * 3)}
                    />
                  </div>
                  <div>
                    <label htmlFor={`pack${n}Price`}>{k.price}</label>
                    <input
                      id={`pack${n}Price`}
                      name={`pack${n}Price`}
                      type="text"
                      inputMode="decimal"
                      required={n === 1}
                      maxLength={11}
                      defaultValue={
                        (values as Record<string, string | undefined>)[`pack${n}Price`] ?? ''
                      }
                    />
                  </div>
                </div>
              ))}
              {packRows < 3 && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setPackRows((rows) => rows + 1)}
                >
                  {k.add}
                </button>
              )}
            </>
          )}
        </fieldset>
        {!offer && (
          <>
            <input type="hidden" name="deliveryFee" value="0" />
            <p className="muted">
              {locale === 'fr'
                ? 'Les frais de livraison se règlent par commune dans '
                : locale === 'ar'
                  ? 'تُحدد رسوم التوصيل حسب البلدية في '
                  : 'Delivery fees are configured per commune in '}
              <a href={`/delivery?lang=${locale}`}>
                {locale === 'fr' ? 'Livraison' : locale === 'ar' ? 'التوصيل' : 'Delivery'}
              </a>
              .
            </p>
          </>
        )}
      </div>
      <div className="form-footer">
        <a className="button secondary" href={`/offers?lang=${locale}`}>
          {locale === 'fr' ? 'Annuler' : locale === 'ar' ? 'إلغاء' : 'Cancel'}
        </a>
        <button
          className="button"
          type="submit"
          disabled={pending || (!offer && products.length === 0)}
        >
          {pending
            ? t.submitting
            : offer
              ? t.saveOffer
              : locale === 'fr'
                ? 'Enregistrer l’offre'
                : locale === 'ar'
                  ? 'حفظ العرض'
                  : 'Save offer'}
          <span aria-hidden="true">↗</span>
        </button>
      </div>
      {offer && state.error === 'conflict' && (
        <a href={`/offers/${offer.id}?lang=${locale}`}>{t.reloadOffer}</a>
      )}
    </form>
  );
}

export function LocalLoginForm({
  locale,
  account,
}: {
  readonly locale: Locale;
  readonly account: 'seller' | 'admin';
}) {
  const [state, action, pending] = useActionState(loginAction, {});
  const t = copy[locale];
  return (
    <form action={action}>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="account" value={account} />
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error]}
        </p>
      )}
      <button
        className={account === 'seller' ? 'button full' : 'button secondary full'}
        type="submit"
        disabled={pending}
      >
        {pending ? t.submitting : account === 'seller' ? t.sellerLogin : t.adminLogin}
      </button>
    </form>
  );
}

const refuseCopy = {
  fr: {
    refuse: 'Refuser…',
    reason: 'Motif envoyé au vendeur (5 à 300 caractères)',
    send: 'Refuser l’offre',
    invalid: 'Indiquez un motif de 5 à 300 caractères.',
  },
  en: {
    refuse: 'Refuse…',
    reason: 'Reason sent to the seller (5 to 300 characters)',
    send: 'Refuse the offer',
    invalid: 'Give a reason of 5 to 300 characters.',
  },
  ar: {
    refuse: 'رفض…',
    reason: 'السبب المرسل إلى البائع (5 إلى 300 حرف)',
    send: 'رفض العرض',
    invalid: 'اكتب سببًا من 5 إلى 300 حرف.',
  },
} as const;

/** Refusal needs a reason; it is emailed to the seller, who can edit and resubmit. */
export function RejectOfferForm({
  locale,
  offerId,
}: {
  readonly locale: Locale;
  readonly offerId: string;
}) {
  const [state, action, pending] = useActionState(rejectOfferAction, {});
  const t = refuseCopy[locale];
  const id = `refuse-${offerId}`;
  return (
    <details className="refuse">
      <summary className="button secondary small">{t.refuse}</summary>
      <form action={action} className="refuse-form">
        <input type="hidden" name="lang" value={locale} />
        <input type="hidden" name="offerId" value={offerId} />
        <label htmlFor={id}>{t.reason}</label>
        <textarea id={id} name="reason" required minLength={5} maxLength={300} rows={3} />
        {state.error && (
          <p className="notice error" role="alert">
            {state.error === 'invalid' ? t.invalid : copy[locale][state.error]}
          </p>
        )}
        <button className="button secondary small" type="submit" disabled={pending}>
          {pending ? '…' : t.send}
        </button>
      </form>
    </details>
  );
}

export function ApproveForm({
  locale,
  offerId,
}: {
  readonly locale: Locale;
  readonly offerId: string;
}) {
  const [state, action, pending] = useActionState(approveOfferAction, {});
  const t = copy[locale];
  return (
    <form action={action}>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="offerId" value={offerId} />
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error]}
        </p>
      )}
      <button className="button small" type="submit" disabled={pending}>
        {pending ? t.approving : t.approve}
        <span aria-hidden="true">✓</span>
      </button>
    </form>
  );
}

const replyCopy = {
  fr: {
    label: 'Votre réponse publique',
    send: 'Publier la réponse',
    update: 'Modifier la réponse',
    saved: 'Réponse publiée.',
    invalid: 'Écrivez entre 2 et 1 000 caractères.',
  },
  en: {
    label: 'Your public reply',
    send: 'Publish the reply',
    update: 'Edit the reply',
    saved: 'Reply published.',
    invalid: 'Write between 2 and 1,000 characters.',
  },
  ar: {
    label: 'ردك العلني',
    send: 'نشر الرد',
    update: 'تعديل الرد',
    saved: 'تم نشر الرد.',
    invalid: 'اكتب بين 2 و1000 حرف.',
  },
} as const;

/** Public reply to one customer review. */
export function ReviewReplyForm({
  locale,
  reviewId,
  version,
  reply,
}: {
  readonly locale: Locale;
  readonly reviewId: string;
  readonly version: number;
  readonly reply: string | null;
}) {
  const [state, action, pending] = useActionState(replyReviewAction, {});
  const t = replyCopy[locale];
  const id = `reply-${reviewId}`;
  return (
    <form action={action} className="refuse-form">
      <input type="hidden" name="reviewId" value={reviewId} />
      <input type="hidden" name="version" value={version} />
      <label htmlFor={id}>{t.label}</label>
      <textarea
        id={id}
        name="body"
        rows={3}
        minLength={2}
        maxLength={1000}
        required
        defaultValue={reply ?? ''}
      />
      {state.error && (
        <p className="notice error" role="alert">
          {state.error === 'invalid' ? t.invalid : copy[locale][state.error]}
        </p>
      )}
      <button className="button small" type="submit" disabled={pending}>
        {pending ? '…' : reply ? t.update : t.send}
      </button>
    </form>
  );
}
