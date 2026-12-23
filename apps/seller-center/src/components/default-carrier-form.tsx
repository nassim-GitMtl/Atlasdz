'use client';
import { keepFields } from '@/lib/keep-fields';
import { SaveButton } from '@/components/save-button';
import type { CarrierChoice, SellerCarriers } from '@atlas/contracts';
import { useActionState, useState } from 'react';
import { defaultCarrierAction } from '@/app/delivery/actions';
import { copy, lang, type Locale } from '@/lib/i18n';

const value = (choice: CarrierChoice) =>
  choice.kind === 'OWN'
    ? `OWN:${choice.provider}`
    : choice.kind === 'ATLAS'
      ? `ATLAS:${choice.accountId}`
      : choice.kind;

/** « Transporteur par défaut » (owner, 2026-12-12): preselected when accepting an order. */
export function DefaultCarrierForm({
  locale,
  carriers,
}: {
  readonly locale: Locale;
  readonly carriers: SellerCarriers;
}) {
  const [state, action, pending] = useActionState(defaultCarrierAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [picked, setPicked] = useState(carriers.default ? value(carriers.default) : 'SHOP');
  return (
    <section className="panel panel--pad" aria-labelledby="default-carrier-title">
      <h2 id="default-carrier-title">
        {say('Transporteur par défaut', 'شركة التوصيل الافتراضية', 'Default courier')}
      </h2>
      <p className="muted">
        {say(
          'Le client choisit seulement domicile ou bureau. Vous choisissez le transporteur en acceptant chaque commande ; celui-ci est proposé d’office.',
          'يختار الزبون فقط المنزل أو المكتب. تختار أنت شركة التوصيل عند قبول كل طلب؛ وهذه تُقترح تلقائيًا.',
          'Customers only choose home or office. You pick the courier when accepting each order; this one is preselected.',
        )}
      </p>
      <form action={action} onSubmit={keepFields(action)} className="admin-inline">
        <select
          name="carrier"
          value={picked}
          onChange={(event) => setPicked(event.target.value)}
          aria-label={say('Transporteur par défaut', 'شركة التوصيل الافتراضية', 'Default courier')}
        >
          {carriers.options.map((option) => (
            <option key={value(option.choice)} value={value(option.choice)}>
              {option.choice.kind === 'SHOP'
                ? say('Livraison par la boutique', 'توصيل المتجر', 'Shop delivery')
                : option.label}
            </option>
          ))}
          <option value="OTHER">
            {say('Autre transporteur…', 'شركة أخرى…', 'Another courier…')}
          </option>
        </select>
        {picked === 'OTHER' && (
          <input
            name="carrierName"
            required
            minLength={2}
            maxLength={60}
            placeholder="ZR Express, Maystro…"
            defaultValue={carriers.default?.kind === 'OTHER' ? carriers.default.name : ''}
            aria-label={say('Nom du transporteur', 'اسم شركة التوصيل', 'Courier name')}
          />
        )}
        <SaveButton
          className="button secondary small"
          locale={locale}
          pending={pending}
          result={state}
          ok={!!state.done && !state.error}
        >
          {say('Enregistrer', 'حفظ', 'Save')}
        </SaveButton>
        {state.done && !state.error && (
          <small role="status" className="saved-note">
            {say('Enregistré', 'تم الحفظ', 'Saved')}
          </small>
        )}
        {state.error && (
          <small role="alert" className="reject-reason">
            {state.error === 'invalid'
              ? say('Choix impossible.', 'اختيار غير ممكن.', 'Not possible.')
              : copy[locale][state.error]}
          </small>
        )}
      </form>
    </section>
  );
}
