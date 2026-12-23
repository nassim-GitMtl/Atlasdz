'use client';
import { keepFields } from '@/lib/keep-fields';
import { SaveButton } from '@/components/save-button';

import { useActionState, useState } from 'react';
import { savePickupAction } from '@/app/delivery/actions';
import { lang, type Locale } from '@/lib/i18n';

type Place = { readonly id: string; readonly name: string };

/**
 * Seller Center › Livraison: the commune where the shop hands its parcels to couriers. Atlas
 * DZ's couriers count their price from its wilaya; without it, customers only see the shop's
 * own delivery rates.
 */
export function PickupForm({
  locale,
  wilayas,
  communes,
  current,
}: {
  readonly locale: Locale;
  readonly wilayas: readonly Place[];
  /** Every commune, with the id of its wilaya. */
  readonly communes: readonly (Place & { readonly wilayaId: string })[];
  readonly current: string | null;
}) {
  const [state, action, pending] = useActionState(savePickupAction, {});
  const start = communes.find((c) => c.id === current);
  const [wilaya, setWilaya] = useState(start?.wilayaId ?? '');
  const here = communes.filter((c) => c.wilayaId === wilaya);
  return (
    <section className="panel panel--pad pickup-card" aria-labelledby="pickup-title">
      <h2 id="pickup-title">
        {lang(locale, 'Commune d’expédition', 'بلدية الشحن', 'Pickup commune')}
      </h2>
      <p className="muted">
        {lang(
          locale,
          'Là où vous remettez vos colis au transporteur. Les clients voient le prix de chaque transporteur Atlas DZ depuis votre wilaya jusqu’à leur commune, et choisissent.',
          'حيث تسلّم طرودك للناقل. يرى الزبائن سعر كل ناقل لدى Atlas DZ من ولايتك إلى بلديتهم، ويختارون.',
          'Where you hand parcels to the courier. Customers see each Atlas DZ courier’s price from your wilaya to their commune, and choose.',
        )}
      </p>
      {current === null && (
        <p className="notice" role="note">
          {lang(
            locale,
            'Pas encore indiquée : vos clients ne voient que vos propres tarifs de livraison.',
            'لم تُحدد بعد: يرى زبائنك أسعار التوصيل الخاصة بك فقط.',
            'Not set yet: your customers only see your own delivery rates.',
          )}
        </p>
      )}
      <form action={action} onSubmit={keepFields(action)} className="pickup-form">
        <label>
          {lang(locale, 'Wilaya', 'الولاية', 'Wilaya')}
          <select value={wilaya} onChange={(event) => setWilaya(event.target.value)} required>
            <option value="" disabled>
              {lang(locale, 'Choisir', 'اختر', 'Choose')}
            </option>
            {wilayas.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {lang(locale, 'Commune', 'البلدية', 'Commune')}
          <select
            name="communeId"
            key={wilaya}
            defaultValue={start?.wilayaId === wilaya ? start.id : ''}
            required
            disabled={here.length === 0}
          >
            <option value="" disabled>
              {lang(locale, 'Choisir', 'اختر', 'Choose')}
            </option>
            {here.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <SaveButton
          className="button"
          locale={locale}
          pending={pending}
          result={state}
          ok={!!state.done && !state.error}
        >
          {lang(locale, 'Enregistrer', 'حفظ', 'Save')}
        </SaveButton>
      </form>
      {state.done && (
        <p className="notice success" role="status">
          {lang(
            locale,
            'Commune d’expédition enregistrée.',
            'تم حفظ بلدية الشحن.',
            'Pickup commune saved.',
          )}
        </p>
      )}
      {state.error && (
        <p className="notice error" role="alert">
          {state.error === 'forbidden' || state.error === 'unauthorized'
            ? lang(
                locale,
                'Réservé au propriétaire de la boutique (code de sécurité requis).',
                'مخصص لمالك المتجر (رمز الأمان مطلوب).',
                'For the shop owner (security code required).',
              )
            : lang(
                locale,
                'Enregistrement impossible. Réessayez.',
                'تعذّر الحفظ. أعد المحاولة.',
                'Could not save. Try again.',
              )}
        </p>
      )}
    </section>
  );
}
