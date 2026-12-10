import type { OrderNotification } from '@atlas/contracts';
import { formatMoney } from './catalog-view';
import { lang, type Locale } from './i18n';

type Words = readonly [fr: string, ar: string, en: string];
const say = (locale: Locale, [fr, ar, en]: Words) => lang(locale, fr, ar, en);

/** What happened to the customer's order, in their words. */
const TITLES: Record<OrderNotification['status'], Words> = {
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
export const notificationTitle = (status: OrderNotification['status'], locale: Locale) =>
  say(locale, TITLES[status]);

export type Tone = 'new' | 'cancelled' | 'delivery' | 'progress';
export const toneOf = (status: OrderNotification['status']): Tone =>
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

/** « Maison Plus · 4 500 DA » */
export const summaryLine = (item: OrderNotification, locale: Locale) =>
  [item.sellerName, item.detail ? formatMoney(item.detail.totalMinor, locale) : null]
    .filter(Boolean)
    .join(' · ');
export const firstItem = (item: OrderNotification, locale: Locale) =>
  text(item.detail?.firstItem, locale);

const intl = (locale: Locale) => (locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ');
export function relativeTime(iso: string, locale: Locale, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const format = new Intl.RelativeTimeFormat(intl(locale), { numeric: 'auto', style: 'short' });
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(0, 'second');
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return format.format(Math.round(seconds / 3600), 'hour');
  if (abs < 7 * 86400) return format.format(Math.round(seconds / 86400), 'day');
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
