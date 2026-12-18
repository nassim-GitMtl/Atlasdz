'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { completeAccountAction, type AccountState } from '@/app/account/actions';
import { lang, localizedHref, type Locale } from '@/lib/i18n';

/**
 * « Finaliser mon compte » (owner, 2026-12-18): a client who ordered without an account
 * chooses a password and the e-mail and/or mobile to sign in with. Every earlier order stays.
 */
export function CompleteAccountForm({
  locale,
  email,
}: {
  readonly locale: Locale;
  /** The guest's own e-mail, if it gave one at checkout. */
  readonly email: string | null;
}) {
  const [state, action, pending] = useActionState<AccountState, FormData>(
    completeAccountAction,
    {},
  );
  if (state.step === 'done')
    return (
      <p role="status">
        {lang(
          locale,
          'Votre compte est prêt : connectez-vous désormais avec votre e-mail ou votre mobile et ce mot de passe.',
          'حسابك جاهز: سجّل الدخول من الآن ببريدك أو هاتفك وكلمة المرور هذه.',
          'Your account is ready: sign in from now on with your email or mobile and this password.',
        )}
      </p>
    );
  const errors: Record<string, readonly [string, string, string]> = {
    taken: [
      'Cet e-mail ou ce mobile appartient déjà à un autre compte.',
      'هذا البريد أو الهاتف مستعمل في حساب آخر.',
      'This email or mobile already belongs to another account.',
    ],
    invalid: [
      'Indiquez un e-mail ou un mobile valide (05, 06 ou 07).',
      'أدخل بريدًا أو هاتفًا صحيحًا (05 أو 06 أو 07).',
      'Enter a valid email or mobile (05, 06 or 07).',
    ],
    weak: [
      'Mot de passe trop faible : 8 caractères au moins.',
      'كلمة المرور ضعيفة: 8 أحرف على الأقل.',
      'Password too weak: at least 8 characters.',
    ],
    mismatch: [
      'Les deux mots de passe sont différents.',
      'كلمتا المرور مختلفتان.',
      'The two passwords differ.',
    ],
    terms: [
      'Acceptez les conditions pour continuer.',
      'وافق على الشروط للمتابعة.',
      'Accept the terms to continue.',
    ],
  };
  const message = state.error
    ? (errors[state.error] ?? [
        'Non enregistré. Réessayez.',
        'لم يُحفظ. أعد المحاولة.',
        'Not saved. Try again.',
      ])
    : null;
  return (
    <form action={action} className="auth-form">
      <p>
        {lang(
          locale,
          'Vous avez commandé sans compte. Choisissez un mot de passe pour retrouver vos commandes depuis n’importe quel appareil, avec votre e-mail, votre mobile ou les deux.',
          'طلبت بدون حساب. اختر كلمة مرور لتجد طلباتك من أي جهاز، ببريدك أو هاتفك أو كليهما.',
          'You ordered without an account. Choose a password to find your orders from any device, with your email, your mobile or both.',
        )}
      </p>
      <label>
        {lang(locale, 'E-mail (facultatif)', 'البريد الإلكتروني (اختياري)', 'Email (optional)')}
        <input name="email" type="email" autoComplete="email" defaultValue={email ?? ''} />
      </label>
      <label>
        {lang(locale, 'Mobile (facultatif)', 'الهاتف (اختياري)', 'Mobile (optional)')}
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0555 12 34 56"
        />
      </label>
      <label>
        {lang(locale, 'Mot de passe', 'كلمة المرور', 'Password')}
        <input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </label>
      <label>
        {lang(locale, 'Confirmer le mot de passe', 'تأكيد كلمة المرور', 'Confirm password')}
        <input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </label>
      <label>
        <input name="acceptedTerms" type="checkbox" required />{' '}
        {lang(
          locale,
          'J’accepte les conditions d’utilisation',
          'أوافق على شروط الاستخدام',
          'I accept the terms of use',
        )}{' '}
        <Link href={localizedHref('/legal/conditions', locale)} target="_blank">
          {lang(locale, '(lire)', '(اقرأ)', '(read)')}
        </Link>
      </label>
      <button className="button button--primary" type="submit" disabled={pending}>
        {lang(locale, 'Finaliser mon compte', 'إتمام حسابي', 'Finish my account')}
      </button>
      {message && (
        <p role="alert" className="form-error">
          {lang(locale, ...message)}
        </p>
      )}
    </form>
  );
}
