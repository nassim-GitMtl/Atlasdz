import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { Badge, Button, Card, Notice, Screen, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { fill, formatDate } from '@/lib/format';
import { useHidden } from '@/lib/hidden';
import { useI18n } from '@/lib/i18n';
import { errorMessage } from '@/lib/strings';

/** Account › Blocked and hidden: shops, hidden authors (anonymous) and the customer's reports. */
export default function BlockedScreen() {
  const { t, locale } = useI18n();
  const m = t.moderation;
  const hidden = useHidden();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const data = hidden.data;

  useEffect(() => {
    void hidden.refresh();
    // Once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const undo = (blockId: string) => {
    setBusy(blockId);
    setFailure(null);
    hidden
      .unblock(blockId)
      .catch((error: unknown) => setFailure(errorCode(error)))
      .finally(() => setBusy(null));
  };

  const nothing =
    data !== null &&
    data.sellers.length === 0 &&
    data.authors.length === 0 &&
    data.reports.length === 0;

  return (
    <Screen>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {nothing ? <Text style={text.muted}>{m.empty}</Text> : null}
      {data && data.sellers.length > 0 ? (
        <View style={styles.section}>
          <Text style={text.heading}>{m.shops}</Text>
          {data.sellers.map((shop) => (
            <Card key={shop.blockId}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.name}>{shop.name}</Text>
                  <Text style={text.muted}>
                    {fill(m.since, { date: formatDate(shop.createdAt, locale) })}
                  </Text>
                </View>
                <Button
                  label={m.unblock}
                  variant="secondary"
                  busy={busy === shop.blockId}
                  onPress={() => undo(shop.blockId)}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}
      {data && data.authors.length > 0 ? (
        <View style={styles.section}>
          <Text style={text.heading}>{m.people}</Text>
          <Text style={text.muted}>{m.peopleHint}</Text>
          {data.authors.map((author) => (
            <Card key={author.blockId}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.name}>
                    {author.source === 'REVIEW' ? m.reviewAuthor : m.questionAuthor}
                  </Text>
                  <Text style={text.muted}>{fill(m.on, { label: author.label })}</Text>
                </View>
                <Button
                  label={m.reshow}
                  variant="secondary"
                  busy={busy === author.blockId}
                  onPress={() => undo(author.blockId)}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}
      {data && data.reports.length > 0 ? (
        <View style={styles.section}>
          <Text style={text.heading}>{m.myReports}</Text>
          {data.reports.map((report, index) => (
            <Card key={`${report.kind}-${report.createdAt}-${index}`}>
              <View style={styles.row}>
                <Text style={[text.body, styles.flex]}>
                  {m[report.kind]} · {report.label}
                </Text>
                <Badge
                  label={m[report.status]}
                  tone={
                    report.status === 'REMOVED'
                      ? 'good'
                      : report.status === 'OPEN'
                        ? 'wait'
                        : 'neutral'
                  }
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700' },
});
