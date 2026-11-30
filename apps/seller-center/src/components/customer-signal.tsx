import type { CustomerSignal } from '@/lib/auth';
import type { Locale } from '@/lib/i18n';

const copy = {
  fr: {
    title: 'Fiabilité du client',
    phoneOk: 'Téléphone de livraison confirmé par SMS',
    phoneNo: 'Téléphone non confirmé — appelez le client avant d’expédier',
    history: (d: number, f: number, c: number) =>
      `${d} livrée(s), ${f} échec(s) de livraison, ${c} annulée(s)`,
    age: (days: number) => `Compte créé il y a ${days} jour(s)`,
    emailNo: 'E-mail pas encore confirmé (commande sans compte)',
    warn: 'Attention : livraisons non abouties récentes',
    confirmed: 'Commande confirmée par le client (lien reçu par e-mail ou SMS)',
    disowned:
      'Le client indique ne pas avoir passé cette commande : appelez-le, et refusez-la si besoin',
    waiting: (sms: boolean) =>
      `Lien de confirmation envoyé au client (${sms ? 'SMS et e-mail' : 'e-mail'}) : pas encore de réponse`,
  },
  en: {
    title: 'Customer reliability',
    phoneOk: 'Delivery phone confirmed by SMS',
    phoneNo: 'Phone not confirmed — call the customer before shipping',
    history: (d: number, f: number, c: number) =>
      `${d} delivered, ${f} failed deliveries, ${c} cancelled`,
    age: (days: number) => `Account created ${days} day(s) ago`,
    emailNo: 'Email not confirmed yet (order without an account)',
    warn: 'Warning: recent failed deliveries',
    confirmed: 'Order confirmed by the customer (link received by email or SMS)',
    disowned: 'The customer says they did not place this order: call them, and refuse it if needed',
    waiting: (sms: boolean) =>
      `Confirmation link sent to the customer (${sms ? 'SMS and email' : 'email'}): no answer yet`,
  },
  ar: {
    title: 'موثوقية العميل',
    phoneOk: 'هاتف التوصيل مؤكد عبر رسالة قصيرة',
    phoneNo: 'الهاتف غير مؤكد — اتصل بالعميل قبل الشحن',
    history: (d: number, f: number, c: number) => `${d} طلب مُسلَّم، ${f} توصيل فاشل، ${c} ملغى`,
    age: (days: number) => `أُنشئ الحساب منذ ${days} يوم`,
    emailNo: 'البريد الإلكتروني غير مؤكد بعد (طلب بدون حساب)',
    warn: 'تنبيه: عمليات توصيل فاشلة حديثة',
    confirmed: 'أكّد العميل الطلب (رابط عبر البريد أو الرسائل القصيرة)',
    disowned: 'يقول العميل إنه لم يقم بهذا الطلب: اتصل به وارفض الطلب عند الحاجة',
    waiting: (sms: boolean) =>
      `أُرسل رابط التأكيد إلى العميل (${sms ? 'رسالة قصيرة وبريد' : 'بريد'}): لا رد بعد`,
  },
} as const;

/** COD risk hints so the seller can decide to call the customer before shipping. */
export function CustomerSignalPanel({
  signal,
  locale,
}: {
  readonly signal: CustomerSignal;
  readonly locale: Locale;
}) {
  const t = copy[locale];
  return (
    <section className="notice" aria-label={t.title}>
      <strong>{t.title}</strong>
      <p>{signal.deliveryPhoneVerified ? t.phoneOk : t.phoneNo}</p>
      <p>{t.history(signal.deliveredOrders, signal.failedDeliveries, signal.cancelledOrders)}</p>
      <p>{t.age(signal.accountAgeDays)}</p>
      {signal.buyerConfirmation && (
        <p
          role="status"
          className={signal.buyerConfirmation.answer === 'DISOWNED' ? 'notice error' : undefined}
        >
          {signal.buyerConfirmation.answer === 'CONFIRMED'
            ? t.confirmed
            : signal.buyerConfirmation.answer === 'DISOWNED'
              ? t.disowned
              : t.waiting(signal.buyerConfirmation.smsSent)}
        </p>
      )}
      {signal.emailVerified === false && <p>{t.emailNo}</p>}
      {signal.failedDeliveries > 0 && <p className="notice error">{t.warn}</p>}
    </section>
  );
}
