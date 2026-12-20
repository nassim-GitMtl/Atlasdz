import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { Checkbox, Notice } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { useRequest } from '@/lib/use-request';

/**
 * « Bons plans et nouveautés » under a fresh order (owner, 2026-12-20): one unchecked box,
 * hidden when the client is already on the list.
 */
export function DealsOptIn() {
  const { locale } = useI18n();
  const session = useSession();
  const deals = useRequest('deals', () =>
    session.request<{ enabled: boolean }>('/api/v1/account/deals'),
  );
  const [checked, setChecked] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!deals.data || (deals.data.enabled && !checked)) return null;
  const toggle = async () => {
    const next = !checked;
    setChecked(next);
    setFailed(false);
    try {
      await session.request('/api/v1/account/deals', {
        body: { enabled: next, source: 'ORDER' },
      });
    } catch {
      setChecked(!next);
      setFailed(true);
    }
  };
  return (
    <View style={styles.box}>
      <Checkbox
        checked={checked}
        label={say(locale, [
          'Recevoir les bons plans et nouveautés',
          'استلام العروض والجديد',
          'Get deals and news',
        ])}
        onToggle={() => void toggle()}
      />
      <Text style={styles.hint}>
        {say(locale, [
          'Notification et e-mail, désactivable à tout moment dans Compte.',
          'إشعار وبريد، يمكن إيقافه في أي وقت من الحساب.',
          'Notification and e-mail, turn off any time in Account.',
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

const styles = StyleSheet.create({
  box: {
    gap: 6,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  hint: { color: colors.muted, fontSize: 13 },
});
