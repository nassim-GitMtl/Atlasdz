'use client';
import { DaysSelect } from '@/components/days-select';
import { keepFields } from '@/lib/keep-fields';
import { SaveButton } from '@/components/save-button';

import { useActionState, useState } from 'react';
import {
  connectCourierAction,
  courierEnabledAction,
  courierRefreshAction,
  courierRemoveAction,
  deliveryFeesAction,
  type AdminState,
} from '@/app/admin/actions';
import { lang, type Locale } from '@/lib/i18n';

function Result({
  state,
  locale,
  done,
}: {
  readonly state: AdminState;
  readonly locale: Locale;
  readonly done: string;
}) {
  if (state.done)
    return (
      <p className="notice success" role="status">
        {done}
      </p>
    );
  if (!state.error) return null;
  const text =
    state.error === 'invalid'
      ? lang(
          locale,
          'Vérifiez les champs. Pour une connexion : clé refusée par le transporteur ou adresse incorrecte.',
          'تحقق من الحقول. عند الربط: رفض الناقل المفتاح أو العنوان غير صحيح.',
          'Check the fields. When connecting: key refused by the courier or wrong address.',
        )
      : state.error === 'unavailable'
        ? lang(
            locale,
            'Le transporteur ou le service ne répond pas. Réessayez.',
            'الناقل أو الخدمة لا يستجيب. أعد المحاولة.',
            'The courier or service is not answering. Try again.',
          )
        : lang(
            locale,
            'Action refusée. Reconnectez-vous.',
            'تم رفض الإجراء. سجّل الدخول مجددًا.',
            'Not allowed. Sign in again.',
          );
  return (
    <p className="notice error" role="alert">
      {text}
    </p>
  );
}

/** Connect (or replace the key of) one of Atlas DZ's courier accounts. */
export function ConnectCourierForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(connectCourierAction, {});
  const [provider, setProvider] = useState('yalidine');
  return (
    <form action={action} onSubmit={keepFields(action)} className="delivery-form">
      <label>
        {lang(locale, 'Transporteur', 'الناقل', 'Courier')}
        <select
          name="provider"
          value={provider}
          onChange={(event) => setProvider(event.target.value)}
        >
          <option value="yalidine">Yalidine</option>
          <option value="guepex">Guepex</option>
          <option value="ecotrack">
            {lang(locale, 'Transporteur sur Ecotrack', 'ناقل على Ecotrack', 'Courier on Ecotrack')}
          </option>
        </select>
      </label>
      <label>
        {lang(
          locale,
          'Nom affiché aux clients',
          'الاسم المعروض للزبائن',
          'Name shown to customers',
        )}
        <input
          name="name"
          required
          minLength={2}
          maxLength={60}
          defaultValue={
            provider === 'ecotrack' ? '' : provider === 'guepex' ? 'Guepex' : 'Yalidine'
          }
          key={provider}
        />
      </label>
      {provider === 'ecotrack' ? (
        <label>
          {lang(locale, 'Adresse Ecotrack', 'عنوان Ecotrack', 'Ecotrack address')}
          <input name="host" required placeholder="nom.ecotrack.dz" dir="ltr" autoComplete="off" />
        </label>
      ) : (
        <label>
          {lang(locale, 'Identifiant API', 'معرّف API', 'API ID')}
          <input name="apiId" required dir="ltr" autoComplete="off" />
        </label>
      )}
      <label>
        {lang(locale, 'Clé API', 'مفتاح API', 'API key')}
        <input name="token" type="password" required minLength={8} dir="ltr" autoComplete="off" />
      </label>
      <p className="muted">
        {lang(
          locale,
          'La clé est vérifiée auprès du transporteur, chiffrée, et n’est jamais réaffichée. Communes, bureaux et prix sont ensuite lus en quelques minutes.',
          'يُتحقق من المفتاح لدى الناقل ويُشفَّر ولا يُعرض مجددًا. ثم تُقرأ البلديات والمكاتب والأسعار خلال دقائق.',
          'The key is checked with the courier, encrypted and never shown again. Communes, offices and prices are then read within minutes.',
        )}
      </p>
      <button className="button" type="submit" disabled={pending}>
        {lang(locale, 'Vérifier et connecter', 'تحقق واربط', 'Check and connect')}
      </button>
      <Result
        state={state}
        locale={locale}
        done={lang(locale, 'Transporteur connecté.', 'تم ربط الناقل.', 'Courier connected.')}
      />
    </form>
  );
}

