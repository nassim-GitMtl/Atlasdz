'use client';
import { useActionState, useState } from 'react';
import { couponAction } from '@/app/actions';
import { copy, lang, type Locale } from '@/lib/i18n';

const failure = (locale: Locale, error: string) =>
  error === 'invalid'
    ? lang(
        locale,
        'Vérifiez le code (4 à 20 lettres ou chiffres), la réduction (1 à 90 % ou au moins 1 DZD) et la date (future).',
        'تحقق من الرمز (4 إلى 20 حرفًا أو رقمًا) والتخفيض (1 إلى 90٪ أو 1 د.ج على الأقل) والتاريخ (مستقبلي).',
        'Check the code (4–20 letters or digits), the discount (1–90% or at least 1 DZD) and the date (in the future).',
      )
    : error === 'exists'
      ? lang(
          locale,
          'Ce code existe déjà dans votre boutique.',
          'هذا الرمز موجود في متجرك.',
          'This code already exists in your shop.',
        )
      : copy[locale][
          error === 'csrf'
            ? 'csrf'
            : error === 'unauthorized' || error === 'forbidden'
              ? 'unauthorized'
              : 'unavailable'
        ];

/** Create a discount code (a percentage off this shop's items, paid by the shop). */
export function CreateCouponForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(couponAction, {});
  // « Automatique » (owner, 2026-12-11): applied to every customer and shown on the products.
  const [mode, setMode] = useState<'automatic' | 'code'>('automatic');
  // A code may also take a fixed amount in dinars off (owner, 2026-12-18).
  const [kind, setKind] = useState<'percent' | 'amount'>('percent');
  const amount = mode === 'code' && kind === 'amount';
  return (
    <form action={action} className="legal-form" key={state.done ?? 0}>
      <fieldset className="coupon-mode">
        <legend>{lang(locale, 'Type de remise', 'نوع التخفيض', 'Discount type')}</legend>
        <label className="check-line">
          <input
            type="radio"
            name="mode"
            value="automatic"
            checked={mode === 'automatic'}
            onChange={() => setMode('automatic')}
          />
          {lang(
            locale,
            'Automatique : appliquée à tous les clients, sans code, et affichée sur vos produits',
            'تلقائي: يُطبق على كل الزبائن دون رمز ويظهر على منتجاتك',
            'Automatic: applied to every customer, no code, and shown on your products',
          )}
        </label>
        <label className="check-line">
          <input
            type="radio"
            name="mode"
            value="code"
            checked={mode === 'code'}
            onChange={() => setMode('code')}
          />
          {lang(
            locale,
            'Avec code : à partager (WhatsApp, Facebook), saisi par le client',
            'برمز: للمشاركة (واتساب، فيسبوك)، يُدخله الزبون',
            'With a code: to share (WhatsApp, Facebook), typed by the customer',
          )}
        </label>
      </fieldset>
      {mode === 'code' && (
        <div className="field">
          <label htmlFor="coupon-code">{lang(locale, 'Code', 'الرمز', 'Code')}</label>
          <input
            id="coupon-code"
            name="code"
            required
            minLength={4}
            maxLength={20}
            pattern="[A-Za-z0-9]{4,20}"
            dir="ltr"
            autoCapitalize="characters"
          />
        </div>
      )}
      {mode === 'code' && (
        <div className="field">
          <label htmlFor="coupon-kind">
            {lang(locale, 'Réduction en', 'التخفيض بـ', 'Discount in')}
          </label>
          <select
            id="coupon-kind"
            name="kind"
            value={kind}
            onChange={(event) => setKind(event.target.value === 'amount' ? 'amount' : 'percent')}
          >
            <option value="percent">
              {lang(locale, 'Pourcentage (%)', 'نسبة (%)', 'Percentage (%)')}
            </option>
            <option value="amount">
              {lang(locale, 'Montant (DZD)', 'مبلغ (د.ج)', 'Amount (DZD)')}
            </option>
          </select>
        </div>
      )}
      {amount ? (
        <div className="field">
          <label htmlFor="coupon-amount">
            {lang(locale, 'Réduction (DZD)', 'التخفيض (د.ج)', 'Discount (DZD)')}
          </label>
          <input id="coupon-amount" name="amountOff" required inputMode="decimal" maxLength={12} />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="coupon-percent">
            {lang(locale, 'Réduction (%)', 'التخفيض (%)', 'Discount (%)')}
          </label>
          <input
            id="coupon-percent"
            name="percentOff"
            type="number"
            required
            min={1}
            max={90}
            inputMode="numeric"
          />
        </div>
      )}
      <div className="field">
        <label htmlFor="coupon-minimum">
          {lang(
            locale,
            'Montant minimum d’articles (DZD, facultatif)',
            'الحد الأدنى للمشتريات (د.ج، اختياري)',
            'Minimum items amount (DZD, optional)',
          )}
        </label>
        <input id="coupon-minimum" name="minimum" inputMode="decimal" maxLength={12} />
      </div>
      <div className="field">
        <label htmlFor="coupon-uses">
          {lang(
            locale,
            'Nombre d’utilisations maximum (facultatif)',
            'أقصى عدد للاستعمال (اختياري)',
            'Maximum uses (optional)',
          )}
        </label>
        <input
          id="coupon-uses"
          name="maxUses"
          type="number"
          min={1}
          max={100000}
          inputMode="numeric"
        />
      </div>
      <div className="field">
        <label htmlFor="coupon-ends">
          {lang(
            locale,
            'Valable jusqu’au (inclus, facultatif)',
            'صالح حتى (ضمنًا، اختياري)',
            'Valid until (included, optional)',
          )}
        </label>
        <input id="coupon-ends" name="endsAt" type="date" />
      </div>
      {state.error && (
        <p className="notice error" role="alert">
          {failure(locale, state.error)}
        </p>
      )}
      {state.done ? (
        <p className="notice success" role="status">
          {lang(locale, 'Code enregistré.', 'تم حفظ الرمز.', 'Code saved.')}
        </p>
      ) : null}
      <button className="button" type="submit" disabled={pending}>
        {lang(locale, 'Créer le code', 'إنشاء الرمز', 'Create the code')}
      </button>
    </form>
  );
}

/** Switch one code on or off; orders already placed keep their discount. */
export function ToggleCouponForm({
  couponId,
  code,
  active,
  locale,
}: {
  readonly couponId: string;
  readonly code: string;
  readonly active: boolean;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(couponAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="couponId" value={couponId} />
      <input type="hidden" name="active" value={active ? 'no' : 'yes'} />
      {state.error && (
        <p className="notice error" role="alert">
          {failure(locale, state.error)}
        </p>
      )}
      <button
        className="button secondary small"
        type="submit"
        disabled={pending}
        aria-label={`${active ? lang(locale, 'Désactiver', 'تعطيل', 'Disable') : lang(locale, 'Réactiver', 'إعادة التفعيل', 'Enable')} ${code}`}
      >
        {active
          ? lang(locale, 'Désactiver', 'تعطيل', 'Disable')
          : lang(locale, 'Réactiver', 'إعادة التفعيل', 'Enable')}
      </button>
    </form>
  );
}
