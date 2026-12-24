'use client';
import { DaysSelect } from '@/components/days-select';
import { keepFields } from '@/lib/keep-fields';
import { useActionState, useState } from 'react';
import type { DeliveryDestination, SellerDeliveryRate } from '@atlas/contracts';
import { saveDeliveryAction } from '@/app/delivery/actions';
import { copy, href, lang, money, type Locale } from '@/lib/i18n';
import { deliveryCopy } from '@/lib/delivery-copy';
export function DeliveryRateForm({
  destination,
  rate,
  baseRate,
  locale,
}: {
  readonly destination: DeliveryDestination;
  readonly rate: SellerDeliveryRate | undefined;
  /** A commune's wilaya rate, which it follows while "use the wilaya rate" is ticked. */
  readonly baseRate?: SellerDeliveryRate | undefined;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(saveDeliveryAction, {});
  const t = deliveryCopy[locale];
  const suffix = destination.id;
  const [inherited, setInherited] = useState(Boolean(destination.wilaya && rate?.useWilayaRate));
  const [enabled, setEnabled] = useState(rate?.enabled ?? false);
  const [fee, setFee] = useState(rate ? (rate.shippingFeeMinor / 100).toFixed(2) : '');
  const [collector, setCollector] = useState(rate?.codCollector ?? '');
  const [minDays, setMinDays] = useState(rate?.deliveryDays ? String(rate.deliveryDays.min) : '');
  const [maxDays, setMaxDays] = useState(rate?.deliveryDays ? String(rate.deliveryDays.max) : '');
  const [stopDeskFee, setStopDeskFee] = useState(
    rate?.stopDeskFeeMinor === undefined ? '' : (rate.stopDeskFeeMinor / 100).toFixed(2),
  );
  return (
    <form action={action} onSubmit={keepFields(action)} className="order-reject-form">
      <input type="hidden" name="destinationId" value={destination.id} />
      <input type="hidden" name="version" value={rate?.version ?? 0} />
      {destination.wilaya && (
        <label>
          <input
            type="checkbox"
            name="useWilayaRate"
            value="yes"
            checked={inherited}
            onChange={(e) => setInherited(e.target.checked)}
          />
          {t.useWilaya}
        </label>
      )}
      {inherited && destination.wilaya && (
        // Following the wilaya: say what applies instead of showing a greyed-out form.
        <p className="notice" role="status">
          {baseRate?.enabled
            ? t.followsBase(money(baseRate.shippingFeeMinor, locale))
            : t.baseMissing}
        </p>
      )}
      {!(inherited && destination.wilaya) && (
        <fieldset disabled={pending}>
          <legend>{destination.kind === 'WILAYA' ? t.baseRate : t.custom}</legend>
          <label>
            <input
              type="checkbox"
              name="enabled"
              value="yes"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />{' '}
            {t.enabled}
          </label>
          <label htmlFor={`fee-${suffix}`}>{t.fee}</label>
          <input
            id={`fee-${suffix}`}
            name="fee"
            inputMode="decimal"
            required={enabled}
            maxLength={12}
            value={fee}
            onChange={(e) => setFee(e.target.value)}
          />
          <label htmlFor={`collector-${suffix}`}>{t.collector}</label>
          <select
            id={`collector-${suffix}`}
            name="collector"
            required={enabled}
            value={collector}
            onChange={(e) => setCollector(e.target.value as typeof collector)}
          >
            <option value="" disabled>
              —
            </option>
            <option value="SELLER">{t.SELLER}</option>
            <option value="SELLER_COURIER">{t.SELLER_COURIER}</option>
          </select>
          <span>{t.days}</span>
          <div className="delivery-days">
            <label htmlFor={`days-min-${suffix}`}>{t.daysMin}</label>
            <DaysSelect
              locale={locale}
              id={`days-min-${suffix}`}
              name="minDays"
              min={1}
              max={30}
              optional
              required={maxDays !== ''}
              value={minDays}
              onChange={(e) => {
                const value = e.target.value;
                setMinDays(value);
                // Both or neither, and never the wrong way round.
                if (value === '' || maxDays === '' || Number(maxDays) < Number(value))
                  setMaxDays(value);
              }}
            />
            <label htmlFor={`days-max-${suffix}`}>{t.daysMax}</label>
            <DaysSelect
              locale={locale}
              id={`days-max-${suffix}`}
              name="maxDays"
              min={minDays === '' ? 1 : Number(minDays)}
              max={30}
              optional
              required={minDays !== ''}
              value={maxDays}
              onChange={(e) => setMaxDays(e.target.value)}
            />
          </div>
          {destination.kind === 'WILAYA' && (
            // Offered per wilaya: the customer collects at the courier's office (stop desk).
            <>
              <label htmlFor={`stop-desk-${suffix}`}>
                {lang(
                  locale,
                  'Retrait au bureau du transporteur (stop desk) : frais en DA',
                  'الاستلام من مكتب شركة التوصيل (stop desk): الرسوم بالدينار',
                  'Pickup at the courier office (stop desk): fee in DZD',
                )}
              </label>
              <input
                id={`stop-desk-${suffix}`}
                name="stopDeskFee"
                inputMode="decimal"
                maxLength={12}
                value={stopDeskFee}
                onChange={(e) => setStopDeskFee(e.target.value)}
              />
              <p className="muted">
                {lang(
                  locale,
                  'Vide : non proposé. Proposé au client seulement si votre transporteur a un bureau dans sa wilaya ; vous choisissez le bureau en créant le colis.',
                  'فارغ: غير مقترح. يُقترح على الزبون فقط إذا كان لشركة التوصيل مكتب في ولايته؛ تختار المكتب عند إنشاء الطرد.',
                  'Empty: not offered. Offer it only if your courier has an office in the wilaya; you pick the office when creating the parcel.',
                )}
              </p>
            </>
          )}
        </fieldset>
      )}
      <label>
        <input type="checkbox" name="confirm" value="yes" required /> {t.confirm}
      </label>
      <button className="button" disabled={pending} type="submit">
        {pending ? '…' : t.save}
      </button>
      {state.saved && <p role="status">{t.saved}</p>}
      {state.error && (
        <div role="alert" className="notice error">
          <p>{copy[locale][state.error]}</p>
          <a
            href={
              state.error === 'unauthorized'
                ? href('/login', locale)
                : `${href('/delivery', locale)}&wilaya=${destination.wilaya?.id ?? (destination.kind === 'WILAYA' ? destination.id : 'test')}`
            }
          >
            {copy[locale].retry}
          </a>
        </div>
      )}
    </form>
  );
}
