'use client';

import { useActionState } from 'react';
import { cartReminderAction } from '@/app/account/actions';
import { lang, type Locale } from '@/lib/i18n';

/** Cart reminders on or off (owner, 2026-12-18): on unless the client turns them off. */
export function CartReminderForm({
  locale,
  enabled,
}: {
  readonly locale: Locale;
  readonly enabled: boolean;
}) {
  const [state, action, pending] = useActionState(cartReminderAction, {});
  return (
    <form action={action} className="whatsapp-form">
      <input type="hidden" name="enabled" value={enabled ? 'no' : 'yes'} />
      <p>
        {enabled
          ? lang(
              locale,
              'Activés : un e-mail quand votre panier attend depuis 24 heures, puis une notification par jour, 7 jours au plus.',
              'مفعّلة: رسالة بريد إذا بقيت سلّتك 24 ساعة، ثم إشعار كل يوم، 7 أيام كحد أقصى.',
              'On: one e-mail when your cart has waited 24 hours, then one notification a day, 7 days at most.',
            )
          : lang(
              locale,
              'Désactivés : aucun rappel pour votre panier.',
              'غير مفعّلة: لا تذكير بسلّتك.',
              'Off: no reminders about your cart.',
            )}
      </p>
      <button className="button button--secondary" type="submit" disabled={pending}>
        {enabled
          ? lang(locale, 'Désactiver les rappels', 'إيقاف التذكيرات', 'Turn reminders off')
          : lang(locale, 'Activer les rappels', 'تفعيل التذكيرات', 'Turn reminders on')}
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
