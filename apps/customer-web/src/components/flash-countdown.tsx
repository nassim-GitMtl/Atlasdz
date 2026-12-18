'use client';

import { useEffect, useState } from 'react';
import type { Locale } from '@/lib/i18n';
import { lang } from '@/lib/i18n';

const pad = (value: number) => String(value).padStart(2, '0');

/** Time left in a flash sale, ticking every second (hours:minutes:seconds). */
export function FlashCountdown({
  endsAt,
  locale,
}: {
  readonly endsAt: string;
  readonly locale: Locale;
}) {
  const end = Date.parse(endsAt);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  // Rendered only in the browser, so the server and the first paint agree.
  if (now === null) return null;
  const left = Math.max(0, Math.floor((end - now) / 1000));
  if (left === 0) {
    return <small className="flash-countdown">{lang(locale, 'Terminée', 'انتهى', 'Ended')}</small>;
  }
  const clock = `${Math.floor(left / 3600)}:${pad(Math.floor(left / 60) % 60)}:${pad(left % 60)}`;
  return (
    <small className="flash-countdown" role="timer">
      {lang(locale, 'se termine dans ', 'ينتهي خلال ', 'ends in ')}
      <bdi>{clock}</bdi>
    </small>
  );
}
