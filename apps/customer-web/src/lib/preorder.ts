import type { Preorder } from '@atlas/contracts';
import type { Locale } from './i18n.ts';

export const preorderCopy = {
  fr: {
    badge: 'Précommande',
    window: (p: Preorder) => `Livraison estimée sous ${p.minDays} à ${p.maxDays} jours`,
    origin: (origin: string) => `Provenance : ${origin}`,
    add: 'Précommander',
    accept: (min: number, max: number) =>
      `J’accepte la précommande : article pas encore en stock, livraison estimée sous ${min} à ${max} jours. La boutique me demande un acompte avant d’accepter ; je peux annuler tant qu’elle ne l’a pas acheté.`,
    between: (from: string, to: string) => `Livraison estimée entre le ${from} et le ${to}`,
    deposit: (percent: number) =>
      `Acompte de ${percent} % à verser à la boutique avant qu’elle accepte, le reste à la livraison`,
    steps: {
      PLACED: 'Précommande envoyée',
      ACCEPTED: 'Acceptée — acompte reçu par la boutique',
      BOUGHT: 'Achetée par la boutique',
      ARRIVED: 'Arrivée en Algérie',
    },
    paid: 'Acompte versé à la boutique',
    left: 'Reste à payer à la livraison',
    note: 'Indiqué par la boutique, qui encaisse l’acompte. Atlas DZ ne reçoit pas d’argent.',
  },
  en: {
    badge: 'Pre-order',
    window: (p: Preorder) => `Estimated delivery in ${p.minDays} to ${p.maxDays} days`,
    origin: (origin: string) => `Ships from: ${origin}`,
    add: 'Pre-order',
    accept: (min: number, max: number) =>
      `I accept the pre-order: item not in stock yet, estimated delivery in ${min} to ${max} days. The shop asks for a deposit before accepting; I can cancel until it has bought it.`,
    between: (from: string, to: string) => `Estimated delivery between ${from} and ${to}`,
    deposit: (percent: number) =>
      `${percent}% deposit paid to the shop before it accepts, the rest on delivery`,
    steps: {
      PLACED: 'Pre-order sent',
      ACCEPTED: 'Accepted — deposit received by the shop',
      BOUGHT: 'Bought by the shop',
      ARRIVED: 'Arrived in Algeria',
    },
    paid: 'Deposit paid to the shop',
    left: 'Left to pay on delivery',
    note: 'As stated by the shop, which collects the deposit. Atlas DZ receives no money.',
  },
  ar: {
    badge: 'طلب مسبق',
    window: (p: Preorder) => `التوصيل المتوقع خلال ${p.minDays} إلى ${p.maxDays} يومًا`,
    origin: (origin: string) => `المصدر: ${origin}`,
    add: 'اطلب مسبقًا',
    accept: (min: number, max: number) =>
      `أوافق على الطلب المسبق: المنتج غير متوفر بعد، والتوصيل المتوقع خلال ${min} إلى ${max} يومًا. يطلب المتجر عربونًا قبل القبول؛ يمكنني الإلغاء ما دام لم يشتره.`,
    between: (from: string, to: string) => `التوصيل المتوقع بين ${from} و${to}`,
    deposit: (percent: number) => `عربون ${percent} ٪ يُدفع للمتجر قبل قبوله، والباقي عند الاستلام`,
    steps: {
      PLACED: 'أُرسل الطلب المسبق',
      ACCEPTED: 'مقبول — استلم المتجر العربون',
      BOUGHT: 'اشتراه المتجر',
      ARRIVED: 'وصل إلى الجزائر',
    },
    paid: 'العربون المدفوع للمتجر',
    left: 'الباقي للدفع عند الاستلام',
    note: 'كما صرّح به المتجر الذي يستلم العربون. لا تتلقى Atlas DZ أي مال.',
  },
} as const;

/** "Livraison estimée sous 20 à 35 jours · Provenance : Turquie". */
export function preorderText(preorder: Preorder, locale: Locale): string {
  const t = preorderCopy[locale];
  return [
    t.window(preorder),
    preorder.origin ? t.origin(preorder.origin) : null,
    preorder.depositPercent ? t.deposit(preorder.depositPercent) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The widest window among pre-order items (what the buyer must accept). */
export function preorderSpan(
  items: readonly { readonly preorder?: Preorder | null | undefined }[],
): { readonly min: number; readonly max: number } | null {
  const terms = items.flatMap((item) => (item.preorder ? [item.preorder] : []));
  if (terms.length === 0) return null;
  return {
    min: Math.min(...terms.map((term) => term.minDays)),
    max: Math.max(...terms.map((term) => term.maxDays)),
  };
}

/** Estimated delivery dates of a pre-order placed at `placedAt`. */
export function preorderDates(placedAt: string, preorder: Preorder, locale: Locale): string {
  const day = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-DZ' : 'fr-DZ', { dateStyle: 'medium' });
  const start = new Date(placedAt).getTime();
  const at = (days: number) => day.format(new Date(start + days * 86_400_000));
  return preorderCopy[locale].between(at(preorder.minDays), at(preorder.maxDays));
}
