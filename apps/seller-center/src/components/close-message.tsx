'use client';

import { useActionState } from 'react';
import { closeMessageAction } from '@/app/messages/actions';
import { lang, type Locale } from '@/lib/i18n';

/**
 * « Fermer — c'est réglé » (owner, 2026-12-23): the conversation no longer waits for an answer.
 * A new message opens it again by itself. Answered conversations close too (2026-12-24).
 */
export function CloseMessage({
  kind,
  threadId,
  at,
  locale,
  short = false,
}: {
  readonly kind: 'ORDER' | 'SHOP' | 'QUESTION';
  readonly threadId: string;
  /** Time of the last message on screen: one arriving meanwhile is never hidden. */
  readonly at: string;
  readonly locale: Locale;
  /** In a list: the button alone. */
  readonly short?: boolean;
}) {
  const [state, action, pending] = useActionState(closeMessageAction, {});
  return (
    <form action={action} className="chat__close">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="threadId" value={threadId} />
      <input type="hidden" name="at" value={at} />
      <button
        className={`button secondary${short ? ' small' : ''}`}
        type="submit"
        disabled={pending}
      >
        ✓{' '}
        {kind === 'QUESTION'
          ? lang(locale, 'Fermer sans répondre', 'إغلاق دون رد', 'Close without answering')
          : short
            ? lang(locale, 'Fermer', 'إغلاق', 'Close')
            : lang(locale, 'Fermer — c’est réglé', 'إغلاق — تم الحل', 'Close — it is settled')}
      </button>
      {!short && kind !== 'QUESTION' && (
        <small className="muted">
          {lang(
            locale,
            'Un nouveau message la rouvre.',
            'رسالة جديدة تعيد فتحها.',
            'A new message opens it again.',
          )}
        </small>
      )}
      {state.error && (
        <p role="alert" className="notice error">
          {lang(
            locale,
            'Non enregistré. Réessayez.',
            'لم يُحفظ. أعد المحاولة.',
            'Not saved. Try again.',
          )}
        </p>
      )}
    </form>
  );
}
