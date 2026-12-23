'use client';

import { useActionState, useEffect, useRef } from 'react';
import { writeToShopAction } from '@/app/messages/shop-actions';
import { lang, type Locale } from '@/lib/i18n';
import type { ShopChat as Thread } from '@/lib/orders-api';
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

/** A conversation with a shop before ordering (owner, 2026-12-18), same look as order chats. */
export function ShopChat({
  thread,
  shopSlug,
  shopName,
  productSlug,
  locale,
}: {
  readonly thread: Thread | null;
  readonly shopSlug: string;
  readonly shopName: string;
  readonly productSlug: string | null;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(writeToShopAction, {});
  const { sending, send, box } = useChatSend(action, state);
  const end = useRef<HTMLDivElement>(null);
  const count = (thread?.messages.length ?? 0) + sending.length;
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
              `Posez votre question à ${shopName} avant de commander : taille, couleur, délai, livraison…`,
              `اطرح سؤالك على ${shopName} قبل الطلب: المقاس، اللون، المدة، التوصيل…`,
              `Ask ${shopName} before ordering: size, colour, lead time, delivery…`,
            )}
          </p>
        ) : (
          thread?.messages.map((message) => (
            <div key={message.id} className={`chat__bubble ${message.mine ? 'is-mine' : ''}`}>
              <span className="chat__who">
                {message.mine ? lang(locale, 'Vous', 'أنت', 'You') : shopName}
              </span>
              <p>{message.body}</p>
              <time dateTime={message.createdAt}>{when(message.createdAt, locale)}</time>
            </div>
          ))
        )}
        <SendingBubbles bodies={sending} locale={locale} />
        <div ref={end} />
      </div>
      <form action={send} className="chat__composer" key={state.sent ?? 'new'}>
        <input type="hidden" name="shop" value={shopSlug} />
        {productSlug && <input type="hidden" name="product" value={productSlug} />}
        <label className="sr-only" htmlFor="shop-chat-body">
          {lang(locale, 'Votre message', 'رسالتك', 'Your message')}
        </label>
        <textarea
          ref={box}
          id="shop-chat-body"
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
