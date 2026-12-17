'use client';
import { useActionState, useState } from 'react';
import type { CarrierChoice, SellerCarriers, SellerOrder } from '@atlas/contracts';
import { customerConfirmedAction, processOrderAction } from '@/app/orders/actions';
import { copy, href, intlLocale, lang, type Locale } from '@/lib/i18n';
import { orderText } from '@/lib/orders-copy';
import { orderNextStep } from '@/lib/order-next-step';
import { fill } from '@/lib/dashboard-copy';
import { DELIVERY_AUTO_CONFIRM_DAYS } from '@atlas/contracts';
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
}: {
  readonly order: SellerOrder;
  readonly locale: Locale;
  /** From the courier parcel, when one was created: the seller only confirms. */
  readonly shipDefaults?:
    { readonly carrier: string; readonly trackingReference: string } | undefined;
  /** Couriers to pick from at acceptance (owner, 2026-12-12); null when unreadable. */
  readonly carriers?: SellerCarriers | null;
}) {
  const [state, action, pending] = useActionState(processOrderAction, {});
  const live = order.dataClass === 'live';
  const t = orderText(locale, live);
  const next = orderNextStep(order.status);
  if (next === 'DONE' || next === 'CLOSED') return null;
  // No « Accepter » before the client confirmed (owner, 2026-12-12).
  const waiting =
    next === 'ACCEPT' &&
    order.customerConfirmation !== undefined &&
    (order.customerConfirmation.confirmedAt === null || order.customerConfirmation.disowned);
  if (waiting && order.customerConfirmation)
    return <CustomerConfirmation order={order} locale={locale} />;
  return (
    <form action={action} className="order-reject-form">
      <input name="sellerOrderId" type="hidden" value={order.id} />
      <input name="version" type="hidden" value={order.version} />
      <input name="dataClass" type="hidden" value={order.dataClass} />
      <input name="status" type="hidden" value={order.status} />
      {/* One click per step (owner, 2026-12-10); refusing keeps its own confirmation. */}
      <input name="confirm" type="hidden" value="yes" />
      {next === 'SHIP' && (
        <>
          <p>{t.shippingHint}</p>
          <label htmlFor="test-carrier">{t.carrier}</label>
          <input
            id="test-carrier"
            name="carrier"
            required
            minLength={2}
            maxLength={80}
            defaultValue={
              shipDefaults?.carrier ??
              order.snapshot.courier?.name ??
              (live
                ? lang(locale, 'Livraison par la boutique', 'توصيل المتجر', 'Shop delivery')
                : undefined)
            }
            placeholder={live ? undefined : 'TEST Carrier'}
          />
          <label htmlFor="test-tracking">
            {t.tracking}
            <small className="muted label-hint">
              {lang(
                locale,
                '(facultatif : sinon la référence de la commande)',
                '(اختياري: وإلا مرجع الطلب)',
                '(optional: else the order reference)',
              )}
            </small>
          </label>
          <input
            id="test-tracking"
            name="trackingReference"
            minLength={3}
            maxLength={80}
            pattern="[A-Za-z0-9_\-]+"
            defaultValue={shipDefaults?.trackingReference}
            placeholder={live ? undefined : 'TEST-001'}
          />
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
      {next === 'REPORT_DELIVERY' && (
        <button
          className="button secondary"
          name="action"
          value="REPORT_DELIVERY_FAILED"
          type="submit"
          disabled={pending}
        >
          {t.REPORT_DELIVERY_FAILED}
        </button>
      )}
      {state.error && (
        <div className="notice error" role="alert">
          <p>{copy[locale][state.error]}</p>
          <a href={href(state.error === 'unauthorized' ? '/login' : `/orders/${order.id}`, locale)}>
            {state.error === 'unauthorized' ? copy[locale].reconnect : copy[locale].retry}
          </a>
        </div>
      )}
    </form>
  );
}

/** Waiting for the client's confirmation: the shop can record a phone/WhatsApp confirmation. */
function CustomerConfirmation({
  order,
  locale,
}: {
  readonly order: SellerOrder;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(customerConfirmedAction, {});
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
  const until = new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Algiers',
  }).format(new Date(order.acceptanceDeadline));
  return (
    <form action={action} className="order-reject-form customer-confirmation">
      <input name="sellerOrderId" type="hidden" value={order.id} />
      <p className="notice warning" role="status">
        <strong>
          {say(
            'En attente de la confirmation du client.',
            'في انتظار تأكيد الزبون.',
            'Waiting for the client’s confirmation.',
          )}
        </strong>{' '}
        {say(
          `Vous pourrez accepter dès que le client confirme (lien reçu ou son compte). Sans confirmation, la commande est annulée ${until}.`,
          `يمكنك القبول بمجرد أن يؤكد الزبون (الرابط أو حسابه). بدون تأكيد، يُلغى الطلب ${until}.`,
          `You can accept as soon as the client confirms (their link or account). Without it, the order is cancelled ${until}.`,
        )}
      </p>
      <p>
        {say(
          'Vous l’avez appelé ou écrit sur WhatsApp et il a confirmé ?',
          'اتصلت به أو راسلته على واتساب وأكّد؟',
          'You called or messaged them on WhatsApp and they confirmed?',
        )}
      </p>
      <label className="check-line">
        <input type="checkbox" name="confirmed" value="yes" required />
        {say(
          'Le client m’a confirmé la commande par téléphone / WhatsApp',
          'أكّد لي الزبون الطلب عبر الهاتف / واتساب',
          'The client confirmed the order to me by phone / WhatsApp',
        )}
      </label>
      <button className="button" type="submit" disabled={pending}>
        {say('Enregistrer la confirmation', 'تسجيل التأكيد', 'Record the confirmation')}
      </button>
      <button className="button" type="button" disabled aria-disabled="true">
        {say('Accepter (après confirmation)', 'قبول (بعد التأكيد)', 'Accept (after confirmation)')}
      </button>
      {state.error && (
        <div className="notice error" role="alert">
          <p>{copy[locale][state.error]}</p>
        </div>
      )}
    </form>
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
