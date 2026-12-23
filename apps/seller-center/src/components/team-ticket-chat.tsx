'use client';

import type { TeamTicketDetail } from '@atlas/contracts';
import { useActionState, useEffect, useRef } from 'react';
import { closeTicketAction, sendTicketAction } from '@/app/help/actions';
import { lang, type Locale } from '@/lib/i18n';
import { ticketWhen } from '@/lib/team-tickets-copy';

/** A request's chat (owner, 2026-12-22): text and photos, same look as order chats. */
export function TeamTicketChat({
  ticket,
  locale,
  staff,
}: {
  readonly ticket: TeamTicketDetail;
  readonly locale: Locale;
  readonly staff: boolean;
}) {
  const [state, action, pending] = useActionState(sendTicketAction, {});
  const [closed, close, closing] = useActionState(closeTicketAction, {});
  const end = useRef<HTMLDivElement>(null);
  const count = ticket.messages.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  const who = (author: 'SELLER' | 'STAFF' | 'CUSTOMER', mine: boolean) =>
    mine
      ? lang(locale, 'Vous', 'أنت', 'You')
      : author === 'STAFF'
        ? lang(locale, 'Équipe Atlas', 'فريق أطلس', 'Atlas team')
        : (ticket.shop?.name ??
          (ticket.customer?.label || lang(locale, 'Client', 'زبون', 'Customer')));
  const error = state.error ?? closed.error;
  return (
    <div className="chat">
      <div className="chat__messages" role="log" aria-live="polite">
        {ticket.messages.map((message) => (
          <div key={message.id} className={`chat__bubble ${message.mine ? 'is-mine' : ''}`}>
            <span className="chat__who">{who(message.author, message.mine)}</span>
            {message.body && <p>{message.body}</p>}
            {message.imageUrl && (
              <a href={message.imageUrl} target="_blank" rel="noreferrer">
                <img loading="lazy" className="chat__photo" src={message.imageUrl} alt="" />
              </a>
            )}
            <time dateTime={message.createdAt}>{ticketWhen(message.createdAt, locale)}</time>
          </div>
        ))}
        <div ref={end} />
      </div>
      {ticket.status === 'CLOSED' && (
        <p className="empty-state">
          {lang(
            locale,
            'Demande clôturée. Un nouveau message la rouvre.',
            'الطلب مغلق. رسالة جديدة تعيد فتحه.',
            'Request closed. A new message reopens it.',
          )}
        </p>
      )}
      <form action={action} className="chat__composer" key={state.sent ?? 'new'}>
        <input type="hidden" name="ticketId" value={ticket.id} />
        <input type="hidden" name="side" value={staff ? 'staff' : 'shop'} />
        <label className="sr-only" htmlFor="team-ticket-body">
          {lang(locale, 'Votre message', 'رسالتك', 'Your message')}
        </label>
        <textarea
          id="team-ticket-body"
          name="body"
          maxLength={2000}
          rows={2}
          placeholder={lang(locale, 'Écrire un message…', 'اكتب رسالة…', 'Write a message…')}
        />
        <label className="button button--secondary chat__attach">
          {lang(locale, '📷 Photo', '📷 صورة', '📷 Photo')}
          <input
            className="sr-only"
            type="file"
            name="photo"
            accept="image/jpeg,image/png,image/webp"
          />
        </label>
        <button className="button button--primary" type="submit" disabled={pending}>
          {lang(locale, 'Envoyer', 'إرسال', 'Send')}
        </button>
      </form>
      {ticket.status !== 'CLOSED' && (
        <form action={close}>
          <input type="hidden" name="ticketId" value={ticket.id} />
          <input type="hidden" name="side" value={staff ? 'staff' : 'shop'} />
          <button className="button button--secondary" type="submit" disabled={closing}>
            {lang(locale, 'Clôturer la demande', 'إغلاق الطلب', 'Close the request')}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error === 'photo'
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
