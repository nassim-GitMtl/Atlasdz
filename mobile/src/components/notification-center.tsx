import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { imageUri } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import {
  firstItem,
  notificationTitle,
  relativeTime,
  say,
  summaryLine,
  toneOf,
  type Tone,
} from '@/lib/notification-copy';
import { notificationPath } from '@/lib/push-path';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { loadWaiting, waitingPath, type WaitingMessage } from '@/lib/waiting-messages';
import type { Locale, NotificationPage, OrderNotification, SellerOrder } from '@/lib/types';

type Words = { readonly fr: string; readonly ar: string; readonly en?: string };
export type InboxKind =
  'MESSAGE' | 'CART' | 'BACK_IN_STOCK' | 'NEW_FROM_SHOP' | 'PRICE_DROP' | 'ANNOUNCEMENT';
export interface InboxItem {
  readonly id: string;
  readonly kind: InboxKind;
  readonly title: Words;
  readonly body: Words;
  readonly path: string | null;
  readonly createdAt: string;
  readonly readAt: string | null;
}
interface InboxPage {
  readonly items: readonly InboxItem[];
  readonly unreadCount: number;
}
type Entry =
  | { readonly type: 'order'; readonly at: string; readonly item: OrderNotification }
  | { readonly type: 'inbox'; readonly at: string; readonly item: InboxItem };

const KIND_ICON: Record<InboxKind, keyof typeof Ionicons.glyphMap> = {
  MESSAGE: 'chatbubble-ellipses-outline',
  CART: 'cart-outline',
  BACK_IN_STOCK: 'cube-outline',
  NEW_FROM_SHOP: 'storefront-outline',
  PRICE_DROP: 'pricetag-outline',
  ANNOUNCEMENT: 'megaphone-outline',
};
const ORDER_ICON: Record<Tone, keyof typeof Ionicons.glyphMap> = {
  new: 'bag-handle-outline',
  cancelled: 'close-circle-outline',
  delivery: 'cube-outline',
  progress: 'sync-outline',
};
const words = (value: Words, locale: Locale) =>
  locale === 'ar' ? value.ar : locale === 'en' ? (value.en ?? value.fr) : value.fr;
/** Checked again every 90 seconds while the app is open. */
const REFRESH_MS = 90_000;
/** Conversations to answer listed one by one in the popup; more lead to Messages. */
const SHOWN = 5;

