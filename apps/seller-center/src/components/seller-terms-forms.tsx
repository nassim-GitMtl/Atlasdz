'use client';
import { DaysSelect } from '@/components/days-select';
import { keepFields } from '@/lib/keep-fields';
import { SaveButton } from '@/components/save-button';

import type { SellerTerms } from '@atlas/contracts';
import { useActionState, useState } from 'react';
import {
  giftPromotionAction,
  sellerTermsAction,
  subscriptionDecisionAction,
} from '@/app/admin/actions';
import { Saved } from '@/components/admin-forms';
import { lang, money, type Locale } from '@/lib/i18n';

const PLACES: Record<string, readonly [string, string, string]> = {
  SEARCH: ['Recherche', 'البحث', 'Search'],
  CATEGORY: ['Catégorie', 'الفئة', 'Category'],
  HOME: ['Accueil', 'الرئيسية', 'Home page'],
  SHOP: ['Boutique à la une', 'متجر مميّز', 'Featured shop'],
  PRODUCT: ['Produits similaires', 'منتجات مشابهة', 'Similar products'],
  CART: ['Panier', 'السلة', 'Cart'],
  BANNER: ['Bannière de catégorie', 'لافتة الفئة', 'Category banner'],
};
export const placeName = (kind: string, locale: Locale) => {
  const [fr, ar, en] = PLACES[kind] ?? [kind, kind, kind];
  return lang(locale, fr, ar, en);
};

/** Approve or refuse a Pro request (or a request to go back to Free). */
export function SubscriptionDecisionForm({
  locale,
  subscriptionId,
}: {
  readonly locale: Locale;
  readonly subscriptionId: string;
}) {
  const [state, action, pending] = useActionState(subscriptionDecisionAction, {});
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="subscriptionId" value={subscriptionId} />
      <button
        className="button small"
        type="submit"
        name="decision"
        value="approve"
        disabled={pending}
      >
        {lang(locale, 'Valider', 'قبول', 'Approve')}
      </button>
      <button
        className="button secondary small"
        type="submit"
        name="decision"
        value="reject"
        disabled={pending}
      >
        {lang(locale, 'Refuser', 'رفض', 'Refuse')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

/**
 * The shop's rates (approved 2026-12-10): a discount on all promotions, and per place an
 * « allowed » switch and its own price (empty: the standard price shown beside it).
 */
export function SellerTermsForm({
  locale,
  sellerId,
  terms,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly terms: SellerTerms;
}) {
  const [state, action, pending] = useActionState(sellerTermsAction, {});
  return (
    <form action={action} className="terms-form">
      <input type="hidden" name="sellerId" value={sellerId} />
      <label className="terms-form__discount">
        {lang(
          locale,
          'Remise sur la mise en avant (%)',
          'خصم على الإبراز (%)',
          'Promotion discount (%)',
        )}
        <input
          name="discount"
          type="number"
          min={0}
          max={50}
          step={1}
          inputMode="numeric"
          defaultValue={terms.discountBps / 100}
        />
      </label>
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label={lang(locale, 'Tarifs par place', 'الأسعار حسب الموضع', 'Rates by place')}
      >
        <table className="data-table terms-table">
          <thead>
            <tr>
              <th scope="col">{lang(locale, 'Place', 'الموضع', 'Place')}</th>
              <th scope="col">{lang(locale, 'Autorisée', 'مسموح', 'Allowed')}</th>
              <th scope="col">
                {lang(locale, 'Prix propre (DA)', 'سعر خاص (دج)', 'Own price (DA)')}
              </th>
              <th scope="col">{lang(locale, 'Standard', 'القياسي', 'Standard')}</th>
              <th scope="col">{lang(locale, 'Payé', 'المدفوع', 'Pays')}</th>
            </tr>
          </thead>
          <tbody>
            {terms.places.map((place) => {
              const name = placeName(place.kind, locale);
              const unit =
                place.unit === 'WEEK'
                  ? lang(locale, 'semaine', 'أسبوع', 'week')
                  : lang(locale, 'jour', 'يوم', 'day');
              return (
                <tr key={place.kind}>
                  <th scope="row">
                    {name} <small className="muted">/ {unit}</small>
                  </th>
                  <td>
                    <label className="switch">
                      <input
                        type="checkbox"
                        role="switch"
                        name={`allowed:${place.kind}`}
                        defaultChecked={place.allowed}
                      />
                      <span className="sr-only">
                        {lang(locale, `${name} autorisée`, `${name} مسموح`, `${name} allowed`)}
                      </span>
                    </label>
                  </td>
                  <td>
                    <input
                      className="terms-price"
                      name={`price:${place.kind}`}
                      inputMode="decimal"
                      placeholder={String(place.standardMinor / 100)}
                      defaultValue={place.priceMinor === null ? '' : String(place.priceMinor / 100)}
                      aria-label={lang(
                        locale,
                        `Prix propre : ${name}`,
                        `سعر خاص: ${name}`,
                        `Own price: ${name}`,
                      )}
                    />
                  </td>
                  <td className="muted">{money(place.standardMinor, locale)}</td>
                  <td className="num strong">
                    {place.allowed ? money(place.effectiveMinor, locale) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="admin-inline">
        <SaveButton
          className="button"
          locale={locale}
          pending={pending}
          result={state}
          ok={!!state.done && !state.error}
        >
          {lang(locale, 'Enregistrer les tarifs', 'حفظ الأسعار', 'Save the rates')}
        </SaveButton>
        <Saved state={state} locale={locale} />
      </div>
    </form>
  );
}

/** Offer free promotion days: running at once, price 0. */
export function GiftPromotionForm({
  locale,
  sellerId,
  offers,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly offers: readonly { id: string; title: string }[];
}) {
  const [state, action, pending] = useActionState(giftPromotionAction, {});
  const [kind, setKind] = useState(offers.length ? 'SEARCH' : 'SHOP');
  return (
    <form action={action} onSubmit={keepFields(action)} className="gift-form">
      <input type="hidden" name="sellerId" value={sellerId} />
      <label>
        {lang(locale, 'Place', 'الموضع', 'Place')}
        <select name="kind" value={kind} onChange={(event) => setKind(event.target.value)}>
          {['SEARCH', 'CATEGORY', 'HOME', 'PRODUCT', 'CART', 'SHOP']
            .filter((option) => option === 'SHOP' || offers.length > 0)
            .map((option) => (
              <option key={option} value={option}>
                {placeName(option, locale)}
              </option>
            ))}
        </select>
      </label>
      {kind !== 'SHOP' && (
        <label>
          {lang(locale, 'Offre', 'العرض', 'Offer')}
          <select name="offerId">
            {offers.map((offer) => (
              <option key={offer.id} value={offer.id}>
                {offer.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {lang(locale, 'Jours', 'الأيام', 'Days')}
        <DaysSelect locale={locale} name="days" min={1} max={90} defaultValue={7} />
      </label>
      <button className="button secondary" type="submit" disabled={pending}>
        {lang(locale, 'Offrir', 'إهداء', 'Offer')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}
