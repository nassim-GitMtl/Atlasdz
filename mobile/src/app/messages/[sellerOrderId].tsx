import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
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
import type { SupportDetail } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

const newId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });

/** One order's conversation (owner, 2026-12-10); opening it marks it read. */
export default function ThreadScreen() {
  const { sellerOrderId } = useLocalSearchParams<{ sellerOrderId: string }>();
  const { locale } = useI18n();
  const session = useSession();
  const seller = session.actor === 'seller';
  const { refresh } = useNotificationCenter();
  const thread = useRequest(`thread:${sellerOrderId}`, () =>
    session
      .request<{ detail: SupportDetail | null }>(
        `/api/v1/support/order/${encodeURIComponent(sellerOrderId)}`,
      )
      .then((data) => data.detail),
  );
  const [body, setBody] = useState('');
  const [requestId, setRequestId] = useState(newId);
  const [sending, setSending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const caseId = thread.data?.case.id;
  const latest = thread.data?.case.version;
  const last = thread.data?.messages.at(-1);
  useEffect(() => {
    if (caseId)
      void session.request(`/api/v1/messages/${caseId}/read`, { body: {} }).catch(() => undefined);
  }, [caseId, latest, session]);

  async function send() {
    const text = body.trim();
    if (!text || sending !== null) return;
    // The message shows at once and the box empties; refused, the text comes back and a retry
    // keeps the same request id (owner, 2026-12-23).
    setSending(text);
    setBody('');
    setFailed(false);
    try {
      await session.request(`/api/v1/messages/orders/${encodeURIComponent(sellerOrderId)}`, {
        body: { requestId, body: text },
      });
      setRequestId(newId());
      await thread.reload();
      void refresh();
    } catch {
      setBody(text);
      setFailed(true);
    } finally {
      setSending(null);
    }
  }

  const other = seller
    ? say(locale, ['Client', 'الزبون', 'Customer'])
    : (thread.data?.case.sellerName ?? say(locale, ['Boutique', 'المتجر', 'Shop']));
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
        {say(locale, ['Commande', 'طلب', 'Order'])} #
        {String(sellerOrderId).slice(0, 8).toUpperCase()}
      </Text>
      <View style={styles.messages}>
        {(!thread.data || thread.data.messages.length === 0) && sending === null ? (
          <Text style={[text.muted, styles.center]}>
            {say(locale, [
              'Écrivez votre premier message.',
              'اكتب رسالتك الأولى.',
              'Write your first message.',
            ])}
          </Text>
        ) : (
          thread.data?.messages.map((message) => {
            const mine = message.attribution === (seller ? 'SELLER' : 'CUSTOMER');
            return (
              <View
                key={message.version}
                style={[
                  styles.bubble,
                  mine && styles.mine,
                  message.attribution === 'STAFF' && styles.staff,
                ]}
              >
                <Text style={styles.who}>
                  {mine
                    ? say(locale, ['Vous', 'أنت', 'You'])
                    : message.attribution === 'STAFF'
                      ? 'Atlas DZ'
                      : other}
                </Text>
                <Text style={styles.body}>{message.body}</Text>
              </View>
            );
          })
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
      {seller && caseId && last?.attribution === 'CUSTOMER' ? (
        <CloseMessage kind="ORDER" threadId={caseId} at={last.createdAt} />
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
  staff: { borderColor: '#f5c27a', backgroundColor: '#fff8ee' },
  who: { fontSize: 12, fontWeight: '700', color: colors.muted },
  body: { fontSize: 15, color: colors.ink },
  error: { color: colors.danger },
});
