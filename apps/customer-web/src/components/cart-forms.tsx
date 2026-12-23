'use client';

import { useActionState, useEffect, useOptimistic, useState } from 'react';
import { Trash } from '@phosphor-icons/react';
import { AddedPanel } from './added-panel';
import Link from 'next/link';
import type { CartLine } from '@atlas/contracts';
import {
  addCartAction,
  updateCartAction,
  customerLoginAction,
  customerLogoutAction,
  type CartActionState,
} from '@/app/cart/actions';
import { cartCopy } from '@/lib/cart-copy';
import { preorderCopy } from '@/lib/preorder';
import { lang, localizedHref, type Locale } from '@/lib/i18n';
import { formatMoney } from '@/lib/catalog-view';

function Feedback({ state, locale }: { readonly state: CartActionState; readonly locale: Locale }) {
  const t = cartCopy[locale];
  return state.error ? (
    <div className="cart-feedback" role="alert">
      <p>{t[state.error]}</p>
      <a href={localizedHref('/cart', locale)}>{t.retry}</a>
    </div>
  ) : state.added ? (
    <p role="status">
      <Link href={localizedHref('/cart', locale)}>
        {t.added} {t.title} →
      </Link>
    </p>
  ) : null;
}
export function AddCartForm({
  offerId,
  productSlug,
  preorder = false,
  locale,
  disabled,
  maxQuantity = 99,
  packSize = 1,
  phoneBar = false,
  item,
}: {
  readonly offerId: string;
  readonly productSlug: string;
  readonly preorder?: boolean;
  readonly locale: Locale;
  readonly disabled: boolean;
  /** Highest quantity the shopper can pick: the stock, at most 99. */
  readonly maxQuantity?: number;
  /** Pieces per item: 1, or the chosen pack (owner, 2026-12-21). */
  readonly packSize?: number;
  readonly phoneBar?: boolean;
  /** Shown in the panel that opens once the item is in the cart. */
  readonly item?: {
    readonly name: string;
    readonly imageUrl: string | null;
    readonly priceMinor: number;
    readonly sellerName: string;
    /** The shop's usual price while a promotion runs (owner, 2026-12-23); else null. */
    readonly regularPriceMinor?: number | null;
  };
}) {
  const [state, action, pending] = useActionState(addCartAction, {});
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const max = Math.max(1, maxQuantity);
  const t = cartCopy[locale];
  // « Ajouté ✓ » at once; the panel with the cart follows the server's answer (owner, 2026-12-23).
  const [adding, setAdding] = useOptimistic(false);
  // Each successful add opens the panel (a new state object every time).
  useEffect(() => {
    if (state.added && state.cart && item) setOpen(true);
  }, [state, item]);
  return (
    <form
      action={(form) => {
        setAdding(form.get('intent') !== 'buy');
        action(form);
      }}
      className="cart-add-form"
      aria-busy={pending}
    >
      <input type="hidden" name="offerId" value={offerId} />
      <input type="hidden" name="productSlug" value={productSlug} />
      <input type="hidden" name="lang" value={locale} />
      {packSize > 1 && <input type="hidden" name="packSize" value={packSize} />}
      {!disabled && (
        <div className="qty-stepper" role="group" aria-label={t.quantity}>
          <span>{t.quantity}</span>
          <button
            type="button"
            aria-label={lang(locale, 'Diminuer la quantité', 'إنقاص الكمية', 'Decrease quantity')}
            disabled={quantity <= 1}
            onClick={() => setQuantity((value) => Math.max(1, value - 1))}
          >
            −
          </button>
          <output name="quantity-shown" aria-live="polite">
            {quantity}
          </output>
          <button
            type="button"
            aria-label={lang(locale, 'Augmenter la quantité', 'زيادة الكمية', 'Increase quantity')}
            disabled={quantity >= max}
            onClick={() => setQuantity((value) => Math.min(max, value + 1))}
          >
            +
          </button>
          <input type="hidden" name="quantity" value={Math.min(quantity, max)} />
        </div>
      )}
      <div className="buy-buttons">
        <button className="button button--primary" type="submit" disabled={disabled || pending}>
          {pending
            ? adding
              ? lang(locale, 'Ajouté ✓', 'أضيف ✓', 'Added ✓')
              : t.busy
            : preorder
              ? preorderCopy[locale].add
              : t.add}
        </button>
        {/* « Acheter » (canvas 2b): this item alone, straight to checkout. */}
        <button
          className="button button--buy"
          type="submit"
          name="intent"
          value="buy"
          disabled={disabled || pending}
        >
          {lang(locale, 'Acheter', 'اشترِ الآن', 'Buy now')}
        </button>
      </div>
      {phoneBar && item ? (
        <PhoneBuyBar
          price={formatMoney(item.priceMinor, locale)}
          saving={savingLine(item, locale)}
          locale={locale}
          disabled={disabled || pending}
          added={Boolean(state.added)}
        />
      ) : null}
      {state.added && state.cart && item ? null : <Feedback state={state} locale={locale} />}
      {open && state.cart && item && (
        <AddedPanel locale={locale} item={item} cart={state.cart} onClose={() => setOpen(false)} />
      )}
    </form>
  );
}
/**
 * The bar fixed at the bottom of the product page on phones (canvas 2b): price, « Ajouter au
 * panier » and « Acheter ». It shares the selected offer, pack and quantity with its form.
 */
