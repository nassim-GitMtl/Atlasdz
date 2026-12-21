'use client';
import { SaveButton } from '@/components/save-button';
import type { FreeShipping } from '@atlas/contracts';
import { useActionState, useState } from 'react';
import { freeShippingAction } from '@/app/delivery/actions';
import { copy, lang, type Locale } from '@/lib/i18n';

/**
 * « Livraison gratuite dès X DA » (owner, 2026-12-12): the shop's delivery costs the client
 * nothing once its items reach the amount, at home, at the office or both, everywhere or in
 * chosen wilayas. Clients see it on the shop's products and in the cart.
 */
export function FreeShippingForm({
  locale,
  current,
  wilayas,
}: {
  readonly locale: Locale;
  readonly current: FreeShipping;
  readonly wilayas: readonly { readonly id: string; readonly label: string }[];
}) {
  const [state, action, pending] = useActionState(freeShippingAction, {});
  const [some, setSome] = useState(current.wilayaIds.length > 0);
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const amount =
    current.minSubtotalMinor % 100 === 0
      ? String(current.minSubtotalMinor / 100)
      : (current.minSubtotalMinor / 100).toFixed(2);
  return (
    <section className="panel panel--pad free-shipping" aria-labelledby="free-shipping-title">
      <h2 id="free-shipping-title">{say('Livraison gratuite', 'توصيل مجاني', 'Free shipping')}</h2>
      <p className="muted">
        {say(
          'Offrez la livraison à partir d’un montant d’achat chez vous. Vos clients voient « Livraison gratuite dès … DA » sur vos produits et dans leur panier.',
          'قدّم التوصيل مجانًا ابتداءً من مبلغ شراء لديك. يرى زبائنك «توصيل مجاني ابتداءً من … دج» على منتجاتك وفي سلتهم.',
          'Offer delivery from an order amount at your shop. Customers see “Free shipping from … DA” on your products and in their cart.',
        )}
      </p>
      <form action={action} className="free-shipping__form">
        <label className="check-line">
          <input type="checkbox" name="enabled" defaultChecked={current.enabled} />
          {say('Activer la livraison gratuite', 'تفعيل التوصيل المجاني', 'Turn on free shipping')}
        </label>
        <label>
          {say(
            'Dès (DA d’achat chez vous)',
            'ابتداءً من (دج من مشترياتك)',
            'From (DA of purchases at your shop)',
          )}
          <input
            name="min"
            inputMode="decimal"
            dir="ltr"
            defaultValue={amount === '0' ? '' : amount}
            placeholder="5000"
          />
        </label>
        <fieldset>
          <legend>{say('Pour', 'لـ', 'For')}</legend>
          <label>
            <input
              type="radio"
              name="modes"
              value="BOTH"
              defaultChecked={current.modes === 'BOTH'}
            />{' '}
            {say('Domicile et bureau', 'المنزل والمكتب', 'Home and office')}
          </label>
          <label>
            <input
              type="radio"
              name="modes"
              value="HOME"
              defaultChecked={current.modes === 'HOME'}
            />{' '}
            {say('Domicile seulement', 'المنزل فقط', 'Home only')}
          </label>
          <label>
            <input
              type="radio"
              name="modes"
              value="DESK"
              defaultChecked={current.modes === 'DESK'}
            />{' '}
            {say('Bureau seulement', 'المكتب فقط', 'Office only')}
          </label>
        </fieldset>
        <fieldset>
          <legend>{say('Wilayas', 'الولايات', 'Wilayas')}</legend>
          <label>
            <input
              type="radio"
              name="where"
              value="all"
              checked={!some}
              onChange={() => setSome(false)}
            />{' '}
            {say('Toutes', 'كلها', 'All')}
          </label>
          <label>
            <input
              type="radio"
              name="where"
              value="some"
              checked={some}
              onChange={() => setSome(true)}
            />{' '}
            {say('Choisir…', 'اختيار…', 'Choose…')}
          </label>
          {some && (
            <div className="free-shipping__wilayas">
              {wilayas.map((wilaya) => (
                <label key={wilaya.id}>
                  <input
                    type="checkbox"
                    name="wilaya"
                    value={wilaya.id}
                    defaultChecked={current.wilayaIds.includes(wilaya.id)}
                  />{' '}
                  {wilaya.label}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <SaveButton
          className="button"
          locale={locale}
          pending={pending}
          result={state}
          ok={!!state.done && !state.error}
        >
          {pending ? say('Envoi…', 'جارٍ الإرسال…', 'Sending…') : say('Enregistrer', 'حفظ', 'Save')}
        </SaveButton>
        {state.done && !state.error && (
          <p className="notice success" role="status">
            {say(
              'Livraison gratuite enregistrée.',
              'تم حفظ التوصيل المجاني.',
              'Free shipping saved.',
            )}
          </p>
        )}
        {state.error && (
          <p className="notice error" role="alert">
            {state.error === 'invalid'
              ? say(
                  'Indiquez un montant en DA et, si vous choisissez des wilayas, au moins une.',
                  'أدخل مبلغًا بالدينار، وإن اخترت ولايات فواحدة على الأقل.',
                  'Enter an amount in DA and, if you choose wilayas, at least one.',
                )
              : copy[locale][state.error]}
          </p>
        )}
      </form>
    </section>
  );
}
