import type { RoleSpace } from '@atlas/contracts';
import type { Locale } from './i18n.ts';

type Words = readonly [fr: string, ar: string, en: string];
const pick = (locale: Locale, [fr, ar, en]: Words) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;

/** Each feature's name and what it covers, as on the menu. */
const FEATURES: Record<RoleSpace, Record<string, { name: Words; hint: Words }>> = {
  shop: {
    orders: {
      name: ['Commandes', 'الطلبات', 'Orders'],
      hint: [
        'Voir, préparer, expédier ou refuser',
        'عرض وتحضير وشحن أو رفض',
        'See, prepare, ship or refuse',
      ],
    },
    offers: {
      name: ['Offres', 'العروض', 'Offers'],
      hint: ['Prix et stock', 'الأسعار والمخزون', 'Prices and stock'],
    },
    coupons: {
      name: ['Coupons', 'القسائم', 'Coupons'],
      hint: ['Codes de réduction', 'رموز التخفيض', 'Discount codes'],
    },
    products: {
      name: ['Mes produits', 'منتجاتي', 'My products'],
      hint: ['Proposer des produits', 'اقتراح منتجات', 'Propose products'],
    },
    shop: {
      name: ['Ma boutique', 'متجري', 'My shop'],
      hint: [
        'Nom, descriptions, logo, infos légales, congés',
        'الاسم والأوصاف والشعار والمعلومات القانونية والعطل',
        'Name, descriptions, logo, legal details, holidays',
      ],
    },
    delivery: {
      name: ['Livraison', 'التوصيل', 'Delivery'],
      hint: [
        'Tarifs, transporteurs, commune d’enlèvement',
        'الأسعار وشركات التوصيل وبلدية الاستلام',
        'Prices, couriers, pickup commune',
      ],
    },
    billing: {
      name: ['Mise en avant et factures', 'الإبراز والفواتير', 'Promotion and bills'],
      hint: [
        'Abonnement, paiements, publicités',
        'الاشتراك والمدفوعات والإعلانات',
        'Plan, payments, ads',
      ],
    },
    reviews: {
      name: ['Avis et questions', 'الآراء والأسئلة', 'Reviews and questions'],
      hint: ['Répondre aux clients', 'الرد على الزبائن', 'Answer customers'],
    },
    support: {
      name: ['Aide', 'المساعدة', 'Help'],
      hint: [
        'Demandes d’aide liées aux commandes',
        'طلبات المساعدة المتعلقة بالطلبات',
        'Help requests about orders',
      ],
    },
  },
  staff: {
    dashboard: {
      name: ['Tableau de bord', 'لوحة التحكم', 'Dashboard'],
      hint: ['Chiffres et vitesse du site', 'الأرقام وسرعة الموقع', 'Figures and site speed'],
    },
    sellers: {
      name: ['Vendeurs', 'البائعون', 'Sellers'],
      hint: [
        'Demandes, fiches, profils, badge vérifié',
        'الطلبات والملفات والشارة الموثقة',
        'Applications, shop pages, profiles, verified badge',
      ],
    },
    products: {
      name: ['Produits à valider', 'منتجات للمراجعة', 'Products to approve'],
      hint: ['Produits proposés', 'المنتجات المقترحة', 'Proposed products'],
    },
    offers: {
      name: ['Offres à valider', 'عروض للمراجعة', 'Offers to approve'],
      hint: [
        'Offres et validation automatique',
        'العروض والقبول التلقائي',
        'Offers and automatic approval',
      ],
    },
    orders: {
      name: ['Commandes', 'الطلبات', 'Orders'],
      hint: [
        'Suivi des commandes et retards',
        'متابعة الطلبات والتأخير',
        'Order tracking and delays',
      ],
    },
    support: {
      name: ['Escalades', 'التصعيدات', 'Escalations'],
      hint: ['Demandes d’aide escaladées', 'طلبات المساعدة المُصعّدة', 'Escalated help requests'],
    },
    moderation: {
      name: ['Modération', 'الإشراف', 'Moderation'],
      hint: [
        'Signalements, avis, questions',
        'البلاغات والآراء والأسئلة',
        'Reports, reviews, questions',
      ],
    },
    customers: {
      name: ['Clients', 'الزبائن', 'Customers'],
      hint: ['Comptes clients', 'حسابات الزبائن', 'Customer accounts'],
    },
    catalog: {
      name: ['Catalogue', 'الكتالوج', 'Catalogue'],
      hint: [
        'Catégories, retrait d’offres et de produits',
        'الفئات وسحب العروض والمنتجات',
        'Categories, removing offers and products',
      ],
    },
    revenue: {
      name: ['Revenus', 'الإيرادات', 'Revenue'],
      hint: [
        'Factures, paiements, places publicitaires',
        'الفواتير والمدفوعات والأماكن الإعلانية',
        'Bills, payments, ad places',
      ],
    },
    delivery: {
      name: ['Livraison', 'التوصيل', 'Delivery'],
      hint: [
        'Comptes transporteurs et frais',
        'حسابات شركات التوصيل والرسوم',
        'Courier accounts and fees',
      ],
    },
    audit: {
      name: ['Journal d’audit', 'سجل التدقيق', 'Audit log'],
      hint: ['Qui a fait quoi', 'من فعل ماذا', 'Who did what'],
    },
  },
};

