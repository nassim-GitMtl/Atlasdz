import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DayField } from '@/components/day-field';
import { Text } from '@/components/text';
import { Button, Card, Notice, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { addDays } from '@/lib/calendar';
import { endOfDay } from '@/lib/coupons';
import { dayText, fill, formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { algiersDay } from '@/lib/promotion';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';

const PRESETS = [3, 7, 14, 30] as const;

/** Holiday mode: every offer hidden until a date, back on its own afterwards. */
export function HolidayCard() {
  const { t, locale } = useI18n();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [day, setDay] = useState('');
  const today = algiersDay(new Date().toISOString());
  // From the account the session already holds: the card renders with the screen, so nothing
  // below it moves when it appears (a moving button can catch a tap meant for another).
  const until = session.seller?.holidayUntil ?? null;

  async function set(last: string | null) {
    setBusy(true);
    setFailure(null);
    try {
      const end = last === null ? null : endOfDay(last);
      await session.request('/api/v1/seller/account/holiday', { body: { until: end } });
      await session.refreshAccount();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  if (session.seller?.status !== 'APPROVED') return null;
  return (
    <Card>
      <Text style={text.heading}>{t.seller.holidayTitle}</Text>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {until ? (
        <>
          <Notice tone="info">
            {fill(t.seller.holidayOn, { date: formatDate(until, locale) })}
          </Notice>
          <Button label={t.seller.holidayReopen} busy={busy} onPress={() => void set(null)} />
        </>
      ) : (
        <>
          <Text style={text.muted}>{t.seller.holidayNote}</Text>
          <View style={styles.presets}>
            {PRESETS.map((days) => (
              <View key={days} style={styles.preset}>
                <Button
                  label={fill(t.seller.holidayDays, { n: days })}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => void set(addDays(today, days))}
                />
              </View>
            ))}
          </View>
          <DayField
            label={say(locale, [
              'Ou fermée jusqu’au (inclus)',
              'أو مغلق حتى يوم (ضمنًا)',
              'Or closed until (included)',
            ])}
            value={day}
            min={addDays(today, 1)}
            max={addDays(today, 59)}
            onChange={setDay}
          />
          {day ? (
            <Button
              label={say(locale, [
                `Fermer jusqu’au ${dayText(day, locale)}`,
                `إغلاق حتى ${dayText(day, locale)}`,
                `Close until ${dayText(day, locale)}`,
              ])}
              busy={busy}
              onPress={() => void set(day)}
            />
          ) : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { flexGrow: 1, flexBasis: '45%' },
});
