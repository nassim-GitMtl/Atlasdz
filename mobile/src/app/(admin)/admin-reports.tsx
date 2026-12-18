import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Badge, Button, Card, Empty, LoadState, Notice, Screen, text } from '@/components/ui';
import { say, type ContentReport } from '@/lib/admin';
import { errorCode } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { useRequest } from '@/lib/use-request';

const REASONS: Record<string, readonly [string, string, string]> = {
  OFFENSIVE: ['Insultant ou haineux', 'مسيء أو يحض على الكراهية', 'Offensive or hateful'],
  FAKE: ['Faux ou trompeur', 'مزيف أو مضلل', 'Fake or misleading'],
  PRIVATE_INFO: ['Informations privées', 'معلومات خاصة', 'Private information'],
  SCAM: ['Arnaque', 'احتيال', 'Scam'],
  OTHER: ['Autre', 'آخر', 'Other'],
};
const KINDS: Record<string, readonly [string, string, string]> = {
  REVIEW: ['Avis', 'تقييم', 'Review'],
  QUESTION: ['Question', 'سؤال', 'Question'],
  ANSWER: ['Réponse', 'جواب', 'Answer'],
  SELLER: ['Boutique', 'متجر', 'Shop'],
};

/** Reported reviews, questions, messages and shops: keep them or take them down. */
export default function AdminReports() {
  const { t, locale } = useI18n();
  const session = useSession();
  const list = useRequest('admin-reports', () =>
    session.request<{ items: ContentReport[] }>('/api/v1/admin/content-reports?status=OPEN'),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const items = list.data?.items ?? [];

  async function decide(item: ContentReport, decision: 'KEEP' | 'REMOVE') {
    setBusy(item.targetId);
    setFailure(null);
    try {
      await session.request('/api/v1/admin/content-reports/decide', {
        body: { kind: item.kind, targetId: item.targetId, decision },
      });
      await list.reload();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen refreshing={list.loading} onRefresh={() => void list.reload()}>
      <LoadState
        loading={list.loading && !list.data}
        error={list.data ? undefined : list.error}
        onRetry={() => void list.reload()}
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {list.data && items.length === 0 ? (
        <Empty
          icon="shield-checkmark-outline"
          text={say(
            locale,
            'Aucun signalement ouvert.',
            'لا توجد بلاغات مفتوحة.',
            'No open reports.',
          )}
        />
      ) : null}
      {items.map((item) => {
        const reason = REASONS[item.reason];
        return (
          <Card key={`${item.kind}-${item.targetId}`}>
            <View style={styles.badges}>
              <Badge label={KINDS[item.kind] ? say(locale, ...KINDS[item.kind]!) : item.kind} />
              <Badge label={reason ? say(locale, ...reason) : item.reason} tone="bad" />
              <Badge
                label={say(
                  locale,
                  `${item.reports} signalement(s)`,
                  `${item.reports} بلاغ`,
                  `${item.reports} report(s)`,
                )}
                tone="wait"
              />
            </View>
            <Text style={text.heading}>{item.context}</Text>
            {item.text ? <Text style={text.body}>« {item.text} »</Text> : null}
            {item.details.map((detail) => (
              <Text key={detail} style={text.muted}>
                — {detail}
              </Text>
            ))}
            <Text style={text.muted}>
              {formatDate(item.firstReportedAt, locale)}
              {item.authorRemovals > 0
                ? ` · ${say(locale, 'Déjà retiré', 'أزيل سابقاً', 'Removed before')} : ${item.authorRemovals}`
                : ''}
            </Text>
            <Button
              label={say(locale, 'Retirer', 'إزالة', 'Remove')}
              variant="danger"
              busy={busy === item.targetId}
              disabled={busy !== null}
              onPress={() => void decide(item, 'REMOVE')}
            />
            <Button
              label={say(locale, 'Garder', 'إبقاء', 'Keep')}
              variant="secondary"
              disabled={busy !== null}
              onPress={() => void decide(item, 'KEEP')}
            />
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({ badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 } });
