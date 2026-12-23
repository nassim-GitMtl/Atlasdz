'use client';

import type { SupportDetail } from '@atlas/contracts';
import { useActionState, useEffect, useRef, useState } from 'react';
import { sendMessageAction } from '@/app/messages/actions';
import { lang, type Locale } from '@/lib/i18n';
import { SendingBubbles, useChatSend } from './chat-sending';

const when = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleString(locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    timeZone: 'Africa/Algiers',
  });

/**
 * One order's conversation (owner, 2026-12-10): bubbles (yours on the end side), the shop's and
 * Atlas DZ's, and a composer. A new request id per message makes resends safe.
 */
export function OrderChat({
  detail,
  sellerOrderId,
  shopName,
  locale,
}: {
  readonly detail: SupportDetail | null;
  readonly sellerOrderId: string;
  readonly shopName: string;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(sendMessageAction, {});
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [seen, setSeen] = useState(state.sent);
  if (state.sent !== seen) {
    setSeen(state.sent);
    setRequestId(crypto.randomUUID());
  }
  const end = useRef<HTMLDivElement>(null);
  const { sending, send, box } = useChatSend(action, state);
  const count = (detail?.messages.length ?? 0) + sending.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  return (
    <div className="chat">
      <div className="chat__messages" role="log" aria-live="polite">
        {count === 0 ? (
          <p className="chat__empty">
            {lang(
              locale,
              `Écrivez à ${shopName} : question, adresse, créneau de livraison…`,
              `اكتب إلى ${shopName}: سؤال، عنوان، موعد التوصيل…`,
              `Write to ${shopName}: a question, the address, a delivery time…`,
            )}
          </p>
        ) : (
          detail?.messages.map((message) => {
            const mine = message.attribution === 'CUSTOMER';
            return (
              <div
                key={message.version}
                className={`chat__bubble ${mine ? 'is-mine' : message.attribution === 'STAFF' ? 'is-staff' : ''}`}
              >
                <span className="chat__who">
                  {mine
                    ? lang(locale, 'Vous', 'أنت', 'You')
                    : message.attribution === 'STAFF'
                      ? 'Atlas DZ'
                      : shopName}
                </span>
                <p>{message.body}</p>
                <time dateTime={message.createdAt}>{when(message.createdAt, locale)}</time>
              </div>
            );
          })
        )}
        <SendingBubbles bodies={sending} locale={locale} />
        <div ref={end} />
      </div>
      <form action={send} className="chat__composer" key={state.sent ?? 'new'}>
        <input type="hidden" name="sellerOrderId" value={sellerOrderId} />
        <input type="hidden" name="requestId" value={requestId} />
        <label className="sr-only" htmlFor="chat-body">
          {lang(locale, 'Votre message', 'رسالتك', 'Your message')}
        </label>
        <textarea
          ref={box}
          id="chat-body"
          name="body"
          required
          maxLength={2000}
          rows={2}
          placeholder={lang(locale, 'Votre message…', 'رسالتك…', 'Your message…')}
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
