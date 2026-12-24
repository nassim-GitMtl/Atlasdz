'use client';
import { useActionState, useState } from 'react';
import type { CarrierChoice, SellerCarriers, SellerOrder } from '@atlas/contracts';
import {
  changeTrackingAction,
  customerConfirmedAction,
  preorderStageAction,
  processOrderAction,
} from '@/app/orders/actions';
import { askedDeposit, isPreorder } from '@/lib/preorders';
import { addOrderNoteAction } from '@/app/actions';
import { whatsappLink } from '@/lib/whatsapp';
import { copy, href, intlLocale, lang, money, type Locale } from '@/lib/i18n';
import { orderText } from '@/lib/orders-copy';
import { orderNextStep } from '@/lib/order-next-step';
import { fill } from '@/lib/dashboard-copy';
import { keepFields } from '@/lib/keep-fields';
import { COMPANIES, MYSELF, OTHER, draftOf, shipChoices, type ShipDraft } from '@/lib/ship';
import { DELIVERY_AUTO_CONFIRM_DAYS, FAILURE_LABELS, FAILURE_REASONS } from '@atlas/contracts';
/** When a reported delivery is confirmed automatically (7 days after the shop's report). */
function autoConfirmDate(order: SellerOrder, locale: Locale) {
  const reported = [...order.history].reverse().find((h) => h.status === 'DELIVERY_REPORTED');
  const at = new Date(reported?.occurredAt ?? Date.now());
  at.setDate(at.getDate() + DELIVERY_AUTO_CONFIRM_DAYS);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Algiers',
  }).format(at);
}
export function ProcessOrderForm({
  order,
  locale,
  shipDefaults,
  carriers,
  site = '',
}: {
  readonly order: SellerOrder;
  readonly locale: Locale;
  /** The shop website's origin, for the product links in the WhatsApp message. */
  readonly site?: string;
  /** From the courier parcel, when one was created: the seller only confirms. */
  readonly shipDefaults?:
    { readonly carrier: string; readonly trackingReference: string } | undefined;
  /** Couriers to pick from at acceptance (owner, 2026-12-12); null when unreadable. */
  readonly carriers?: SellerCarriers | null;
}) {
  const [state, action, pending] = useActionState(processOrderAction, {});
  const [failure, setFailure] = useState<string>('REFUSED');
  const live = order.dataClass === 'live';
  const t = orderText(locale, live);
  const next = orderNextStep(order.status);
  if (next === 'DONE' || next === 'CLOSED') return null;
  // No « Accepter » before the shop confirmed with the client (owner, 2026-12-18).
  const waiting =
    next === 'ACCEPT' &&
    order.customerConfirmation !== undefined &&
    (!order.customerConfirmation.shopConfirmedAt || order.customerConfirmation.disowned);
  if (waiting && order.customerConfirmation)
    return <CustomerConfirmation order={order} locale={locale} site={site} />;
  // A pre-order is prepared only once it arrived in Algeria (owner, 2026-12-20).
  const stage = order.status === 'ACCEPTED' ? order.preorderImport?.stage : undefined;
  if (stage === 'TO_BUY' || stage === 'BOUGHT')
    return <PreorderStage order={order} stage={stage} locale={locale} />;
  const preorder = next === 'ACCEPT' && isPreorder(order);
  const asked = preorder ? askedDeposit(order) : null;
  return (
    <form action={action} onSubmit={keepFields(action)} className="order-reject-form">
      <input name="sellerOrderId" type="hidden" value={order.id} />
      <input name="version" type="hidden" value={order.version} />
      <input name="dataClass" type="hidden" value={order.dataClass} />
      <input name="status" type="hidden" value={order.status} />
      {/* One click per step (owner, 2026-12-10); refusing keeps its own confirmation. */}
      <input name="confirm" type="hidden" value="yes" />
      {next === 'SHIP' && <ShipFields locale={locale} {...shipStart(order, shipDefaults)} />}
      {next === 'ACCEPT' && <ShopConfirmed order={order} locale={locale} />}
      {preorder && (
        <>
          <label htmlFor="deposit">
            {lang(locale, 'Acompte reçu (DA)', 'العربون المستلم (دج)', 'Deposit received (DA)')}
          </label>
          <input
            id="deposit"
            name="deposit"
            inputMode="decimal"
            required
            pattern="[0-9 ]+([.,][0-9]{1,2})?"
            defaultValue={asked === null ? undefined : String(asked / 100)}
          />
          <small className="muted">
            {asked === null
              ? ''
              : `${lang(locale, 'Demandé sur l’offre', 'المطلوب في العرض', 'Asked on the offer')} : ${money(asked, locale)}. `}
            {lang(
              locale,
              'Vous l’encaissez vous-même (BaridiMob, CCP…) ; Atlas DZ ne reçoit pas d’argent.',
              'تستلمه بنفسك (BaridiMob، CCP…)؛ لا تتلقى Atlas DZ أي مال.',
              'You collect it yourself (BaridiMob, CCP…); Atlas DZ receives no money.',
            )}
          </small>
        </>
      )}
      {next === 'ACCEPT' && carriers && <CarrierPicker carriers={carriers} locale={locale} />}
      {next === 'CONFIRM_DELIVERY' && (
        <>
          <p>{fill(t.autoConfirm, { date: autoConfirmDate(order, locale) })}</p>
          <label className="check-line">
            <input type="checkbox" name="verified" value="yes" required />
            {t.confirmVerified}
          </label>
        </>
      )}
      <button className="button" name="action" value={next} type="submit" disabled={pending}>
        {pending ? t.busy : t[next]}
      </button>
      {state.error && (
        <div className="notice error" role="alert">
          <p>{copy[locale][state.error]}</p>
          <a href={href(state.error === 'unauthorized' ? '/login' : `/orders/${order.id}`, locale)}>
            {state.error === 'unauthorized' ? copy[locale].reconnect : copy[locale].retry}
          </a>
        </div>
      )}
      {next === 'REPORT_DELIVERY' && (
        // Its own reason, then the parcel is followed in « Retours » (owner, 2026-12-24).
        <details className="tracking-edit">
          <summary>{t.REPORT_DELIVERY_FAILED}</summary>
          <label htmlFor="failure-reason">
            {lang(
              locale,
              'Pourquoi le colis n’est pas livré ?',
              'لماذا لم يُسلَّم الطرد؟',
              'Why was it not delivered?',
            )}
          </label>
          <select
            id="failure-reason"
            name="failureReason"
            value={failure}
            onChange={(event) => setFailure(event.target.value)}
          >
            {FAILURE_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {lang(
                  locale,
                  FAILURE_LABELS[reason].fr,
                  FAILURE_LABELS[reason].ar,
                  FAILURE_LABELS[reason].en,
                )}
              </option>
            ))}
          </select>
          <small className="muted">
            {lang(
              locale,
              'Le colis passe dans « Retours » : vous le remettrez en stock en le récupérant.',
              'ينتقل الطرد إلى «المرتجعات»: تعيده إلى المخزون عند استرجاعه.',
              'The parcel goes to “Returns”: you put it back in stock when you collect it.',
            )}
          </small>
          <button
            className="button secondary"
            name="action"
            value="REPORT_DELIVERY_FAILED"
            type="submit"
            disabled={pending}
          >
            {lang(locale, 'Confirmer l’échec', 'تأكيد الفشل', 'Confirm the failure')}
          </button>
        </details>
      )}
    </form>
  );
}

