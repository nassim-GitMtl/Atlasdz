import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { api } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { cartDeliveryKey, cartDeliveryTotal, sellerCartGroups } from '@/lib/cart-delivery';
import { imageUri } from '@/lib/config';
import { formatMoney, localized } from '@/lib/format';
import { buildGuestCart } from '@/lib/guest-cart';
import { useI18n } from '@/lib/i18n';
import { useLibrary } from '@/lib/library';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import type { CartLine, CatalogProduct, CustomerCart } from '@/lib/types';
import { useDeliveryFees } from '@/lib/use-delivery-fees';

const LINES = 3;

/** Reads the cart now: the account's, or the phone's priced from the live catalogue. */
export function useLoadCart(): () => Promise<CustomerCart> {
  const { status, actor, request } = useSession();
  const { guestLines } = useCart();
  const signedIn = status === 'signedIn' && actor === 'customer';
  return useCallback(async () => {
    if (signedIn) return request<CustomerCart>('/api/v1/cart');
    const slugs = [...new Set(guestLines.map((line) => line.slug))];
    const found = await Promise.all(
      slugs.map(
        async (slug) =>
          [
            slug,
            await api<CatalogProduct>(`/api/v1/catalog/products/${encodeURIComponent(slug)}`).catch(
              () => null,
            ),
          ] as const,
      ),
    );
    return buildGuestCart(guestLines, new Map(found));
  }, [signedIn, request, guestLines]);
}

/** The cart in a popup: its first lines and the total, with the delivery when it is known. */
export function CartSummary({ items }: { readonly items: readonly CartLine[] }) {
  const { locale } = useI18n();
  const library = useLibrary();
  const groups = sellerCartGroups(items);
  const place = library.delivery?.destinationId ?? null;
  const fees = useDeliveryFees(
    items.length > 0 ? place : null,
    groups.flatMap((group) => (group.seller ? [group.id] : [])),
    cartDeliveryKey(items),
    0,
  );
  const total = cartDeliveryTotal(groups, fees.items);
  const more = items.length - LINES;
  return (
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
            total ??
              items.reduce(
                (sum, line) =>
                  sum + (line.state === 'AVAILABLE' ? (line.lineSubtotalMinor ?? 0) : 0),
                0,
              ),
            locale,
          )}
        </Text>
      </View>
    </View>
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
