'use client';

import { useActionState } from 'react';
import { whatsAppAction } from '@/app/account/actions';
import { lang, type Locale } from '@/lib/i18n';

/** WhatsApp updates on or off (owner, 2026-12-10). */
export function WhatsAppForm({
  locale,
  optedIn,
}: {
  readonly locale: Locale;
  readonly optedIn: boolean;
}) {
  const [state, action, pending] = useActionState(whatsAppAction, {});
  return (
    <form action={action} className="whatsapp-form">
      <input type="hidden" name="optedIn" value={optedIn ? 'no' : 'yes'} />
      <p>
        {optedIn
          ? lang(
              locale,
              'Activé : vous recevez le suivi de vos commandes et les messages des boutiques sur WhatsApp, au numéro de chaque commande.',
              'مفعّل: تستلم متابعة طلباتك ورسائل المتاجر عبر واتساب على رقم كل طلب.',
              'On: you get order updates and shop messages on WhatsApp, at each order’s number.',
            )
          : lang(
              locale,
              'Désactivé. Activez-le pour recevoir le suivi et les messages des boutiques sur WhatsApp.',
              'غير مفعّل. فعّله لاستلام المتابعة ورسائل المتاجر عبر واتساب.',
              'Off. Turn it on to get order updates and shop messages on WhatsApp.',
            )}
      </p>
      <button
        className={optedIn ? 'button button--secondary' : 'button button--primary'}
        type="submit"
        disabled={pending}
      >
        {optedIn
          ? lang(locale, 'Désactiver WhatsApp', 'إيقاف واتساب', 'Turn WhatsApp off')
          : lang(locale, 'Activer WhatsApp', 'تفعيل واتساب', 'Turn WhatsApp on')}
      </button>
      {state.error && (
        <p role="alert" className="form-error">
          {lang(
            locale,
            'Non enregistré. Réessayez.',
            'لم يُحفظ. أعد المحاولة.',
            'Not saved. Try again.',
          )}
        </p>
      )}
    </form>
  );
}
