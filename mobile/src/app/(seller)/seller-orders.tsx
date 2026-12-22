import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  LoadState,
  Notice,
  Screen,
  Segmented,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { sellerOrderFilter, type SellerOrderFilter } from '@/lib/collections';
import { fill, formatDate, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors } from '@/lib/theme';
import { statusTone } from '@/lib/order-status';
import {
  loadSellerOrders,
  matchesOrder,
  mergeOrders,
  nextCursor,
  olderOrdersPath,
} from '@/lib/seller-tools';
import { errorMessage } from '@/lib/strings';
import { useSession } from '@/lib/session';
import type { SellerOrder } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

export default function SellerOrdersScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const orders = useRequest('seller-orders-list', () =>
    loadSellerOrders((path) => session.request<{ items: SellerOrder[] }>(path)),
  );
  const { reload } = orders;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const [filter, setFilter] = useState<SellerOrderFilter>('active');
  const [query, setQuery] = useState('');
  // Older history pages read on request (null: none yet), and where the next one starts.
  const [older, setOlder] = useState<{ items: SellerOrder[]; cursor: string | null } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailure, setOlderFailure] = useState<string | null>(null);
  const cursor = older ? older.cursor : (orders.data?.cursor ?? null);
  // A search looks through every order; otherwise the selected group is shown.
  const searching = query.trim() !== '';
  const list = mergeOrders(orders.data?.items ?? [], older?.items ?? []).filter((order) =>
    searching ? matchesOrder(order, query) : sellerOrderFilter(order.status) === filter,
  );

  async function loadOlder() {
    if (!cursor) return;
    setLoadingOlder(true);
    setOlderFailure(null);
    try {
      const page = await session.request<{ items: SellerOrder[] }>(olderOrdersPath(cursor));
      setOlder({ items: [...(older?.items ?? []), ...page.items], cursor: nextCursor(page.items) });
    } catch (error) {
      setOlderFailure(errorCode(error));
    } finally {
      setLoadingOlder(false);
    }
  }

  return (
    <Screen
      refreshing={orders.loading && !!orders.data}
      onRefresh={() => {
        // Back to the first history page: everything shown is read again.
        setOlder(null);
        void reload();
      }}
    >
      <Segmented<SellerOrderFilter>
        options={[
          ['active', t.seller.filterActive],
          ['shipping', t.seller.filterShipping],
          ['done', t.seller.filterDone],
        ]}
        value={filter}
        onChange={setFilter}
      />
      {/* Sales received by phone, WhatsApp, social media or in the shop (owner, 2026-12-22). */}
      <Button
        label={
          locale === 'ar' ? '+ طلب جديد' : locale === 'en' ? '+ New order' : '+ Nouvelle commande'
        }
        onPress={() => router.push('/seller/order/new')}
      />
      <Field
        label={t.seller.search}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
      />
      <LoadState
        loading={orders.loading && !orders.data}
        error={orders.data ? undefined : orders.error}
        onRetry={() => void reload()}
      />
      {orders.data && list.length === 0 ? (
        <Empty
          icon={searching ? 'search-outline' : 'receipt-outline'}
          text={searching ? t.seller.noMatch : t.seller.ordersEmpty}
        />
      ) : null}
      {list.map((order) => (
        <Pressable
          key={order.id}
          accessibilityRole="link"
          onPress={() => router.push(`/seller/order/${order.id}`)}
          style={({ pressed }) => pressed && { opacity: 0.85 }}
        >
          <Card>
            <View style={styles.row}>
              <Text style={styles.ref}>#{order.id.slice(0, 8).toUpperCase()}</Text>
              <Badge label={t.status[order.status]} tone={statusTone(order.status)} />
            </View>
            <View style={styles.row}>
              <Text style={[text.heading, styles.grow]} numberOfLines={1}>
                {order.deliveryContact?.recipientName ?? t.seller.customer}
              </Text>
              <Text style={text.price}>{formatMoney(order.snapshot.totalMinor, locale)}</Text>
            </View>
            <Text style={text.muted}>
              {[
                order.snapshot.deliveryRate?.destination
                  ? localized(order.snapshot.deliveryRate.destination.name, locale)
                  : null,
                formatDate(order.createdAt, locale, true),
                `${order.snapshot.items.length} ×`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {order.status === 'AWAITING_SELLER' ? (
              <Text style={text.muted}>
                {fill(t.seller.deadline, {
                  date: formatDate(order.acceptanceDeadline, locale, true),
                })}
              </Text>
            ) : null}
          </Card>
        </Pressable>
      ))}
      {/* Open orders are all loaded; past ones (and searches through them) go back 100 at a time. */}
      {orders.data && cursor && (searching || filter === 'done') ? (
        <>
          {olderFailure ? <Notice tone="error">{errorMessage(t, olderFailure)}</Notice> : null}
          <Button
            label={t.seller.loadOlder}
            variant="secondary"
            busy={loadingOlder}
            onPress={() => void loadOlder()}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  ref: { fontSize: 13, fontWeight: '700', color: colors.muted },
  grow: { flex: 1 },
});
