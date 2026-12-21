'use client';
import { SaveButton } from '@/components/save-button';
import { useActionState } from 'react';
import { whatsappAction } from '@/app/auth-actions';
import { copy, lang, type Locale } from '@/lib/i18n';

/** « 0555 12 34 56 » from 213555123456. */
const local = (number: string) =>
  `0${number.slice(3)}`.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');

/** The shop's WhatsApp: customers see « Écrire sur WhatsApp » on the shop, products and orders. */
export function WhatsappForm({
  locale,
  whatsapp,
}: {
  readonly locale: Locale;
  readonly whatsapp: string | null | undefined;
}) {
  const [state, action, pending] = useActionState(whatsappAction, {});
  const error =
    state.error === 'invalid'
      ? lang(
          locale,
          'Numéro mobile algérien attendu (05, 06 ou 07, 10 chiffres).',
          'يجب إدخال رقم جوال جزائري (05 أو 06 أو 07، 10 أرقام).',
          'An Algerian mobile number is expected (05, 06 or 07, 10 digits).',
        )
      : state.error
        ? copy[locale][state.error]
        : null;
  return (
    <section aria-labelledby="whatsapp-title">
      <h2 id="whatsapp-title">
        {lang(locale, 'WhatsApp de la boutique', 'واتساب المتجر', 'Shop WhatsApp')}
      </h2>
      <p>
        {lang(
          locale,
          'Vos clients voient « Écrire sur WhatsApp » sur votre boutique, vos produits et leurs commandes. Gratuit, sur votre propre WhatsApp.',
          'يرى زبائنك زر «راسلنا عبر واتساب» في متجرك ومنتجاتك وطلباتهم. مجاني، على واتساب الخاص بك.',
          'Customers see “Write on WhatsApp” on your shop, products and their orders. Free, on your own WhatsApp.',
        )}
      </p>
      <form action={action} className="holiday-form">
        <label htmlFor="whatsapp-phone">
          {lang(locale, 'Numéro WhatsApp', 'رقم واتساب', 'WhatsApp number')}
        </label>
        <input
          id="whatsapp-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          placeholder="0555 12 34 56"
          defaultValue={whatsapp ? local(whatsapp) : ''}
          maxLength={20}
          required
        />
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {state.done && !error && (
          <p className="notice" role="status">
            {lang(locale, 'Numéro enregistré.', 'تم حفظ الرقم.', 'Number saved.')}
          </p>
        )}
        <SaveButton
          className="button"
          locale={locale}
          pending={pending}
          result={state}
          ok={!!state.done && !state.error}
        >
          {lang(locale, 'Enregistrer', 'حفظ', 'Save')}
        </SaveButton>
      </form>
      {whatsapp && (
        <form action={action}>
          <input type="hidden" name="remove" value="1" />
          <button className="button secondary small" type="submit" disabled={pending}>
            {lang(locale, 'Retirer le numéro', 'إزالة الرقم', 'Remove the number')}
          </button>
        </form>
      )}
    </section>
  );
}
