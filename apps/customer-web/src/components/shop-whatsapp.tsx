import { WhatsappLogo } from '@phosphor-icons/react/dist/ssr';
import { lang, type Locale } from '@/lib/i18n';

/**
 * « Écrire sur WhatsApp »: opens the shop's own WhatsApp (owner, 2026-12-11), with an optional
 * first line the customer can edit before sending. Nothing is sent by Atlas DZ.
 */
/** Off for now (owner, 2026-12-20): clients write to shops in Atlas DZ's own messages. */
const CLIENT_WHATSAPP: boolean = false;

export function ShopWhatsapp({
  number,
  locale,
  message,
  className = 'button button--secondary',
}: {
  readonly number: string | null | undefined;
  readonly locale: Locale;
  readonly message?: string;
  readonly className?: string;
}) {
  if (!CLIENT_WHATSAPP || !number || !/^213[5-7][0-9]{8}$/.test(number)) return null;
  const href = `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
  return (
    <a
      className={`${className} shop-whatsapp`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      <WhatsappLogo aria-hidden="true" size={18} weight="fill" />
      {lang(locale, 'Écrire sur WhatsApp', 'راسلنا عبر واتساب', 'Write on WhatsApp')}
    </a>
  );
}
