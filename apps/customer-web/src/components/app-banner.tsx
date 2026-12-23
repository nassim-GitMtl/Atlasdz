'use client';

import { useEffect, useState } from 'react';
import { lang, type Locale } from '@/lib/i18n';
import { ANDROID_PACKAGE } from '@/lib/app-links';

const DISMISSED = 'atlas.appBanner.closedAt';
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

/**
 * « Ouvrir dans l'app » on Android phones (owner, 2026-12-20), once the app is on Google Play:
 * opens this same page in the app, or Google Play when it is not installed. Closing it hides it
 * for 30 days. iPhones get Safari's own banner instead (layout metadata).
 */
export function AppBanner({
  locale,
  playUrl,
}: {
  readonly locale: Locale;
  readonly playUrl: string;
}) {
  const [intent, setIntent] = useState<string | null>(null);
  useEffect(() => {
    if (!/Android/i.test(navigator.userAgent)) return;
    try {
      const closed = Number(localStorage.getItem(DISMISSED) ?? 0);
      if (Date.now() - closed < THIRTY_DAYS) return;
    } catch {
      // Private mode: show it.
    }
    const here = new URL(location.href);
    const timer = setTimeout(
      () =>
        setIntent(
          `intent://${here.host}${here.pathname}${here.search}#Intent;scheme=https;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(playUrl)};end`,
        ),
      0,
    );
    return () => clearTimeout(timer);
  }, [playUrl]);
  if (intent === null) return null;
  return (
    <div className="app-banner" role="region" aria-label="atlas dz app">
      <button
        type="button"
        className="app-banner__close"
        aria-label={lang(locale, 'Fermer', 'إغلاق', 'Close')}
        onClick={() => {
          try {
            localStorage.setItem(DISMISSED, String(Date.now()));
          } catch {
            // Private mode: closed for this page only.
          }
          setIntent(null);
        }}
      >
        ×
      </button>
      <img loading="eager" src="/icons/icon-192.png" alt="" width={36} height={36} />
      <p>
        <strong>atlas dz</strong>
        <span>
          {lang(
            locale,
            'Commandez plus vite avec l’app',
            'اطلب بسرعة أكبر عبر التطبيق',
            'Order faster with the app',
          )}
        </span>
      </p>
      <a className="app-banner__open" href={intent}>
        {lang(locale, 'Ouvrir', 'فتح', 'Open')}
      </a>
    </div>
  );
}
