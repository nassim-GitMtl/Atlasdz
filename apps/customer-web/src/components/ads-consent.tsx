'use client';

import { useRouter } from 'next/navigation';
import { lang, type Locale } from '@/lib/i18n';
import { ADS_COOKIE } from '@/lib/marketing';

const remember = (choice: 'yes' | 'no' | null) => {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie =
    choice === null
      ? `${ADS_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax${secure}`
      : `${ADS_COOKIE}=${choice}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
};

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
