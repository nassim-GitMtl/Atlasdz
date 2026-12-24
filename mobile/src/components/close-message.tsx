import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useNotificationCenter } from '@/components/notification-center';
import { Text } from '@/components/text';
import { Button, Notice, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

interface Thread {
  readonly kind: 'ORDER' | 'SHOP' | 'QUESTION';
  readonly threadId: string;
  /** The last message on screen: one arriving meanwhile is never hidden. */
  readonly at: string;
}

/** Closes a conversation for the shop; a new message opens it again by itself. */
export function useCloseThread() {
  const session = useSession();
  const { refresh } = useNotificationCenter();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  async function close({ kind, threadId, at }: Thread): Promise<boolean> {
    setBusy(threadId);
    setFailed(false);
    try {
      await session.request('/api/v1/seller/messages/close', { body: { kind, threadId, at } });
      await refresh();
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(null);
    }
  }
  return { busy, failed, close };
}

export function CloseFailed() {
  const { locale } = useI18n();
  return (
    <Notice tone="error">
      {say(locale, [
        'Non enregistré. Réessayez.',
        'لم يُحفظ. أعد المحاولة.',
        'Not saved. Try again.',
      ])}
    </Notice>
  );
}

/**
 * « Fermer — c'est réglé » under a shop's conversation (owner, 2026-12-23), answered or not
 * (2026-12-24).
 */
export function CloseMessage(thread: Thread) {
  const { locale } = useI18n();
  const center = useNotificationCenter();
  const { busy, failed, close } = useCloseThread();
  if (!center.waiting) return null;
  if (center.closed.includes(thread.threadId))
    return (
      <Notice tone="success">
        {say(locale, [
          'Conversation fermée. Un nouveau message la rouvre.',
          'المحادثة مغلقة. رسالة جديدة تعيد فتحها.',
          'Conversation closed. A new message opens it again.',
        ])}
      </Notice>
    );
  return (
    <View style={styles.block}>
      <Button
        label={`✓ ${say(locale, ['Fermer — c’est réglé', 'إغلاق — تم الحل', 'Close — it is settled'])}`}
        variant="secondary"
        busy={busy !== null}
        onPress={() => void close(thread)}
      />
      <Text style={text.muted}>
        {say(locale, [
          'Un nouveau message la rouvre.',
          'رسالة جديدة تعيد فتحها.',
          'A new message opens it again.',
        ])}
      </Text>
      {failed ? <CloseFailed /> : null}
    </View>
  );
}

/** « ✓ Fermer » straight from the list, without opening the conversation. */
export function CloseInList({
  title,
  busy,
  onPress,
}: {
  readonly title: string;
  readonly busy: boolean;
  readonly onPress: () => void;
}) {
  const { locale } = useI18n();
  const label = say(locale, ['Fermer', 'إغلاق', 'Close']);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${title}`}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.close, pressed && { opacity: 0.7 }]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Ionicons name="checkmark" size={18} color={colors.primary} />
      )}
      <Text style={styles.closeText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { gap: 6 },
  close: {
    minHeight: 44,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  closeText: { fontSize: 14, fontWeight: '700', color: colors.primary },
});
