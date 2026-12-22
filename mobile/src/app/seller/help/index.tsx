import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { Badge, Button, Card, Empty, LoadState, Screen, ScreenHeader, text } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { helpWords, ticketStatus, topicLabel } from '@/lib/team-tickets';
import { colors } from '@/lib/theme';
import type { TeamTicketList } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Aide Atlas » (owner, 2026-12-22): the shop's requests to the Atlas team. */
export default function HelpScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const say = (fr: string, ar: string, en: string) => helpWords(locale, fr, ar, en);
  const list = useRequest('team-tickets', () =>
    session.request<TeamTicketList>('/api/v1/seller/team-tickets'),
  );
  const reload = list.reload;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  return (
    <Screen refreshing={list.loading && !!list.data} onRefresh={() => void reload()}>
      <ScreenHeader
        subtitle={say(
          'Une question, un problème ? Écrivez à l’équipe Atlas : elle vous répond ici et par email.',
          'سؤال أو مشكلة؟ راسل فريق أطلس: يردّ عليك هنا وبالبريد الإلكتروني.',
          'A question or a problem? Write to the Atlas team: it answers here and by email.',
        )}
      />
      <Button
        label={`+ ${say('Nouvelle demande', 'طلب جديد', 'New request')}`}
        onPress={() => router.push('/seller/help/new')}
      />
      <LoadState
        loading={list.loading && !list.data}
        error={list.data ? undefined : list.error}
        onRetry={() => void reload()}
      />
      {list.data && list.data.items.length === 0 ? (
        <Empty
          icon="chatbubbles-outline"
          text={say('Aucune demande pour l’instant.', 'لا توجد طلبات بعد.', 'No requests yet.')}
        />
      ) : null}
      {list.data?.items.map((ticket) => (
        <Pressable
          key={ticket.id}
          accessibilityRole="link"
          onPress={() => router.push(`/seller/help/${ticket.id}`)}
          style={({ pressed }) => pressed && { opacity: 0.85 }}
        >
          <Card>
            <View style={styles.row}>
              {ticket.unread ? <View style={styles.dot} /> : null}
              <Text style={[text.heading, styles.grow]} numberOfLines={1}>
                {ticket.subject}
              </Text>
            </View>
            <Text style={text.muted}>
              {topicLabel(locale, ticket.topic)} · {formatDate(ticket.updatedAt, locale, true)}
            </Text>
            {ticket.last ? (
              <Text style={text.body} numberOfLines={1}>
                {ticket.last.body ?? `📷 ${say('Photo', 'صورة', 'Photo')}`}
              </Text>
            ) : null}
            <Badge
              label={ticketStatus(locale, ticket.status)}
              tone={
                ticket.status === 'ANSWERED'
                  ? 'good'
                  : ticket.status === 'OPEN'
                    ? 'wait'
                    : 'neutral'
              }
            />
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
});
