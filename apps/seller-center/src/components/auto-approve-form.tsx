'use client';

import { useActionState } from 'react';
import { autoApproveAction } from '@/app/admin/actions';

// Its own module: Mes produits and the review queue load this switch, not every admin form.
/**
 * Automatic approval switch: for every seller (no sellerId) or for one. While on, new offers
 * and product proposals (once their photo is attached) go live without staff; turning it on
 * also puts online what is waiting.
 */
export function AutoApproveForm({
  locale,
  sellerId,
  on,
  everyone = false,
}: {
  readonly locale: 'fr' | 'ar' | 'en';
  readonly sellerId?: string;
  readonly on: boolean;
  /** For one seller: the switch for every seller is already on. */
  readonly everyone?: boolean;
}) {
  const [state, action, pending] = useActionState(autoApproveAction, {});
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  return (
    <form action={action} className="auto-approve">
      <input type="hidden" name="lang" value={locale} />
      {sellerId && <input type="hidden" name="sellerId" value={sellerId} />}
      <input type="hidden" name="autoApprove" value={on ? 'off' : 'on'} />
      <div className="auto-approve__text">
        <strong>
          {sellerId
            ? say(
                'Validation automatique pour ce vendeur',
                'الموافقة التلقائية لهذا البائع',
                'Automatic approval for this seller',
              )
            : say(
                'Validation automatique pour tous les vendeurs',
                'الموافقة التلقائية لكل البائعين',
                'Automatic approval for every seller',
              )}{' '}
          <span className={`badge badge--${on || everyone ? 'good' : 'wait'}`}>
            {on
              ? say('Activée', 'مفعّلة', 'On')
              : everyone
                ? say('Activée pour tous', 'مفعّلة للجميع', 'On for everyone')
                : say('Désactivée', 'معطّلة', 'Off')}
          </span>
        </strong>
        <small>
          {say(
            'Activée : les nouvelles offres et les produits proposés (avec leur photo) sont en ligne sans attendre l’équipe ; vous pouvez toujours les suspendre ou les retirer. En l’activant, ce qui attend est mis en ligne.',
            'عند التفعيل: تُنشر العروض الجديدة والمنتجات المقترحة (مع صورتها) دون انتظار الفريق؛ يمكنك دائمًا إيقافها أو حذفها. عند التفعيل يُنشر ما ينتظر.',
            'On: new offers and proposed products (with their photo) go live without waiting for staff; you can still pause or remove them. Turning it on publishes what is waiting.',
          )}
        </small>
      </div>
      <button className={on ? 'button secondary' : 'button'} type="submit" disabled={pending}>
        {on ? say('Désactiver', 'تعطيل', 'Turn off') : say('Activer', 'تفعيل', 'Turn on')}
      </button>
      {state.approved && (
        <p role="status" className="notice success">
          {say(
            `Mis en ligne : ${state.approved.offers} offre(s) et ${state.approved.products} produit(s) qui attendaient.`,
            `نُشر: ${state.approved.offers} عرض و${state.approved.products} منتج كانت تنتظر.`,
            `Published: ${state.approved.offers} offer(s) and ${state.approved.products} product(s) that were waiting.`,
          )}
        </p>
      )}
      {state.error && (
        <p role="alert" className="notice error">
          {say(
            'Le changement n’a pas été enregistré. Réessayez.',
            'لم يُحفظ التغيير. أعد المحاولة.',
            'The change was not saved. Try again.',
          )}
        </p>
      )}
    </form>
  );
}