/**
 * Before « Accepter » (owner, 2026-12-18): the shop calls or writes to the client, then records
 * « Confirmée par téléphone / WhatsApp ». The client's own click is only a hint.
 */
function CustomerConfirmation({
  order,
  locale,
  site,
}: {
  readonly order: SellerOrder;
  readonly locale: Locale;
  readonly site: string;
}) {
  const [state, action, pending] = useActionState(customerConfirmedAction, {});
  const [noteState, noteAction, notePending] = useActionState(addOrderNoteAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  if (order.customerConfirmation?.disowned)
    return (
      <div className="notice error customer-confirmation" role="status">
        <p>
          <strong>
            {say(
              'Le client a répondu « Ce n’est pas moi ».',
              'أجاب الزبون «لست أنا».',
              'The client answered “This is not me”.',
            )}
          </strong>{' '}
          {say(
            'Cette commande ne peut pas être acceptée : refusez-la ci-dessous.',
            'لا يمكن قبول هذا الطلب: ارفضه أدناه.',
            'This order cannot be accepted: refuse it below.',
          )}
        </p>
      </div>
    );
  const time = (iso: string, withDay: boolean) =>
    new Intl.DateTimeFormat(intlLocale(locale), {
      ...(withDay ? { weekday: 'long' as const } : {}),
      hour: '2-digit',
      hourCycle: 'h23',
      minute: '2-digit',
      timeZone: 'Africa/Algiers',
    }).format(new Date(iso));
  const until = time(order.acceptanceDeadline, true);
  const clientAt = order.customerConfirmation?.confirmedAt ?? null;
  const phone = order.deliveryContact?.phone ?? null;
  const busy = pending || notePending;
  return (
    <form action={action} className="order-reject-form customer-confirmation">
      <input name="sellerOrderId" type="hidden" value={order.id} />
      <div className="notice warning" role="status">
        <p>
          <strong>
            {say(
              'Confirmez la commande avec le client avant de l’accepter.',
              'أكّد الطلب مع الزبون قبل قبوله.',
              'Confirm the order with the client before accepting it.',
            )}
          </strong>
        </p>
        {clientAt && (
          <p>
            {say(
              `Le client a cliqué « Oui » sur le site (${time(clientAt, false)}) : appelez-le pour vérifier.`,
              `نقر الزبون «نعم» على الموقع (${time(clientAt, false)}): اتصل به للتحقق.`,
              `The client clicked “Yes” on the site (${time(clientAt, false)}): call them to check.`,
            )}
          </p>
        )}
      </div>
      {phone && (
        <p className="confirm-contact">
          <bdi dir="ltr">{phone}</bdi>
        </p>
      )}
      <p className="review-actions">
        {phone && (
          <a className="button secondary small" href={`tel:${phone.replace(/\s/g, '')}`}>
            {say('Appeler', 'اتصال', 'Call')}
          </a>
        )}
        {(['fr', 'ar'] as const).map((language) => {
          const link = whatsappLink(order, language, site);
          return (
            link && (
              <a
                key={language}
                className="button secondary small"
                href={link}
                target="_blank"
                rel="noopener noreferrer"
              >
                {language === 'fr' ? 'WhatsApp FR' : 'WhatsApp AR'}
              </a>
            )
          );
        })}
      </p>
      <label htmlFor="confirm-note">
        {say('Note (facultative)', 'ملاحظة (اختيارية)', 'Note (optional)')}
      </label>
      <textarea id="confirm-note" name="body" rows={2} maxLength={500} />
      <p className="review-actions">
        <button className="button small" type="submit" name="channel" value="PHONE" disabled={busy}>
          {say('Confirmée par téléphone', 'مؤكَّد هاتفيًا', 'Confirmed by phone')}
        </button>
        <button
          className="button small"
          type="submit"
          name="channel"
          value="WHATSAPP"
          disabled={busy}
        >
          {say('Confirmée par WhatsApp', 'مؤكَّد عبر واتساب', 'Confirmed on WhatsApp')}
        </button>
      </p>
      <p className="review-actions">
        {(['CALL_NO_ANSWER', 'CALL_CALLBACK'] as const).map((kind) => (
          <button
            key={kind}
            className="button secondary small"
            type="submit"
            formAction={noteAction}
            name="kind"
            value={kind}
            disabled={busy}
          >
            {kind === 'CALL_NO_ANSWER'
              ? say('Appel sans réponse', 'اتصال دون رد', 'Call not answered')
              : say('À rappeler', 'إعادة الاتصال', 'Call back')}
          </button>
        ))}
      </p>
      {noteState.done && !noteState.error && (
        <p className="muted" role="status">
          {say(
            'Noté dans le suivi interne.',
            'سُجّل في المتابعة الداخلية.',
            'Saved in the follow-up.',
          )}
        </p>
      )}
      <button className="button" type="button" disabled aria-disabled="true">
        {say(
          '🔒 Accepter — après confirmation',
          '🔒 قبول — بعد التأكيد',
          '🔒 Accept — after confirmation',
        )}
      </button>
      <p className="muted">
        {say(
          `Annulée automatiquement ${until} sans confirmation.`,
          `يُلغى تلقائيًا ${until} دون تأكيد.`,
          `Cancelled automatically ${until} without confirmation.`,
        )}
      </p>
      {state.error && (
        <div className="notice error" role="alert">
          <p>{copy[locale][state.error]}</p>
        </div>
      )}
      {noteState.error && (
        <div className="notice error" role="alert">
          <p>
            {
              copy[locale][
                noteState.error === 'csrf'
                  ? 'csrf'
                  : noteState.error === 'unauthorized'
                    ? 'unauthorized'
                    : 'unavailable'
              ]
            }
          </p>
        </div>
      )}
    </form>
  );
}

/** The shop's recorded check, above « Accepter » (owner, 2026-12-18). */
function ShopConfirmed({
  order,
  locale,
}: {
  readonly order: SellerOrder;
  readonly locale: Locale;
}) {
  const at = order.customerConfirmation?.shopConfirmedAt;
  if (!at) return null;
  const when = new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: 'short',
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone: 'Africa/Algiers',
  }).format(new Date(at));
  return (
    <p className="notice success" role="status">
      ✓{' '}
      {order.customerConfirmation?.shopChannel === 'WHATSAPP'
        ? lang(locale, 'Confirmée par WhatsApp', 'مؤكَّد عبر واتساب', 'Confirmed on WhatsApp')
        : lang(locale, 'Confirmée par téléphone', 'مؤكَّد هاتفيًا', 'Confirmed by phone')}{' '}
      · {when}
    </p>
  );
}

