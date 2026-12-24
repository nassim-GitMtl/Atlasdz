import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { CartSummary, useLoadCart } from '@/components/cart-summary';
import { Popup } from '@/components/popup';
import { Button, LoadState } from '@/components/ui';
import { addedFirst, onAdded, payPath } from '@/lib/added-to-cart';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import type { CustomerCart } from '@/lib/types';

/**
 * After a « + » (owner, 2026-12-23): the cart opens in a popup, to order now or keep shopping.
 * Mounted once, in app/_layout.tsx.
 */
export function AddedPopup() {
  const { locale } = useI18n();
  const load = useLoadCart();
  const [offerId, setOfferId] = useState<string | null>(null);
  const [cart, setCart] = useState<CustomerCart | null>(null);
  useEffect(
    () =>
      onAdded((added) => {
        setCart(null);
        setOfferId(added);
      }),
    [],
  );
  useEffect(() => {
    if (offerId === null) return;
    let current = true;
    load().then(
      (loaded) => {
        if (current) setCart(loaded);
      },
      () => {
        // The product is in the cart either way: « Commander » opens the cart itself.
        if (current) setCart({ version: 0, items: [], currency: 'DZD', availableSubtotalMinor: 0 });
      },
    );
    return () => {
      current = false;
    };
  }, [offerId, load]);
  const close = () => setOfferId(null);
  const items = cart && offerId ? addedFirst(cart.items, offerId) : [];
  return (
    <Popup
      visible={offerId !== null}
      title={say(locale, ['Ajouté au panier ✓', 'أُضيف إلى السلة ✓', 'Added to the cart ✓'])}
      onClose={close}
    >
      {items.length > 0 ? (
        <CartSummary items={items} />
      ) : (
        <LoadState loading={cart === null} onRetry={() => undefined} />
      )}
      <Button
        variant="strong"
        label={say(locale, ['Commander', 'اطلب الآن', 'Order now'])}
        disabled={cart === null}
        onPress={() => {
          close();
          const path = payPath(items);
          if (path === '/cart') router.navigate(path);
          else router.push(path);
        }}
      />
      <Button
        variant="secondary"
        label={say(locale, ['Continuer mes achats', 'متابعة التسوق', 'Keep shopping'])}
        onPress={close}
      />
    </Popup>
  );
}
