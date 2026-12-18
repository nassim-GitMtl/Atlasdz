import { router } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { PushCard } from '@/components/push-notifications';
import { Text } from '@/components/text';
import { SpaceRow } from '@/components/space-row';
import { Badge, Button, Card, LoadState, Notice, Screen, text } from '@/components/ui';
import { say, type WhatsAppRow } from '@/lib/admin';
import { SELLER_CENTER_URL } from '@/lib/config';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useRequest } from '@/lib/use-request';

const TONE = { SENT: 'good', LOGGED: 'wait', FAILED: 'bad' } as const;

/** The WhatsApp log, the full admin on the website, and signing out. */
export default function AdminMore() {
  const { locale } = useI18n();
  const session = useSession();
  const log = useRequest('admin-whatsapp', () =>
    session.request<{ sending: boolean; items: WhatsAppRow[] }>('/api/v1/admin/whatsapp'),
  );
  const status = {
    SENT: say(locale, 'Envoyé', 'أُرسل', 'Sent'),
    LOGGED: say(locale, 'Noté seulement', 'مسجّل فقط', 'Logged only'),
    FAILED: say(locale, 'Échec', 'فشل', 'Failed'),
  };
  return (
    <Screen refreshing={log.loading} onRefresh={() => void log.reload()}>
      <SpaceRow />
      <PushCard />
      {SELLER_CENTER_URL ? (
        <Button
          label={say(
            locale,
            'Ouvrir l’admin complet (site)',
            'فتح الإدارة الكاملة (الموقع)',
            'Open the full admin (website)',
          )}
          variant="secondary"
          onPress={() => void Linking.openURL(`${SELLER_CENTER_URL}/admin`)}
        />
      ) : null}
      <Text style={text.heading}>WhatsApp</Text>
      <LoadState
        loading={log.loading && !log.data}
        error={log.data ? undefined : log.error}
        onRetry={() => void log.reload()}
      />
      {log.data ? (
        <Notice tone={log.data.sending ? 'success' : 'info'}>
          {log.data.sending
            ? say(
                locale,
                'Envoi actif : les messages partent du numéro Atlas DZ.',
                'الإرسال مفعّل: تُرسل الرسائل من رقم Atlas DZ.',
                'Sending is on: messages go from the Atlas DZ number.',
              )
            : say(
                locale,
                'Envoi coupé : les messages sont seulement notés.',
                'الإرسال متوقف: الرسائل مسجّلة فقط.',
                'Sending is off: messages are only logged.',
              )}
        </Notice>
      ) : null}
      {(log.data?.items ?? []).slice(0, 30).map((row) => (
        <Card key={row.id}>
          <View style={styles.top}>
            <Text style={text.body}>{row.template}</Text>
            <Badge label={status[row.status]} tone={TONE[row.status]} />
          </View>
          <Text style={text.muted}>
            {row.toPhone} · {formatDate(row.createdAt, locale, true)}
          </Text>
          {row.note ? <Text style={text.muted}>{row.note}</Text> : null}
        </Card>
      ))}
      <Button
        label={say(locale, 'Se déconnecter', 'تسجيل الخروج', 'Sign out')}
        variant="danger"
        onPress={() =>
          void session.signOut().then(() => {
            if (router.canDismiss()) router.dismissAll();
            router.replace('/');
          })
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
});
