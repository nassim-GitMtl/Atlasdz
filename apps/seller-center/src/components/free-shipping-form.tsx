'use client';
import { SaveButton } from '@/components/save-button';
import type { FreeShipping } from '@atlas/contracts';
import { useActionState, useState } from 'react';
import { toggleCommune, toggleWilaya, wilayaState, type FreePlaces } from '@/lib/free-places';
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
  readonly wilayas: readonly {
    readonly id: string;
    readonly label: string;
    readonly communes: readonly { readonly id: string; readonly label: string }[];
  }[];
}) {
  const [state, action, pending] = useActionState(freeShippingAction, {});
  const [places, setPlaces] = useState<FreePlaces>({
    wilayaIds: current.wilayaIds,
    communeIds: current.communeIds ?? [],
  });
  const [some, setSome] = useState(places.wilayaIds.length + places.communeIds.length > 0);
  const [open, setOpen] = useState<string | null>(null);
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
          <small className="muted">
            {say(
              'Vide : gratuit dès le premier article',
              'فارغ: مجاني من أول منتج',
              'Empty: free from the first item',
            )}
          </small>
        </label>
        <fieldset className="free-shipping__modes">
          <legend>{say('Ce qui est gratuit', 'ما هو مجاني', 'What is free')}</legend>
          {(
            [
              [
                'DESK',
                say('Le bureau', 'المكتب', 'The office'),
                say(
                  'À domicile, le client paie seulement la différence (prix domicile − prix bureau). Sans prix bureau, il paie le prix domicile entier.',
                  'إلى المنزل، يدفع الزبون الفرق فقط (سعر المنزل − سعر المكتب). بدون سعر المكتب يدفع سعر المنزل كاملًا.',
                  'At home, the customer pays only the difference (home price − office price). Without an office price, the full home price.',
                ),
              ],
              [
                'BOTH',
                say('Le bureau et le domicile', 'المكتب والمنزل', 'Office and home'),
                say(
                  'Le client ne paie aucune livraison.',
                  'لا يدفع الزبون أي توصيل.',
                  'The customer pays no delivery at all.',
                ),
              ],
              [
                'HOME',
                say('Le domicile seulement', 'المنزل فقط', 'Home only'),
                say(
                  'Le bureau garde son prix.',
                  'يبقى المكتب بسعره.',
                  'The office keeps its price.',
                ),
              ],
            ] as const
          ).map(([value, name, detail]) => (
            <label key={value}>
              <input
                type="radio"
                name="modes"
                value={value}
                defaultChecked={current.modes === value}
              />
              <span>
                <strong>{name}</strong>
                <small>{detail}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>{say('Où', 'أين', 'Where')}</legend>
          <label>
            <input
              type="radio"
              name="where"
              value="all"
              checked={!some}
              onChange={() => setSome(false)}
            />{' '}
            {say('Partout', 'في كل مكان', 'Everywhere')}
          </label>
          <label>
            <input
              type="radio"
              name="where"
              value="some"
              checked={some}
              onChange={() => setSome(true)}
            />{' '}
            {say(
              'Wilayas ou communes choisies',
              'ولايات أو بلديات مختارة',
              'Chosen wilayas or communes',
            )}
          </label>
          {some && (
            <ul className="free-shipping__places">
              {places.wilayaIds.map((id) => (
                <input key={id} type="hidden" name="wilaya" value={id} />
              ))}
              {places.communeIds.map((id) => (
                <input key={id} type="hidden" name="commune" value={id} />
              ))}
              {wilayas.map((wilaya) => {
                const ids = wilaya.communes.map((commune) => commune.id);
                const state = wilayaState(places, wilaya.id, ids);
                const expanded = open === wilaya.id;
                const chosen = ids.filter((id) => places.communeIds.includes(id)).length;
                return (
                  <li key={wilaya.id}>
                    <div className="free-shipping__wilaya">
                      <label>
                        <input
                          type="checkbox"
                          checked={state === 'all'}
                          ref={(box) => {
                            if (box) box.indeterminate = state === 'some';
                          }}
                          onChange={() => setPlaces(toggleWilaya(places, wilaya.id, ids))}
                        />
                        {wilaya.label}
                      </label>
                      <button
                        type="button"
                        className="link-button"
                        aria-expanded={expanded}
                        onClick={() => setOpen(expanded ? null : wilaya.id)}
                      >
                        {state === 'some'
                          ? `${chosen} / ${ids.length} ${say('communes', 'بلديات', 'communes')}`
                          : say('Communes', 'البلديات', 'Communes')}
                      </button>
                    </div>
                    {expanded && (
                      <div className="free-shipping__wilayas">
                        {wilaya.communes.map((commune) => (
                          <label key={commune.id}>
                            <input
                              type="checkbox"
                              checked={state === 'all' || places.communeIds.includes(commune.id)}
                              onChange={() =>
                                setPlaces(toggleCommune(places, wilaya.id, ids, commune.id))
                              }
                            />
                            {commune.label}
                          </label>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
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
                  'Vérifiez le montant et, pour des endroits choisis, cochez au moins une wilaya ou une commune.',
                  'تحقق من المبلغ، وللأماكن المختارة حدّد ولاية أو بلدية واحدة على الأقل.',
                  'Check the amount and, for chosen places, tick at least one wilaya or commune.',
                )
              : copy[locale][state.error]}
          </p>
        )}
      </form>
    </section>
  );
}
