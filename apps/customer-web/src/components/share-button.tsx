'use client';
import { FacebookLogo, ShareNetwork, WhatsappLogo } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { lang, type Locale } from '@/lib/i18n';
import { shareTargets } from '@/lib/share-meta';

/**
 * Shares a page: the phone share sheet (or a copied link where it is missing), and direct
 * WhatsApp and Facebook links. `path` is the page's canonical path with its language; the
 * public origin comes from the server, or from the browser when it is not configured.
 */
export function ShareButton({
  title,
  locale,
  path,
  origin,
}: {
  readonly title: string;
  readonly locale: Locale;
  readonly path: string;
  readonly origin?: string | undefined;
}) {
  const [copied, setCopied] = useState(false);
  const [base, setBase] = useState(origin ?? '');
  useEffect(() => {
    if (!base) setBase(window.location.origin);
  }, [base]);
  const url = `${base}${path}`;
  const targets = shareTargets(url, title);
  return (
    <div className="share-bar">
      <button
        type="button"
        className="share-button"
        onClick={async () => {
          try {
            if (navigator.share) await navigator.share({ title, url });
            else {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            }
          } catch {
            // Share sheet dismissed, or clipboard refused: nothing to do.
          }
        }}
      >
        <ShareNetwork aria-hidden="true" size={18} />
        {lang(locale, 'Partager', 'مشاركة', 'Share')}
      </button>
      {base && (
        <>
          <a
            className="share-button"
            href={targets.whatsapp}
            aria-label={lang(
              locale,
              'Partager sur WhatsApp',
              'مشاركة عبر واتساب',
              'Share on WhatsApp',
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsappLogo aria-hidden="true" size={18} />
            WhatsApp
          </a>
          <a
            className="share-button"
            href={targets.facebook}
            aria-label={lang(
              locale,
              'Partager sur Facebook',
              'مشاركة عبر فيسبوك',
              'Share on Facebook',
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            <FacebookLogo aria-hidden="true" size={18} />
            Facebook
          </a>
        </>
      )}
      {copied && (
        <span role="status" className="share-copied">
          {lang(locale, 'Lien copié.', 'تم نسخ الرابط.', 'Link copied.')}
        </span>
      )}
    </div>
  );
}
