import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Popup } from '@/components/popup';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { api } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { cartDeliveryKey, cartDeliveryTotal, sellerCartGroups } from '@/lib/cart-delivery';
import { imageUri } from '@/lib/config';
import { formatMoney, localized } from '@/lib/format';
import { buildGuestCart } from '@/lib/guest-cart';
import { useI18n } from '@/lib/i18n';
import { useLibrary } from '@/lib/library';
import { readJson, writeJson } from '@/lib/local-store';
import { say } from '@/lib/notification-copy';
import { useOpeningOver } from '@/lib/opening';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import type { CatalogProduct, CustomerCart } from '@/lib/types';
import { useDeliveryFees } from '@/lib/use-delivery-fees';
import { cartReminderDue, claimPopup } from '@/lib/visit-popup';

const VISIT = 'atlas.lastVisit';
const SHOWN = 'atlas.cartReminder';
const LINES = 3;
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
  const library = useLibrary();
  const [data, setData] = useState<CustomerCart | null>(null);
  const [visible, setVisible] = useState(false);
  const { status, actor, request } = session;
  const { count, guestLines } = cart;
  const signedIn = status === 'signedIn' && actor === 'customer';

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
        const loaded = signedIn
          ? await request<CustomerCart>('/api/v1/cart')
          : buildGuestCart(
              guestLines,
              new Map(
                await Promise.all(
                  [...new Set(guestLines.map((line) => line.slug))].map(
                    async (slug) =>
                      [
                        slug,
                        await api<CatalogProduct>(
                          `/api/v1/catalog/products/${encodeURIComponent(slug)}`,
                        ).catch(() => null),
                      ] as const,
                  ),
                ),
              ),
            );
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
  }, [opened, status, signedIn, count, guestLines, request]);

  const items = data?.items ?? [];
  const groups = sellerCartGroups(items);
  const place = library.delivery?.destinationId ?? null;
  const fees = useDeliveryFees(
    visible ? place : null,
    groups.flatMap((group) => (group.seller ? [group.id] : [])),
    cartDeliveryKey(items),
    0,
  );
  const total = cartDeliveryTotal(groups, fees.items);
  const pieces = items.reduce((sum, line) => sum + line.quantity, 0);
  const more = items.length - LINES;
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
      <View style={styles.box}>
        {items.slice(0, LINES).map((line) =>
          line.product ? (
            <View key={line.offerId} style={styles.line}>
              <Photo uri={imageUri(line.product.imageUrl, 'small')} style={styles.photo} />
              <Text style={styles.name} numberOfLines={2}>
                {localized(line.product.title, locale)}
                {line.quantity > 1 ? ` × ${line.quantity}` : ''}
              </Text>
              <Text style={styles.price}>{formatMoney(line.lineSubtotalMinor ?? 0, locale)}</Text>
            </View>
          ) : null,
        )}
        {more > 0 ? (
          <Text style={styles.more}>
            {say(locale, [`et ${more} de plus`, `و${more} أخرى`, `and ${more} more`])}
          </Text>
        ) : null}
        <View style={styles.total}>
          <Text style={styles.totalLabel}>
            {total !== null
              ? say(locale, [
                  'Total, livraison comprise',
                  'المجموع مع التوصيل',
                  'Total with delivery',
                ])
              : say(locale, ['Articles', 'المنتجات', 'Items'])}
          </Text>
          <Text style={styles.totalPrice}>
            {formatMoney(
              total ?? items.reduce((sum, line) => sum + (line.lineSubtotalMinor ?? 0), 0),
              locale,
            )}
          </Text>
        </View>
      </View>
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

const styles = StyleSheet.create({
  box: { gap: 10, padding: 12, borderRadius: 20, backgroundColor: colors.surface },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photo: { width: 60, height: 60, borderRadius: 14, backgroundColor: colors.card },
  name: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink },
  price: { fontSize: 15, fontWeight: '800', color: colors.ink },
  more: { fontSize: 13, fontWeight: '700', color: colors.muted },
  total: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  totalLabel: { flexShrink: 1, fontSize: 14, fontWeight: '800', color: colors.ink },
  totalPrice: { fontSize: 20, fontWeight: '800', color: colors.ink },
});
