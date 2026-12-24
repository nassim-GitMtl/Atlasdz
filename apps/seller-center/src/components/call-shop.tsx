import { lang, money, type Locale } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { shopChatLink, whatsappNumber } from '@/lib/whatsapp';

/**
 * A shop that has not answered an order (owner, 2026-12-24): the team calls it or writes, with the
 * message ready, before the order expires.
 */
export function CallShop({
  phone,
  email,
  order,
  origin,
  locale,
}: {
  readonly phone: string | null | undefined;
  readonly email?: string | null | undefined;
  readonly order: {
    readonly id: string;
    readonly totalMinor: number;
    readonly acceptanceDeadline: string;
  };
  readonly origin: string;
  readonly locale: Locale;
}) {
  const until = orderDate(order.acceptanceDeadline, 'fr');
  // To the shop, in French as every message the team sends.
  const message = `Bonjour, une commande de ${money(order.totalMinor, 'fr')} vous attend sur Atlas DZ (#${order.id.slice(0, 8).toUpperCase()}). Répondez avant le ${until}, sinon elle sera annulée : ${origin}/orders/${order.id}`;
  const number = phone ? whatsappNumber(phone) : null;
  return (
    <span className="call-shop">
      {phone && (
        <a className="button small" href={`tel:+${phone.replace(/\D/g, '').replace(/^0/, '213')}`}>
          {lang(locale, 'Appeler la boutique', 'اتصل بالمتجر', 'Call the shop')}
        </a>
      )}
      {number && (
        <a
          className="button secondary small"
          href={shopChatLink(number, message)}
          target="_blank"
          rel="noopener noreferrer"
        >
          WhatsApp
        </a>
      )}
      {!phone && (
        <small className="muted">
          {lang(locale, 'Aucun téléphone enregistré', 'لا يوجد هاتف مسجل', 'No phone saved')}
        </small>
      )}
      {!number && email && (
        <a
          className="button secondary small"
          href={`mailto:${email}?subject=${encodeURIComponent('Atlas DZ — une commande vous attend')}&body=${encodeURIComponent(message)}`}
        >
          {lang(locale, 'Écrire un e-mail', 'إرسال بريد', 'Send an e-mail')}
        </a>
      )}
    </span>
  );
}
