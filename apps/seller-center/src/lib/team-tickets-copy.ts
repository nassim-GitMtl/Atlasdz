import type { TeamTicket, TeamTicketStatus, TeamTicketTopic } from '@atlas/contracts';
import { lang, type Locale } from './i18n.ts';

/** « Aide Atlas » words (owner, 2026-12-22). */
export const TEAM_TOPICS: readonly TeamTicketTopic[] = [
  'ACCOUNT',
  'PRODUCTS',
  'ORDERS',
  'PAYMENTS',
  'PROBLEM',
  'OTHER',
];

const TOPICS: Record<TeamTicketTopic, readonly [string, string, string]> = {
  ACCOUNT: ['Compte et vérification', 'الحساب والتحقق', 'Account and verification'],
  PRODUCTS: ['Produits et fiches', 'المنتجات والبطاقات', 'Products and listings'],
  ORDERS: ['Commandes et livraison', 'الطلبات والتوصيل', 'Orders and delivery'],
  PAYMENTS: ['Paiement et factures', 'الدفع والفواتير', 'Payment and bills'],
  PROBLEM: ['Signaler un problème', 'الإبلاغ عن مشكلة', 'Report a problem'],
  OTHER: ['Autre', 'أخرى', 'Other'],
  // A customer's « Contactez-nous » (owner, 2026-12-22).
  ORDER: ['Une commande', 'طلب', 'An order'],
  SHOP: ['Une boutique', 'متجر', 'A shop'],
  SELL: ['Vendre sur Atlas DZ', 'البيع على أطلس', 'Selling on Atlas DZ'],
};

/** Who wrote: the shop's name, or the customer (email or phone) with their order count. */
export function requester(locale: Locale, ticket: Pick<TeamTicket, 'shop' | 'customer'>): string {
  if (ticket.shop) return ticket.shop.name;
  const customer = ticket.customer;
  if (!customer) return '';
  const n = customer.orders;
  return [
    lang(locale, 'Client', 'زبون', 'Customer'),
    customer.label,
    lang(locale, `${n} commande${n > 1 ? 's' : ''}`, `${n} طلب`, `${n} order${n === 1 ? '' : 's'}`),
  ].join(' · ');
}

export const topicLabel = (locale: Locale, topic: TeamTicketTopic) => {
  const [fr, ar, en] = TOPICS[topic];
  return lang(locale, fr, ar, en);
};

/** The status as each side reads it: who has to act next. */
export function statusLabel(locale: Locale, status: TeamTicketStatus, staff: boolean) {
  if (status === 'CLOSED') return lang(locale, 'Clôturée', 'مغلق', 'Closed');
  if (status === 'ANSWERED')
    return staff
      ? lang(locale, 'Répondu', 'تم الرد', 'Answered')
      : lang(locale, 'Réponse reçue', 'وصلك رد', 'Answer received');
  return staff
    ? lang(locale, 'À traiter', 'بانتظار المعالجة', 'To handle')
    : lang(locale, 'En attente de l’équipe', 'بانتظار الفريق', 'Waiting for the team');
}

export const statusTone = (status: TeamTicketStatus, staff: boolean) =>
  status === 'CLOSED' ? 'good' : (status === 'OPEN') === staff ? 'action' : 'wait';

export const ticketWhen = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleString(locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    timeZone: 'Africa/Algiers',
  });
