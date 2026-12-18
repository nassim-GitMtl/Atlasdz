'use client';

import { useActionState, useEffect, useState } from 'react';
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
  item,
}: {
  readonly offerId: string;
  readonly productSlug: string;
  readonly preorder?: boolean;
  readonly locale: Locale;
  readonly disabled: boolean;
  /** Highest quantity the shopper can pick: the stock, at most 99. */
  readonly maxQuantity?: number;
  /** Shown in the panel that opens once the item is in the cart. */
  readonly item?: {
    readonly name: string;
    readonly imageUrl: string | null;
    readonly priceMinor: number;
    readonly sellerName: string;
  };
}) {
  const [state, action, pending] = useActionState(addCartAction, {});
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const max = Math.max(1, maxQuantity);
  const t = cartCopy[locale];
  // Each successful add opens the panel (a new state object every time).
  useEffect(() => {
    if (state.added && state.cart && item) setOpen(true);
  }, [state, item]);
  return (
    <form action={action} className="cart-add-form">
      <input type="hidden" name="offerId" value={offerId} />
      <input type="hidden" name="productSlug" value={productSlug} />
      <input type="hidden" name="lang" value={locale} />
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
          {pending ? t.busy : preorder ? preorderCopy[locale].add : t.add}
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
      {state.added && state.cart && item ? null : <Feedback state={state} locale={locale} />}
      {open && state.cart && item && (
        <AddedPanel locale={locale} item={item} cart={state.cart} onClose={() => setOpen(false)} />
      )}
    </form>
  );
}
/**
 * The bar fixed at the bottom of the product page on phones (canvas 2b): price, « Ajouter au
 * panier » and « Acheter », for the shown offer. Products with options send to the buy box.
 */
export function PhoneBuyBar({
  offerId,
  productSlug,
  price,
  locale,
  pickOption,
}: {
  readonly offerId: string;
  readonly productSlug: string;
  readonly price: string;
  readonly locale: Locale;
  readonly pickOption: boolean;
}) {
  const [state, action, pending] = useActionState(addCartAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const t = cartCopy[locale];
  if (pickOption)
    return (
      <div className="phone-buy-bar">
        <strong>
          <bdi>{price}</bdi>
        </strong>
        <a className="phone-buy-bar__cta" href="#buybox">
          {say('Choisir une option', 'اختر خيارًا', 'Choose an option')}
        </a>
      </div>
    );
  return (
    <form action={action} className="phone-buy-bar">
      <input type="hidden" name="offerId" value={offerId} />
      <input type="hidden" name="productSlug" value={productSlug} />
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="quantity" value="1" />
      <button className="phone-buy-bar__cta" type="submit" disabled={pending}>
        {state.added ? say('Ajouté ✓', 'أُضيف ✓', 'Added ✓') : t.add}
      </button>
      <button
        className="phone-buy-bar__cta phone-buy-bar__cta--buy"
        type="submit"
        name="intent"
        value="buy"
        disabled={pending}
      >
        {say('Acheter', 'اشترِ الآن', 'Buy now')}
      </button>
      {state.error ? <Feedback state={state} locale={locale} /> : null}
    </form>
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
  const t = cartCopy[locale];
  // Stepper that saves on each tap (approved 2026-12-17): − at 1 removes the line.
  const stock = line.offer
    ? line.offer.preorder
      ? 99
      : Math.min(99, line.offer.availableQuantity)
    : 0;
  const canAdd = line.state === 'AVAILABLE' && line.quantity < stock;
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <form action={action} className="cart-quantity-form" aria-busy={pending}>
      <input type="hidden" name="offerId" value={line.offerId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="lang" value={locale} />
      <div className="qty-stepper qty-stepper--cart" role="group" aria-label={t.quantity}>
        {line.quantity > 1 ? (
          <button
            type="submit"
            name="quantity"
            value={line.quantity - 1}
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
        <output aria-live="polite">{pending ? '…' : line.quantity}</output>
        <button
          type="submit"
          name="quantity"
          value={line.quantity + 1}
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
