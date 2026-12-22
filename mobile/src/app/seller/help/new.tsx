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
import { helpWords, TEAM_TOPICS, topicLabel } from '@/lib/team-tickets';
import { colors } from '@/lib/theme';
import type { TeamTicketDetail, TeamTicketTopic } from '@/lib/types';

/** « Nouvelle demande » to the Atlas team: topic, title, message and an optional photo. */
export default function NewHelpScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const say = (fr: string, ar: string, en: string) => helpWords(locale, fr, ar, en);
  const [topic, setTopic] = useState<TeamTicketTopic | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const missing = !topic
    ? say('Choisissez un sujet', 'اختر موضوعًا', 'Choose a topic')
    : subject.trim().length < 3
      ? say('Titre (3 caractères min.)', 'العنوان (3 أحرف على الأقل)', 'Title (3+ characters)')
      : !body.trim()
        ? say('Écrivez votre message', 'اكتب رسالتك', 'Write your message')
        : null;

  async function send() {
    if (missing || !topic) return;
    setBusy(true);
    setFailure(null);
    try {
      const ticket = await session.request<TeamTicketDetail>('/api/v1/seller/team-tickets', {
        body: { topic, subject: subject.trim(), body: body.trim() },
      });
      if (photo)
        await session
          .request(`/api/v1/seller/team-tickets/${ticket.id}/photo`, {
            rawBody: await photoBytes(photo),
            contentType: 'image/jpeg',
            timeoutMs: 60_000,
          })
          .catch(() => undefined);
      router.replace(`/seller/help/${ticket.id}`);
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
            label={say('Envoyer', 'إرسال', 'Send')}
            busy={busy}
            disabled={missing !== null}
            why={missing}
            onPress={() => void send()}
          />
        </SaveBar>
      }
    >
      <Card>
        <Text style={text.heading}>{say('Sujet', 'الموضوع', 'Topic')}</Text>
        <View style={styles.wrap}>
          {TEAM_TOPICS.map((option) => (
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
      <Field
        label={say('Titre', 'العنوان', 'Title')}
        value={subject}
        onChangeText={setSubject}
        maxLength={120}
      />
      <Field
        label={say('Message', 'الرسالة', 'Message')}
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
  preview: { width: 160, height: 160, borderRadius: 12 },
});
