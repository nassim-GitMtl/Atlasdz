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

/**
 * « Contactez-nous » (owner, 2026-12-22): a customer's conversations with the Atlas team. Signed
 * out: create an account (or sign in) first; a guest account finishes it first.
 */
export default function ContactScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const say = (fr: string, ar: string, en: string) => helpWords(locale, fr, ar, en);
  const ready = session.status === 'signedIn' && session.account?.guest !== true;
  const list = useRequest(ready ? 'contact' : null, () =>
    session.request<TeamTicketList>('/api/v1/contact'),
  );
  const reload = list.reload;
  useFocusEffect(
    useCallback(() => {
      if (ready) void reload();
    }, [ready, reload]),
  );
  return (
    <Screen refreshing={list.loading && !!list.data} onRefresh={() => void reload()}>
      <ScreenHeader
        subtitle={say(
          'Une question, un souci avec une commande, ou envie de vendre sur Atlas DZ ? Écrivez à l’équipe : on vous répond par message, ici et sur le site.',
          'سؤال، مشكلة في طلب، أو تريد البيع على أطلس؟ راسل الفريق: نردّ عليك برسالة، هنا وعلى الموقع.',
          'A question, a problem with an order, or want to sell on Atlas DZ? Write to the team: we answer by message, here and on the site.',
        )}
      />
      {session.status !== 'signedIn' ? (
        <Card>
          <Text style={text.heading}>
            {say(
              'Pour écrire, créez votre compte',
              'للكتابة، أنشئ حسابك',
              'To write, create your account',
            )}
          </Text>
          <Text style={text.body}>
            {say(
              'Il faut un compte pour garder la conversation et recevoir la réponse. Ça prend une minute.',
              'يلزم حساب للاحتفاظ بالمحادثة واستلام الردّ. يستغرق ذلك دقيقة.',
              'You need an account to keep the conversation and get the answer. It takes a minute.',
            )}
          </Text>
          <Button
            label={say(
              'Créer mon compte et écrire',
              'إنشاء حسابي والكتابة',
              'Create my account and write',
            )}
            onPress={() => router.push('/login?mode=register')}
          />
          <Button
            label={say('J’ai déjà un compte', 'لديّ حساب', 'I already have an account')}
            variant="secondary"
            onPress={() => router.push('/login')}
          />
        </Card>
      ) : !ready ? (
        <Card>
          <Text style={text.heading}>
            {say(
              'Finalisez votre compte pour écrire',
              'أكمل حسابك للكتابة',
              'Finish your account to write',
            )}
          </Text>
          <Text style={text.body}>
            {say(
              'Vous avez commandé sans compte. Choisissez un mot de passe pour garder la conversation.',
              'طلبت دون حساب. اختر كلمة مرور للاحتفاظ بالمحادثة.',
              'You ordered without an account. Choose a password to keep the conversation.',
            )}
          </Text>
          <Button
            label={say('Finaliser mon compte', 'إكمال حسابي', 'Finish my account')}
            onPress={() => router.push('/finish-account')}
          />
        </Card>
      ) : (
        <Button
          label={`+ ${say('Nouveau message', 'رسالة جديدة', 'New message')}`}
          onPress={() => router.push('/contact/new')}
        />
      )}
      <LoadState
        loading={list.loading && !list.data}
        error={list.data ? undefined : list.error}
        onRetry={() => void reload()}
      />
      {list.data && list.data.items.length === 0 ? (
        <Empty
          icon="chatbubbles-outline"
          text={say(
            'Aucune conversation pour l’instant.',
            'لا توجد محادثات بعد.',
            'No conversations yet.',
          )}
        />
      ) : null}
      {list.data?.items.map((ticket) => (
        <Pressable
          key={ticket.id}
          accessibilityRole="link"
          onPress={() => router.push(`/contact/${ticket.id}`)}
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
