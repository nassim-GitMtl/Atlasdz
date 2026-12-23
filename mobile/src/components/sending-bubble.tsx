import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { colors } from '@/lib/theme';

/**
 * A message on its way, shown the moment it is sent with « Envoi… » under it (owner, 2026-12-23:
 * « every click updates the screen before the server even answers »). Same look as the chats'
 * own bubbles.
 */
export function SendingBubble({ body }: { readonly body: string }) {
  const { locale } = useI18n();
  return (
    <View style={styles.bubble}>
      <Text style={styles.who}>{say(locale, ['Vous', 'أنت', 'You'])}</Text>
      <Text style={styles.body}>{body}</Text>
      <Text style={styles.status}>{say(locale, ['Envoi…', 'جارٍ الإرسال…', 'Sending…'])}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderBottomEndRadius: 4,
    borderWidth: 1,
    borderColor: '#b9c6ff',
    backgroundColor: colors.soft,
    gap: 2,
    opacity: 0.75,
  },
  who: { fontSize: 12, fontWeight: '700', color: colors.muted },
  body: { fontSize: 15, color: colors.ink },
  status: { fontSize: 11, color: colors.muted },
});
