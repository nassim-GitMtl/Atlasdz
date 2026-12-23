import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Photo } from '@/components/photo';
import { PushCard } from '@/components/push-notifications';
import { Text } from '@/components/text';

import { Button, Empty, LoadState, Screen, ScreenHeader, Segmented, text } from '@/components/ui';
import { imageUri } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import {
  dayLabel,
  firstItem,
  notificationTitle,
  relativeTime,
  say,
  summaryLine,
  toneOf,
  type Tone,
} from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import type { NotificationPage, OrderNotification } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

const ICON: Record<Tone, keyof typeof Ionicons.glyphMap> = {
  new: 'bag-handle-outline',
  cancelled: 'close-circle-outline',
  delivery: 'cube-outline',
  progress: 'sync-outline',
};
const TINT: Record<Tone, { color: string; background: string }> = {
  new: { color: colors.primary, background: colors.soft },
  cancelled: { color: colors.danger, background: colors.dangerSoft },
  delivery: { color: colors.success, background: colors.successSoft },
  progress: { color: colors.muted, background: colors.surface },
};

/**
 * Order updates for customers and shops (approved 2026-12-10): all or unread, grouped by day,
 * each line says what happened with the photo or icon, shop/amount or items/amount/commune;
 * a tap opens the order and marks it read; « Tout marquer comme lu ».
 */
export default function NotificationsScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const seller = session.actor === 'seller';
  const [view, setView] = useState<'all' | 'unread'>('all');
  const query = `/api/v1/notifications?detail=1${view === 'unread' ? '&unread=1' : ''}`;
  const first = useRequest(`notifications-${view}`, () => session.request<NotificationPage>(query));
  const { reload } = first;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const [more, setMore] = useState<{
    key: string;
    items: OrderNotification[];
    cursor: string | null;
  }>({ key: '', items: [], cursor: null });
  const extra = more.key === view ? more : { items: [], cursor: null };
  const cursor = extra.cursor ?? first.data?.nextCursor ?? null;
  const items = [...(first.data?.items ?? []), ...extra.items];
  const [marking, setMarking] = useState(false);

  async function loadMore() {
    if (cursor === null) return;
    const page = await session.request<NotificationPage>(
      `${query}&cursor=${encodeURIComponent(cursor)}`,
    );
    setMore({ key: view, items: [...extra.items, ...page.items], cursor: page.nextCursor });
  }

  async function open(item: OrderNotification) {
    if (item.readAt === null) {
      try {
        await session.request('/api/v1/notifications/read', {
          body: { sellerOrderId: item.sellerOrderId, version: item.version },
        });
      } catch {
        // Opening the order matters more than the read marker.
      }
    }
    if (seller) router.push(`/seller/order/${item.sellerOrderId}`);
    else router.push(`/order/${item.orderId}`);
  }

  async function markAll() {
    setMarking(true);
    try {
      await session.request('/api/v1/notifications/read-all', { body: {} });
      setMore({ key: '', items: [], cursor: null });
      await reload();
    } catch {
      // The list stays as it was; the next refresh shows the truth.
    } finally {
      setMarking(false);
    }
  }

  const days: { label: string; items: OrderNotification[] }[] = [];
  for (const item of items) {
    const label = dayLabel(item.occurredAt, locale);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(item);
    else days.push({ label, items: [item] });
  }
  const unread = first.data?.unreadCount ?? 0;

  return (
    <Screen refreshing={first.loading && !!first.data} onRefresh={() => void reload()}>
      <ScreenHeader
        subtitle={say(locale, [
          'Les nouvelles de vos commandes, au même endroit.',
          'أخبار طلباتك في مكان واحد.',
          'News about your orders, in one place.',
        ])}
      />
      <PushCard />
      <View style={styles.bar}>
        <View style={styles.grow}>
          <Segmented
            options={[
              ['all', say(locale, ['Toutes', 'الكل', 'All'])],
              [
                'unread',
                `${say(locale, ['Non lues', 'غير مقروءة', 'Unread'])}${unread ? ` (${unread})` : ''}`,
              ],
            ]}
            value={view}
            onChange={setView}
          />
        </View>
      </View>
      {unread > 0 ? (
        <Button
          label={say(locale, ['Tout marquer comme lu', 'تحديد الكل كمقروء', 'Mark all as read'])}
          variant="secondary"
          disabled={marking}
          onPress={() => void markAll()}
        />
      ) : null}
      <LoadState
        loading={first.loading && !first.data}
        error={first.data ? undefined : first.error}
        onRetry={() => void reload()}
      />
      {first.data && items.length === 0 ? (
        <Empty
          icon="notifications-outline"
          text={
            view === 'unread'
              ? say(locale, ['Tout est à jour.', 'كل شيء محدَّث.', 'You are all caught up.'])
              : t.notifications.empty
          }
        />
      ) : null}
      {days.map((day) => (
        <View key={day.label} style={styles.day}>
          <Text style={styles.dayLabel}>{day.label}</Text>
          <View style={styles.list}>
            {day.items.map((item, index) => {
              const tone = toneOf(item.status);
              const isUnread = item.readAt === null;
              const product = firstItem(item, locale);
              const summary = summaryLine(item, seller, locale);
              const title = notificationTitle(item.status, seller, locale);
              const image = item.detail?.imageUrl;
              return (
                <Pressable
                  key={`${item.sellerOrderId}-${item.version}`}
                  accessibilityRole="link"
                  accessibilityLabel={[
                    title,
                    summary,
                    product,
                    isUnread ? t.notifications.unread : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  onPress={() => void open(item)}
                  style={({ pressed }) => [
                    styles.row,
                    index > 0 && styles.rowLine,
                    isUnread && styles.rowUnread,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  {!seller && image ? (
                    <Photo uri={imageUri(image, 'small')} style={styles.photo} />
                  ) : (
                    <View style={[styles.icon, { backgroundColor: TINT[tone].background }]}>
                      <Ionicons name={ICON[tone]} size={20} color={TINT[tone].color} />
                    </View>
                  )}
                  <View style={styles.body}>
                    <Text
                      style={[
                        styles.title,
                        isUnread && styles.titleUnread,
                        !seller && tone === 'cancelled' && { color: colors.danger },
                        !seller && tone === 'delivery' && { color: colors.success },
                      ]}
                    >
                      {title}
                    </Text>
                    {summary ? <Text style={styles.summary}>{summary}</Text> : null}
                    {product ? (
                      <Text style={text.muted} numberOfLines={1}>
                        {product}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.meta}>
                    <Text style={styles.time}>{relativeTime(item.occurredAt, locale)}</Text>
                    {isUnread ? <View style={styles.dot} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {cursor !== null ? (
        <Button label={t.common.more} variant="secondary" onPress={() => void loadMore()} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
  day: { gap: 6 },
  dayLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.muted,
    textTransform: 'uppercase',
    paddingHorizontal: 4,
  },
  list: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius + 4,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 64,
  },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowUnread: { backgroundColor: '#f5f8ff' },
  photo: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.surface },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '600', color: colors.ink },
  titleUnread: { fontWeight: '800' },
  summary: { fontSize: 14, color: '#344054' },
  meta: { alignItems: 'flex-end', gap: 6 },
  time: { fontSize: 12, color: colors.muted },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary },
});
