import type { CustomerSignal } from '@/lib/auth';
import type { Locale } from '@/lib/i18n';

const copy = {
  fr: {
    title: 'Fiabilité du client',
    phoneOk: 'Téléphone de livraison confirmé par SMS',
    phoneNo: 'Téléphone non confirmé — appelez le client avant d’expédier',
    history: (d: number, f: number, c: number) =>
      `Historique Atlas DZ (compte ou téléphone) : ✓ ${d} livrée(s) · ✕ ${f} refusée(s) ou non livrée(s) · ${c} annulée(s)`,
    fresh: 'Nouveau client sur Atlas DZ',
    risky: (n: number) =>
      `⚠ ${n} colis refusés ou non livrés ces 90 derniers jours. Confirmez bien par téléphone avant d’accepter. Vous pouvez aussi refuser avec le motif « Client à risque » : ce refus ne compte pas contre vous.`,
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
      `Atlas DZ history (account or phone): ✓ ${d} delivered · ✕ ${f} refused or not delivered · ${c} cancelled`,
    fresh: 'New customer on Atlas DZ',
    risky: (n: number) =>
      `⚠ ${n} parcels refused or not delivered in the last 90 days. Confirm by phone before accepting. You may also refuse with « Risky customer »: it is not counted against you.`,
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
    history: (d: number, f: number, c: number) =>
      `السجل في أطلس دي زد (الحساب أو الهاتف): ✓ ${d} مُسلَّم · ✕ ${f} مرفوض أو غير مُسلَّم · ${c} ملغى`,
    fresh: 'زبون جديد في أطلس دي زد',
    risky: (n: number) =>
      `⚠ ${n} طرود مرفوضة أو غير مُسلَّمة خلال 90 يومًا الأخيرة. تأكّد بالهاتف قبل القبول. يمكنك أيضًا الرفض بسبب « زبون غير موثوق »: لا يُحتسب ضدك.`,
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
      <p>
        {signal.deliveredOrders + signal.failedDeliveries + signal.cancelledOrders === 0
          ? t.fresh
          : t.history(signal.deliveredOrders, signal.failedDeliveries, signal.cancelledOrders)}
      </p>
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
      {signal.recentFailedDeliveries >= 2 ? (
        <p className="notice warning" role="alert">
          {t.risky(signal.recentFailedDeliveries)}
        </p>
      ) : (
        signal.failedDeliveries > 0 && <p className="notice error">{t.warn}</p>
      )}
    </section>
  );
}
