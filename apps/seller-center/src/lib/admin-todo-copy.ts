import type { Locale } from './i18n';

/** The staff dashboard's to-do list and trends. */
export const adminTodoCopy = {
  fr: {
    todo: 'À traiter',
    nothing: 'Rien en attente.',
    queues: {
      sellers: 'Vendeurs à valider',
      products: 'Produits à valider',
      offers: 'Offres à valider',
      reports: 'Produits signalés',
      escalations: 'Demandes escaladées',
      lateOrders: 'Commandes en retard (+6 h)',
    },
    trends: 'Tendances (commandes réelles, paiement à la livraison)',
    days7: '7 jours',
    days30: '30 jours',
    orders: 'Commandes reçues',
    delivered: 'Valeur livrée',
    failed: 'Échecs de livraison',
    noRealOrders: 'Aucune commande réelle sur la période (les commandes de test ne comptent pas).',
    showTable: 'Voir les chiffres',
  },
  en: {
    todo: 'To do',
    nothing: 'Nothing waiting.',
    queues: {
      sellers: 'Sellers to approve',
      products: 'Products to approve',
      offers: 'Offers to approve',
      reports: 'Reported products',
      escalations: 'Escalated requests',
      lateOrders: 'Late orders (6 h+)',
    },
    trends: 'Trends (real cash-on-delivery orders)',
    days7: '7 days',
    days30: '30 days',
    orders: 'Orders received',
    delivered: 'Value delivered',
    failed: 'Failed deliveries',
    noRealOrders: 'No real orders in this period (test orders do not count).',
    showTable: 'Show the numbers',
  },
  ar: {
    todo: 'للمعالجة',
    nothing: 'لا شيء في الانتظار.',
    queues: {
      sellers: 'بائعون للموافقة',
      products: 'منتجات للموافقة',
      offers: 'عروض للموافقة',
      reports: 'منتجات مُبلَّغ عنها',
      escalations: 'طلبات محالة',
      lateOrders: 'طلبات متأخرة (+6 ساعات)',
    },
    trends: 'المؤشرات (طلبات حقيقية بالدفع عند الاستلام)',
    days7: '7 أيام',
    days30: '30 يومًا',
    orders: 'الطلبات المستلمة',
    delivered: 'القيمة المُسلَّمة',
    failed: 'تعذر التوصيل',
    noRealOrders: 'لا توجد طلبات حقيقية في هذه الفترة (طلبات التجربة لا تُحتسب).',
    showTable: 'عرض الأرقام',
  },
} as const satisfies Record<Locale, unknown>;

/** Where each queue is worked (staff pages). */
export const QUEUE_LINKS = {
  sellers: '/moderation/sellers',
  products: '/moderation/products',
  offers: '/moderation',
  reports: '/admin/reports',
  escalations: '/support',
  lateOrders: '/admin/orders?view=late',
} as const;
