'use client';
import { SaveButton } from '@/components/save-button';
import { shopPhoneLocal } from '@atlas/contracts';
import { useActionState } from 'react';
import { phonesAction } from '@/app/auth-actions';
import { copy, lang, type Locale } from '@/lib/i18n';

/** « Téléphones de la boutique » (owner, 2026-12-12): one required, a second optional. */
export function PhonesForm({
  locale,
  phones,
}: {
  readonly locale: Locale;
  readonly phones: { readonly phone1: string | null; readonly phone2: string | null } | undefined;
}) {
  const [state, action, pending] = useActionState(phonesAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <section aria-labelledby="phones-title">
      <h2 id="phones-title">{say('Téléphones de la boutique', 'هواتف المتجر', 'Shop phones')}</h2>
      <p>
        {say(
          'L’équipe Atlas DZ vous appelle à ce numéro, et vos clients le voient sur leurs commandes chez vous (jamais sur la page publique).',
          'يتصل بك فريق Atlas DZ على هذا الرقم، ويراه زبائنك في طلباتهم لديك (وليس في الصفحة العامة).',
          'The Atlas DZ team calls you on this number, and your customers see it on their orders with you (never on the public page).',
        )}
      </p>
      {!phones?.phone1 && (
        <p className="notice warning" role="status">
          {say(
            'Ajoutez au moins un numéro pour terminer votre démarrage.',
            'أضف رقمًا واحدًا على الأقل لإكمال الانطلاق.',
            'Add at least one number to finish your set-up.',
          )}
        </p>
      )}
      <form action={action} className="phones-form">
        <label>
          {say('Téléphone 1 (obligatoire)', 'الهاتف 1 (إلزامي)', 'Phone 1 (required)')}
          <input
            name="phone1"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            required
            maxLength={20}
            placeholder="0555 12 34 56"
            defaultValue={phones?.phone1 ? shopPhoneLocal(phones.phone1) : ''}
          />
        </label>
        <label>
          {say('Téléphone 2 (facultatif)', 'الهاتف 2 (اختياري)', 'Phone 2 (optional)')}
          <input
            name="phone2"
            type="tel"
            inputMode="tel"
            dir="ltr"
            maxLength={20}
            placeholder="021 23 45 67"
            defaultValue={phones?.phone2 ? shopPhoneLocal(phones.phone2) : ''}
          />
        </label>
        <SaveButton
          className="button"
          locale={locale}
          pending={pending}
          result={state}
          ok={!!state.done && !state.error}
        >
          {pending ? say('Envoi…', 'جارٍ الإرسال…', 'Sending…') : say('Enregistrer', 'حفظ', 'Save')}
        </SaveButton>
        {state.done && !state.error && (
          <p className="notice success" role="status">
            {say('Numéros enregistrés.', 'تم حفظ الأرقام.', 'Numbers saved.')}
          </p>
        )}
        {state.error && (
          <p className="notice error" role="alert">
            {state.error === 'invalid'
              ? say(
                  'Numéro algérien attendu (mobile 05/06/07 ou fixe), par exemple 0555 12 34 56.',
                  'يجب إدخال رقم جزائري (جوال 05/06/07 أو ثابت)، مثل 0555 12 34 56.',
                  'An Algerian number is expected (mobile 05/06/07 or landline), e.g. 0555 12 34 56.',
                )
              : copy[locale][state.error]}
          </p>
        )}
      </form>
    </section>
  );
}
