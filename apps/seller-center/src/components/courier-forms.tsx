'use client';
import { useActionState, useState } from 'react';
import {
  COURIER_STAGE_LABELS,
  type CourierAccount,
  type CourierParcel,
  type CourierStopDesk,
  type SellerOrder,
} from '@atlas/contracts';
import {
  connectCourierAction,
  createParcelAction,
  removeCourierAction,
  type CourierState,
} from '@/app/delivery/actions';
import { copy, href, intlLocale, lang, money, type Locale } from '@/lib/i18n';
import { courierLabel, courierProblem } from '@/lib/courier-copy';
import { customerDesk } from '@/lib/shop-order';

/** Anderson parcels go through EcoTrack at this address (owner, 2026-12-22; untested key). */
const ANDERSON_HOST = 'anderson.ecotrack.dz';

function Problem({ state, locale }: { readonly state: CourierState; readonly locale: Locale }) {
  if (!state.error) return null;
  return (
    <p className="notice error" role="alert">
      {courierProblem(state.reason, locale) ?? copy[locale][state.error]}
    </p>
  );
}

function RemoveCourier({
  account,
  locale,
}: {
  readonly account: CourierAccount;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(removeCourierAction, {});
  return (
    <form action={action} className="order-reject-form">
      <input type="hidden" name="provider" value={account.provider} />
      <label>
        <input type="checkbox" name="confirm" value="yes" required />{' '}
        {lang(
          locale,
          'Retirer ce compte (les colis déjà créés restent chez le transporteur)',
          'إزالة هذا الحساب (تبقى الطرود المنشأة لدى شركة التوصيل)',
          'Remove this account (parcels already created stay with the courier)',
        )}
      </label>
      <button className="button secondary small" type="submit" disabled={pending}>
        {lang(locale, 'Retirer', 'إزالة', 'Remove')}
      </button>
      <Problem state={state} locale={locale} />
    </form>
  );
}

function ConnectCourier({
  provider,
  wilayas,
  locale,
}: {
  readonly provider: CourierAccount['provider'];
  readonly wilayas: readonly { readonly code: string; readonly name: string }[];
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(connectCourierAction, {});
  const [preset, setPreset] = useState<'anderson' | 'other'>('other');
  const id = (field: string) => `courier-${provider}-${field}`;
  return (
    <form action={action} className="order-reject-form" key={state.done ?? 0}>
      <input type="hidden" name="provider" value={provider} />
      {provider === 'yalidine' ? (
        <>
          <label htmlFor={id('api-id')}>API ID</label>
          <input
            id={id('api-id')}
            name="apiId"
            required
            minLength={4}
            maxLength={200}
            autoComplete="off"
            dir="ltr"
          />
          <label htmlFor={id('from')}>
            {lang(
              locale,
              'Wilaya de départ des colis',
              'ولاية انطلاق الطرود',
              'Wilaya parcels leave from',
            )}
          </label>
          <select id={id('from')} name="fromWilayaCode" required>
            {wilayas.map((w) => (
              <option key={w.code} value={w.code}>
                {w.code} — {w.name}
              </option>
            ))}
          </select>
        </>
      ) : (
        <>
          {/* Anderson runs on EcoTrack (livraison simple, 2026-12-22): its address prefilled. */}
          <fieldset className="courier-preset">
            <legend>{lang(locale, 'Transporteur', 'شركة التوصيل', 'Courier')}</legend>
            <label>
              <input
                type="radio"
                name="preset"
                checked={preset === 'anderson'}
                onChange={() => setPreset('anderson')}
              />{' '}
              Anderson
            </label>
            <label>
              <input
                type="radio"
                name="preset"
                checked={preset === 'other'}
                onChange={() => setPreset('other')}
              />{' '}
              {lang(locale, 'Autre (EcoTrack)', 'أخرى (EcoTrack)', 'Other (EcoTrack)')}
            </label>
          </fieldset>
          {preset === 'anderson' ? (
            <input type="hidden" name="host" value={ANDERSON_HOST} />
          ) : (
            <>
              <label htmlFor={id('host')}>
                {lang(
                  locale,
                  'Adresse de votre transporteur (ex. dhd.ecotrack.dz)',
                  'عنوان شركة التوصيل (مثل dhd.ecotrack.dz)',
                  'Your courier’s address (e.g. dhd.ecotrack.dz)',
                )}
              </label>
              <input
                id={id('host')}
                name="host"
                required
                minLength={2}
                maxLength={60}
                autoComplete="off"
                dir="ltr"
              />
            </>
          )}
        </>
      )}
      <label htmlFor={id('token')}>
        {lang(locale, 'Jeton (token) API', 'رمز (token) API', 'API token')}
      </label>
      <input
        id={id('token')}
        name="token"
        type="password"
        required
        minLength={8}
        maxLength={500}
        autoComplete="off"
        dir="ltr"
      />
      <button className="button" type="submit" disabled={pending}>
        {pending
          ? lang(
              locale,
              'Vérification auprès du transporteur…',
              'جارٍ التحقق لدى شركة التوصيل…',
              'Checking with the courier…',
            )
          : lang(locale, 'Vérifier et relier', 'تحقّق واربط', 'Check and connect')}
      </button>
      <Problem state={state} locale={locale} />
    </form>
  );
}

/** The shop's own courier accounts (Delivery page). Keys are checked, then never shown again. */
export function CourierAccounts({
  accounts,
  wilayas,
  locale,
}: {
  readonly accounts: readonly CourierAccount[];
  readonly wilayas: readonly { readonly code: string; readonly name: string }[];
  readonly locale: Locale;
}) {
  const connected = (provider: CourierAccount['provider']) =>
    accounts.some((account) => account.provider === provider);
  return (
    <article className="seller-order-card" aria-labelledby="couriers-title">
      <h2 id="couriers-title">{lang(locale, 'Transporteur', 'شركة التوصيل', 'Courier')}</h2>
      <p>
        {lang(
          locale,
          'Reliez votre propre compte Yalidine ou EcoTrack (DHD et autres) : vos clients peuvent choisir ce transporteur au paiement, à ses prix depuis votre commune d’expédition (+ frais Atlas DZ, sur votre facture du mois). Le colis se crée en un clic depuis la commande et le transporteur vous verse l’argent encaissé. Vos identifiants sont vérifiés, chiffrés, et ne sont plus jamais affichés.',
          'اربط حسابك الخاص لدى Yalidine أو EcoTrack (DHD وغيرها): يمكن لزبائنك اختيار هذا الناقل عند الدفع بأسعاره من بلدية الإرسال (+ رسوم Atlas DZ في فاتورتك الشهرية). يُنشأ الطرد بنقرة من الطلب ويدفع لك الناقل المبلغ المحصّل. يتم التحقق من بياناتك وتشفيرها ولا تُعرض مجددًا أبدًا.',
          'Connect your own Yalidine or EcoTrack (DHD and others) account: your customers can choose this courier at checkout, at its prices from your pickup commune (+ the Atlas DZ fee, on your monthly bill). The parcel is created in one click from the order and the courier pays you the cash collected. Your credentials are checked, encrypted and never shown again.',
        )}
      </p>
      {accounts.map((account) => (
        <section key={account.provider}>
          <h3>{courierLabel(account.provider, account.host)}</h3>
          <p className="badge">
            {lang(locale, 'Relié le', 'مربوط منذ', 'Connected on')}{' '}
            {new Date(account.connectedAt).toLocaleDateString(intlLocale(locale), {
              timeZone: 'Africa/Algiers',
            })}
            {account.fromWilayaName &&
              ` · ${lang(locale, 'départ', 'الانطلاق', 'from')} ${account.fromWilayaName}`}
          </p>
          <RemoveCourier account={account} locale={locale} />
        </section>
      ))}
      {(['yalidine', 'ecotrack'] as const).map((provider) => (
        <details key={provider}>
          <summary>
            {connected(provider)
              ? lang(
                  locale,
                  'Remplacer les identifiants',
                  'استبدال البيانات',
                  'Replace the credentials',
                )
              : lang(locale, 'Relier', 'ربط', 'Connect')}{' '}
            {provider === 'yalidine' ? 'Yalidine' : 'EcoTrack'}
          </summary>
          <ConnectCourier provider={provider} wilayas={wilayas} locale={locale} />
        </details>
      ))}
    </article>
  );
}

/** The order's courier parcel: created once from the order, then its tracking and label. */
export function OrderParcel({
  order,
  parcel,
  accounts,
  stopDesks,
  locale,
}: {
  readonly order: SellerOrder;
  readonly parcel: CourierParcel | null;
  readonly accounts: readonly CourierAccount[];
  /** Yalidine offices of the order's wilaya, read when the seller asked; 'unavailable' on error. */
  readonly stopDesks: readonly CourierStopDesk[] | 'unavailable' | null;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(createParcelAction, {});
  const open = order.status === 'ACCEPTED' || order.status === 'PREPARING';
  const chosenStopDesk = order.snapshot.deliveryRate?.mode === 'STOP_DESK';
  // The office the customer picked at checkout, with the shop's own Yalidine.
  const picked = customerDesk(order.snapshot);
  const pickedId = order.snapshot.deliveryRate?.desk?.id ?? '';
  const yalidine = accounts.some((account) => account.provider === 'yalidine');
  // The courier the customer chose at checkout (the shop's own account, 2026-12-10).
  const chosen = order.snapshot.courier ?? null;
  const chosenAccount = chosen
    ? accounts.find(
        (a) =>
          courierLabel(a.provider, a.host) === chosen.name ||
          (a.provider === 'yalidine' && chosen.name === 'Yalidine') ||
          (a.provider === 'ecotrack' &&
            a.host?.split('.')[0]?.toUpperCase() === chosen.name.toUpperCase()),
      )
    : undefined;
  if (parcel) {
    const account = accounts.find((a) => a.provider === parcel.provider);
    return (
      <section className="notice" aria-labelledby="parcel-title">
        <h2 id="parcel-title">
          {lang(locale, 'Colis', 'الطرد', 'Parcel')}{' '}
          {courierLabel(parcel.provider, account?.host ?? null)}
        </h2>
        <p>
          {lang(locale, 'Numéro de suivi', 'رقم التتبع', 'Tracking number')}:{' '}
          <bdi className="mono" dir="ltr">
            {parcel.tracking}
          </bdi>
        </p>
        {parcel.stopDesk && (
          <p>
            {lang(
              locale,
              'À retirer par le client au bureau',
              'يستلمه الزبون من المكتب',
              'Customer collects at the office',
            )}
            : <bdi>{parcel.stopDesk.name}</bdi>
            {parcel.stopDesk.address && (
              <>
                {' — '}
                <bdi>{parcel.stopDesk.address}</bdi>
              </>
            )}
          </p>
        )}
        {parcel.status && parcel.stage && (
          <p role="status">
            {lang(
              locale,
              'Statut chez le transporteur',
              'الحالة لدى شركة التوصيل',
              'Status at the courier',
            )}
            : <strong>{COURIER_STAGE_LABELS[parcel.stage][locale]}</strong> (
            <bdi>{parcel.status}</bdi>)
            {parcel.statusReadAt &&
              ` · ${lang(locale, 'relevé le', 'آخر قراءة', 'read on')} ${new Date(
                parcel.statusReadAt,
              ).toLocaleString(intlLocale(locale), {
                dateStyle: 'short',
                timeStyle: 'short',
                hourCycle: 'h23',
                timeZone: 'Africa/Algiers',
              })}`}
          </p>
        )}
        {parcel.stage === 'DELIVERED' && order.status === 'SHIPPED' && (
          // The courier's word is not enough: the order changes only when the seller says so.
          <p>
            {lang(
              locale,
              'Le transporteur indique la livraison : vous pouvez la déclarer ci-dessous.',
              'تشير شركة التوصيل إلى التسليم: يمكنك الإبلاغ عنه أدناه.',
              'The courier reports delivery: you can report it below.',
            )}
          </p>
        )}
        {parcel.labelUrl && (
          <a
            className="button secondary small"
            href={parcel.labelUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {lang(locale, 'Ouvrir le bordereau', 'فتح وصل الإرسال', 'Open the label')}
          </a>
        )}
      </section>
    );
  }
  if (!open || order.dataClass !== 'live') return null;
  if (accounts.length === 0)
    return (
      <p className="muted">
        {lang(
          locale,
          'Reliez votre compte transporteur pour créer le colis sans ressaisie :',
          'اربط حسابك لدى شركة التوصيل لإنشاء الطرد دون إعادة إدخال:',
          'Connect your courier account to create the parcel with no retyping:',
        )}{' '}
        <a href={href('/delivery', locale)}>{lang(locale, 'Livraison', 'التوصيل', 'Delivery')}</a>
      </p>
    );
  return (
    <section aria-labelledby="parcel-title">
      <form action={action} className="order-reject-form">
        <h2 id="parcel-title">
          {lang(locale, 'Créer le colis', 'إنشاء الطرد', 'Create the parcel')}
        </h2>
        <p>
          {lang(
            locale,
            'Envoie au transporteur le nom, le téléphone et l’adresse du client, les articles et le montant à encaisser :',
            'يُرسل إلى شركة التوصيل اسم الزبون وهاتفه وعنوانه والمنتجات والمبلغ الواجب تحصيله:',
            'Sends the customer’s name, phone and address, the items and the amount to collect to the courier:',
          )}{' '}
          <bdi>{money(order.snapshot.totalMinor, locale)}</bdi>
        </p>
        <input type="hidden" name="sellerOrderId" value={order.id} />
        {chosen && chosenAccount && (
          // One click: the customer's courier, home or the office they chose.
          <div className="parcel-chosen">
            <p>
              <strong>
                {lang(locale, 'Choix du client', 'اختيار الزبون', 'Customer’s choice')} :
              </strong>{' '}
              {chosen.name} ·{' '}
              {chosen.mode === 'DESK'
                ? `${lang(locale, 'au bureau', 'في المكتب', 'at the office')}${chosen.desk ? ` « ${chosen.desk.name} »` : ''}`
                : lang(locale, 'à domicile', 'إلى المنزل', 'to the door')}
            </p>
            {chosen.mode === 'DESK' && chosen.desk && (
              <>
                <input type="hidden" name="stopDeskId" value={chosen.desk.id} />
                <input type="hidden" name="stopDeskAgreed" value="yes" />
              </>
            )}
            <button
              className="button"
              name="provider"
              value={chosenAccount.provider}
              type="submit"
              disabled={pending}
            >
              {pending
                ? lang(locale, 'Création…', 'جارٍ الإنشاء…', 'Creating…')
                : `${lang(locale, 'Créer le colis chez', 'إنشاء الطرد لدى', 'Create the parcel with')} ${chosen.name}`}
            </button>
          </div>
        )}
        {chosen && !chosenAccount && (
          <p className="notice" role="status">
            {lang(
              locale,
              `Le client a choisi ${chosen.name}, mais ce compte n’est plus relié : reliez-le dans Livraison ou créez le colis vous-même.`,
              `اختار الزبون ${chosen.name}، لكن الحساب لم يعد مربوطًا: اربطه في التوصيل أو أنشئ الطرد بنفسك.`,
              `The customer chose ${chosen.name}, but that account is no longer connected: connect it in Delivery or create the parcel yourself.`,
            )}
          </p>
        )}
        {!chosen && picked && yalidine && (
          // One tap: the office the customer picked at checkout (livraison simple, 2026-12-22).
          <div className="parcel-chosen">
            <p>
              <strong>
                {lang(
                  locale,
                  'Bureau choisi par le client',
                  'المكتب الذي اختاره الزبون',
                  'Office picked by the customer',
                )}{' '}
                :
              </strong>{' '}
              <bdi>{picked.name}</bdi>
              {picked.address && (
                <>
                  {' '}
                  · <bdi>{picked.address}</bdi>
                </>
              )}
            </p>
            <input type="hidden" name="stopDeskId" value={pickedId} />
            <input type="hidden" name="stopDeskAgreed" value="yes" />
            <button
              className="button"
              name="provider"
              value="yalidine"
              type="submit"
              disabled={pending}
            >
              {pending
                ? lang(locale, 'Création…', 'جارٍ الإنشاء…', 'Creating…')
                : lang(locale, 'Expédier avec Yalidine', 'الشحن مع Yalidine', 'Ship with Yalidine')}
            </button>
          </div>
        )}
        {!chosen && !(picked && yalidine) && chosenStopDesk && (
          // The customer chose (and was charged for) collection at the courier's office.
          <p role="status">
            {accounts.some((account) => account.provider === 'yalidine')
              ? lang(
                  locale,
                  'Le client a choisi le retrait au bureau : choisissez le bureau Yalidine ci-dessous.',
                  'اختار الزبون الاستلام من المكتب: اختر مكتب Yalidine أدناه.',
                  'The customer chose office pickup: pick the Yalidine office below.',
                )
              : lang(
                  locale,
                  'Le client a choisi le retrait au bureau. Votre transporteur relié ne le gère pas encore ici : créez le colis « stop desk » dans votre espace transporteur, puis saisissez le suivi à l’expédition.',
                  'اختار الزبون الاستلام من المكتب. شركة التوصيل المربوطة لا تدعمه هنا بعد: أنشئ طرد «stop desk» من حسابك لديها، ثم أدخل رقم التتبع عند الشحن.',
                  'The customer chose office pickup. Your connected courier does not support it here yet: create the stop-desk parcel in your courier account, then enter its tracking when shipping.',
                )}
          </p>
        )}
        {!chosen &&
          !chosenStopDesk &&
          accounts.map((account) => (
            <button
              key={account.provider}
              className="button"
              name="provider"
              value={account.provider}
              type="submit"
              disabled={pending}
            >
              {pending
                ? lang(locale, 'Création…', 'جارٍ الإنشاء…', 'Creating…')
                : `${lang(locale, 'Créer chez', 'إنشاء لدى', 'Create with')} ${courierLabel(account.provider, account.host)}`}
            </button>
          ))}
      </form>
      {accounts.some((account) => account.provider === 'yalidine') &&
        (stopDesks === null ? (
          <a href={`${href(`/orders/${order.id}`, locale)}&stopdesk=yalidine#parcel-title`}>
            {lang(
              locale,
              'Le client préfère retirer au bureau Yalidine (stop desk)…',
              'الزبون يفضّل الاستلام من مكتب Yalidine (stop desk)…',
              'The customer prefers to collect at a Yalidine office (stop desk)…',
            )}
          </a>
        ) : stopDesks === 'unavailable' || stopDesks.length === 0 ? (
          <p className="notice" role="status">
            {stopDesks === 'unavailable'
              ? lang(
                  locale,
                  'Yalidine ne répond pas : liste des bureaux indisponible pour le moment.',
                  'Yalidine لا تستجيب: قائمة المكاتب غير متاحة حاليًا.',
                  'Yalidine is not answering: the office list is unavailable for now.',
                )
              : lang(
                  locale,
                  'Aucun bureau Yalidine dans la wilaya du client.',
                  'لا يوجد مكتب Yalidine في ولاية الزبون.',
                  'No Yalidine office in the customer’s wilaya.',
                )}
          </p>
        ) : (
          <form action={action} className="order-reject-form">
            <input type="hidden" name="sellerOrderId" value={order.id} />
            <input type="hidden" name="provider" value="yalidine" />
            <h3>
              {lang(
                locale,
                'Retrait au bureau Yalidine (stop desk)',
                'الاستلام من مكتب Yalidine (stop desk)',
                'Pickup at a Yalidine office (stop desk)',
              )}
            </h3>
            <label htmlFor="parcel-stop-desk">{lang(locale, 'Bureau', 'المكتب', 'Office')}</label>
            <select id="parcel-stop-desk" name="stopDeskId" required>
              {stopDesks.map((desk) => (
                <option key={desk.id} value={desk.id}>
                  {desk.communeName} — {desk.name}
                </option>
              ))}
            </select>
            <label>
              <input type="checkbox" name="stopDeskAgreed" value="yes" required />{' '}
              {lang(
                locale,
                'Le client a accepté de retirer son colis à ce bureau',
                'وافق الزبون على استلام طرده من هذا المكتب',
                'The customer agreed to collect the parcel at this office',
              )}
            </label>
            <button className="button secondary" type="submit" disabled={pending}>
              {lang(
                locale,
                'Créer le colis pour ce bureau',
                'إنشاء الطرد لهذا المكتب',
                'Create the parcel for this office',
              )}
            </button>
          </form>
        ))}
      <Problem state={state} locale={locale} />
    </section>
  );
}
