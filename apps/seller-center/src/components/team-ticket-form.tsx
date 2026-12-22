'use client';

import { useActionState } from 'react';
import { createTicketAction } from '@/app/help/actions';
import { lang, type Locale } from '@/lib/i18n';
import { TEAM_TOPICS, topicLabel } from '@/lib/team-tickets-copy';

/** « Nouvelle demande » (shop), or « Écrire à une boutique » (team, with the shop chosen). */
export function TeamTicketForm({
  locale,
  sellerId,
}: {
  readonly locale: Locale;
  readonly sellerId?: string;
}) {
  const [state, action, pending] = useActionState(createTicketAction, {});
  return (
    <form action={action} className="form-panel team-ticket-form">
      <input type="hidden" name="lang" value={locale} />
      {sellerId && (
        <>
          <input type="hidden" name="side" value="staff" />
          <input type="hidden" name="sellerId" value={sellerId} />
        </>
      )}
      <label>
        {lang(locale, 'Sujet', 'الموضوع', 'Topic')}
        <select name="topic" required defaultValue="">
          <option value="" disabled>
            {lang(locale, 'Choisir…', 'اختر…', 'Choose…')}
          </option>
          {TEAM_TOPICS.map((topic) => (
            <option key={topic} value={topic}>
              {topicLabel(locale, topic)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {lang(locale, 'Titre', 'العنوان', 'Title')}
        <input name="subject" required minLength={3} maxLength={120} />
      </label>
      <label>
        {lang(locale, 'Message', 'الرسالة', 'Message')}
        <textarea name="body" required maxLength={2000} rows={5} />
      </label>
      <label>
        {lang(locale, 'Photo (facultatif)', 'صورة (اختياري)', 'Photo (optional)')}
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
      </label>
      <button className="button button--primary" type="submit" disabled={pending}>
        {lang(locale, 'Envoyer', 'إرسال', 'Send')}
      </button>
      {state.error && (
        <p role="alert" className="form-error">
          {state.error === 'invalid'
            ? lang(
                locale,
                'Choisissez un sujet, un titre (3 caractères min.) et écrivez un message.',
                'اختر موضوعًا وعنوانًا (3 أحرف على الأقل) واكتب رسالة.',
                'Choose a topic, a title (3+ characters) and write a message.',
              )
            : state.error === 'photo'
              ? lang(
                  locale,
                  'Photo refusée : JPEG, PNG ou WebP, 5 Mo au plus.',
                  'الصورة مرفوضة: JPEG أو PNG أو WebP، 5 ميغابايت كحد أقصى.',
                  'Photo refused: JPEG, PNG or WebP, 5 MB at most.',
                )
              : lang(
                  locale,
                  'Demande non envoyée. Réessayez.',
                  'لم يُرسل الطلب. أعد المحاولة.',
                  'Request not sent. Try again.',
                )}
        </p>
      )}
    </form>
  );
}