/** « −25 % · −1 000 DA » under the price while a real promotion runs; else null. */
function savingLine(
  item: { readonly priceMinor: number; readonly regularPriceMinor?: number | null },
  locale: Locale,
) {
  const regular = item.regularPriceMinor;
  if (!regular || regular <= item.priceMinor) return null;
  const cut = Math.round((1 - item.priceMinor / regular) * 100);
  return `−${cut} % · −${formatMoney(regular - item.priceMinor, locale)}`;
}

function PhoneBuyBar({
  price,
  saving,
  locale,
  disabled,
  added,
}: {
  readonly price: string;
  readonly saving: string | null;
  readonly locale: Locale;
  readonly disabled: boolean;
  readonly added: boolean;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const t = cartCopy[locale];
  return (
    <div className="phone-buy-bar">
      <span className="phone-buy-bar__price">
        <strong className={saving ? 'phone-buy-bar__deal' : undefined}>
          <bdi>{price}</bdi>
        </strong>
        {saving && (
          <small>
            <bdi>{saving}</bdi>
          </small>
        )}
      </span>
      <button className="phone-buy-bar__cta" type="submit" disabled={disabled}>
        {added ? say('Ajouté ✓', 'أُضيف ✓', 'Added ✓') : t.add}
      </button>
      <button
        className="phone-buy-bar__cta phone-buy-bar__cta--buy"
        type="submit"
        name="intent"
        value="buy"
        disabled={disabled}
      >
        {say('Acheter', 'اشترِ الآن', 'Buy now')}
      </button>
    </div>
  );
}
export function CartQuantityForm({
  line,
  version,
  locale,
}: {
  readonly line: CartLine;
  readonly version: number;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(updateCartAction, {});
  // The new quantity shows at once, a removed line goes at once; back as they were if the server
  // says no (owner, 2026-12-23). The cart's version still allows one change at a time.
  const [quantity, setQuantity] = useOptimistic(line.quantity);
  const save = (form: FormData) => {
    setQuantity(form.get('remove') === '1' ? 0 : Number(form.get('quantity')));
    action(form);
  };
  const t = cartCopy[locale];
  // Stepper that saves on each tap (approved 2026-12-17): − at 1 removes the line.
  const stock = line.offer
    ? line.offer.preorder
      ? 99
      : Math.min(99, Math.floor(line.offer.availableQuantity / line.packSize))
    : 0;
  const canAdd = line.state === 'AVAILABLE' && quantity < stock;
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <form
      action={save}
      className="cart-quantity-form"
      aria-busy={pending}
      data-removing={quantity === 0 ? '' : undefined}
    >
      <input type="hidden" name="offerId" value={line.offerId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="lang" value={locale} />
      <div className="qty-stepper qty-stepper--cart" role="group" aria-label={t.quantity}>
        {quantity > 1 ? (
          <button
            type="submit"
            name="quantity"
            value={quantity - 1}
            disabled={pending}
            aria-label={say('Diminuer la quantité', 'إنقاص الكمية', 'Decrease quantity')}
          >
            −
          </button>
        ) : (
          <button type="submit" name="remove" value="1" disabled={pending} aria-label={t.remove}>
            <Trash aria-hidden="true" size={18} />
          </button>
        )}
        <output aria-live="polite">{quantity}</output>
        <button
          type="submit"
          name="quantity"
          value={quantity + 1}
          disabled={pending || !canAdd}
          aria-label={say('Augmenter la quantité', 'زيادة الكمية', 'Increase quantity')}
        >
          +
        </button>
      </div>
      <button className="cart-remove" type="submit" name="remove" value="1" disabled={pending}>
        <Trash aria-hidden="true" size={16} />
        {t.remove}
      </button>
      {pending && (
        <span className="cart-saving" role="status">
          {t.busy}
        </span>
      )}
      <Feedback state={state} locale={locale} />
    </form>
  );
}
export function CustomerSessionForm({
  locale,
  logout = false,
}: {
  readonly locale: Locale;
  readonly logout?: boolean;
}) {
  const [state, action, pending] = useActionState(
    logout ? customerLogoutAction : customerLoginAction,
    {},
  );
  const t = cartCopy[locale];
  return (
    <form action={action}>
      <input type="hidden" name="lang" value={locale} />
      <button
        className={`button ${logout ? 'button--secondary' : 'button--primary'}`}
        type="submit"
        disabled={pending}
      >
        {pending ? t.busy : logout ? t.logout : t.loginButton}
      </button>
      <Feedback state={state} locale={locale} />
    </form>
  );
}