/** Offer a courier to customers or not. */
export function CourierEnabledForm({
  id,
  enabled,
  locale,
}: {
  readonly id: string;
  readonly enabled: boolean;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(courierEnabledAction, {});
  return (
    <form action={action} className="inline-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="enabled" value={enabled ? 'no' : 'yes'} />
      <button className="button secondary small" type="submit" disabled={pending}>
        {enabled
          ? lang(locale, 'Ne plus proposer', 'إيقاف العرض', 'Stop offering')
          : lang(locale, 'Proposer aux clients', 'عرضه على الزبائن', 'Offer to customers')}
      </button>
      {state.error ? <Result state={state} locale={locale} done="" /> : null}
    </form>
  );
}

export function CourierRefreshForm({
  id,
  locale,
}: {
  readonly id: string;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(courierRefreshAction, {});
  return (
    <form action={action} className="inline-form">
      <input type="hidden" name="id" value={id} />
      <button className="button secondary small" type="submit" disabled={pending || state.done}>
        {state.done
          ? lang(locale, 'Lecture lancée', 'بدأت القراءة', 'Reading started')
          : lang(locale, 'Relire maintenant', 'إعادة القراءة الآن', 'Read again now')}
      </button>
    </form>
  );
}

export function CourierRemoveForm({
  id,
  locale,
}: {
  readonly id: string;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(courierRemoveAction, {});
  return (
    <form action={action} className="inline-form">
      <input type="hidden" name="id" value={id} />
      <label className="check-inline">
        <input type="checkbox" name="confirm" value="yes" required />
        {lang(locale, 'Confirmer', 'تأكيد', 'Confirm')}
      </label>
      <button className="button danger small" type="submit" disabled={pending}>
        {lang(locale, 'Retirer', 'إزالة', 'Remove')}
      </button>
      {state.error ? <Result state={state} locale={locale} done="" /> : null}
    </form>
  );
}

/** What Atlas DZ adds to each courier price, how it rounds, when prices are too old. */
export function DeliveryFeesForm({
  locale,
  fees,
}: {
  readonly locale: Locale;
  readonly fees: {
    readonly feeMinor: number;
    readonly feeBps: number;
    readonly roundToMinor: number;
    readonly staleDays: number;
  };
}) {
  const [state, action, pending] = useActionState(deliveryFeesAction, {});
  return (
    <form action={action} className="delivery-form">
      <label>
        {lang(
          locale,
          'Frais fixes par colis (DA)',
          'رسوم ثابتة لكل طرد (دج)',
          'Fixed fee per parcel (DA)',
        )}
        <input
          name="feeDzd"
          inputMode="decimal"
          defaultValue={String(fees.feeMinor / 100)}
          required
        />
      </label>
      <label>
        {lang(
          locale,
          'Plus un pourcentage du prix (%)',
          'زائد نسبة من السعر (%)',
          'Plus a percentage of the price (%)',
        )}
        <input name="feePercent" inputMode="decimal" defaultValue={String(fees.feeBps / 100)} />
      </label>
      <label>
        {lang(locale, 'Arrondi du prix final', 'تقريب السعر النهائي', 'Final price rounding')}
        <select name="roundToMinor" defaultValue={String(fees.roundToMinor)}>
          <option value="0">{lang(locale, 'Aucun', 'بدون', 'None')}</option>
          <option value="100">1 DA</option>
          <option value="1000">10 DA</option>
          <option value="5000">50 DA</option>
          <option value="10000">100 DA</option>
        </select>
      </label>
      <label>
        {lang(
          locale,
          'Ne plus proposer un transporteur dont les prix ont plus de (jours)',
          'إيقاف عرض الناقل إذا كانت أسعاره أقدم من (أيام)',
          'Stop offering a courier whose prices are older than (days)',
        )}
        <DaysSelect
          locale={locale}
          name="staleDays"
          min={1}
          max={60}
          defaultValue={String(fees.staleDays)}
          required
        />
      </label>
      <p className="muted">
        {lang(
          locale,
          'Le client voit le prix final : prix du transporteur plus ces frais, arrondi au-dessus.',
          'يرى الزبون السعر النهائي: سعر الناقل زائد هذه الرسوم، مقرّبًا للأعلى.',
          'Customers see the final price: courier price plus these fees, rounded up.',
        )}
      </p>
      <SaveButton
        className="button"
        locale={locale}
        pending={pending}
        result={state}
        ok={!!state.done && !state.error}
      >
        {lang(locale, 'Enregistrer les frais', 'حفظ الرسوم', 'Save fees')}
      </SaveButton>
      <Result
        state={state}
        locale={locale}
        done={lang(locale, 'Enregistré.', 'تم الحفظ.', 'Saved.')}
      />
    </form>
  );
}
