'use client';
import { SaveButton } from '@/components/save-button';
import type { SellerDeliveryRate } from '@atlas/contracts';
import { useActionState } from 'react';
import { samePriceAction } from '@/app/delivery/actions';
import { lang, type Locale } from '@/lib/i18n';

const dinars = (minor: number | undefined) =>
  minor === undefined ? '' : minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);

/**
 * « Même prix partout » (livraison simple, approved mockup 2026-12-22): one home price and one
 * office price for every wilaya. Prefilled when the shop's switched-on wilayas already share
 * them. Wilayas switched off stay off; commune prices are kept.
 */
export function SamePriceForm({
  locale,
  rates,
}: {
  readonly locale: Locale;
  readonly rates: readonly SellerDeliveryRate[];
}) {
  const [state, action, pending] = useActionState(samePriceAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const on = rates.filter((r) => r.destination.kind === 'WILAYA' && r.enabled);
  const shared =
    on.length > 0 &&
    on.every(
      (r) =>
        r.shippingFeeMinor === on[0]?.shippingFeeMinor &&
        r.stopDeskFeeMinor === on[0]?.stopDeskFeeMinor,
    )
      ? on[0]
      : undefined;
  return (
    <section className="panel panel--pad free-shipping" aria-labelledby="same-price-title">
      <h2 id="same-price-title">
        {say('Même prix partout', 'نفس السعر في كل مكان', 'Same price everywhere')}
      </h2>
      <p className="muted">
        {say(
          'Un prix à domicile et un prix au bureau pour toutes les wilayas. Les wilayas pas encore réglées sont activées, celles que vous avez désactivées restent éteintes ; vos prix par commune sont gardés.',
          'سعر للتوصيل إلى المنزل وسعر للمكتب لكل الولايات. تُفعَّل الولايات غير المضبوطة بعد، وتبقى التي عطّلتها معطّلة، وتُحفظ أسعارك حسب البلدية.',
          'One home price and one office price for every wilaya. Wilayas not set yet are switched on, those you switched off stay off; your commune prices are kept.',
        )}
      </p>
      <form action={action} className="free-shipping__form">
        <label>
          {say('À domicile (DA)', 'إلى المنزل (دج)', 'Home (DA)')}
          <input
            name="home"
            inputMode="decimal"
            dir="ltr"
            required
            defaultValue={dinars(shared?.shippingFeeMinor)}
            placeholder="600"
          />
        </label>
        <label>
          {say(
            'Au bureau (DA, vide : pas de bureau)',
            'في المكتب (دج، فارغ: بدون مكتب)',
            'Office (DA, empty: no office)',
          )}
          <input
            name="desk"
            inputMode="decimal"
            dir="ltr"
            defaultValue={dinars(shared?.stopDeskFeeMinor)}
            placeholder="400"
          />
        </label>
        <SaveButton
          className="button"
          locale={locale}
          pending={pending}
          result={state}
          ok={!!state.done && !state.error}
        >
          {say('Appliquer à toutes les wilayas', 'تطبيق على كل الولايات', 'Apply to every wilaya')}
        </SaveButton>
        {state.error && (
          <p className="notice error" role="alert">
            {say(
              'Prix non enregistrés. Vérifiez les montants et réessayez.',
              'لم تُحفظ الأسعار. تحقّق من المبالغ وأعد المحاولة.',
              'Prices not saved. Check the amounts and try again.',
            )}
          </p>
        )}
      </form>
    </section>
  );
}
