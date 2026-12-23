import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CloseMessage } from '@/components/close-message';
import { useNotificationCenter } from '@/components/notification-center';
import { SendingBubble } from '@/components/sending-bubble';
import { Text } from '@/components/text';
import { Button, Field, LoadState, Screen, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { useRequest } from '@/lib/use-request';

/** A conversation with a shop before an order, as GET /api/v1/shop-chat/:id returns it. */
export interface ShopChat {
  readonly id: string;
  readonly shop: { readonly name: string; readonly slug: string };
  readonly client: string | null;
  readonly updatedAt: string;
  readonly last: { readonly body: string; readonly author: 'CUSTOMER' | 'SELLER' } | null;
  readonly unread: boolean;
  readonly messages?: readonly {
    readonly id: string;
    readonly mine: boolean;
    readonly body: string;
    readonly createdAt: string;
  }[];
}

/**
 * Chat with a shop before ordering (owner, 2026-12-18). Opened with `thread` (either side) or,
 * by a client, with `shop` (and `product`) from a shop or product screen; opening marks it read.
 */
export default function ShopChatScreen() {
  const params = useLocalSearchParams<{ thread?: string; shop?: string; product?: string }>();
  const { locale } = useI18n();
  const session = useSession();
  const { refresh } = useNotificationCenter();
  const [threadId, setThreadId] = useState(params.thread ?? null);
  const thread = useRequest(`shop-chat:${threadId ?? params.shop ?? ''}`, async () => {
    let id = threadId;
    if (!id && params.shop) {
      const list = await session.request<{ items: ShopChat[] }>('/api/v1/shop-chat');
      id = list.items.find((item) => item.shop.slug === params.shop)?.id ?? null;
    }
    return id ? session.request<ShopChat>(`/api/v1/shop-chat/${encodeURIComponent(id)}`) : null;
  });
  const [body, setBody] = useState('');
  const [sending, setSending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function send() {
    const text = body.trim();
    if (!text || sending !== null) return;
    // The message shows at once and the box empties; refused, the text comes back (owner,
    // 2026-12-23).
    setSending(text);
    setBody('');
    setFailed(false);
    try {
      const id = thread.data?.id ?? threadId;
      const saved = id
        ? await session.request<ShopChat>(`/api/v1/shop-chat/${encodeURIComponent(id)}`, {
            method: 'POST',
            body: { body: text },
          })
        : await session.request<ShopChat>(
            `/api/v1/shop-chat/shops/${encodeURIComponent(params.shop ?? '')}`,
            {
              method: 'POST',
              body: { body: text, ...(params.product ? { productSlug: params.product } : {}) },
            },
          );
      setThreadId(saved.id);
      await thread.reload();
      void refresh();
    } catch {
      setBody(text);
      setFailed(true);
    } finally {
      setSending(null);
    }
  }

  const seller = session.actor === 'seller';
  const other = seller
    ? (thread.data?.client ?? say(locale, ['Client', 'الزبون', 'Client']))
    : (thread.data?.shop.name ?? say(locale, ['Boutique', 'المتجر', 'Shop']));
  const messages = thread.data?.messages ?? [];
  const last = messages.at(-1);
  return (
    <Screen
      refreshing={thread.loading && thread.data !== undefined}
      onRefresh={() => void thread.reload()}
    >
      <LoadState
        loading={thread.loading && thread.data === undefined}
        error={thread.data === undefined ? thread.error : undefined}
        onRetry={() => void thread.reload()}
      />
      <Text style={text.muted}>
        {say(locale, ['Question avant commande', 'سؤال قبل الطلب', 'Question before ordering'])}
        {' · '}
        {other}
      </Text>
      <View style={styles.messages}>
        {messages.length === 0 && sending === null ? (
          <Text style={[text.muted, styles.center]}>
            {say(locale, [
              'Posez votre question avant de commander : taille, couleur, délai, livraison…',
              'اطرح سؤالك قبل الطلب: المقاس، اللون، المدة، التوصيل…',
              'Ask before ordering: size, colour, lead time, delivery…',
            ])}
          </Text>
        ) : (
          messages.map((message) => (
            <View key={message.id} style={[styles.bubble, message.mine && styles.mine]}>
              <Text style={styles.who}>
                {message.mine ? say(locale, ['Vous', 'أنت', 'You']) : other}
              </Text>
              <Text style={styles.body}>{message.body}</Text>
            </View>
          ))
        )}
        {sending !== null ? <SendingBubble body={sending} /> : null}
      </View>
      <Field
        label={say(locale, ['Votre message', 'رسالتك', 'Your message'])}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={2000}
      />
      {failed ? (
        <Text style={styles.error}>
          {say(locale, [
            'Message non envoyé. Réessayez.',
            'لم تُرسل الرسالة.',
            'Not sent. Try again.',
          ])}
        </Text>
      ) : null}
      <Button
        label={say(locale, ['Envoyer', 'إرسال', 'Send'])}
        disabled={!body.trim() || sending !== null}
        onPress={() => void send()}
      />
      {seller && thread.data && last && !last.mine ? (
        <CloseMessage kind="SHOP" threadId={thread.data.id} at={last.createdAt} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  messages: { gap: 8 },
  center: { textAlign: 'center' },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: '85%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderBottomStartRadius: 4,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    gap: 2,
  },
  mine: {
    alignSelf: 'flex-end',
    borderBottomStartRadius: 14,
    borderBottomEndRadius: 4,
    borderColor: '#b9c6ff',
    backgroundColor: colors.soft,
  },
  who: { fontSize: 12, fontWeight: '700', color: colors.muted },
  body: { fontSize: 15, color: colors.ink },
  error: { color: colors.danger },
});
