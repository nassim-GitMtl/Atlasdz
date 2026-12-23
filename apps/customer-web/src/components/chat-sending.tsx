'use client';

import { useEffect, useOptimistic, useRef } from 'react';
import { lang, type Locale } from '@/lib/i18n';

/**
 * A message shows in the conversation the moment it is sent, marked « Envoi… », and the box
 * empties at once (owner, 2026-12-23: « every click updates the screen before the server even
 * answers »). If it is refused, the bubble goes and the text comes back in the box.
 */
export function useChatSend(
  dispatch: (form: FormData) => void,
  result: { readonly error?: unknown },
) {
  const [sending, add] = useOptimistic<readonly string[], string>([], (list, body) => [
    ...list,
    body,
  ]);
  const box = useRef<HTMLTextAreaElement>(null);
  const last = useRef('');
  useEffect(() => {
    if (result.error && box.current && !box.current.value) box.current.value = last.current;
  }, [result]);
  const send = (form: FormData) => {
    const body = String(form.get('body') ?? '').trim();
    if (body) add(body);
    last.current = body;
    box.current?.form?.reset();
    dispatch(form);
  };
  return { sending, send, box };
}

/** The messages on their way, at the end of the conversation. */
export function SendingBubbles({
  bodies,
  locale,
}: {
  readonly bodies: readonly string[];
  readonly locale: Locale;
}) {
  return bodies.map((body, index) => (
    <div key={`sending-${index}`} className="chat__bubble is-mine is-sending">
      <span className="chat__who">{lang(locale, 'Vous', 'أنت', 'You')}</span>
      <p>{body}</p>
      <span className="chat__status">{lang(locale, 'Envoi…', 'جارٍ الإرسال…', 'Sending…')}</span>
    </div>
  ));
}
