'use client';

import { useActionState } from 'react';
import { dealsAction } from '@/app/account/actions';
import { lang, type Locale } from '@/lib/i18n';

const failed = (locale: Locale) =>
  lang(locale, 'Non enregistré. Réessayez.', 'لم يُحفظ. أعد المحاولة.', 'Not saved. Try again.');

/** « Bons plans et nouveautés » (owner, 2026-12-20): on by default; one tap to stop or resume. */
export function DealsForm({
  locale,
  enabled,
}: {
  readonly locale: Locale;
  readonly enabled: boolean;
}) {
  const [state, action, pending] = useActionState(dealsAction, {});
  return (
    <form action={action} className="whatsapp-form">
      <input type="hidden" name="source" value="ACCOUNT" />
      <input type="hidden" name="enabled" value={enabled ? 'no' : 'yes'} />
      <p>
        {enabled
          ? lang(
              locale,
              'Activés : les bons plans et nouveautés d’Atlas DZ par notification et e-mail.',
              'مفعّلة: عروض أطلس دي زد وجديده بالإشعار والبريد.',
              'On: Atlas DZ deals and news by notification and e-mail.',
            )
          : lang(
              locale,
              'Désactivés : vous ne recevez pas les bons plans.',
              'غير مفعّلة: لا تصلك العروض.',
              'Off: you do not receive deals.',
            )}
      </p>
      <button className="button button--secondary" type="submit" disabled={pending}>
        {enabled
          ? lang(locale, 'Ne plus recevoir', 'إيقاف', 'Stop receiving')
          : lang(locale, 'Recevoir les bons plans', 'استلام العروض', 'Get deals')}
      </button>
      {state.error && (
        <p role="alert" className="form-error">
          {failed(locale)}
        </p>
      )}
    </form>
  );
}
