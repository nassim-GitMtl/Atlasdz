import { lang, type Locale } from './i18n';

type Words = readonly [fr: string, ar: string, en: string];

/** Audit actions as words; an unknown action is shown as its code. */
const ACTIONS: Record<string, Words> = {
  'admin.order_viewed': ['Commande consultée', 'اطلاع على طلب', 'Order viewed'],
  'identity.admin_created': ['Administrateur créé', 'إنشاء مدير', 'Administrator created'],
  'identity.admin_granted': [
    'Accès administrateur accordé',
    'منح صلاحية المدير',
    'Administrator access granted',
  ],
  'identity.customer_registered': [
    'Compte client créé',
    'إنشاء حساب زبون',
    'Customer account created',
  ],
  'identity.email_verified': ['E-mail vérifié', 'تأكيد البريد الإلكتروني', 'Email verified'],
  'identity.guest_registered': ['Commande sans compte', 'طلب بدون حساب', 'Guest checkout'],
  'identity.login': ['Connexion', 'تسجيل الدخول', 'Sign-in'],
  'identity.password_changed': ['Mot de passe changé', 'تغيير كلمة المرور', 'Password changed'],
  'identity.password_reset': [
    'Mot de passe réinitialisé',
    'إعادة تعيين كلمة المرور',
    'Password reset',
  ],
  'identity.password_reset_requested': [
    'Réinitialisation demandée',
    'طلب إعادة التعيين',
    'Reset requested',
  ],
  'identity.seller_registered': ['Boutique inscrite', 'تسجيل متجر', 'Shop registered'],
  'identity.session_revoked': ['Déconnexion', 'تسجيل الخروج', 'Signed out'],
  'identity.staff_created': ['Membre de l’équipe créé', 'إنشاء عضو فريق', 'Team member created'],
  'identity.account_closed': ['Compte fermé', 'إغلاق حساب', 'Account closed'],
  'offer.activated': ['Offre publiée', 'نشر عرض', 'Offer published'],
  'offer.created': ['Offre créée', 'إنشاء عرض', 'Offer created'],
  'offer.updated': ['Offre modifiée', 'تعديل عرض', 'Offer updated'],
  'offer.approved': ['Offre validée', 'قبول عرض', 'Offer approved'],
  'offer.rejected': ['Offre refusée', 'رفض عرض', 'Offer rejected'],
  'product.cover_changed': [
    'Photo principale changée',
    'تغيير الصورة الرئيسية',
    'Cover photo changed',
  ],
  'product.gallery_photo_added': ['Photo ajoutée', 'إضافة صورة', 'Photo added'],
  'product.gallery_photo_removed': ['Photo retirée', 'سحب صورة', 'Photo removed'],
  'product.photo_uploaded': ['Photo envoyée', 'رفع صورة', 'Photo uploaded'],
  'product_question.hidden': ['Question masquée', 'إخفاء سؤال', 'Question hidden'],
  'product_reports.resolved': ['Signalements traités', 'معالجة البلاغات', 'Reports resolved'],
  'product_submission.changed': [
    'Fiche produit examinée ou modifiée',
    'مراجعة أو تعديل منتج',
    'Product file reviewed or changed',
  ],
  'product_submission.photo_added': [
    'Photo de proposition ajoutée',
    'إضافة صورة للمقترح',
    'Proposal photo added',
  ],
  'product_submission.photo_removed': [
    'Photo de proposition retirée',
    'سحب صورة المقترح',
    'Proposal photo removed',
  ],
  'review.replied': ['Réponse à un avis', 'رد على تقييم', 'Review answered'],
  'review.written': ['Avis publié', 'نشر تقييم', 'Review written'],
  'review.moderated': ['Avis modéré', 'إشراف على تقييم', 'Review moderated'],
  'seller.holiday_set': ['Congé de la boutique', 'عطلة المتجر', 'Shop holiday'],
  'seller.legal_updated': [
    'Identité légale mise à jour',
    'تحديث الهوية القانونية',
    'Legal identity updated',
  ],
  'seller.logo_changed': ['Logo changé', 'تغيير الشعار', 'Logo changed'],
  'seller.reviewed': ['Boutique examinée', 'مراجعة متجر', 'Shop reviewed'],
  'seller.status_changed': [
    'Statut de la boutique changé',
    'تغيير حالة المتجر',
    'Shop status changed',
  ],
  'seller.verified': ['Badge « Vérifié » accordé', 'منح شارة «موثَّق»', 'Verified badge granted'],
  'seller.team_member_invited': [
    'Membre de boutique invité',
    'دعوة عضو متجر',
    'Shop member invited',
  ],
  'seller.team_member_removed': [
    'Membre de boutique retiré',
    'إزالة عضو متجر',
    'Shop member removed',
  ],
  'seller_coupon.created': ['Code promo créé', 'إنشاء رمز تخفيض', 'Discount code created'],
  'seller_coupon.disabled': ['Code promo désactivé', 'تعطيل رمز تخفيض', 'Discount code disabled'],
  'seller_delivery.changed': [
    'Tarifs de livraison modifiés',
    'تعديل أسعار التوصيل',
    'Delivery prices changed',
  ],
  'seller_delivery.imported': [
    'Tarifs du transporteur importés',
    'استيراد أسعار شركة التوصيل',
    'Courier prices imported',
  ],
  'parcel_return.received': ['Colis récupéré', 'استرجاع طرد', 'Returned parcel collected'],
  'parcel_return.lost': ['Colis déclaré perdu', 'التصريح بفقدان طرد', 'Parcel marked lost'],
  'seller_order.tracking_changed': ['Suivi modifié', 'تعديل التتبع', 'Tracking changed'],
  'seller_order.closed': ['Commande clôturée', 'إغلاق طلب', 'Order closed'],
  'seller_order.note_added': [
    'Note ajoutée à une commande',
    'إضافة ملاحظة لطلب',
    'Order note added',
  ],
  'seller_order.progressed': ['Commande avancée', 'تقدّم طلب', 'Order moved forward'],
  'seller_order.routed': [
    'Commande transmise au vendeur',
    'تحويل طلب إلى البائع',
    'Order sent to seller',
  ],
  'staff.member_invited': ['Membre de l’équipe invité', 'دعوة عضو فريق', 'Team member invited'],
  'staff.member_removed': ['Membre de l’équipe retiré', 'إزالة عضو فريق', 'Team member removed'],
  'support.case_changed': [
    'Demande d’aide mise à jour',
    'تحديث طلب مساعدة',
    'Support request updated',
  ],
  'catalog.category_created': ['Catégorie créée', 'إنشاء فئة', 'Category created'],
  'catalog.category_updated': ['Catégorie modifiée', 'تعديل فئة', 'Category updated'],
};

