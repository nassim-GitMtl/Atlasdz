import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNotificationCenter } from '@/components/notification-center';
import { Text } from '@/components/text';

import { Badge, Card, Empty, LoadState, Screen, ScreenHeader, text } from '@/components/ui';
import { fill, formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import type { SupportCase } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** Help and return requests (customers open them from an order; sellers answer them). */
export default function SupportListScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const cases = useRequest('support', () =>
    session.request<{ items: SupportCase[] }>('/api/v1/support'),
  );
  // Closed by the shop (owner, 2026-12-24); empty for a customer.
  const { closed } = useNotificationCenter();
  const { reload } = cases;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  return (
    <Screen refreshing={cases.loading && !!cases.data} onRefresh={() => void reload()}>
      <ScreenHeader
        subtitle={say(locale, [
          'Vos demandes à l’équipe Atlas DZ et leurs réponses.',
          'طلباتك لفريق Atlas DZ وردودها.',
          'Your requests to the Atlas DZ team and their answers.',
        ])}
      />
      <LoadState
        loading={cases.loading && !cases.data}
        error={cases.data ? undefined : cases.error}
        onRetry={() => void reload()}
      />
      {cases.data && cases.data.items.length === 0 ? (
        <Empty icon="chatbubbles-outline" text={t.support.empty} />
      ) : null}
      {cases.data?.items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="link"
          onPress={() => router.push(`/support/${item.id}`)}
          style={({ pressed }) => pressed && { opacity: 0.85 }}
        >
          <Card>
            <View style={styles.row}>
              <Text style={[text.heading, styles.grow]}>{t.support[item.category]}</Text>
              <Badge
                label={
                  closed.includes(item.id)
                    ? say(locale, ['Fermée', 'مغلقة', 'Closed'])
                    : t.support[item.status]
                }
                tone={
                  item.status === 'RESOLVED' || closed.includes(item.id)
                    ? 'good'
                    : item.status === 'ESCALATED'
                      ? 'bad'
                      : 'wait'
                }
              />
            </View>
            <Text style={text.body}>{fill(t.support.order, { seller: item.sellerName })}</Text>
            <Text style={text.muted}>{formatDate(item.updatedAt, locale, true)}</Text>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
});
