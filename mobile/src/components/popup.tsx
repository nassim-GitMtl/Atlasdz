import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { colors } from '@/lib/theme';

/** A popup from the bottom of the screen: a cross, its content, and a way out that costs nothing. */
export function Popup({
  visible,
  title,
  body,
  decline,
  onClose,
  children,
}: {
  readonly visible: boolean;
  readonly title: string;
  readonly body?: string | undefined;
  /** The way out as a line of text; left out when the content has its own button. */
  readonly decline?: string | undefined;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const close = say(locale, ['Fermer', 'إغلاق', 'Close']);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={close} />
      <View style={[styles.sheet, { paddingBottom: 14 + insets.bottom }]} accessibilityViewIsModal>
        <View style={styles.head}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={close}
            onPress={onClose}
            style={styles.cross}
          >
            <Ionicons name="close" size={22} color={colors.ink} />
          </Pressable>
        </View>
        {body ? <Text style={styles.body}>{body}</Text> : null}
        {children}
        {decline ? (
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.decline}>
            <Text style={styles.declineText}>{decline}</Text>
          </Pressable>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(14,23,48,0.62)' },
  sheet: {
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 18,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.card,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { flex: 1, fontSize: 22, lineHeight: 29, fontWeight: '800', color: colors.ink },
  cross: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  body: { marginTop: -8, fontSize: 14, lineHeight: 21, color: '#3d4757' },
  decline: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  declineText: { fontSize: 14, fontWeight: '700', color: '#3d4757' },
});