/** Orders and the inbox, newest first (both lists' first pages). */
export function mergeEntries(
  orders: readonly OrderNotification[],
  inbox: readonly InboxItem[],
): Entry[] {
  return [
    ...orders.map((item) => ({ type: 'order' as const, at: item.occurredAt, item })),
    ...inbox.map((item) => ({ type: 'inbox' as const, at: item.createdAt, item })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Shop orders still to accept, prepare or ship: the count on the Commandes tab. */
const WAITING_STATUSES = 'AWAITING_SELLER,ACCEPTED,PREPARING';

interface CenterState {
  readonly unread: number;
  /** Shops only: orders still to accept, prepare or ship. */
  readonly ordersWaiting: number;
  /** Shops only: client conversations to answer (order messages and pre-order chats). */
  readonly messages: number;
  /** Those conversations, newest first; null while unknown. */
  readonly waiting: readonly WaitingMessage[] | null;
  /** Conversations the shop closed. */
  readonly closed: readonly string[];
  readonly open: () => void;
  readonly refresh: () => Promise<void>;
}
const Center = createContext<CenterState>({
  unread: 0,
  ordersWaiting: 0,
  messages: 0,
  waiting: null,
  closed: [],
  open: () => undefined,
  refresh: () => Promise.resolve(),
});
export const useNotificationCenter = () => useContext(Center);

/**
 * Every notification of a signed-in client in one popup (owner, 2026-12-18): order updates,
 * messages, cart reminders, back in stock, followed shops' new products, price drops and Atlas
 * DZ announcements. The bell in each header shows the unread count and opens it.
 */
export function NotificationCenter({ children }: { readonly children: ReactNode }) {
  const session = useSession();
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const signedIn = session.status === 'signedIn';
  // Shops get the same bell (owner, 2026-12-20): order news and unread client messages.
  const seller = signedIn && session.actor === 'seller';
  const client = signedIn && session.actor === 'customer';
  const enabled = client || seller;
  const [visible, setVisible] = useState(false);
  const [orders, setOrders] = useState<NotificationPage | null>(null);
  const [inbox, setInbox] = useState<InboxPage | null>(null);
  const [messages, setMessages] = useState(0);
  const [toAnswer, setToAnswer] = useState<readonly WaitingMessage[] | null>(null);
  const [closed, setClosed] = useState<readonly string[]>([]);
  const [ordersWaiting, setOrdersWaiting] = useState(0);
  const { request } = session;

  const refresh = useCallback(async () => {
    if (client) {
      const [orderPage, inboxPage] = await Promise.allSettled([
        request<NotificationPage>('/api/v1/notifications?detail=1'),
        request<InboxPage>('/api/v1/inbox'),
      ]);
      if (orderPage.status === 'fulfilled') setOrders(orderPage.value);
      if (inboxPage.status === 'fulfilled') setInbox(inboxPage.value);
    }
    if (seller) {
      // Order conversations and clients writing before an order, as the Seller Center counts.
      const [orderPage, answer, waiting] = await Promise.allSettled([
        request<NotificationPage>('/api/v1/notifications?detail=1'),
        loadWaiting((path) => request(path)),
        request<{ items: SellerOrder[] }>(
          `/api/v1/seller/orders?status=${WAITING_STATUSES}&limit=500`,
        ),
      ]);
      if (orderPage.status === 'fulfilled') setOrders(orderPage.value);
      if (answer.status === 'fulfilled') {
        setMessages(answer.value.count);
        setToAnswer(answer.value.items);
        setClosed(answer.value.closed ?? []);
      }
      if (waiting.status === 'fulfilled') setOrdersWaiting(waiting.value.items.length);
    }
  }, [client, seller, request]);

  useEffect(() => {
    if (!enabled) return;
    // First check right after mounting (a timer, as the later ones).
    const first = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      subscription.remove();
    };
  }, [enabled, refresh]);

  const unread = client
    ? (orders?.unreadCount ?? 0) + (inbox?.unreadCount ?? 0)
    : seller
      ? (orders?.unreadCount ?? 0) + messages
      : 0;
  const open = useCallback(() => {
    setVisible(true);
    void refresh();
  }, [refresh]);
  const waiting = seller ? ordersWaiting : 0;
  const messageCount = seller ? messages : 0;
  const waitingMessages = seller ? toAnswer : null;
  const value = useMemo(
    () => ({
      unread,
      ordersWaiting: waiting,
      messages: messageCount,
      waiting: waitingMessages,
      closed,
      open,
      refresh,
    }),
    [unread, waiting, messageCount, waitingMessages, closed, open, refresh],
  );
  const entries = mergeEntries(orders?.items ?? [], client ? (inbox?.items ?? []) : []);

  async function choose(entry: Entry) {
    setVisible(false);
    try {
      if (entry.type === 'order' && entry.item.readAt === null)
        await request('/api/v1/notifications/read', {
          body: { sellerOrderId: entry.item.sellerOrderId, version: entry.item.version },
        });
      if (entry.type === 'inbox' && entry.item.readAt === null)
        await request('/api/v1/inbox/read', { body: { id: entry.item.id } });
    } catch {
      // Opening what it is about matters more than the read marker.
    }
    const path =
      entry.type === 'order'
        ? seller
          ? `/seller/order/${entry.item.sellerOrderId}`
          : `/order/${entry.item.orderId}`
        : notificationPath(entry.item);
    if (path !== null) router.push(path as never);
    void refresh();
  }

  function openMessages(path = '/messages') {
    setVisible(false);
    router.push(path as never);
  }

  async function markAll() {
    // Messages leave by answering or closing them, as in the Seller Center.
    await Promise.allSettled([
      request('/api/v1/notifications/read-all', { body: {} }),
      ...(client ? [request('/api/v1/inbox/read-all', { body: {} })] : []),
    ]);
    await refresh();
  }

  return (
    <Center.Provider value={value}>
      {children}
      <Modal
        visible={visible && enabled}
        transparent
        animationType="slide"
        onRequestClose={() => setVisible(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setVisible(false)}
          accessibilityLabel={say(locale, ['Fermer', 'إغلاق', 'Close'])}
        />
        <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <Text style={styles.heading} accessibilityRole="header">
              {say(locale, ['Notifications', 'الإشعارات', 'Notifications'])}
            </Text>
            {unread - (seller ? messages : 0) > 0 ? (
              <Pressable accessibilityRole="button" onPress={() => void markAll()} hitSlop={8}>
                <Text style={styles.link}>
                  {say(locale, ['Tout marquer comme lu', 'تحديد الكل كمقروء', 'Mark all as read'])}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <ScrollView>
            {(waitingMessages ?? []).slice(0, SHOWN).map((item) => (
              <Pressable
                key={item.threadId}
                accessibilityRole="button"
                onPress={() => openMessages(waitingPath(item))}
                style={({ pressed }) => [
                  styles.row,
                  styles.rowUnread,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={styles.icon}>
                  <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.primary} />
                </View>
                <View style={styles.body}>
                  <Text style={[styles.title, styles.titleUnread]}>
                    {say(locale, [
                      `Message de ${item.name ?? 'un client'}`,
                      `رسالة من ${item.name ?? 'زبون'}`,
                      `Message from ${item.name ?? 'a customer'}`,
                    ])}
                    {item.sellerOrderId
                      ? ` · \u2066#${item.sellerOrderId.slice(0, 8).toUpperCase()}\u2069`
                      : ''}
                  </Text>
                  <Text style={styles.line} numberOfLines={1}>
                    {item.body}
                  </Text>
                  <Text style={styles.muted}>{relativeTime(item.at, locale)}</Text>
                </View>
              </Pressable>
            ))}
            {seller && messages > (waitingMessages ? SHOWN : 0) ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => openMessages()}
                style={({ pressed }) => [
                  styles.row,
                  styles.rowUnread,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={styles.icon}>
                  <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.primary} />
                </View>
                <View style={styles.body}>
                  <Text style={[styles.title, styles.titleUnread]}>
                    {messages === 1
                      ? say(locale, [
                          '1 message à répondre',
                          'رسالة واحدة في انتظار ردّك',
                          '1 message to answer',
                        ])
                      : say(locale, [
                          `${messages} messages à répondre`,
                          `${messages} رسائل في انتظار ردّك`,
                          `${messages} messages to answer`,
                        ])}
                  </Text>
                  <Text style={styles.line}>
                    {say(locale, [
                      'Vos clients vous ont écrit.',
                      'كتب إليك عملاؤك.',
                      'Your clients wrote to you.',
                    ])}
                  </Text>
                </View>
              </Pressable>
            ) : null}
            {entries.length === 0 && !(seller && messages > 0) ? (
              <View style={styles.empty}>
                <Ionicons name="notifications-off-outline" size={32} color={colors.muted} />
                <Text style={styles.muted}>
                  {say(locale, [
                    'Aucune notification pour le moment.',
                    'لا توجد إشعارات حاليًا.',
                    'No notifications yet.',
                  ])}
                </Text>
              </View>
            ) : null}
            {entries.map((entry) => (
              <Row
                key={
                  entry.type === 'order'
                    ? `o-${entry.item.sellerOrderId}-${entry.item.version}`
                    : `i-${entry.item.id}`
                }
                entry={entry}
                locale={locale}
                seller={seller}
                onPress={() => void choose(entry)}
              />
            ))}
          </ScrollView>
        </View>
      </Modal>
    </Center.Provider>
  );
}

function Row({
  entry,
  locale,
  seller,
  onPress,
}: {
  readonly entry: Entry;
  readonly locale: Locale;
  readonly seller: boolean;
  readonly onPress: () => void;
}) {
  const unread = entry.item.readAt === null;
  let title: string;
  let lines: string[];
  let icon: keyof typeof Ionicons.glyphMap;
  let image: string | null | undefined = null;
  if (entry.type === 'order') {
    title = notificationTitle(entry.item.status, seller, locale);
    lines = [summaryLine(entry.item, seller, locale), firstItem(entry.item, locale) ?? ''];
    icon = ORDER_ICON[toneOf(entry.item.status)];
    image = entry.item.detail?.imageUrl;
  } else {
    title = words(entry.item.title, locale);
    lines = [words(entry.item.body, locale)];
    icon = KIND_ICON[entry.item.kind] ?? 'notifications-outline';
  }
  lines = lines.filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, ...lines].join(', ')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        unread && styles.rowUnread,
        pressed && { opacity: 0.85 },
      ]}
    >
      {image ? (
        <Photo uri={imageUri(image, 'small')} style={styles.photo} />
      ) : (
        <View style={styles.icon}>
          <Ionicons name={icon} size={20} color={colors.primary} />
        </View>
      )}
      <View style={styles.body}>
        <Text style={[styles.title, unread && styles.titleUnread]}>{title}</Text>
        {lines.map((line) => (
          <Text key={line} style={styles.line} numberOfLines={2}>
            {line}
          </Text>
        ))}
      </View>
      <View style={styles.meta}>
        <Text style={styles.time}>{relativeTime(entry.at, locale)}</Text>
        {unread ? <View style={styles.dot} /> : null}
      </View>
    </Pressable>
  );
}

/** The bell for headers: the unread count, opening the popup. Nothing when signed out. */
export function NotificationBell({ color = '#fff' }: { readonly color?: string }) {
  const session = useSession();
  const { locale } = useI18n();
  const { unread, open } = useNotificationCenter();
  if (session.status !== 'signedIn' || (session.actor !== 'customer' && session.actor !== 'seller'))
    return null;
  const label = say(locale, ['Notifications', 'الإشعارات', 'Notifications']);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `${label} (${unread})` : label}
      onPress={open}
      hitSlop={10}
      style={styles.bell}
    >
      <Ionicons name="notifications-outline" size={24} color={color} />
      {unread > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(23, 28, 36, 0.45)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    maxHeight: '85%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    alignSelf: 'center',
    marginVertical: 10,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
  },
  heading: { fontSize: 18, fontWeight: '800', color: colors.ink },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 32 },
  muted: { color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  rowUnread: { backgroundColor: '#f5f8ff' },
  photo: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.surface },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '600', color: colors.ink },
  titleUnread: { fontWeight: '800' },
  line: { fontSize: 14, color: '#344054' },
  meta: { alignItems: 'flex-end', gap: 6 },
  time: { fontSize: 12, color: colors.muted },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary },
  bell: { padding: 4, marginHorizontal: 4 },
  badge: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.amber,
  },
  badgeText: { fontSize: 11, fontWeight: '800', color: colors.amberInk },
});
