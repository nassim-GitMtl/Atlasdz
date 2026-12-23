'use client';

import { useActionState, useEffect, useRef } from 'react';
import { answerShopChatAction } from '@/app/messages/actions';
import type { ShopChat as Thread } from '@/lib/api';
import { lang, type Locale } from '@/lib/i18n';

const when = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleString(locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    timeZone: 'Africa/Algiers',
  });

/** A client's questions before ordering (owner, 2026-12-18), same look as order chats. */
export function ShopChat({ thread, locale }: { readonly thread: Thread; readonly locale: Locale }) {
  const [state, action, pending] = useActionState(answerShopChatAction, {});
  const end = useRef<HTMLDivElement>(null);
  const count = thread.messages.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  return (
    <div className="chat">
      <div className="chat__messages" role="log" aria-live="polite">
        {thread.messages.map((message) => (
          <div key={message.id} className={`chat__bubble ${message.mine ? 'is-mine' : ''}`}>
            <span className="chat__who">
              {message.mine ? lang(locale, 'Vous', 'أنت', 'You') : thread.client}
            </span>
            <p>{message.body}</p>
            <time dateTime={message.createdAt}>{when(message.createdAt, locale)}</time>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form action={action} className="chat__composer" key={state.sent ?? 'new'}>
        <input type="hidden" name="threadId" value={thread.id} />
        <label className="sr-only" htmlFor="shop-chat-body">
          {lang(locale, 'Votre réponse', 'ردّك', 'Your answer')}
        </label>
        <textarea
          id="shop-chat-body"
          name="body"
          required
          maxLength={2000}
          rows={2}
          placeholder={lang(locale, 'Votre réponse…', 'ردّك…', 'Your answer…')}
        />
        <button className="button button--primary" type="submit" disabled={pending}>
          {lang(locale, 'Envoyer', 'إرسال', 'Send')}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="form-error">
          {lang(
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
