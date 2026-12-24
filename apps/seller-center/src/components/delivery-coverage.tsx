'use client';
import { DaysSelect } from '@/components/days-select';
import { keepFields } from '@/lib/keep-fields';

import { useActionState, useState } from 'react';
import type { DeliveryDestination, SellerDeliveryRate } from '@atlas/contracts';
import { saveBulkDeliveryAction, type BulkDeliveryState } from '@/app/delivery/actions';
import { DeliveryRateForm } from './delivery-rate-form';
import { copy, lang, localized, money, type Locale } from '@/lib/i18n';
import { deliveryCopy } from '@/lib/delivery-copy';

export function DeliveryCoverage({
  destinations,
  rates,
  baseRate,
  locale,
  initialQuery,
  freeFromMinor = null,
  freeCommunes = null,
}: {
  destinations: DeliveryDestination[];
  rates: SellerDeliveryRate[];
  baseRate?: SellerDeliveryRate | undefined;
  locale: Locale;
  initialQuery: string;
  /** The shop's free shipping, from this amount (null: off). */
  freeFromMinor?: number | null;
  /** The only communes it covers here (null: the whole wilaya). */
  freeCommunes?: readonly string[] | null;
}) {
  const t = deliveryCopy[locale];
  const tr = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [state, action, pending] = useActionState<BulkDeliveryState, FormData>(
    saveBulkDeliveryAction,
    {},
  );
  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [mode, setMode] = useState('enable');
  const rateFor = (id: string) => {
    const original = rates.find((r) => r.destination.id === id);
    const updated = state.updated?.find((r) => r.destination.id === id);
    return updated && updated.version >= (original?.version ?? 0) ? updated : original;
  };
  const normalize = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const shown = destinations.filter((d) =>
    normalize(`${d.name.fr} ${d.name.ar}`).includes(normalize(query)),
  );
  const all = shown.length > 0 && shown.every((d) => selected.includes(d.id));
  return (
    <div className="coverage">
      <label className="coverage-search">
        {t.search}
        <input
          type="search"
          maxLength={100}
          value={query}
          disabled={pending}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected([]);
          }}
        />
      </label>
      <div className="coverage-select">
        <label>
          <input
            type="checkbox"
            disabled={pending || !shown.length}
            checked={all}
            onChange={() => setSelected(all ? [] : shown.map((d) => d.id))}
          />
          {tr(
            'Sélectionner les communes affichées',
            'تحديد البلديات المعروضة',
            'Select displayed communes',
          )}{' '}
          ({shown.length})
        </label>
        <span>
          {selected.length} {tr('sélectionnée(s)', 'محددة', 'selected')}
        </span>
      </div>
      {selected.length > 0 && (
        <form action={action} onSubmit={keepFields(action)} className="coverage-bulk">
          <input
            type="hidden"
            name="targets"
            value={JSON.stringify(
              selected.map((id) => ({ id, version: rateFor(id)?.version ?? 0 })),
            )}
          />
          <fieldset disabled={pending}>
            <legend>
              {tr('Configurer la sélection', 'إعداد البلديات المحددة', 'Configure selection')}
            </legend>
            <label>
              {tr('Action', 'الإجراء', 'Action')}
              <select name="mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="enable">
                  {tr('Activer avec un tarif', 'تفعيل بسعر', 'Activate with a rate')}
                </option>
                <option value="disable">{tr('Désactiver', 'تعطيل', 'Disable')}</option>
              </select>
            </label>
            {mode === 'enable' && (
              <>
                <label>
                  {t.fee}
                  <input name="fee" inputMode="decimal" required placeholder="0" />
                </label>
                <label>
                  {t.collector}
                  <select name="collector" required defaultValue="">
                    <option value="" disabled>
                      {tr('Choisir', 'اختيار', 'Choose')}
                    </option>
                    <option value="SELLER">{t.SELLER}</option>
                    <option value="SELLER_COURIER">{t.SELLER_COURIER}</option>
                  </select>
                </label>
                <details>
                  <summary>
                    {tr(
                      'Délai de livraison (facultatif)',
                      'مدة التوصيل (اختياري)',
                      'Delivery time (optional)',
                    )}
                  </summary>
                  <p>
                    {tr(
                      'Laissez vide pour conserver les délais existants.',
                      'اتركها فارغة للاحتفاظ بالمدد الحالية.',
                      'Leave blank to keep existing delivery times.',
                    )}
                  </p>
                  <div className="coverage-days">
                    <label>
                      {t.daysMin}
                      <DaysSelect locale={locale} name="minDays" min={1} max={30} optional />
                    </label>
                    <label>
                      {t.daysMax}
                      <DaysSelect locale={locale} name="maxDays" min={1} max={30} optional />
                    </label>
                  </div>
                </details>
              </>
            )}
            <label className="coverage-confirm">
              <input type="checkbox" name="confirm" value="yes" required />
              {tr(
                `J’applique cette modification à ${selected.length} commune(s).`,
                `أطبق هذا التغيير على ${selected.length} بلدية.`,
                `Apply this change to ${selected.length} commune(s).`,
              )}
            </label>
            <button className="button" type="submit">
              {pending
                ? tr('Enregistrement…', 'جارٍ الحفظ…', 'Saving…')
                : tr('Appliquer à la sélection', 'تطبيق على المحدد', 'Apply to selection')}
            </button>
          </fieldset>
        </form>
      )}
      {state.error && (
        <p role="alert" className="notice">
          {copy[locale][state.error]}
        </p>
      )}
      {state.updated && (
        <p role="status" className="notice">
          {state.updated.length}{' '}
          {tr('commune(s) mise(s) à jour.', 'بلدية تم تحديثها.', 'commune(s) updated.')}
        </p>
      )}
      {!!state.failed?.length && (
        <p role="alert" className="notice">
          {tr('Non enregistrées :', 'لم تُحفظ:', 'Not saved:')}{' '}
          {destinations
            .filter((d) => state.failed?.includes(d.id))
            .map((d) => localized(d.name, locale))
            .join(', ')}
          .{' '}
          {tr(
            'Rechargez la page avant de réessayer.',
            'أعد تحميل الصفحة قبل المحاولة مجددًا.',
            'Reload the page before retrying.',
          )}
        </p>
      )}
      {!shown.length && <p role="status">{t.noResults}</p>}
      <div className="coverage-list">
        {shown.map((d) => {
          const rate = rateFor(d.id);
          const effective = rate?.useWilayaRate ? baseRate : rate;
          return (
            <div key={d.id} className="coverage-item">
              <div className="coverage-row">
                <label>
                  <input
                    type="checkbox"
                    checked={selected.includes(d.id)}
                    disabled={pending}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, d.id]
                          : selected.filter((id) => id !== d.id),
                      )
                    }
                  />
                  <strong>{localized(d.name, locale)}</strong>
                </label>
                <span className={`badge ${effective?.enabled ? 'badge--good' : ''}`}>
                  {effective?.enabled ? t.active : t.inactive}
                </span>
                {/* Only a served commune has a price (no lone dash on phones). */}
                <span className="coverage-price">
                  {effective?.enabled ? money(effective.shippingFeeMinor, locale) : ''}
                </span>
                {effective?.enabled &&
                  freeFromMinor !== null &&
                  (freeCommunes === null || freeCommunes.includes(d.id)) && (
                    // Same free shipping the client sees (owner, 2026-12-17).
                    <span className="badge badge--good coverage-free">
                      {freeFromMinor === 0
                        ? tr('Livraison gratuite', 'توصيل مجاني', 'Free delivery')
                        : `${tr('Gratuite dès', 'مجاني ابتداءً من', 'Free from')} ${money(freeFromMinor, locale)}`}
                    </span>
                  )}
                <button
                  type="button"
                  className="button secondary small"
                  disabled={pending}
                  aria-expanded={open === d.id}
                  aria-controls={`commune-${d.id}`}
                  onClick={() => setOpen(open === d.id ? null : d.id)}
                >
                  {t.configure}
                  <span className="sr-only"> — {localized(d.name, locale)}</span>
                </button>
              </div>
              {open === d.id && (
                <div id={`commune-${d.id}`} className="delivery-row__form">
                  <DeliveryRateForm
                    key={`${d.id}-${rate?.version ?? 0}`}
                    destination={d}
                    rate={rate}
                    baseRate={baseRate}
                    locale={locale}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
