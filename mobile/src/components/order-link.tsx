import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Badge, text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { statusTone } from '@/lib/order-status';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import type { CustomerOrder, SellerOrder } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/**
 * The order a conversation is about, on top of it: what it is, where it is, and a tap to open it
 * (owner, 2026-12-24). `orderId` is the client's whole order, known once a message exists.
 */
export function OrderLink({
  sellerOrderId,
  orderId,
}: {
  readonly sellerOrderId: string;
  readonly orderId: string | undefined;
}) {
  const { t, rtl, locale } = useI18n();
  const session = useSession();
  const seller = session.actor === 'seller';
  const order = useRequest(
    seller || orderId ? `order-link:${sellerOrderId}:${orderId ?? ''}` : null,
    async () =>
      seller
        ? session.request<SellerOrder>(`/api/v1/seller/orders/${encodeURIComponent(sellerOrderId)}`)
        : (
            await session.request<CustomerOrder>(
              `/api/v1/orders/${encodeURIComponent(orderId ?? '')}`,
            )
          ).sellerOrders.find((item) => item.id === sellerOrderId),
  ).data;
  const path = seller
    ? (`/seller/order/${sellerOrderId}` as const)
    : orderId
      ? (`/order/${orderId}` as const)
      : null;
  const number = `${say(locale, ['Commande', 'طلب', 'Order'])} ⁦#${sellerOrderId.slice(0, 8).toUpperCase()}⁩`;
  const open = say(locale, ['Voir la commande', 'عرض الطلب', 'See the order']);
  // Nothing to open yet: a client writing the first message comes from the order itself.
  if (!path) return <Text style={text.muted}>{number}</Text>;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${open}, ${number}`}
      onPress={() => router.push(path)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.icon}>
        <Ionicons name="receipt-outline" size={22} color={colors.primary} />
      </View>
      <View style={styles.grow}>
        <Text style={styles.number} numberOfLines={1}>
          {number}
        </Text>
        {order ? (
          <View style={styles.state}>
            <Text style={text.muted}>{formatMoney(order.snapshot.totalMinor, locale)}</Text>
            <Badge label={t.status[order.status]} tone={statusTone(order.status)} />
          </View>
        ) : null}
        <Text style={styles.open}>{open}</Text>
      </View>
      <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={20} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 64,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius + 4,
    backgroundColor: colors.card,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  grow: { flex: 1, gap: 2 },
  state: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  number: { fontSize: 15, fontWeight: '700', color: colors.ink },
  open: { fontSize: 14, fontWeight: '700', color: colors.primary },
});
