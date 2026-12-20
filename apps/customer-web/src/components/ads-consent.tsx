'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { lang, localizedHref, type Locale } from '@/lib/i18n';
import { ADS_COOKIE } from '@/lib/marketing';

const remember = (choice: 'yes' | 'no' | null) => {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie =
    choice === null
      ? `${ADS_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax${secure}`
      : `${ADS_COOKIE}=${choice}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
};

/**
 * Ad measurement notice (owner, 2026-12-20): Meta and TikTok are on by default; one bottom
 * banner on the first visit says so, with « Refuser » (stops them, fresh page) and « OK ».
 */
export function AdsConsentBanner({ locale }: { readonly locale: Locale }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const choose = (choice: 'yes' | 'no') => {
    remember(choice);
    setOpen(false);
    // Tools already loaded stop with a fresh page.
    if (choice === 'no') location.reload();
  };
  return (
    <section
      className="ads-consent"
      role="region"
      aria-label={lang(locale, 'Mesure des publicités', 'قياس الإعلانات', 'Ad measurement')}
    >
      <p>
        {lang(
          locale,
          'Nous utilisons des outils de Meta et TikTok pour mesurer nos publicités.',
          'نستعمل أدوات Meta وTikTok لقياس إعلاناتنا.',
          'We use Meta and TikTok tools to measure our ads.',
        )}{' '}
        <a href={localizedHref('/legal/confidentialite', locale)}>
          {lang(locale, 'En savoir plus', 'اعرف المزيد', 'Learn more')}
        </a>
      </p>
      <div className="ads-consent__actions">
        <button type="button" className="button button--secondary" onClick={() => choose('no')}>
          {lang(locale, 'Refuser', 'رفض', 'Refuse')}
        </button>
        <button type="button" className="button button--secondary" onClick={() => choose('yes')}>
          {lang(locale, 'OK', 'حسنًا', 'OK')}
        </button>
      </div>
    </section>
  );
}

/** Compte › Confidentialité: the current choice and a way to change it. */
export function AdsChoice({
  locale,
  choice,
}: {
  readonly locale: Locale;
  readonly choice: 'yes' | 'no' | null;
}) {
  const router = useRouter();
  return (
    <div className="whatsapp-form">
      <p>
        {choice === 'yes'
          ? lang(
              locale,
              'Mesure des publicités (Meta, TikTok) : activée.',
              'قياس الإعلانات (Meta، TikTok): مفعّل.',
              'Ad measurement (Meta, TikTok): on.',
            )
          : lang(
              locale,
              'Mesure des publicités (Meta, TikTok) : désactivée.',
              'قياس الإعلانات (Meta، TikTok): غير مفعّل.',
              'Ad measurement (Meta, TikTok): off.',
            )}
      </p>
      <button
        type="button"
        className="button button--secondary"
        onClick={() => {
          remember(choice === 'yes' ? 'no' : 'yes');
          // Tools already loaded stop with a fresh page.
          if (choice === 'yes') location.reload();
          else router.refresh();
        }}
      >
        {choice === 'yes'
          ? lang(locale, 'Refuser', 'رفض', 'Refuse')
          : lang(locale, 'Activer', 'تفعيل', 'Turn on')}
      </button>
    </div>
  );
}
