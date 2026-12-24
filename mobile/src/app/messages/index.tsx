import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CloseFailed, CloseInList, useCloseThread } from '@/components/close-message';
import { useNotificationCenter } from '@/components/notification-center';
import { Text } from '@/components/text';
import { Badge, Button, Empty, LoadState, Screen, ScreenHeader, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { relativeTime, say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import type { MessageInbox } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { messageState, type MessageState } from '@/lib/waiting-messages';
import type { ShopChat } from './chat';

/** Messages (owner, 2026-12-10): one conversation per order, for customers and shops. */
export default function MessagesScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const seller = session.actor === 'seller';
  const inbox = useRequest('messages', () => session.request<MessageInbox>('/api/v1/messages'));
  // Conversations before an order (owner, 2026-12-18), for clients and shops alike.
  const chats = useRequest('shop-chats', () =>
    session.request<{ items: ShopChat[] }>('/api/v1/shop-chat'),
  );
  // « À répondre » until answered or closed, read or not (owner, 2026-12-23): shops only.
  const { waiting, closed, messages, refresh } = useNotificationCenter();
  const closing = useCloseThread();
  const [showClosed, setShowClosed] = useState(false);
  const names = new Map(waiting?.map((item) => [item.threadId, item.name]));
  const { reload } = inbox;
  const { reload: reloadChats } = chats;
  useFocusEffect(
    useCallback(() => {
      void reload();
      void reloadChats();
      void refresh();
    }, [reload, reloadChats, refresh]),
  );
  const you = `${say(locale, ['Vous', 'أنت', 'You'])} : `;
  const state = (id: string, shopWroteLast: boolean) =>
    seller ? messageState(waiting, id, shopWroteLast, closed) : null;
  const before: Row[] = (chats.data?.items ?? []).map((thread) => ({
    id: thread.id,
    kind: 'SHOP',
    title: seller ? (thread.client ?? '') : thread.shop.name,
    note: say(locale, ['Question avant commande', 'سؤال قبل الطلب', 'Before ordering']),
    body: thread.last?.body ?? null,
    mine: thread.last?.author === (seller ? 'SELLER' : 'CUSTOMER'),
    at: thread.updatedAt,
    unread: thread.unread,
    state: state(thread.id, thread.last?.author === 'SELLER'),
    open: () => router.push({ pathname: '/messages/chat', params: { thread: thread.id } }),
  }));
  const orders: Row[] = (inbox.data?.items ?? []).map((thread) => ({
    id: thread.case.id,
    kind: 'ORDER',
    title: seller
      ? `${names.get(thread.case.id) ? `${names.get(thread.case.id)} · ` : ''}${say(locale, ['Commande', 'طلب', 'Order'])} \u2066#${thread.case.sellerOrderId.slice(0, 8).toUpperCase()}\u2069`
      : thread.case.sellerName,
    note: null,
    body: thread.last.body,
    mine: thread.last.attribution === (seller ? 'SELLER' : 'CUSTOMER'),
    at: thread.last.createdAt,
    unread: thread.unread,
    state: state(thread.case.id, thread.last.attribution !== 'CUSTOMER'),
    open: () => router.push(`/messages/${thread.case.sellerOrderId}`),
  }));
  // Closed conversations leave the list; they stay readable below (owner, 2026-12-24).
  const settled = [...before, ...orders].filter((row) => row.state === 'settled');
  const list = (rows: readonly Row[]) =>
    rows.length > 0 ? (
      <View style={styles.list}>
        {rows.map((row, index) => (
          <View
            key={row.id}
            style={[
              styles.line,
              index > 0 && styles.rowLine,
              row.unread && row.state !== 'settled' && styles.rowUnread,
            ]}
          >
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${row.title}, ${row.body ?? ''}${row.unread ? `, ${say(locale, ['nouveau', 'جديد', 'new'])}` : ''}`}
              onPress={row.open}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
            >
              <View style={styles.head}>
                <Text style={[styles.title, row.unread && styles.bold]}>{row.title}</Text>
                <Text style={text.muted}>{relativeTime(row.at, locale)}</Text>
              </View>
              {row.note ? <Text style={text.muted}>{row.note}</Text> : null}
              {row.body !== null ? (
                <Text style={[styles.preview, row.unread && styles.bold]} numberOfLines={1}>
                  {row.mine ? you : ''}
                  {row.body}
                </Text>
              ) : null}
              {row.state === 'toAnswer' ? (
                <Badge
                  label={say(locale, ['À répondre', 'في انتظار ردّك', 'To answer'])}
                  tone="wait"
                />
              ) : row.state ? (
                <Badge
                  label={
                    row.state === 'answered'
                      ? say(locale, ['Répondu', 'تم الرد', 'Answered'])
                      : say(locale, ['Fermée', 'مغلقة', 'Closed'])
                  }
                  tone="good"
                />
              ) : null}
            </Pressable>
            {row.state === 'toAnswer' || row.state === 'answered' ? (
              <CloseInList
                title={row.title}
                busy={closing.busy === row.id}
                onPress={() => void closing.close({ kind: row.kind, threadId: row.id, at: row.at })}
              />
            ) : null}
          </View>
        ))}
      </View>
    ) : null;
  const open = (row: Row) => row.state !== 'settled';
  return (
    <Screen refreshing={inbox.loading && !!inbox.data} onRefresh={() => void reload()}>
      <ScreenHeader
        subtitle={say(locale, [
          'Vos conversations avec les boutiques et les clients.',
          'محادثاتك مع المتاجر والزبائن.',
          'Your conversations with shops and customers.',
        ])}
      >
        {seller && messages > 0 ? (
          <Badge
            label={say(locale, [
              `${messages} à répondre`,
              `${messages} في انتظار ردّك`,
              `${messages} to answer`,
            ])}
            tone="wait"
          />
        ) : null}
      </ScreenHeader>
      <LoadState
        loading={inbox.loading && !inbox.data}
        error={inbox.data ? undefined : inbox.error}
        onRetry={() => void reload()}
      />
      {closing.failed ? <CloseFailed /> : null}
      {list(before.filter(open))}
      {inbox.data && ![...before, ...orders].some(open) ? (
        <Empty
          icon="chatbubbles-outline"
          text={
            settled.length > 0
              ? say(locale, [
                  'Tout est réglé : aucune conversation ouverte.',
                  'كل شيء محلول: لا توجد محادثات مفتوحة.',
                  'All settled: no open conversation.',
                ])
              : say(locale, [
                  'Aucune conversation. Écrivez depuis une commande.',
                  'لا توجد محادثات. اكتب من صفحة الطلب.',
                  'No conversations. Write from an order.',
                ])
          }
        />
      ) : null}
      {list(orders.filter(open))}
      {settled.length > 0 ? (
        <>
          <Button
            label={`${say(locale, ['Conversations fermées', 'المحادثات المغلقة', 'Closed conversations'])} (${settled.length})`}
            variant="secondary"
            onPress={() => setShowClosed((now) => !now)}
          />
          {showClosed ? list(settled) : null}
        </>
      ) : null}
    </Screen>
  );
}

/** One conversation of the list, before an order or about one. */
interface Row {
  readonly id: string;
  readonly kind: 'ORDER' | 'SHOP';
  readonly title: string;
  readonly note: string | null;
  readonly body: string | null;
  readonly mine: boolean;
  readonly at: string;
  readonly unread: boolean;
  readonly state: MessageState | null;
  readonly open: () => void;
}

const styles = StyleSheet.create({
  list: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius + 4,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  line: { flexDirection: 'row', alignItems: 'center' },
  row: { flex: 1, paddingHorizontal: 14, paddingVertical: 12, gap: 4, minHeight: 64 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowUnread: { backgroundColor: '#f5f8ff' },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 15, fontWeight: '600', color: colors.ink, flex: 1 },
  preview: { fontSize: 14, color: '#344054' },
  bold: { fontWeight: '800', color: colors.ink },
});
