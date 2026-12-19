'use client';
import type { ShippingOffice } from '@atlas/contracts';
import { useActionState } from 'react';
import { addOfficeAction, removeOfficeAction } from '@/app/delivery/actions';
import { copy, lang, type Locale } from '@/lib/i18n';

/**
 * « Bureaux d'expédition » (owner, 2026-12-19): the shop's courier offices with their Google Maps
 * link. One is picked for each order collected at an office; the client sees it and its map.
 */
export function ShippingOfficesForm({
  locale,
  offices,
}: {
  readonly locale: Locale;
  readonly offices: readonly ShippingOffice[];
}) {
  const [state, action, pending] = useActionState(addOfficeAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <section className="panel panel--pad" aria-labelledby="shipping-offices-title">
      <h2 id="shipping-offices-title">
        {say('Bureaux d’expédition', 'مكاتب الشحن', 'Shipping offices')}
      </h2>
      <p className="muted">
        {say(
          'Les bureaux du transporteur où vos clients retirent leurs colis. Pour chaque commande « retrait au bureau », choisissez le bureau : le client voit son nom, son adresse et le lien Google Maps.',
          'مكاتب شركة التوصيل التي يستلم منها زبائنك طرودهم. لكل طلب «استلام من المكتب» اختر المكتب: يرى الزبون اسمه وعنوانه ورابط خرائط Google.',
          'The courier offices where your customers collect their parcels. For each « office pickup » order, pick the office: the customer sees its name, address and Google Maps link.',
        )}
      </p>
      {offices.length > 0 && (
        <ul className="office-list">
          {offices.map((office) => (
            <li key={office.id}>
              <strong>{office.name}</strong>
              {office.address && <span> · {office.address}</span>}
              {office.mapsUrl && (
                <>
                  {' · '}
                  <a href={office.mapsUrl} target="_blank" rel="noopener noreferrer">
                    Google Maps
                  </a>
                </>
              )}
              <form action={removeOfficeAction} className="admin-inline">
                <input type="hidden" name="officeId" value={office.id} />
                <button className="button secondary small" type="submit">
                  {say('Supprimer', 'حذف', 'Remove')}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {offices.length < 30 && (
        <form action={action} className="admin-inline">
          <input
            name="name"
            required
            minLength={2}
            maxLength={120}
            placeholder={say('Nom (ex. Yalidine Sour)', 'الاسم (مثال: Yalidine Sour)', 'Name')}
            aria-label={say('Nom du bureau', 'اسم المكتب', 'Office name')}
          />
          <input
            name="address"
            minLength={2}
            maxLength={300}
            placeholder={say('Adresse (facultative)', 'العنوان (اختياري)', 'Address (optional)')}
            aria-label={say('Adresse', 'العنوان', 'Address')}
          />
          <input
            name="mapsUrl"
            type="url"
            maxLength={500}
            dir="ltr"
            placeholder="https://maps.app.goo.gl/…"
            aria-label={say('Lien Google Maps', 'رابط خرائط Google', 'Google Maps link')}
          />
          <button className="button secondary small" type="submit" disabled={pending}>
            {say('Ajouter', 'إضافة', 'Add')}
          </button>
          {state.done && !state.error && (
            <small role="status" className="saved-note">
              {say('Ajouté', 'تمت الإضافة', 'Added')}
            </small>
          )}
          {state.error && (
            <small role="alert" className="reject-reason">
              {state.error === 'invalid'
                ? say(
                    'Vérifiez le nom et le lien (un lien Google Maps : maps.app.goo.gl ou google.com/maps).',
                    'تحقق من الاسم والرابط (رابط خرائط Google: maps.app.goo.gl أو google.com/maps).',
                    'Check the name and the link (a Google Maps link: maps.app.goo.gl or google.com/maps).',
                  )
                : copy[locale][state.error]}
            </small>
          )}
        </form>
      )}
    </section>
  );
}
