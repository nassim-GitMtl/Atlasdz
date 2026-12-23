import type { ContactTopic } from '@atlas/contracts';
import { lang, type Locale } from './i18n.ts';

/** « Contactez-nous » (owner, 2026-12-22): what the message is about. */
export function contactTopics(locale: Locale): { value: ContactTopic; label: string }[] {
  return [
    { value: 'ORDER', label: lang(locale, 'Une commande', 'طلب', 'An order') },
    { value: 'SHOP', label: lang(locale, 'Une boutique', 'متجر', 'A shop') },
    {
      value: 'SELL',
      label: lang(locale, 'Vendre sur Atlas DZ', 'البيع على أطلس', 'Selling on Atlas DZ'),
    },
    { value: 'OTHER', label: lang(locale, 'Autre chose', 'شيء آخر', 'Something else') },
  ];
}

interface OrderLike {
  readonly sellerOrders: readonly {
    readonly id: string;
    readonly createdAt: string;
    readonly snapshot: { readonly sellerName: string };
  }[];
}

/** The customer's orders to point at: one line per shop, « #REF · date · shop ». */
export function orderChoices(orders: readonly OrderLike[], locale: Locale) {
  return orders
    .flatMap((order) => order.sellerOrders)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((sellerOrder) => ({
      id: sellerOrder.id,
      label: [
        `#${sellerOrder.id.slice(0, 8).toUpperCase()}`,
        new Date(sellerOrder.createdAt).toLocaleDateString(
          locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ',
          { day: 'numeric', month: 'short', timeZone: 'Africa/Algiers' },
        ),
        sellerOrder.snapshot.sellerName,
      ].join(' · '),
    }));
}

export const contactWhen = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleString(locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    timeZone: 'Africa/Algiers',
  });