/** Features grouped like the menu. */
const GROUPS: Record<RoleSpace, readonly { title: Words; keys: readonly string[] }[]> = {
  shop: [
    { title: ['Ventes', 'المبيعات', 'Sales'], keys: ['orders', 'offers', 'coupons'] },
    {
      title: ['Boutique', 'المتجر', 'Shop'],
      keys: ['products', 'shop', 'delivery', 'billing'],
    },
    { title: ['Clients', 'الزبائن', 'Customers'], keys: ['reviews', 'support'] },
  ],
  staff: [
    { title: ['Tableau de bord', 'لوحة التحكم', 'Dashboard'], keys: ['dashboard'] },
    {
      title: ['À valider', 'للمراجعة', 'To approve'],
      keys: ['sellers', 'products', 'offers'],
    },
    { title: ['Support', 'الدعم', 'Support'], keys: ['orders', 'support', 'moderation'] },
    { title: ['Comptes', 'الحسابات', 'Accounts'], keys: ['customers'] },
    {
      title: ['Plateforme', 'المنصة', 'Platform'],
      keys: ['revenue', 'delivery', 'catalog', 'audit'],
    },
  ],
};

export const featureName = (space: RoleSpace, key: string, locale: Locale) =>
  FEATURES[space][key] ? pick(locale, FEATURES[space][key].name) : key;
export const featureHint = (space: RoleSpace, key: string, locale: Locale) =>
  FEATURES[space][key] ? pick(locale, FEATURES[space][key].hint) : '';
export const featureGroups = (space: RoleSpace, locale: Locale) =>
  GROUPS[space].map((group) => ({ title: pick(locale, group.title), keys: group.keys }));

/** The fixed roles' names. */
export const roleName = (
  space: RoleSpace,
  role: { kind: 'FULL' | 'DEFAULT' | 'CUSTOM'; name: string },
  locale: Locale,
) =>
  role.kind === 'FULL'
    ? pick(
        locale,
        space === 'staff'
          ? ['Administrateur', 'المسؤول', 'Administrator']
          : ['Propriétaire', 'المالك', 'Owner'],
      )
    : role.kind === 'DEFAULT'
      ? pick(
          locale,
          space === 'staff'
            ? ['Validation (par défaut)', 'المراجعة (افتراضي)', 'Approvals (default)']
            : ['Équipe (par défaut)', 'الفريق (افتراضي)', 'Team (default)'],
        )
      : role.name;
