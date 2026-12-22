import type { Locale, TeamTicketStatus, TeamTicketTopic } from './types';
import { formatDate } from './format';

/** « Aide Atlas » words in the shop's app (owner, 2026-12-22), as in Seller Center. */
export const TEAM_TOPICS: readonly TeamTicketTopic[] = [
  'ACCOUNT',
  'PRODUCTS',
  'ORDERS',
  'PAYMENTS',
  'PROBLEM',
  'OTHER',
];

const pick = (locale: Locale, fr: string, ar: string, en: string) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;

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

/** What a customer may write to the team about (« Contactez-nous »). */
export const CONTACT_TOPICS: readonly TeamTicketTopic[] = ['ORDER', 'SHOP', 'SELL', 'OTHER'];

/** Why « Envoyer » is greyed on « Contactez-nous », or null when the message can go. */
export function contactMissing(
  locale: Locale,
  topic: TeamTicketTopic | null,
  body: string,
): string | null {
  if (!topic) return pick(locale, 'Choisissez un sujet', 'اختر موضوعًا', 'Choose a topic');
  if (body.trim().length < 5)
    return pick(
      locale,
      'Écrivez au moins 5 caractères',
      'اكتب 5 أحرف على الأقل',
      'Write at least 5 characters',
    );
  return null;
}

export const topicLabel = (locale: Locale, topic: TeamTicketTopic) =>
  pick(locale, ...TOPICS[topic]);

/** The status as the shop reads it: who has to act next. */
export const ticketStatus = (locale: Locale, status: TeamTicketStatus) =>
  status === 'CLOSED'
    ? pick(locale, 'Clôturée', 'مغلق', 'Closed')
    : status === 'ANSWERED'
      ? pick(locale, 'Réponse reçue', 'وصلك رد', 'Answer received')
      : pick(locale, 'En attente de l’équipe', 'بانتظار الفريق', 'Waiting for the team');

export const helpWords = (locale: Locale, fr: string, ar: string, en: string) =>
  pick(locale, fr, ar, en);

interface OrderLike {
  readonly sellerOrders: readonly {
    readonly id: string;
    readonly createdAt: string;
    readonly snapshot: { readonly sellerName: string };
  }[];
}

/** « Quelle commande ? »: one line per shop parcel, « #REF · date · shop », newest first (as on the site). */
export function orderChoices(orders: readonly OrderLike[], locale: Locale) {
  return orders
    .flatMap((order) => order.sellerOrders)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((sellerOrder) => ({
      id: sellerOrder.id,
      label: [
        `#${sellerOrder.id.slice(0, 8).toUpperCase()}`,
        formatDate(sellerOrder.createdAt, locale),
        sellerOrder.snapshot.sellerName,
      ].join(' · '),
    }));
}