/** The parcel's own courier, else the company chosen at acceptance, else the customer's. */
function shipStart(
  order: SellerOrder,
  defaults: { readonly carrier: string; readonly trackingReference: string } | undefined,
): { companies: readonly string[]; draft: ShipDraft } {
  const { companies, pick } = shipChoices(
    defaults && (defaults.trackingReference || order.carrier?.choice.kind !== 'SHOP')
      ? defaults.carrier
      : (order.snapshot.courier?.name ?? null),
  );
  return { companies, draft: { pick, other: '', tracking: defaults?.trackingReference ?? '' } };
}

/** « Modifier le suivi » (owner, 2026-12-24): while the parcel travels; the client is told. */
export function TrackingForm({
  order,
  locale,
}: {
  readonly order: SellerOrder;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(changeTrackingAction, {});
  if (!order.shipment) return null;
  return (
    <details className="tracking-edit">
      <summary>{lang(locale, 'Modifier le suivi', 'تعديل التتبع', 'Change the tracking')}</summary>
      <form action={action} onSubmit={keepFields(action)} className="order-reject-form">
        <input name="sellerOrderId" type="hidden" value={order.id} />
        <input name="version" type="hidden" value={order.version} />
        <input name="method" type="hidden" value={order.shipment.method} />
        <ShipFields
          locale={locale}
          companies={COMPANIES}
          draft={draftOf(order.id, order.shipment)}
        />
        <small className="muted">
          {lang(
            locale,
            'Le client recevra le nouveau suivi.',
            'سيصل التتبع الجديد إلى الزبون.',
            'The customer will get the new tracking.',
          )}
        </small>
        <button className="button" type="submit" disabled={pending}>
          {lang(locale, 'Enregistrer', 'حفظ', 'Save')}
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

/** « Qui livre ce colis ? » (owner, 2026-12-24): a listed company, the shop itself, or another. */
function ShipFields({
  locale,
  companies,
  draft,
}: {
  readonly locale: Locale;
  readonly companies: readonly string[];
  readonly draft: ShipDraft;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [pick, setPick] = useState(draft.pick);
  return (
    <>
      <label htmlFor="ship-pick">
        {say('Qui livre ce colis ?', 'من يوصل هذا الطرد؟', 'Who delivers it?')}
      </label>
      <select
        id="ship-pick"
        name="shipPick"
        required
        value={pick}
        onChange={(event) => setPick(event.target.value)}
      >
        <option value="" disabled>
          {say('Choisir…', 'اختر…', 'Choose…')}
        </option>
        {companies.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
        <option value={MYSELF}>
          {say('Je livre moi-même', 'أوصل بنفسي', 'I deliver it myself')}
        </option>
        <option value={OTHER}>{say('Autre', 'أخرى', 'Other')}</option>
      </select>
      {pick === OTHER && (
        <>
          <label htmlFor="ship-other">
            {say('Nom du livreur', 'اسم الموصل', 'Carrier’s name')}
          </label>
          <input
            id="ship-other"
            name="shipOther"
            required
            minLength={2}
            maxLength={80}
            defaultValue={draft.other}
          />
        </>
      )}
      {pick !== '' && pick !== MYSELF && (
        <>
          <label htmlFor="test-tracking">
            {pick === OTHER
              ? say(
                  'Numéro de suivi (s’il y en a un)',
                  'رقم التتبع (إن وُجد)',
                  'Tracking number (if any)',
                )
              : say('Numéro de suivi', 'رقم التتبع', 'Tracking number')}
            <small className="muted label-hint">
              {say(
                'Écrit sur le bordereau du colis. Le client le verra.',
                'مكتوب على وصل الطرد. سيراه الزبون.',
                'Written on the parcel slip. The customer will see it.',
              )}
            </small>
          </label>
          <input
            id="test-tracking"
            name="trackingReference"
            required={pick !== OTHER}
            minLength={3}
            maxLength={80}
            pattern="[A-Za-z0-9_\- ]+"
            defaultValue={draft.tracking}
          />
        </>
      )}
    </>
  );
}

const carrierValue = (choice: CarrierChoice) =>
  choice.kind === 'OWN'
    ? `OWN:${choice.provider}`
    : choice.kind === 'ATLAS'
      ? `ATLAS:${choice.accountId}`
      : choice.kind;

/** The courier for this order (owner, 2026-12-12): the shop's default is preselected. */
function CarrierPicker({
  carriers,
  locale,
}: {
  readonly carriers: SellerCarriers;
  readonly locale: Locale;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const fallback = carriers.default ? carrierValue(carriers.default) : 'SHOP';
  const known = carriers.options.some((option) => carrierValue(option.choice) === fallback);
  const [picked, setPicked] = useState(known || fallback === 'OTHER' ? fallback : 'SHOP');
  const label = (option: SellerCarriers['options'][number]) =>
    option.choice.kind === 'SHOP'
      ? say('Livraison par la boutique', 'توصيل المتجر', 'Shop delivery')
      : option.label;
  return (
    <fieldset className="carrier-picker">
      <legend>
        {say(
          'Transporteur pour cette commande',
          'شركة التوصيل لهذا الطلب',
          'Courier for this order',
        )}
      </legend>
      {carriers.options.map((option) => {
        const value = carrierValue(option.choice);
        return (
          <label key={value} className="check-line">
            <input
              type="radio"
              name="carrier"
              value={value}
              checked={picked === value}
              onChange={() => setPicked(value)}
            />
            {label(option)}
            {carriers.default && carrierValue(carriers.default) === value && (
              <small className="muted"> · {say('par défaut', 'افتراضي', 'default')}</small>
            )}
          </label>
        );
      })}
      <label className="check-line">
        <input
          type="radio"
          name="carrier"
          value="OTHER"
          checked={picked === 'OTHER'}
          onChange={() => setPicked('OTHER')}
        />
        {say('Autre transporteur', 'شركة أخرى', 'Another courier')}
      </label>
      {picked === 'OTHER' && (
        <input
          name="carrierName"
          required
          minLength={2}
          maxLength={60}
          defaultValue={carriers.default?.kind === 'OTHER' ? carriers.default.name : ''}
          placeholder="ZR Express, Maystro…"
          aria-label={say('Nom du transporteur', 'اسم شركة التوصيل', 'Courier name')}
        />
      )}
      <label className="check-line">
        <input type="checkbox" name="rememberDefault" value="yes" />
        {say(
          'Garder comme transporteur par défaut',
          'الاحتفاظ بها كشركة افتراضية',
          'Keep as default courier',
        )}
      </label>
    </fieldset>
  );
}

/** An accepted pre-order still abroad: the next import step (owner, 2026-12-20). */
function PreorderStage({
  order,
  stage,
  locale,
}: {
  readonly order: SellerOrder;
  readonly stage: 'TO_BUY' | 'BOUGHT';
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(preorderStageAction, {});
  const deposit = order.preorderImport?.depositMinor ?? 0;
  return (
    <form action={action} className="order-reject-form">
      <input name="sellerOrderId" type="hidden" value={order.id} />
      <p>
        {stage === 'TO_BUY'
          ? lang(
              locale,
              'Précommande acceptée, sur votre liste d’importation : à acheter.',
              'طلب مسبق مقبول في قائمة الاستيراد: للشراء.',
              'Pre-order accepted, on your import list: to buy.',
            )
          : lang(
              locale,
              'Achetée : en route vers l’Algérie.',
              'تم الشراء: في الطريق إلى الجزائر.',
              'Bought: on its way to Algeria.',
            )}{' '}
        {lang(locale, 'Acompte reçu', 'العربون المستلم', 'Deposit received')} :{' '}
        {money(deposit, locale)} ·{' '}
        {lang(locale, 'reste à encaisser', 'الباقي للتحصيل', 'left to collect')} :{' '}
        {money(Math.max(0, order.snapshot.totalMinor - deposit), locale)}
      </p>
      <button
        className="button"
        name="stage"
        value={stage === 'TO_BUY' ? 'BOUGHT' : 'ARRIVED'}
        type="submit"
        disabled={pending}
      >
        {stage === 'TO_BUY'
          ? lang(locale, 'Marquer « Acheté »', 'تحديد «تم الشراء»', 'Mark « Bought »')
          : lang(
              locale,
              'Marquer « Arrivé en Algérie »',
              'تحديد «وصل إلى الجزائر»',
              'Mark « Arrived in Algeria »',
            )}
      </button>
      {state.error && (
        <div className="notice error" role="alert">
          <p>{copy[locale][state.error]}</p>
        </div>
      )}
    </form>
  );
}
