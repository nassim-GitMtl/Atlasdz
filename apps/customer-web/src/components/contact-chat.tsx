'use client';

import type { TeamTicketDetail } from '@atlas/contracts';
import { useActionState, useEffect, useRef } from 'react';
import { contactReplyAction } from '@/app/contact/actions';
import { contactWhen } from '@/lib/contact-copy';
import { lang, type Locale } from '@/lib/i18n';
import { SendingBubbles, useChatSend } from './chat-sending';

/** The conversation with the Atlas team, same look as the order chats. */
export function ContactChat({
  ticket,
  locale,
}: {
  readonly ticket: TeamTicketDetail;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(contactReplyAction, {});
  const end = useRef<HTMLDivElement>(null);
  const { sending, send, box } = useChatSend(action, state);
  const count = ticket.messages.length + sending.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  return (
    <div className="chat">
      <div className="chat__messages" role="log" aria-live="polite">
        {ticket.messages.map((message) => (
          <div key={message.id} className={`chat__bubble ${message.mine ? 'is-mine' : 'is-staff'}`}>
            <span className="chat__who">
              {message.mine
                ? lang(locale, 'Vous', 'أنت', 'You')
                : lang(locale, 'Équipe Atlas', 'فريق أطلس', 'Atlas team')}
            </span>
            {message.body && <p>{message.body}</p>}
            {message.imageUrl && (
              <a href={message.imageUrl} target="_blank" rel="noreferrer">
                <img loading="lazy" className="chat__photo" src={message.imageUrl} alt="" />
              </a>
            )}
            <time dateTime={message.createdAt}>{contactWhen(message.createdAt, locale)}</time>
          </div>
        ))}
        <SendingBubbles bodies={sending} locale={locale} />
        <div ref={end} />
      </div>
      <p className="contact-note">
        {lang(
          locale,
          'Quand l’équipe répond, vous recevez une notification et un email.',
          'عندما يردّ الفريق، يصلك إشعار وبريد إلكتروني.',
          'When the team answers, you get a notification and an email.',
        )}
      </p>
      <form action={send} className="chat__composer" key={state.sent ?? 'new'}>
        <input type="hidden" name="ticketId" value={ticket.id} />
        <label className="sr-only" htmlFor="contact-reply">
          {lang(locale, 'Votre réponse', 'ردّك', 'Your reply')}
        </label>
        <textarea
          ref={box}
          id="contact-reply"
          name="body"
          maxLength={2000}
          rows={2}
          placeholder={lang(locale, 'Écrire un message…', 'اكتب رسالة…', 'Write a message…')}
        />
        <label className="contact-photo">
          <span className="sr-only">{lang(locale, 'Photo', 'صورة', 'Photo')}</span>
          <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
        </label>
        <button className="button button--primary" type="submit" disabled={pending}>
          {lang(locale, 'Envoyer', 'إرسال', 'Send')}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="form-error">
          {state.error === 'photo'
            ? lang(
                locale,
                'Photo refusée : JPEG, PNG ou WebP, 5 Mo au plus.',
                'الصورة مرفوضة: JPEG أو PNG أو WebP، 5 ميغابايت كحد أقصى.',
                'Photo refused: JPEG, PNG or WebP, 5 MB at most.',
              )
            : lang(
                locale,
                'Message non envoyé. Réessayez.',
                'لم تُرسل الرسالة. أعد المحاولة.',
                'Not sent. Try again.',
              )}
        </p>
      )}
    </div>
  );
}