const AREAS: Record<string, Words> = {
  identity: ['Connexions et comptes', 'الدخول والحسابات', 'Sign-ins and accounts'],
  product: ['Produits', 'المنتجات', 'Products'],
  offer: ['Offres', 'العروض', 'Offers'],
  seller: ['Boutiques', 'المتاجر', 'Shops'],
  seller_order: ['Commandes vendeur', 'طلبات البائع', 'Seller orders'],
  review: ['Avis', 'التقييمات', 'Reviews'],
  support: ['Aide', 'المساعدة', 'Support'],
  catalog: ['Catégories', 'الفئات', 'Categories'],
  order: ['Commandes', 'الطلبات', 'Orders'],
  user: ['Compte', 'حساب', 'Account'],
  seller_user: ['Membre de boutique', 'عضو متجر', 'Shop member'],
  product_submission: ['Fiche produit', 'ملف منتج', 'Product file'],
  support_case: ['Demande d’aide', 'طلب مساعدة', 'Support request'],
  category: ['Catégorie', 'فئة', 'Category'],
};

const words = (entry: Words | undefined, fallback: string, locale: Locale) =>
  entry ? lang(locale, entry[0], entry[1], entry[2]) : fallback;

export const auditAction = (action: string, locale: Locale) =>
  words(ACTIONS[action], action, locale);
export const auditArea = (area: string, locale: Locale) => words(AREAS[area], area, locale);

/** The icon's tone: a refusal is red, staff work blue, a shop's green, the rest grey. */
export function auditTone(action: string, outcome: string): 'bad' | 'info' | 'good' | '' {
  if (outcome !== 'SUCCEEDED') return 'bad';
  if (/^(admin|staff|identity\.(admin|staff))/.test(action)) return 'info';
  if (/^(seller|offer|product|seller_coupon|seller_delivery)\b/.test(action)) return 'good';
  return '';
}
