import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { Button, Card, Field, Notice, SaveBar, Screen, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { photoBytes, pickPhoto } from '@/lib/photo';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import {
  CONTACT_TOPICS,
  contactMissing,
  helpWords,
  orderChoices,
  topicLabel,
} from '@/lib/team-tickets';
import { colors } from '@/lib/theme';
import type { CustomerOrder, TeamTicketDetail, TeamTicketTopic } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Contactez-nous »: a new message to the Atlas team (topic, optional order, message, optional photo). */
export default function NewContactScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const say = (fr: string, ar: string, en: string) => helpWords(locale, fr, ar, en);
  const [topic, setTopic] = useState<TeamTicketTopic | null>(null);
  const [sellerOrderId, setSellerOrderId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const missing = contactMissing(locale, topic, body);
  // Loaded only once « Une commande » is picked; a failed load simply hides the picker.
  const orders = useRequest(topic === 'ORDER' ? 'contact-orders' : null, () =>
    session.request<{ items: CustomerOrder[] }>('/api/v1/orders'),
  );
  const choices = orderChoices(orders.data?.items ?? [], locale);

  async function send() {
    if (missing || !topic) return;
    setBusy(true);
    setFailure(null);
    try {
      const ticket = await session.request<TeamTicketDetail>('/api/v1/contact', {
        body: {
          topic,
          body: body.trim(),
          ...(topic === 'ORDER' && sellerOrderId ? { sellerOrderId } : {}),
        },
      });
      if (photo)
        await session
          .request(`/api/v1/contact/${ticket.id}/photo`, {
            rawBody: await photoBytes(photo),
            contentType: 'image/jpeg',
            timeoutMs: 60_000,
          })
          .catch(() => undefined);
      router.replace(`/contact/${ticket.id}`);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <SaveBar>
          <Button
            label={say('Envoyer à l’équipe Atlas', 'إرسال إلى فريق أطلس', 'Send to the Atlas team')}
            busy={busy}
            disabled={missing !== null}
            why={missing}
            onPress={() => void send()}
          />
        </SaveBar>
      }
    >
      <Card>
        <Text style={text.heading}>{say('C’est à propos de…', 'الموضوع…', 'It is about…')}</Text>
        <View style={styles.wrap}>
          {CONTACT_TOPICS.map((option) => (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ selected: topic === option }}
              onPress={() => setTopic(option)}
              style={[styles.chip, topic === option && styles.chipOn]}
            >
              <Text style={[text.body, topic === option && styles.chipOnText]}>
                {topicLabel(locale, option)}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>
      {topic === 'ORDER' && choices.length > 0 ? (
        <Card>
          <Text style={text.heading}>
            {say('Quelle commande ? (facultatif)', 'أي طلب؟ (اختياري)', 'Which order? (optional)')}
          </Text>
          {[
            {
              id: null,
              label: say('Aucune en particulier', 'لا طلب محدد', 'None in particular'),
            },
            ...choices,
          ].map((choice) => (
            <Pressable
              key={choice.id ?? 'none'}
              accessibilityRole="radio"
              accessibilityState={{ selected: sellerOrderId === choice.id }}
              onPress={() => setSellerOrderId(choice.id)}
              style={[styles.row, sellerOrderId === choice.id && styles.rowOn]}
            >
              <Text style={text.body}>{choice.label}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
      <Field
        label={say('Votre message', 'رسالتك', 'Your message')}
        value={body}
        onChangeText={setBody}
        maxLength={2000}
        multiline
      />
      {photo ? <Photo uri={photo} style={styles.preview} /> : null}
      <Button
        label={
          photo
            ? say('Changer la photo', 'تغيير الصورة', 'Change the photo')
            : say(
                '📷 Ajouter une photo (facultatif)',
                '📷 إضافة صورة (اختياري)',
                '📷 Add a photo (optional)',
              )
        }
        variant="secondary"
        onPress={() =>
          void pickPhoto('library').then((picked) => {
            if (picked && picked !== 'denied') setPhoto(picked);
          })
        }
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipOnText: { color: colors.card },
  row: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  rowOn: { borderColor: colors.primary, borderWidth: 2 },
  preview: { width: 160, height: 160, borderRadius: 12 },
});
