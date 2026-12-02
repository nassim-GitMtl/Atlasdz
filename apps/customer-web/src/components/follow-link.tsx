'use client';
import { Check, Copy } from '@phosphor-icons/react';
import { useState } from 'react';
import { lang, type Locale } from '@/lib/i18n';

/** The private follow-up link of an order placed without an email, with a copy button. */
export function FollowLink({ url, locale }: { readonly url: string; readonly locale: Locale }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <section className="follow-link" aria-labelledby="follow-link-title">
      <h2 id="follow-link-title">
        {lang(
          locale,
          'Votre lien de suivi privé',
          'رابط المتابعة الخاص بك',
          'Your private follow-up link',
        )}
      </h2>
      <p>
        {lang(
          locale,
          'Vous avez commandé sans e-mail : gardez ce lien (favori, capture d’écran ou message à vous-même) pour suivre la commande depuis n’importe quel appareil. Ne le partagez pas.',
          'طلبت بدون بريد إلكتروني: احتفظ بهذا الرابط (في المفضلة أو بلقطة شاشة أو برسالة لنفسك) لمتابعة الطلب من أي جهاز. لا تشاركه.',
          'You ordered without an email: keep this link (bookmark, screenshot or a message to yourself) to follow the order from any device. Do not share it.',
        )}
      </p>
      <div className="follow-link__row">
        <input
          readOnly
          dir="ltr"
          value={url}
          aria-label={lang(locale, 'Lien de suivi', 'رابط المتابعة', 'Follow-up link')}
          onFocus={(event) => event.currentTarget.select()}
        />
        <button type="button" className="button button--primary" onClick={copy}>
          {copied ? <Check aria-hidden="true" size={18} /> : <Copy aria-hidden="true" size={18} />}
          {copied
            ? lang(locale, 'Lien copié', 'تم نسخ الرابط', 'Link copied')
            : lang(locale, 'Copier le lien', 'نسخ الرابط', 'Copy link')}
        </button>
      </div>
    </section>
  );
}
