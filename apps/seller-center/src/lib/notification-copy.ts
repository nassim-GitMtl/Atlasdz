import type { NotificationKind, OrderNotification } from '@atlas/contracts';
import { NOTIFICATION_KIND_STATUSES } from '@atlas/contracts';
import { lang, money, type Locale } from './i18n.ts';

type Words = readonly [fr: string, ar: string, en: string];
const say = (locale: Locale, [fr, ar, en]: Words) => lang(locale, fr, ar, en);

const TITLES: Record<OrderNotification['status'], Words> = {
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

export const notificationTitle = (status: OrderNotification['status'], locale: Locale) =>
  say(locale, TITLES[status]);

export function kindOf(status: OrderNotification['status']): NotificationKind {
  for (const [kind, statuses] of Object.entries(NOTIFICATION_KIND_STATUSES))
    if ((statuses as readonly string[]).includes(status)) return kind as NotificationKind;
  return 'PROGRESS';
}

export const kindLabel = (kind: NotificationKind, locale: Locale) =>
  say(
    locale,
    (
      {
        NEW: ['Nouvelles', 'جديدة', 'New'],
        CANCELLED: ['Annulées et échecs', 'ملغاة وفاشلة', 'Cancelled and failed'],
        DELIVERY: ['Livraison', 'التوصيل', 'Delivery'],
        PROGRESS: ['Suivi', 'المتابعة', 'Progress'],
      } as const
    )[kind],
  );

const text = (
  value: { fr: string; ar: string; en?: string | undefined } | null | undefined,
  locale: Locale,
) =>
  value ? (locale === 'ar' ? value.ar : locale === 'en' ? (value.en ?? value.fr) : value.fr) : null;

/** « 2 articles · 4 500 DA · Bab Ezzouar » (empty when the API sent no summary). */
export function summaryLine(item: OrderNotification, locale: Locale): string {
  const detail = item.detail;
  if (!detail) return '';
  const count =
    detail.itemCount === 1
      ? say(locale, ['1 article', 'منتج واحد', '1 item'])
      : `${detail.itemCount} ${say(locale, ['articles', 'منتجات', 'items'])}`;
  return [count, money(detail.totalMinor, locale), text(detail.commune, locale)]
    .filter(Boolean)
    .join(' · ');
}
export const firstItem = (item: OrderNotification, locale: Locale) =>
  text(item.detail?.firstItem, locale);

const intl = (locale: Locale) => (locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ');

/** « il y a 5 min », « hier », … */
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

/** The day group: « Aujourd’hui », « Hier », or the date (Algeria time). */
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
