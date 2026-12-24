'use client';

import type { TrackingLink } from '@atlas/contracts';
import { useState } from 'react';
import { lang, type Locale } from '@/lib/i18n';

/** « Suivre mon colis » (owner, 2026-12-24): the carrier's own site, in a new tab. */
export function TrackParcel({
  link,
  number,
  locale,
}: {
  readonly link: TrackingLink;
  readonly number: string;
  readonly locale: Locale;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="track-parcel">
      <a className="button" href={link.url} target="_blank" rel="noopener noreferrer">
        {lang(locale, 'Suivre mon colis', 'تتبع طردي', 'Track my parcel')}
      </a>
      {!link.direct && (
        <>
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              void navigator.clipboard.writeText(number).then(
                () => setCopied(true),
                () => undefined,
              )
            }
          >
            <span aria-live="polite">
              {copied
                ? lang(locale, 'Numéro copié ✓', 'تم نسخ الرقم ✓', 'Number copied ✓')
                : lang(locale, 'Copier le numéro', 'نسخ الرقم', 'Copy number')}
            </span>
          </button>
          <small className="muted">
            {lang(
              locale,
              'Copiez le numéro et collez-le sur le site du transporteur.',
              'انسخ الرقم وألصقه في موقع شركة التوصيل.',
              'Copy the number and paste it on the carrier’s website.',
            )}
          </small>
        </>
      )}
    </div>
  );
}
