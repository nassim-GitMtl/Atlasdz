import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { CartSummary, useLoadCart } from '@/components/cart-summary';
import { Popup } from '@/components/popup';
import { Button } from '@/components/ui';
import { useCart } from '@/lib/cart';
import { useI18n } from '@/lib/i18n';
import { readJson, writeJson } from '@/lib/local-store';
import { say } from '@/lib/notification-copy';
import { useOpeningOver } from '@/lib/opening';
import { useSession } from '@/lib/session';
import type { CustomerCart } from '@/lib/types';
import { cartReminderDue, claimPopup } from '@/lib/visit-popup';

const VISIT = 'atlas.lastVisit';
const SHOWN = 'atlas.cartReminder';
/** Decided once per launch, from the visit before this one. */
let visit: Promise<number> | null = null;
const lastVisit = () =>
  (visit ??= readJson<number>(VISIT, 0).then((at) => {
    void writeJson(VISIT, Date.now());
    return at;
  }));

/**
 * « Votre panier vous attend » (owner, 2026-12-23): on the home page only, when the client comes
 * back after 6 hours with products in the cart, once a day. Nothing sold out is shown as waiting.
 */
export function CartReminderPopup() {
  const { locale } = useI18n();
  const session = useSession();
  const cart = useCart();
  const opened = useOpeningOver();
  const load = useLoadCart();
  const [data, setData] = useState<CustomerCart | null>(null);
  const [visible, setVisible] = useState(false);
  const { status } = session;
  const { count } = cart;

  useEffect(() => {
    void lastVisit();
  }, []);

  useEffect(() => {
    if (!opened || status === 'loading' || count === 0) return;
    let current = true;
    void (async () => {
      const due = cartReminderDue({
        now: Date.now(),
        count,
        lastVisit: await lastVisit(),
        lastShown: await readJson<number>(SHOWN, 0),
      });
      if (!due || !current) return;
      try {
        const loaded = await load();
        const items = loaded.items.filter((line) => line.state === 'AVAILABLE');
        if (!current || items.length === 0 || !claimPopup()) return;
        void writeJson(SHOWN, Date.now());
        setData({ ...loaded, items });
        setVisible(true);
      } catch {
        // The cart stays one tap away; a reminder is never worth an error.
      }
    })();
    return () => {
      current = false;
    };
  }, [opened, status, count, load]);

  const items = data?.items ?? [];
  const pieces = items.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <Popup
      visible={visible}
      title={say(locale, ['Votre panier vous attend', 'سلتك في انتظارك', 'Your cart is waiting'])}
      body={
        pieces === 1
          ? say(locale, [
              '1 article, toujours en stock.',
              'منتج واحد، ما زال متوفرًا.',
              '1 item, still in stock.',
            ])
          : say(locale, [
              `${pieces} articles, toujours en stock.`,
              `${pieces} منتجات، ما زالت متوفرة.`,
              `${pieces} items, still in stock.`,
            ])
      }
      decline={say(locale, ['Plus tard', 'لاحقًا', 'Later'])}
      onClose={() => setVisible(false)}
    >
      <CartSummary items={items} />
      <Button
        variant="strong"
        label={say(locale, ['Reprendre mon panier', 'العودة إلى سلتي', 'Back to my cart'])}
        onPress={() => {
          setVisible(false);
          router.navigate('/cart');
        }}
      />
    </Popup>
  );
}
