import type { SellerOrder } from '@atlas/contracts';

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

/** Opens WhatsApp on the buyer's number with the message; null without a usable phone. */
export function whatsappLink(order: SellerOrder, locale: 'fr' | 'ar'): string | null {
  const phone = order.deliveryContact ? whatsappNumber(order.deliveryContact.phone) : null;
  return phone === null
    ? null
    : `https://wa.me/${phone}?text=${encodeURIComponent(confirmationMessage(order, locale))}`;
}
