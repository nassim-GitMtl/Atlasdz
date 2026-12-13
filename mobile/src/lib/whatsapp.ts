import type { SellerOrder } from './types';

/** An Algerian phone as WhatsApp wants it (digits, country code, no plus): 213XXXXXXXXX. */
export function whatsappNumber(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) digits = `213${digits.slice(1)}`;
  return /^213[5-7][0-9]{8}$/.test(digits) ? digits : null;
}

const amount = (minor: number) =>
  new Intl.NumberFormat('fr-DZ', { maximumFractionDigits: 2 }).format(minor / 100);

/**
 * A confirmation message the seller sends from their own WhatsApp (prefilled, editable before
 * sending): the items, the amount to pay on delivery and where it is delivered.
 */
export function confirmationMessage(order: SellerOrder, locale: 'fr' | 'ar'): string {
  const name = order.deliveryContact?.recipientName ?? '';
  const items = order.snapshot.items
    .map((item) => {
      const title = locale === 'ar' ? item.title.ar : item.title.fr;
      return `${title}${item.variantLabel ? ` (${item.variantLabel})` : ''} × ${item.quantity}`;
    })
    .join(', ')
    .slice(0, 300);
  const rate = order.snapshot.deliveryRate;
  const place = rate ? (locale === 'ar' ? rate.destination.name.ar : rate.destination.name.fr) : '';
  const stopDesk = rate?.mode === 'STOP_DESK';
  const total = amount(order.snapshot.totalMinor);
  const shop = order.snapshot.sellerName;
  return locale === 'ar'
    ? `السلام عليكم ${name}، معك ${shop} (أطلس دي زد). طلبت: ${items}. المبلغ الواجب دفعه عند الاستلام: ${total} دج، ${stopDesk ? `الاستلام من مكتب شركة التوصيل (${place})` : `التوصيل إلى ${place}`}. هل تؤكد طلبك بالرد بـ «نعم»؟ شكرًا.`
    : `Bonjour ${name}, c’est ${shop} (Atlas DZ). Vous avez commandé : ${items}. À payer à la livraison : ${total} DA, ${stopDesk ? `retrait au bureau du transporteur (${place})` : `livraison à ${place}`}. Pouvez-vous confirmer votre commande en répondant « OUI » ? Merci.`;
}

/**
 * The message for the order's current step (owner, 2026-12-11: « Prévenir le client sur
 * WhatsApp » at each step). Null when there is nothing to tell the customer.
 */
export function stepMessage(order: SellerOrder, locale: 'fr' | 'ar'): string | null {
  const ar = locale === 'ar';
  const name = order.deliveryContact?.recipientName ?? '';
  const shop = order.snapshot.sellerName;
  const hello = ar
    ? `السلام عليكم ${name}، معك ${shop} (أطلس دي زد).`
    : `Bonjour ${name}, c’est ${shop} (Atlas DZ).`;
  const total = amount(order.snapshot.totalMinor);
  const pay = ar
    ? `المبلغ الواجب دفعه عند الاستلام: ${total} دج.`
    : `À payer à la livraison : ${total} DA.`;
  switch (order.status) {
    case 'AWAITING_SELLER':
      return confirmationMessage(order, locale);
    case 'ACCEPTED':
    case 'PREPARING':
      return ar
        ? `${hello} تم قبول طلبك وهو قيد التحضير. ${pay} سنُعلمك عند الإرسال. شكرًا.`
        : `${hello} Votre commande est acceptée et en préparation. ${pay} Nous vous prévenons dès l’envoi. Merci.`;
    case 'SHIPPED': {
      const parcel = order.shipment;
      const pickup = order.snapshot.deliveryRate?.mode === 'STOP_DESK';
      const via = parcel
        ? ar
          ? ` مع ${parcel.carrier}، رقم التتبع: ${parcel.trackingReference}.`
          : ` avec ${parcel.carrier}, numéro de suivi : ${parcel.trackingReference}.`
        : '.';
      return ar
        ? `${hello} تم إرسال طلبك${via} ${pay}${pickup ? ' الاستلام من مكتب شركة التوصيل.' : ''} شكرًا.`
        : `${hello} Votre commande est expédiée${via} ${pay}${pickup ? ' Retrait au bureau du transporteur.' : ''} Merci.`;
    }
    case 'DELIVERY_REPORTED':
      return ar
        ? `${hello} شكرًا على طلبك! يمكنك تأكيد الاستلام في أطلس دي زد (طلباتي).`
        : `${hello} Merci pour votre commande ! Vous pouvez confirmer la réception sur Atlas DZ (Mes commandes).`;
    case 'DELIVERED':
      return ar
        ? `${hello} شكرًا على طلبك! يسعدنا رأيك في أطلس دي زد.`
        : `${hello} Merci pour votre commande ! Votre avis sur Atlas DZ nous aide beaucoup.`;
    case 'DELIVERY_FAILED':
      return ar
        ? `${hello} لم يتمكن عامل التوصيل من تسليم طلبك. متى تكون متاحًا؟ شكرًا على ردك.`
        : `${hello} Le livreur n’a pas pu vous livrer. Quand êtes-vous disponible ? Merci de nous répondre.`;
    default:
      return null;
  }
}

/** Opens WhatsApp on the buyer's number with the step's message; null without phone or message. */
export function whatsappLink(order: SellerOrder, locale: 'fr' | 'ar'): string | null {
  const phone = order.deliveryContact ? whatsappNumber(order.deliveryContact.phone) : null;
  const message = stepMessage(order, locale);
  return phone === null || message === null
    ? null
    : `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/** The customer writes to the shop: wa.me on the shop's own number. */
export const shopChatLink = (number: string, text?: string) =>
  `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

/**
 * A shop phone as stored (owner, 2026-12-12): 213 + the national number, mobile or landline;
 * null when not Algerian. Same rule as the API (contracts shopPhone).
 */
export function shopPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && (digits.length === 10 || digits.length === 9))
    digits = `213${digits.slice(1)}`;
  return /^213([5-7][0-9]{8}|[2-4][0-9]{7})$/.test(digits) ? digits : null;
}
/** « 0555 12 34 56 » / « 021 23 45 67 » from a stored shop phone. */
export function shopPhoneLocal(stored: string): string {
  const national = `0${stored.slice(3)}`;
  return national.length === 10
    ? national.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4')
    : national.replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
}
