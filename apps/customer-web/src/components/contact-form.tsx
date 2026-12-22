'use client';

import { useActionState, useState } from 'react';
import { contactAction } from '@/app/contact/actions';
import { contactTopics } from '@/lib/contact-copy';
import { lang, localizedHref, type Locale } from '@/lib/i18n';

/** « Contactez-nous »: the topic, an optional order, the message and an optional photo. */
export function ContactForm({
  locale,
  orders,
}: {
  readonly locale: Locale;
  readonly orders: readonly { id: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(contactAction, {});
  const [topic, setTopic] = useState('ORDER');
  return (
    <form action={action} className="contact-form">
      <input type="hidden" name="lang" value={locale} />
      <fieldset className="contact-topics">
        <legend>{lang(locale, 'C’est à propos de…', 'الموضوع…', 'It is about…')}</legend>
        {contactTopics(locale).map((choice) => (
          <label key={choice.value} className="contact-topic">
            <input
              type="radio"
              name="topic"
              value={choice.value}
              checked={topic === choice.value}
              onChange={() => setTopic(choice.value)}
            />
            <span>{choice.label}</span>
          </label>
        ))}
      </fieldset>
      {topic === 'ORDER' && orders.length > 0 && (
        <label>
          {lang(
            locale,
            'Quelle commande ? (facultatif)',
            'أي طلب؟ (اختياري)',
            'Which order? (optional)',
          )}
          <select name="sellerOrderId" defaultValue="">
            <option value="">
              {lang(locale, 'Aucune en particulier', 'بلا تحديد', 'None in particular')}
            </option>
            {orders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {lang(locale, 'Votre message', 'رسالتك', 'Your message')}
        <textarea
          name="body"
          required
          minLength={5}
          maxLength={2000}
          rows={5}
          placeholder={lang(
            locale,
            'Expliquez-nous en quelques mots…',
            'اشرح لنا في بضع كلمات…',
            'Tell us in a few words…',
          )}
        />
      </label>
      <label>
        {lang(
          locale,
          'Ajouter une photo (facultatif)',
          'إضافة صورة (اختياري)',
          'Add a photo (optional)',
        )}
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
      </label>
      <button className="button button--primary" type="submit" disabled={pending}>
        {lang(locale, 'Envoyer à l’équipe Atlas', 'إرسال إلى فريق أطلس', 'Send to the Atlas team')}
      </button>
      {state.error && (
        <p role="alert" className="form-error">
          {state.error === 'invalid' ? (
            lang(
              locale,
              'Choisissez un sujet et écrivez au moins 5 caractères.',
              'اختر موضوعًا واكتب 5 أحرف على الأقل.',
              'Choose a topic and write at least 5 characters.',
            )
          ) : state.error === 'photo' ? (
            lang(
              locale,
              'Photo refusée : JPEG, PNG ou WebP, 5 Mo au plus.',
              'الصورة مرفوضة: JPEG أو PNG أو WebP، 5 ميغابايت كحد أقصى.',
              'Photo refused: JPEG, PNG or WebP, 5 MB at most.',
            )
          ) : state.error === 'guest' ? (
            <>
              {lang(
                locale,
                'Finalisez d’abord votre compte (mot de passe), puis écrivez-nous.',
                'أكمل حسابك أولًا (كلمة المرور)، ثم راسلنا.',
                'Finish your account first (password), then write to us.',
              )}{' '}
              <a href={localizedHref('/account', locale)}>
                {lang(locale, 'Finaliser mon compte', 'إكمال حسابي', 'Finish my account')}
              </a>
            </>
          ) : (
            lang(
              locale,
              'Message non envoyé. Réessayez.',
              'لم تُرسل الرسالة. أعد المحاولة.',
              'Not sent. Try again.',
            )
          )}
        </p>
      )}
    </form>
  );
}
