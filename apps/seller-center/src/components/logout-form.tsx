'use client';

import { useActionState } from 'react';
import { logoutAction } from '@/app/actions';
import { copy, type Locale } from '@/lib/i18n';

export function LogoutForm({
  locale,
  switchTo,
  label,
}: {
  readonly locale: Locale;
  /** Signs out, then opens the sign-in for the account's other space. */
  readonly switchTo?: 'staff' | 'seller_user';
  readonly label?: string;
}) {
  const [state, action, pending] = useActionState(logoutAction, {});
  const t = copy[locale];
  return (
    <form action={action} className="logout-form">
      <input type="hidden" name="lang" value={locale} />
      {switchTo && <input type="hidden" name="switchTo" value={switchTo} />}
      <button className="text-button" type="submit" disabled={pending}>
        {pending ? t.signingOut : (label ?? t.signOut)}
      </button>
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error]}
        </p>
      )}
    </form>
  );
}
