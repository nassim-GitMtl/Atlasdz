import { useState } from 'react';
import { View } from 'react-native';

import { useNotificationCenter } from '@/components/notification-center';
import { Text } from '@/components/text';
import { Button, Notice, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';

/**
 * « Fermer — c'est réglé » under a conversation the shop has to answer (owner, 2026-12-23).
 * `at` is the last message on screen: one arriving meanwhile is never hidden.
 */
export function CloseMessage({
  kind,
  threadId,
  at,
}: {
  readonly kind: 'ORDER' | 'SHOP';
  readonly threadId: string;
  readonly at: string;
}) {
  const { locale } = useI18n();
  const session = useSession();
  const center = useNotificationCenter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!center.waiting?.some((item) => item.threadId === threadId)) return null;

  async function close() {
    setBusy(true);
    setFailed(false);
    try {
      await session.request('/api/v1/seller/messages/close', { body: { kind, threadId, at } });
      await center.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 6 }}>
      <Button
        label={`✓ ${say(locale, ['Fermer — c’est réglé', 'إغلاق — تم الحل', 'Close — it is settled'])}`}
        variant="secondary"
        busy={busy}
        onPress={() => void close()}
      />
      <Text style={text.muted}>
        {say(locale, [
          'Un nouveau message du client la rouvre.',
          'رسالة جديدة من الزبون تعيد فتحها.',
          'A new message from the customer opens it again.',
        ])}
      </Text>
      {failed ? (
        <Notice tone="error">
          {say(locale, [
            'Non enregistré. Réessayez.',
            'لم يُحفظ. أعد المحاولة.',
            'Not saved. Try again.',
          ])}
        </Notice>
      ) : null}
    </View>
  );
}
