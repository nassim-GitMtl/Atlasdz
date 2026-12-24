'use client';

import { FAILURE_LABELS, type ParcelReturn } from '@atlas/contracts';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { loseReturnAction, receiveReturnAction } from '@/app/orders/actions';
import {
  copy,
  href,
  intlLocale,
  lang,
  localized,
  money,
  withVariant,
  type Locale,
} from '@/lib/i18n';
import { keepFields } from '@/lib/keep-fields';

const dinars = (minor: number | null) =>
  minor === null ? '' : String(minor % 100 === 0 ? minor / 100 : (minor / 100).toFixed(2));
const day = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Algiers',
  }).format(new Date(iso));

/** What happened to a parcel that was not delivered, as the shop and the team read it. */
export function ReturnSummary({
  value,
  locale,
}: {
  readonly value: ParcelReturn;
  readonly locale: Locale;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const back = value.items.reduce((sum, item) => sum + (item.restocked ?? 0), 0);
  const damaged = value.items.reduce(
    (sum, item) => sum + (item.restocked === null ? 0 : item.sent - item.restocked),
    0,
  );
  const reason = FAILURE_LABELS[value.reason];
  return (
    <>
      <p>
        <span
          className={`badge badge--${value.stage === 'RECEIVED' ? 'good' : value.stage === 'LOST' ? 'bad' : 'wait'}`}
        >
          {value.stage === 'RECEIVED'
            ? say('Récupéré', 'تم الاسترجاع', 'Collected')
            : value.stage === 'LOST'
              ? say('Perdu', 'مفقود', 'Lost')
              : say('À récupérer', 'للاسترجاع', 'To collect')}
        </span>{' '}
        {lang(locale, reason.fr, reason.ar, reason.en)}
        {value.carrier ? ` · ${value.carrier}` : ''} ·{' '}
        <time dateTime={value.closedAt ?? value.openedAt}>
          {day(value.closedAt ?? value.openedAt, locale)}
        </time>
      </p>
      <ul className="preorder-items">
        {value.items.map((item) => (
          <li key={item.offerId}>
            {withVariant(localized(item.title, locale), item.variantLabel)} × {item.sent}
          </li>
        ))}
      </ul>
      {value.late && (
        <p className="notice error" role="status">
          {say(
            'Toujours pas revenu : à réclamer au transporteur.',
            'لم يعد بعد: يجب المطالبة به لدى شركة التوصيل.',
            'Still not back: to claim from the carrier.',
          )}
        </p>
      )}
      {value.stage === 'RECEIVED' && (
        <p>
          {back}{' '}
          {say('pièce(s) remise(s) en stock', 'قطعة أُعيدت إلى المخزون', 'piece(s) restocked')}
          {damaged > 0 && ` · ${damaged} ${say('abîmée(s)', 'تالفة', 'damaged')}`}
        </p>
      )}
      {value.feeMinor !== null && (
        <p className="muted">
          {say('Frais de retour', 'مصاريف الإرجاع', 'Return fee')} : {money(value.feeMinor, locale)}
        </p>
      )}
      {value.depositMinor !== null && value.depositMinor > 0 && (
        <p className="muted">
          {say(
            'Acompte versé par le client à la boutique',
            'العربون المدفوع من الزبون للمتجر',
            'Deposit the customer paid the shop',
          )}{' '}
          : {money(value.depositMinor, locale)}
        </p>
      )}
      {value.note && <p className="muted">{value.note}</p>}
    </>
  );
}

/** Collect one parcel: what the return cost, and how many pieces are in good condition. */
export function ReturnPanel({
  value,
  locale,
  link = false,
}: {
  readonly value: ParcelReturn;
  readonly locale: Locale;
  /** In the list: the order opens from its title. */
  readonly link?: boolean;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [received, receive, receiving] = useActionState(receiveReturnAction, {});
  const [lost, lose, losing] = useActionState(loseReturnAction, {});
  const id = value.sellerOrderId;
  const error = received.error ?? lost.error;
  return (
    <section className="panel panel--pad return-panel">
      <h2>
        {link ? (
          <Link href={href(`/orders/${id}`, locale)}>#{id.slice(0, 8).toUpperCase()}</Link>
        ) : (
          say('Retour du colis', 'إرجاع الطرد', 'Parcel return')
        )}{' '}
        {link && value.customer}
      </h2>
      <ReturnSummary value={value} locale={locale} />
      {value.stage !== 'RECEIVED' && (
        <details className="tracking-edit" open={!link}>
          <summary>
            {value.stage === 'LOST'
              ? say('Il est retrouvé', 'تم العثور عليه', 'It turned up')
              : say('J’ai récupéré le colis', 'استرجعت الطرد', 'I collected the parcel')}
          </summary>
          <form action={receive} onSubmit={keepFields(receive)} className="order-reject-form">
            <input type="hidden" name="sellerOrderId" value={id} />
            <label htmlFor={`fee-${id}`}>
              {say(
                'Frais de retour payés (DA)',
                'مصاريف الإرجاع المدفوعة (دج)',
                'Return fee paid (DA)',
              )}
              <small className="muted label-hint">
                {say(
                  'Écrivez 0 si vous n’avez rien payé.',
                  'اكتب 0 إن لم تدفع شيئًا.',
                  'Write 0 if you paid nothing.',
                )}
              </small>
            </label>
            <input
              id={`fee-${id}`}
              name="fee"
              inputMode="decimal"
              required
              pattern="[0-9 ]+([.,][0-9]{1,2})?"
              defaultValue={dinars(value.suggestedFeeMinor)}
            />
            {value.items.map((item) => (
              <div key={item.offerId}>
                <input type="hidden" name={`items-${id}`} value={item.offerId} />
                <label htmlFor={`good-${id}-${item.offerId}`}>
                  {say('En bon état', 'بحالة جيدة', 'In good condition')} —{' '}
                  {withVariant(localized(item.title, locale), item.variantLabel)}
                </label>
                <input
                  id={`good-${id}-${item.offerId}`}
                  name={`good-${id}-${item.offerId}`}
                  type="number"
                  min={0}
                  max={item.sent}
                  required
                  defaultValue={item.sent}
                />
              </div>
            ))}
            <label htmlFor={`note-${id}`}>
              {say('Note (facultative)', 'ملاحظة (اختيارية)', 'Note (optional)')}
            </label>
            <input id={`note-${id}`} name="note" maxLength={300} />
            <button className="button" type="submit" disabled={receiving}>
              {say('Remettre en stock', 'إعادة إلى المخزون', 'Put back in stock')}
            </button>
          </form>
        </details>
      )}
      {value.stage === 'RETURNING' && (
        <details className="tracking-edit">
          <summary>{say('Colis perdu', 'طرد مفقود', 'Parcel lost')}</summary>
          <form action={lose} className="order-reject-form">
            <input type="hidden" name="sellerOrderId" value={id} />
            <p>
              {say(
                'Rien ne revient en stock. S’il est retrouvé, vous pourrez encore le récupérer ici.',
                'لا يعود شيء إلى المخزون. إن وُجد لاحقًا يمكنك استرجاعه هنا.',
                'Nothing goes back in stock. If it turns up, you can still collect it here.',
              )}
            </p>
            <label htmlFor={`lost-note-${id}`}>
              {say('Note (facultative)', 'ملاحظة (اختيارية)', 'Note (optional)')}
            </label>
            <input id={`lost-note-${id}`} name="note" maxLength={300} />
            <button className="button danger" type="submit" disabled={losing}>
              {say('Déclarer perdu', 'التصريح بالفقدان', 'Mark as lost')}
            </button>
          </form>
        </details>
      )}
      {error && (
        <p role="alert" className="notice error">
          {copy[locale][error]}
        </p>
      )}
    </section>
  );
}

/** Several parcels collected at the carrier's office at once: ticked, one fee, back in stock. */
export function CollectSeveral({
  items,
  locale,
}: {
  readonly items: readonly ParcelReturn[];
  readonly locale: Locale;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [state, action, pending] = useActionState(receiveReturnAction, {});
  const [picked, setPicked] = useState<readonly string[]>([]);
  const last = items.find((item) => item.suggestedFeeMinor !== null)?.suggestedFeeMinor ?? null;
  return (
    <details className="panel panel--pad tracking-edit">
      <summary>
        {say('Récupérer plusieurs colis', 'استرجاع عدة طرود', 'Collect several parcels')}
      </summary>
      <form action={action} onSubmit={keepFields(action)} className="order-reject-form">
        {items.map((item) => {
          const id = item.sellerOrderId;
          const on = picked.includes(id);
          return (
            <label key={id} className="check-line">
              <input
                type="checkbox"
                name="sellerOrderId"
                value={id}
                checked={on}
                onChange={() =>
                  setPicked((now) => (on ? now.filter((one) => one !== id) : [...now, id]))
                }
              />
              #{id.slice(0, 8).toUpperCase()} {item.customer}
              {item.carrier ? ` · ${item.carrier}` : ''}
              {on &&
                item.items.map((line) => (
                  <span key={line.offerId} hidden>
                    <input type="hidden" name={`items-${id}`} value={line.offerId} />
                    <input type="hidden" name={`good-${id}-${line.offerId}`} value={line.sent} />
                  </span>
                ))}
            </label>
          );
        })}
        <label htmlFor="fee-several">
          {say(
            'Frais de retour par colis (DA)',
            'مصاريف الإرجاع لكل طرد (دج)',
            'Return fee per parcel (DA)',
          )}
        </label>
        <input
          id="fee-several"
          name="fee"
          inputMode="decimal"
          required
          pattern="[0-9 ]+([.,][0-9]{1,2})?"
          defaultValue={dinars(last)}
        />
        <small className="muted">
          {say(
            'Tout revient en stock. Un article abîmé ? Traitez ce colis à part, plus bas.',
            'يعود كل شيء إلى المخزون. منتج تالف؟ عالج ذلك الطرد وحده أدناه.',
            'Everything goes back in stock. A damaged item? Handle that parcel on its own, below.',
          )}
        </small>
        <button className="button" type="submit" disabled={pending || picked.length === 0}>
          {say(
            'Récupérer et remettre en stock',
            'استرجاع وإعادة إلى المخزون',
            'Collect and restock',
          )}{' '}
          ({picked.length})
        </button>
        {state.error && (
          <p role="alert" className="notice error">
            {copy[locale][state.error]}
          </p>
        )}
      </form>
    </details>
  );
}
