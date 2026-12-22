import type { StaffInboxItem, StaffInboxType } from '@atlas/contracts';
import { lang, money, type Locale } from './i18n.ts';

type Words = readonly [fr: string, ar: string, en: string];
const say = (locale: Locale, [fr, ar, en]: Words) => lang(locale, fr, ar, en);

const TITLES: Record<StaffInboxType, Words> = {
  SELLER: ['Nouvelle boutique à valider', 'متجر جديد للمراجعة', 'New shop to approve'],
  PROFILE: ['Profil de boutique modifié', 'تعديل ملف متجر', 'Shop profile change'],
  PRODUCT: ['Produit proposé', 'منتج مقترح', 'Proposed product'],
  OFFER: ['Offre à valider', 'عرض للمراجعة', 'Offer to approve'],
  PLAN: ['Abonnement à valider', 'اشتراك للمراجعة', 'Plan to approve'],
  REPORT: ['Produit signalé', 'منتج مُبلَّغ عنه', 'Reported product'],
  CONTENT: ['Contenu signalé', 'محتوى مُبلَّغ عنه', 'Reported content'],
  ESCALATION: ['Demande d’aide escaladée', 'طلب مساعدة مُصعَّد', 'Escalated help request'],
  LATE_ORDER: [
    'Commande sans réponse depuis 6 h',
    'طلب بلا رد منذ 6 ساعات',
    'Order unanswered for 6 h',
  ],
  SHOP_TICKET: ['Demande d’une boutique', 'طلب من متجر', 'Request from a shop'],
};
const REASONS: Record<string, Words> = {
  // Product proposals the team has to complete (owner, 2026-12-11).
  DESCRIPTION_HELP: ['Description à écrire', 'وصف للكتابة', 'Description to write'],
  TRANSLATION: ['Traduction à faire', 'ترجمة مطلوبة', 'Translation to do'],
  COUNTERFEIT: ['Contrefaçon', 'تقليد', 'Counterfeit'],
  PROHIBITED: ['Produit interdit', 'منتج محظور', 'Prohibited product'],
  MISLEADING: ['Trompeur', 'مضلل', 'Misleading'],
  OFFENSIVE: ['Choquant', 'مسيء', 'Offensive'],
  OTHER: ['Autre', 'أخرى', 'Other'],
  REVIEW: ['Avis', 'رأي', 'Review'],
  QUESTION: ['Question', 'سؤال', 'Question'],
  ANSWER: ['Réponse', 'رد', 'Answer'],
  SELLER: ['Boutique', 'متجر', 'Shop'],
  TO_PRO: ['Passer à Pro', 'الانتقال إلى Pro', 'Switch to Pro'],
  TO_FREE: ['Revenir au Gratuit', 'العودة إلى المجاني', 'Back to Free'],
  RETURN_REQUEST: ['Demande de retour', 'طلب إرجاع', 'Return request'],
  DELIVERY_ISSUE: ['Problème de livraison', 'مشكلة توصيل', 'Delivery issue'],
  // « Aide Atlas » topics (owner, 2026-12-22).
  ACCOUNT: ['Compte et vérification', 'الحساب والتحقق', 'Account and verification'],
  PRODUCTS: ['Produits et fiches', 'المنتجات والبطاقات', 'Products and listings'],
  ORDERS: ['Commandes et livraison', 'الطلبات والتوصيل', 'Orders and delivery'],
  PAYMENTS: ['Paiement et factures', 'الدفع والفواتير', 'Payment and bills'],
  PROBLEM: ['Signaler un problème', 'الإبلاغ عن مشكلة', 'Report a problem'],
};

export const inboxTitle = (item: StaffInboxItem, locale: Locale) =>
  say(locale, TITLES[item.type]) + (item.count && item.count > 1 ? ` (${item.count})` : '');

/** « Friteuse sans huile · Maison Plus · 12 960 DA » */
export function inboxLine(item: StaffInboxItem, locale: Locale): string {
  const title = item.title
    ? locale === 'ar'
      ? item.title.ar
      : locale === 'en'
        ? (item.title.en ?? item.title.fr)
        : item.title.fr
    : null;
  const words = item.reason ? REASONS[item.reason] : undefined;
  const reason = words ? say(locale, words) : null;
  return [
    title,
    reason,
    item.sellerName,
    item.amountMinor === null ? null : money(item.amountMinor, locale),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Where the item is handled. */
export function inboxPath(item: StaffInboxItem): string {
  switch (item.type) {
    case 'SELLER':
      return '/moderation/sellers';
    case 'PROFILE':
      return '/admin/profiles';
    case 'PRODUCT':
      return `/moderation/products/${item.id}`;
    case 'OFFER':
      return '/moderation';
    case 'PLAN':
      return '/admin/revenue';
    case 'REPORT':
      return '/admin/reports';
    case 'CONTENT':
      return '/admin/content-reports';
    case 'ESCALATION':
      return '/support';
    case 'LATE_ORDER':
      return `/admin/orders/${item.id}`;
    case 'SHOP_TICKET':
      return `/admin/help/${item.id}`;
  }
}
