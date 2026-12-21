'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { lang, localizedHref, type Locale } from '@/lib/i18n';
import { importRequestAction } from './actions';

export function ImportRequestForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(importRequestAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <form action={action} className="import-request-form">
      <input type="hidden" name="lang" value={locale} />
      <label htmlFor="ir-product">
        {say('Ce que vous cherchez', 'ما الذي تبحث عنه', 'What you are looking for')}
      </label>
      <textarea
        id="ir-product"
        name="product"
        defaultValue={state.values?.['product']}
        required
        minLength={3}
        maxLength={600}
        rows={3}
        placeholder={say(
          'Ex. : baskets Nike Air taille 42, noir',
          'مثال: حذاء Nike Air مقاس 42، أسود',
          'E.g. Nike Air sneakers size 42, black',
        )}
      />
      <label htmlFor="ir-link">
        {say('Lien du produit (facultatif)', 'رابط المنتج (اختياري)', 'Product link (optional)')}
      </label>
      <input
        id="ir-link"
        name="link"
        defaultValue={state.values?.['link']}
        type="url"
        maxLength={500}
        placeholder="https://…"
        dir="ltr"
      />
      <label htmlFor="ir-quantity">{say('Quantité', 'الكمية', 'Quantity')}</label>
      <input
        id="ir-quantity"
        name="quantity"
        type="number"
        min={1}
        max={999}
        defaultValue={state.values?.['quantity'] ?? 1}
        required
      />
      <label htmlFor="ir-budget">
        {say('Budget (DA, facultatif)', 'الميزانية (دج، اختياري)', 'Budget (DA, optional)')}
      </label>
      <input
        id="ir-budget"
        name="budget"
        defaultValue={state.values?.['budget']}
        inputMode="numeric"
        pattern="[0-9 ]*"
        maxLength={12}
      />
      {state.error === 'auth' ? (
        <p className="notice error" role="alert">
          {say(
            'Connectez-vous pour envoyer la demande.',
            'سجّل الدخول لإرسال الطلب.',
            'Sign in to send the request.',
          )}{' '}
          <Link href={localizedHref('/login', locale, { next: '/import-request' })}>
            {say('Se connecter', 'تسجيل الدخول', 'Sign in')}
          </Link>
        </p>
      ) : state.error ? (
        <p className="notice error" role="alert">
          {state.error === 'invalid'
            ? say(
                'Vérifiez la description (3 caractères au moins), le lien et la quantité.',
                'تحقق من الوصف (3 أحرف على الأقل) والرابط والكمية.',
                'Check the description (at least 3 characters), the link and the quantity.',
              )
            : say(
                'Envoi impossible pour le moment. Réessayez.',
                'تعذّر الإرسال حاليًا. أعد المحاولة.',
                'Could not send right now. Try again.',
              )}
        </p>
      ) : null}
      <button className="button button--primary" type="submit" disabled={pending}>
        {pending
          ? say('Envoi…', 'جارٍ الإرسال…', 'Sending…')
          : say('Envoyer la demande', 'إرسال الطلب', 'Send the request')}
      </button>
      <p className="muted">
        {say(
          'Réponse dans vos Messages. Rien n’est commandé tant que vous n’avez pas accepté le prix.',
          'الرد في رسائلك. لا يُطلب شيء حتى تقبل السعر.',
          'The answer comes in your Messages. Nothing is ordered until you accept the price.',
        )}
      </p>
    </form>
  );
}
