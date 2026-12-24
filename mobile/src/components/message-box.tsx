import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '@/components/text';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors, gap } from '@/lib/theme';

/** Where a message is written: always under the conversation, just above the keyboard. */
export function MessageBox({
  value,
  onChange,
  onSend,
  sending,
  failed,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSend: () => void;
  readonly sending: boolean;
  readonly failed: boolean;
}) {
  const { locale, rtl } = useI18n();
  const { bottom } = useSafeAreaInsets();
  // Clients have the shop tabs under the page; shops have the edge of the screen.
  const edge = useSession().actor === 'seller' ? bottom : 0;
  const label = say(locale, ['Votre message', 'رسالتك', 'Your message']);
  const off = !value.trim() || sending;
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(10, edge) }]}>
      {failed ? (
        <Text style={styles.error} accessibilityRole="alert">
          {say(locale, [
            'Message non envoyé. Réessayez.',
            'لم تُرسل الرسالة.',
            'Not sent. Try again.',
          ])}
        </Text>
      ) : null}
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={label}
          placeholder={label}
          placeholderTextColor={colors.muted}
          value={value}
          onChangeText={onChange}
          multiline
          maxLength={2000}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={say(locale, ['Envoyer', 'إرسال', 'Send'])}
          accessibilityState={{ disabled: off }}
          disabled={off}
          onPress={onSend}
          style={({ pressed }) => [styles.send, (off || pressed) && { opacity: off ? 0.4 : 0.85 }]}
        >
          <Ionicons
            name="send"
            size={20}
            color="#fff"
            style={rtl ? { transform: [{ scaleX: -1 }] } : undefined}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    gap: 6,
    paddingHorizontal: gap,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.card,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 130,
    paddingHorizontal: 16,
    paddingTop: 13,
    paddingBottom: 13,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 24,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.page,
  },
  send: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  error: { fontSize: 14, color: colors.danger },
});
