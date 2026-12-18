import type { Locale } from './types';

/** Admin screens in the app (owner, 2026-12-18): their words in French, Arabic and English. */
export const say = (locale: Locale, fr: string, ar: string, en: string) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;

/** A pending shop application, as GET /api/v1/admin/sellers returns it. */
export interface ShopApplication {
  readonly sellerId: string;
  readonly slug: string;
  readonly name: string;
  readonly descriptionFr: string;
  readonly descriptionAr: string;
  readonly email: string;
  readonly createdAt: string;
  readonly legal?: {
    readonly legalName?: string;
    readonly registerKind?: string;
    readonly registerNumber?: string;
    readonly taxId?: string;
    readonly address?: string;
  } | null;
}

/** One order of the orders desk (GET /api/v1/admin/orders). */
export interface AdminOrderRow {
  readonly sellerOrderId: string;
  readonly orderId: string;
  readonly status: string;
  readonly createdAt: string;
  readonly late: boolean;
  readonly totalMinor: number;
  readonly seller: { readonly id: string; readonly name: string };
  readonly buyer: {
    readonly email: string | null;
    readonly name: string | null;
    readonly phone: string | null;
  };
  readonly live: boolean;
}

/** A reported text or shop (GET /api/v1/admin/content-reports). */
export interface ContentReport {
  readonly kind: string;
  readonly targetId: string;
  readonly context: string;
  readonly text: string;
  readonly reason: string;
  readonly details: readonly string[];
  readonly reports: number;
  readonly firstReportedAt: string;
  readonly authorRemovals: number;
}

/** A WhatsApp message of the log (GET /api/v1/admin/whatsapp). */
export interface WhatsAppRow {
  readonly id: string;
  readonly toPhone: string;
  readonly template: string;
  readonly status: 'LOGGED' | 'SENT' | 'FAILED';
  readonly note: string | null;
  readonly createdAt: string;
}

/** « 1A2B3C4D »: the reference staff and shops read on an order. */
export const orderRef = (id: string) => id.slice(0, 8).toUpperCase();

const STATUS: Record<string, readonly [string, string, string]> = {
  AWAITING_SELLER: ['À accepter', 'بانتظار القبول', 'To accept'],
  ACCEPTED: ['Acceptée', 'مقبول', 'Accepted'],
  PREPARING: ['En préparation', 'قيد التحضير', 'Preparing'],
  SHIPPED: ['Expédiée', 'تم الشحن', 'Shipped'],
  DELIVERY_REPORTED: ['Livraison signalée', 'تم الإبلاغ عن التسليم', 'Delivery reported'],
  DELIVERED: ['Livrée', 'تم التسليم', 'Delivered'],
  DELIVERY_FAILED: ['Échec de livraison', 'فشل التسليم', 'Delivery failed'],
  REJECTED: ['Refusée', 'مرفوض', 'Rejected'],
  CANCELLED: ['Annulée', 'ملغى', 'Cancelled'],
  EXPIRED: ['Expirée', 'منتهي', 'Expired'],
};
export const orderStatus = (status: string, locale: Locale) => {
  const words = STATUS[status];
  return words ? say(locale, ...words) : status;
};
