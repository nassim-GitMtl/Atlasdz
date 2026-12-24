import { ownTracking } from './ship';
import { customerDesk } from './shop-order';
import { trackingLink } from './tracking-link';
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

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The item's product page on the shop website, in the message's language; null without one. */
function productLink(
  order: SellerOrder,
  productId: string,
  locale: 'fr' | 'ar',
  site: string,
): string | null {
  const slug = order.productLinks?.find((link) => link.productId === productId)?.slug;
  const origin = site.replace(/\/+$/, '');
  if (!/^https?:\/\//.test(origin) || !slug || !SLUG.test(slug)) return null;
  return `${origin}/product/${slug}${locale === 'ar' ? '?lang=ar' : ''}`;
}

/** The order's items, one line each (at most 5), with their product link when known. */
function itemLines(order: SellerOrder, locale: 'fr' | 'ar', site: string): string[] {
  const ar = locale === 'ar';
  const shown = order.snapshot.items.slice(0, 5);
  const items = shown.map((item) => {
    const title = (ar ? item.title.ar : item.title.fr).slice(0, 120);
    const link = productLink(order, item.productId, locale, site);
    const option = item.variantLabel ? ` (${item.variantLabel})` : '';
    return `• ${title}${option} × ${item.quantity}${link ? `\n${link}` : ''}`;
  });
  const more = order.snapshot.items.length - shown.length;
  if (more > 0) items.push(ar ? `• + ${more} منتجات أخرى` : `• + ${more} autre(s) article(s)`);
  return items;
}

/** The commune and wilaya delivered to (« Bab Ezzouar, Alger »), or ''. */
function placeOf(order: SellerOrder, locale: 'fr' | 'ar'): string {
  const ar = locale === 'ar';
  const rate = order.snapshot.deliveryRate;
  const names = rate ? [rate.destination.name, rate.destination.wilaya?.name] : [];
  return [...new Set(names.flatMap((label) => (label ? [ar ? label.ar : label.fr] : [])))].join(
    ar ? '، ' : ', ',
  );
}

/**
 * The « expédiée » message (owner, 2026-12-19, same look as the confirmation): the items, the
 * courier and tracking number, and for a pickup the office's name, address and Google Maps link.
 */
export function shippedMessage(order: SellerOrder, locale: 'fr' | 'ar', site = ''): string {
  const ar = locale === 'ar';
  const name = order.deliveryContact?.recipientName?.trim() ?? '';
  const shop = order.snapshot.sellerName;
  const items = itemLines(order, locale, site);
  const place = placeOf(order, locale);
  const pickup = order.snapshot.deliveryRate?.mode === 'STOP_DESK';
  const total = amount(order.snapshot.totalMinor);
  const parcel = order.shipment;
  const carrier = parcel?.carrier ?? order.carrier?.label ?? null;
  const tracking = parcel ? ownTracking(order.id, parcel) : null;
  const link = parcel ? trackingLink(parcel.carrier, parcel.trackingReference, order.id) : null;
  const picked = customerDesk(order.snapshot);
  const office =
    order.pickupOffice ??
    (picked ? { ...picked, mapsUrl: null } : null) ??
    (order.courierPickup
      ? {
          name: order.courierPickup.name,
          address: order.courierPickup.address ?? null,
          mapsUrl: null,
        }
      : null);
  const lines = ar
    ? [
        `السلام عليكم${name ? ` ${name}` : ''} 👋`,
        '',
        `معك *${shop}* على أطلس دي زد. خبر سار: تم إرسال طلبك 🚚`,
        '',
        '🛍️ *طلبك:*',
        ...items,
        '',
        carrier ? `📦 شركة التوصيل: ${carrier}` : null,
        tracking ? `🔎 رقم التتبع: *${tracking}*` : null,
        link ? link.url : null,
        ...(pickup
          ? office
            ? [
                `🏢 *الاستلام من المكتب:* ${office.name}`,
                office.address ? `📍 العنوان: ${office.address}` : null,
                office.mapsUrl ? `🗺️ الموقع على الخريطة:\n${office.mapsUrl}` : null,
              ]
            : [`🏢 الاستلام من مكتب شركة التوصيل${place ? `: ${place}` : ''}`]
          : [place ? `🏠 التوصيل إلى: ${place}` : null, 'سيتصل بك عامل التوصيل قبل المرور.']),
        `💰 المبلغ عند الاستلام: *${total} دج*`,
        '',
        'لأي سؤال، رُدّ على هذه الرسالة.',
        'شكرًا على ثقتك 🙏',
        shop,
      ]
    : [
        `Bonjour${name ? ` ${name}` : ''} 👋`,
        '',
        `C’est *${shop}* sur Atlas DZ. Bonne nouvelle : votre commande est expédiée 🚚`,
        '',
        '🛍️ *Votre commande :*',
        ...items,
        '',
        carrier ? `📦 Transporteur : ${carrier}` : null,
        tracking ? `🔎 Numéro de suivi : *${tracking}*` : null,
        link ? link.url : null,
        ...(pickup
          ? office
            ? [
                `🏢 *À retirer au bureau :* ${office.name}`,
                office.address ? `📍 Adresse : ${office.address}` : null,
                office.mapsUrl ? `🗺️ Itinéraire Google Maps :\n${office.mapsUrl}` : null,
              ]
            : [`🏢 Retrait au bureau du transporteur${place ? ` : ${place}` : ''}`]
          : [
              place ? `🏠 Livraison à : ${place}` : null,
              'Le livreur vous appellera avant de passer.',
            ]),
        `💰 À payer à la réception : *${total} DA*`,
        '',
        'Une question ? Répondez simplement à ce message.',
        'Merci pour votre confiance 🙏',
        shop,
      ];
  return lines.filter((line) => line !== null).join('\n');
}

/**
 * A confirmation message the seller sends from their own WhatsApp (prefilled, editable before
 * sending; owner, 2026-12-19: shop name, products with their link, amount and place). `site` is
 * the shop website's origin, for the product links (no links without it).
 */
export function confirmationMessage(order: SellerOrder, locale: 'fr' | 'ar', site = ''): string {
  const ar = locale === 'ar';
  const name = order.deliveryContact?.recipientName?.trim() ?? '';
  const shop = order.snapshot.sellerName;
  const items = itemLines(order, locale, site);
  const place = placeOf(order, locale);
  const stopDesk = order.snapshot.deliveryRate?.mode === 'STOP_DESK';
  const total = amount(order.snapshot.totalMinor);
  const lines = ar
    ? [
        `السلام عليكم${name ? ` ${name}` : ''} 👋`,
        '',
        `معك *${shop}* على أطلس دي زد. شكرًا على طلبك!`,
        '',
        '🛍️ *طلبك:*',
        ...items,
        '',
        `💰 المبلغ عند الاستلام: *${total} دج* (التوصيل مشمول)`,
        place
          ? stopDesk
            ? `📍 الاستلام من مكتب شركة التوصيل: ${place}`
            : `📍 التوصيل إلى: ${place}`
          : null,
        '',
        'لتأكيد طلبك، يكفي الرد بـ *نعم* ✅',
        'لإلغائه، رُدّ بـ *لا*.',
        '',
        'شكرًا على ثقتك 🙏',
        shop,
      ]
    : [
        `Bonjour${name ? ` ${name}` : ''} 👋`,
        '',
        `C’est *${shop}* sur Atlas DZ. Merci pour votre commande !`,
        '',
        '🛍️ *Votre commande :*',
        ...items,
        '',
        `💰 À payer à la livraison : *${total} DA* (livraison comprise)`,
        place
          ? stopDesk
            ? `📍 Retrait au bureau du transporteur : ${place}`
            : `📍 Livraison à : ${place}`
          : null,
        '',
        'Pour confirmer, répondez simplement *OUI* ✅',
        'Pour annuler, répondez *NON*.',
        '',
        'Merci pour votre confiance 🙏',
        shop,
      ];
  return lines.filter((line) => line !== null).join('\n');
}

/**
 * The message for the order's current step (owner, 2026-12-11: « Prévenir le client sur
 * WhatsApp » at each step). Null when there is nothing to tell the customer.
 */
export function stepMessage(order: SellerOrder, locale: 'fr' | 'ar', site = ''): string | null {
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
      return confirmationMessage(order, locale, site);
    case 'ACCEPTED':
    case 'PREPARING':
      return ar
        ? `${hello} تم قبول طلبك وهو قيد التحضير. ${pay} سنُعلمك عند الإرسال. شكرًا.`
        : `${hello} Votre commande est acceptée et en préparation. ${pay} Nous vous prévenons dès l’envoi. Merci.`;
    case 'SHIPPED':
      return shippedMessage(order, locale, site);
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
export function whatsappLink(order: SellerOrder, locale: 'fr' | 'ar', site = ''): string | null {
  const phone = order.deliveryContact ? whatsappNumber(order.deliveryContact.phone) : null;
  const message = stepMessage(order, locale, site);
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
