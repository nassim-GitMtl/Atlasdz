import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { Text } from '@/components/text';
import { timeLeft } from '@/lib/flash';
import { say } from '@/lib/notification-copy';
import type { Locale } from '@/lib/types';

/** Time left in a flash sale (owner, 2026-12-18), ticking every second. */
export function FlashCountdown({
  endsAt,
  locale,
}: {
  readonly endsAt: string;
  readonly locale: Locale;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = timeLeft(endsAt, now);
  return (
    <Text style={styles.countdown} accessibilityRole="timer">
      {left
        ? `${say(locale, ['se termine dans', 'ينتهي خلال', 'ends in'])} ${left}`
        : say(locale, ['Terminée', 'انتهى', 'Ended'])}
    </Text>
  );
}

const styles = StyleSheet.create({
  countdown: { fontSize: 12, fontWeight: '800', color: '#b02a17', fontVariant: ['tabular-nums'] },
});
