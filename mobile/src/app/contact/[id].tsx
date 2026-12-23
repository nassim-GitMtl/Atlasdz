import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Photo } from '@/components/photo';
import { SendingBubble } from '@/components/sending-bubble';
import { Text } from '@/components/text';
import { Badge, Button, Field, LoadState, Screen, text } from '@/components/ui';
import { imageUri } from '@/lib/config';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { photoBytes, pickPhoto } from '@/lib/photo';
import { useSession } from '@/lib/session';
import { helpWords, ticketStatus, topicLabel } from '@/lib/team-tickets';
import { colors } from '@/lib/theme';
import type { TeamTicketDetail } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Contactez-nous »: one conversation with the Atlas team; opening it marks it read. */
export default function ContactThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { locale } = useI18n();
  const session = useSession();
  const say = (fr: string, ar: string, en: string) => helpWords(locale, fr, ar, en);
  const path = `/api/v1/contact/${encodeURIComponent(id)}`;
  const ticket = useRequest(`contact:${id}`, () => session.request<TeamTicketDetail>(path));
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState<string | null>(null);

  /** True when the work went through. */
  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setFailed(false);
    try {
      await work();
      await ticket.reload();
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  }
  // The message shows at once and the box empties; refused, the text comes back (owner,
  // 2026-12-23).
  const send = async () => {
    const message = body.trim();
    if (!message || sending !== null) return;
    setSending(message);
    setBody('');
    const sent = await run(() => session.request(`${path}/messages`, { body: { body: message } }));
    if (!sent) setBody(message);
    setSending(null);
  };
  const sendPhoto = async () => {
    const picked = await pickPhoto('library');
    if (!picked || picked === 'denied') return;
    await run(async () =>
      session.request(`${path}/photo`, {
        rawBody: await photoBytes(picked),
        contentType: 'image/jpeg',
        timeoutMs: 60_000,
      }),
    );
  };

  const data = ticket.data;
  return (
    <Screen refreshing={ticket.loading && !!data} onRefresh={() => void ticket.reload()}>
      <LoadState
        loading={ticket.loading && !data}
        error={data ? undefined : ticket.error}
        onRetry={() => void ticket.reload()}
      />
      {data ? (
        <>
          <Text style={text.heading}>{data.subject}</Text>
          <Text style={text.muted}>
            {say(
              'Quand l’équipe répond, vous recevez une notification et un email.',
              'عندما يردّ الفريق، يصلك إشعار وبريد إلكتروني.',
              'When the team answers, you get a notification and an email.',
            )}
          </Text>
          <Text style={text.muted}>{topicLabel(locale, data.topic)}</Text>
          <Badge
            label={ticketStatus(locale, data.status)}
            tone={data.status === 'ANSWERED' ? 'good' : data.status === 'OPEN' ? 'wait' : 'neutral'}
          />
          <View style={styles.messages}>
            {data.messages.map((message) => (
              <View key={message.id} style={[styles.bubble, message.mine && styles.mine]}>
                <Text style={styles.who}>
                  {message.mine
                    ? say('Vous', 'أنت', 'You')
                    : message.author === 'STAFF'
                      ? say('Équipe Atlas', 'فريق أطلس', 'Atlas team')
                      : (data.shop?.name ?? '')}
                </Text>
                {message.body ? <Text style={styles.body}>{message.body}</Text> : null}
                {message.imageUrl ? (
                  <Photo uri={imageUri(message.imageUrl)} style={styles.photo} />
                ) : null}
                <Text style={styles.when}>{formatDate(message.createdAt, locale, true)}</Text>
              </View>
            ))}
            {sending !== null ? <SendingBubble body={sending} /> : null}
          </View>
          {data.status === 'CLOSED' ? (
            <Text style={text.muted}>
              {say(
                'Conversation clôturée. Un nouveau message la rouvre.',
                'الطلب مغلق. رسالة جديدة تعيد فتحه.',
                'Conversation closed. A new message reopens it.',
              )}
            </Text>
          ) : null}
          <Field
            label={say('Votre message', 'رسالتك', 'Your message')}
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={2000}
          />
          {failed ? (
            <Text style={styles.error}>
              {say('Message non envoyé. Réessayez.', 'لم تُرسل الرسالة.', 'Not sent. Try again.')}
            </Text>
          ) : null}
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={say('Envoyer une photo', 'إرسال صورة', 'Send a photo')}
              onPress={() => void sendPhoto()}
              disabled={busy}
              style={styles.photoButton}
            >
              <Text style={text.heading}>📷</Text>
            </Pressable>
            <View style={styles.grow}>
              <Button
                label={say('Envoyer', 'إرسال', 'Send')}
                busy={busy && sending === null}
                disabled={!body.trim() || busy}
                onPress={() => void send()}
              />
            </View>
          </View>
          {data.status !== 'CLOSED' ? (
            <Button
              label={say('Clôturer la conversation', 'إغلاق المحادثة', 'Close the conversation')}
              variant="secondary"
              onPress={() => void run(() => session.request(`${path}/close`, { body: {} }))}
            />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  messages: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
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
    gap: 4,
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
  when: { fontSize: 11, color: colors.muted },
  photo: { width: 200, height: 200, borderRadius: 10 },
  photoButton: {
    width: 50,
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  error: { color: colors.danger },
});
