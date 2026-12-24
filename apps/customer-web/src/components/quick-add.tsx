'use client';

import { Check, Plus } from '@phosphor-icons/react';
import Link from 'next/link';
import { useActionState, useCallback, useEffect, useState } from 'react';
import { addCartAction } from '@/app/cart/actions';
import { lang, localizedHref, type Locale } from '@/lib/i18n';
import { AddedPanel } from './added-panel';

/**
 * « + » on a card, as in the app (owner, 2026-12-24): adds the product and opens the cart's
 * panel; with something to choose (size, pack, pre-order) it opens the product instead.
 */
export function QuickAdd({
  offerId,
  slug,
  locale,
  item,
}: {
  /** Null: something is to be chosen on the product page. */
  readonly offerId: string | null;
  readonly slug: string;
  readonly locale: Locale;
  readonly item: Parameters<typeof AddedPanel>[0]['item'];
}) {
  const [state, action, pending] = useActionState(addCartAction, {});
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (state.added && state.cart) setOpen(true);
  }, [state]);
  const close = useCallback(() => setOpen(false), []);
  const href = localizedHref(`/product/${slug}`, locale);
  // Sold out or changed meanwhile: the product page says what is left.
  if (offerId === null || state.error)
    return (
      <Link
        prefetch={false}
        className="quick-add"
        href={href}
        aria-label={`${lang(locale, 'Choisir :', 'اختر:', 'Choose:')} ${item.name}`}
      >
        <Plus aria-hidden="true" size={22} weight="bold" />
      </Link>
    );
  return (
    <>
      <form action={action}>
        <input type="hidden" name="offerId" value={offerId} />
        <input type="hidden" name="productSlug" value={slug} />
        <input type="hidden" name="lang" value={locale} />
        <button
          type="submit"
          className="quick-add"
          disabled={pending}
          aria-label={`${lang(locale, 'Ajouter au panier :', 'إضافة إلى السلة:', 'Add to cart:')} ${item.name}`}
        >
          {pending ? (
            <Check aria-hidden="true" size={22} weight="bold" />
          ) : (
            <Plus aria-hidden="true" size={22} weight="bold" />
          )}
        </button>
      </form>
      {open && state.cart && (
        <AddedPanel locale={locale} item={item} cart={state.cart} onClose={close} />
      )}
    </>
  );
}
