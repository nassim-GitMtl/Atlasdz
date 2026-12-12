'use client';
import { useActionState } from 'react';
import { answerConfirmationAction } from '@/app/orders/actions';
import { lang, type Locale } from '@/lib/i18n';

/**
 * « Confirmez votre commande » (owner, 2026-12-12): shops accept an order only once the client
 * confirmed it. « Ce n'est pas moi » stops it.
 */
export function OrderConfirmBox({
  orderId,
  locale,
  total,
}: {
  readonly orderId: string;
  readonly locale: Locale;
  readonly total: string;
}) {
  const [state, action, pending] = useActionState(answerConfirmationAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <form action={action} className="order-confirm-box" aria-labelledby="order-confirm-title">
      <input type="hidden" name="orderId" value={orderId} />
      <h2 id="order-confirm-title">
        {say('Confirmez votre commande', 'أكّد طلبك', 'Confirm your order')}
      </h2>
      <p>
        {say(
          `La boutique prépare votre commande dès que vous la confirmez. À payer à la livraison : ${total}.`,
          `يحضّر المتجر طلبك بمجرد تأكيده. المبلغ عند الاستلام: ${total}.`,
          `The shop prepares your order as soon as you confirm it. To pay on delivery: ${total}.`,
        )}
      </p>
      <div className="order-confirm-box__actions">
        <button
          className="button button--primary"
          name="answer"
          value="CONFIRMED"
          type="submit"
          disabled={pending}
        >
          {say('Oui, je confirme', 'نعم، أؤكد', 'Yes, I confirm')}
        </button>
        <button
          className="button button--secondary"
          name="answer"
          value="DISOWNED"
          type="submit"
          disabled={pending}
        >
          {say('Ce n’est pas moi', 'لست أنا', 'This is not me')}
        </button>
      </div>
      {state.error && (
        <p className="notice error" role="alert">
          {say(
            'La réponse n’a pas pu être enregistrée. Réessayez.',
            'تعذّر تسجيل الرد. أعد المحاولة.',
            'Your answer could not be saved. Try again.',
          )}
        </p>
      )}
    </form>
  );
}
