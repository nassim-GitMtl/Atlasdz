import { formatMoney } from './format';
import type { Locale, OrderNotification } from './types';

type Words = readonly [fr: string, ar: string, en: string];
export const say = (locale: Locale, [fr, ar, en]: Words) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;
type Status = OrderNotification['status'];

/** What happened, in the customer's words. */
const CUSTOMER: Record<Status, Words> = {
  AWAITING_SELLER: [
    'Commande envoyée à la boutique',
    'أُرسل الطلب إلى المتجر',
    'Order sent to the shop',
  ],
  ACCEPTED: [
    'Commande acceptée par la boutique',
    'قبل المتجر طلبك',
    'The shop accepted your order',
  ],
  PREPARING: [
    'Votre commande est en préparation',
    'طلبك قيد التحضير',
    'Your order is being prepared',
  ],
  SHIPPED: ['Votre commande est expédiée', 'تم شحن طلبك', 'Your order has shipped'],
  DELIVERY_REPORTED: [
    'Livraison annoncée : confirmez la réception',
    'أُعلن التسليم: أكّد الاستلام',
    'Delivery reported: confirm you received it',
  ],
  DELIVERED: ['Livrée : donnez votre avis', 'تم التسليم: شاركنا رأيك', 'Delivered: leave a review'],
  DELIVERY_FAILED: ['Échec de livraison', 'فشل التوصيل', 'Delivery failed'],
  REJECTED: ['Commande refusée par la boutique', 'رفض المتجر الطلب', 'The shop refused the order'],
  CANCELLED: ['Commande annulée', 'أُلغي الطلب', 'Order cancelled'],
  EXPIRED: [
    'La boutique n’a pas répondu à temps',
    'لم يرد المتجر في الوقت المحدد',
    'The shop did not answer in time',
  ],
};
/** What happened, in the shop's words (as in the Seller Center). */
const SELLER: Record<Status, Words> = {
  AWAITING_SELLER: [
    'Nouvelle commande à accepter',
    'طلب جديد بانتظار قبولك',
    'New order to accept',
  ],
  ACCEPTED: ['Commande acceptée', 'تم قبول الطلب', 'Order accepted'],
  PREPARING: ['Commande en préparation', 'الطلب قيد التحضير', 'Order being prepared'],
  SHIPPED: ['Commande expédiée', 'تم شحن الطلب', 'Order shipped'],
  DELIVERY_REPORTED: ['Livraison déclarée', 'تم التصريح بالتسليم', 'Delivery reported'],
  DELIVERED: [
    'Livraison confirmée par le client',
    'أكد الزبون الاستلام',
    'Delivery confirmed by the customer',
  ],
  DELIVERY_FAILED: ['Échec de livraison', 'فشل التوصيل', 'Delivery failed'],
  REJECTED: ['Commande refusée', 'تم رفض الطلب', 'Order refused'],
  CANCELLED: [
    'Commande annulée par le client',
    'ألغى الزبون الطلب',
    'Order cancelled by the customer',
  ],
  EXPIRED: ['Délai de réponse expiré', 'انتهت مهلة الرد', 'Response time expired'],
};
export const notificationTitle = (status: Status, seller: boolean, locale: Locale) =>
  say(locale, (seller ? SELLER : CUSTOMER)[status]);

export type Tone = 'new' | 'cancelled' | 'delivery' | 'progress';
export const toneOf = (status: Status): Tone =>
  ['REJECTED', 'CANCELLED', 'EXPIRED', 'DELIVERY_FAILED'].includes(status)
    ? 'cancelled'
    : ['SHIPPED', 'DELIVERY_REPORTED', 'DELIVERED'].includes(status)
      ? 'delivery'
      : status === 'AWAITING_SELLER'
        ? 'new'
        : 'progress';

const text = (
  value: { fr: string; ar: string; en?: string | undefined } | null | undefined,
  locale: Locale,
) =>
  value ? (locale === 'ar' ? value.ar : locale === 'en' ? (value.en ?? value.fr) : value.fr) : null;

/** Customer: « Maison Plus · 4 500 DA »; shop: « 2 articles · 4 500 DA · Bab Ezzouar ». */
export function summaryLine(item: OrderNotification, seller: boolean, locale: Locale): string {
  const detail = item.detail;
  const amount = detail ? formatMoney(detail.totalMinor, locale) : null;
  if (!seller) return [item.sellerName, amount].filter(Boolean).join(' · ');
  if (!detail) return '';
  const count =
    detail.itemCount === 1
      ? say(locale, ['1 article', 'منتج واحد', '1 item'])
      : `${detail.itemCount} ${say(locale, ['articles', 'منتجات', 'items'])}`;
  return [count, amount, text(detail.commune, locale)].filter(Boolean).join(' · ');
}
export const firstItem = (item: OrderNotification, locale: Locale) =>
  text(item.detail?.firstItem, locale);

const intl = (locale: Locale) => (locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ');
/**
 * « à l’instant », « il y a 5 min »… written out: Android's JavaScript engine (Hermes) has no
 * Intl.RelativeTimeFormat, which crashed the Notifications screen (2026-12-18).
 */
export function relativeTime(iso: string, locale: Locale, now = Date.now()): string {
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return say(locale, ['à l’instant', 'الآن', 'just now']);
  const ago = (n: number, unit: readonly [string, string, string]) =>
    seconds < 0
      ? say(locale, [`dans ${n} ${unit[0]}`, `بعد ${n} ${unit[1]}`, `in ${n} ${unit[2]}`])
      : say(locale, [`il y a ${n} ${unit[0]}`, `منذ ${n} ${unit[1]}`, `${n} ${unit[2]} ago`]);
  if (abs < 3600) return ago(Math.round(abs / 60), ['min', 'د', 'min']);
  if (abs < 86400) return ago(Math.round(abs / 3600), ['h', 'سا', 'h']);
  if (abs < 7 * 86400) {
    const days = Math.round(abs / 86400);
    if (days === 1 && seconds > 0) return say(locale, ['hier', 'أمس', 'yesterday']);
    return ago(days, ['j', 'ي', 'd']);
  }
  return new Date(iso).toLocaleDateString(intl(locale), { day: 'numeric', month: 'short' });
}
export function dayLabel(iso: string, locale: Locale, now = Date.now()): string {
  const day = (time: number) =>
    new Date(time).toLocaleDateString('en-CA', { timeZone: 'Africa/Algiers' });
  const target = day(new Date(iso).getTime());
  if (target === day(now)) return say(locale, ['Aujourd’hui', 'اليوم', 'Today']);
  if (target === day(now - 86400000)) return say(locale, ['Hier', 'أمس', 'Yesterday']);
  return new Date(iso).toLocaleDateString(intl(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Algiers',
  });
}
