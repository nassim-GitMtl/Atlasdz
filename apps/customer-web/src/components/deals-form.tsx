'use client';

import { useActionState, useState } from 'react';
import { dealsAction } from '@/app/account/actions';
import { lang, type Locale } from '@/lib/i18n';

const failed = (locale: Locale) =>
  lang(locale, 'Non enregistré. Réessayez.', 'لم يُحفظ. أعد المحاولة.', 'Not saved. Try again.');

/**
 * « Bons plans et nouveautés » (owner, 2026-12-20): off unless the client opts in; one tap to
 * leave. `order` is the unchecked box under a fresh order; `account` the switch in the account.
 */
export function DealsForm({
  locale,
  enabled,
  place,
}: {
  readonly locale: Locale;
  readonly enabled: boolean;
  readonly place: 'account' | 'order';
}) {
  const [state, action, pending] = useActionState(dealsAction, {});
  const [checked, setChecked] = useState(enabled);
  if (place === 'order')
    return (
      <form action={action} className="deals-optin">
        <input type="hidden" name="source" value="ORDER" />
        <input type="hidden" name="enabled" value={checked ? 'yes' : 'no'} />
        <label>
          <input
            type="checkbox"
            checked={checked}
            disabled={pending}
            onChange={(event) => {
              setChecked(event.target.checked);
              event.target.form?.requestSubmit();
            }}
          />
          <span>
            {lang(
              locale,
              'Recevoir les bons plans et nouveautés',
              'استلام العروض والجديد',
              'Get deals and news',
            )}
            <small>
              {lang(
                locale,
                'Notification et e-mail, désactivable à tout moment.',
                'إشعار وبريد، يمكن إيقافه في أي وقت.',
                'Notification and e-mail, turn off any time.',
              )}
            </small>
          </span>
        </label>
        {state.error && (
          <p role="alert" className="form-error">
            {failed(locale)}
          </p>
        )}
      </form>
    );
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
