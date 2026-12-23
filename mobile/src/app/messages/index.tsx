import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Empty, LoadState, Screen, ScreenHeader, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { relativeTime, say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import type { MessageInbox } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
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
  const { reload } = inbox;
  const { reload: reloadChats } = chats;
  useFocusEffect(
    useCallback(() => {
      void reload();
      void reloadChats();
    }, [reload, reloadChats]),
  );
  const items = inbox.data?.items ?? [];
  const before = chats.data?.items ?? [];
  return (
    <Screen refreshing={inbox.loading && !!inbox.data} onRefresh={() => void reload()}>
      <ScreenHeader
        subtitle={say(locale, [
          'Vos conversations avec les boutiques et les clients.',
          'محادثاتك مع المتاجر والزبائن.',
          'Your conversations with shops and customers.',
        ])}
      />
      <LoadState
        loading={inbox.loading && !inbox.data}
        error={inbox.data ? undefined : inbox.error}
        onRetry={() => void reload()}
      />
      {before.length > 0 ? (
        <View style={styles.list}>
          {before.map((thread, index) => {
            const title = seller ? (thread.client ?? '') : thread.shop.name;
            const mineLast = thread.last?.author === (seller ? 'SELLER' : 'CUSTOMER');
            return (
              <Pressable
                key={thread.id}
                accessibilityRole="link"
                accessibilityLabel={`${title}, ${thread.last?.body ?? ''}${thread.unread ? `, ${say(locale, ['nouveau', 'جديد', 'new'])}` : ''}`}
                onPress={() =>
                  router.push({ pathname: '/messages/chat', params: { thread: thread.id } })
                }
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && styles.rowLine,
                  thread.unread && styles.rowUnread,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={styles.head}>
                  <Text style={[styles.title, thread.unread && styles.bold]}>{title}</Text>
                  <Text style={text.muted}>{relativeTime(thread.updatedAt, locale)}</Text>
                </View>
                <Text style={text.muted}>
                  {say(locale, ['Question avant commande', 'سؤال قبل الطلب', 'Before ordering'])}
                </Text>
                {thread.last ? (
                  <Text style={[styles.preview, thread.unread && styles.bold]} numberOfLines={1}>
                    {mineLast ? `${say(locale, ['Vous', 'أنت', 'You'])} : ` : ''}
                    {thread.last.body}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {inbox.data && items.length === 0 && before.length === 0 ? (
        <Empty
          icon="chatbubbles-outline"
          text={say(locale, [
            'Aucune conversation. Écrivez depuis une commande.',
            'لا توجد محادثات. اكتب من صفحة الطلب.',
            'No conversations. Write from an order.',
          ])}
        />
      ) : null}
      {items.length > 0 ? (
        <View style={styles.list}>
          {items.map((thread, index) => {
            const mineLast = thread.last.attribution === (seller ? 'SELLER' : 'CUSTOMER');
            const title = seller
              ? `${say(locale, ['Commande', 'طلب', 'Order'])} #${thread.case.sellerOrderId.slice(0, 8).toUpperCase()}`
              : thread.case.sellerName;
            return (
              <Pressable
                key={thread.case.id}
                accessibilityRole="link"
                accessibilityLabel={`${title}, ${thread.last.body}${thread.unread ? `, ${say(locale, ['nouveau', 'جديد', 'new'])}` : ''}`}
                onPress={() => router.push(`/messages/${thread.case.sellerOrderId}`)}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && styles.rowLine,
                  thread.unread && styles.rowUnread,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={styles.head}>
                  <Text style={[styles.title, thread.unread && styles.bold]}>{title}</Text>
                  <Text style={text.muted}>{relativeTime(thread.last.createdAt, locale)}</Text>
                </View>
                <Text style={[styles.preview, thread.unread && styles.bold]} numberOfLines={1}>
                  {mineLast ? `${say(locale, ['Vous', 'أنت', 'You'])} : ` : ''}
                  {thread.last.body}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius + 4,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  row: { paddingHorizontal: 14, paddingVertical: 12, gap: 4, minHeight: 64 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowUnread: { backgroundColor: '#f5f8ff' },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 15, fontWeight: '600', color: colors.ink, flex: 1 },
  preview: { fontSize: 14, color: '#344054' },
  bold: { fontWeight: '800', color: colors.ink },
});
