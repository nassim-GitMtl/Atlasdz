'use client';

import { useActionState } from 'react';
import {
  accountAction,
  adTopupDecisionAction,
  createCategoryAction,
  moderateReviewAction,
  removePhotoAction,
  removeVerificationAction,
  sellerStatusAction,
  updateCategoryAction,
  verifySellerAction,
  autoApproveAction,
  deliveryRateAction,
  offerTermsAction,
  sellerProfileAction,
  billingSettingsAction,
  markPaidAction,
  promotionDecisionAction,
  stopPromotionAction,
  adjustCreditAction,
  placeLimitsAction,
  sellerBillingAction,
  categoryCommissionAction,
  type AdminState,
} from '@/app/admin/actions';
import type { AdminCategory, AdminReview, AdminSeller } from '@/lib/admin';
import { adminCopy } from '@/lib/admin-copy';
import { legalCopy } from '@/lib/legal';
import { verificationCopy, verificationState } from '@/lib/verification-copy';
import type { Locale } from '@/lib/i18n';

function Feedback({ state, locale }: { readonly state: AdminState; readonly locale: Locale }) {
  const t = adminCopy[locale];
  if (state.done)
    return (
      <p role="status" className="notice success">
        {t.saved}
      </p>
    );
  if (state.error)
    return (
      <p role="alert" className="notice error">
        {t.errors[state.error]}
      </p>
    );
  return null;
}

export function SellerStatusForm({
  seller,
  locale,
}: {
  readonly seller: AdminSeller;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(sellerStatusAction, {});
  const t = adminCopy[locale];
  const suspend = seller.status === 'APPROVED';
  if (!suspend && seller.status !== 'SUSPENDED') return null;
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="sellerId" value={seller.sellerId} />
      <input type="hidden" name="status" value={suspend ? 'SUSPENDED' : 'APPROVED'} />
      {suspend && (
        <div className="field">
          <label htmlFor={`reason-${seller.sellerId}`}>{t.reason}</label>
          <input id={`reason-${seller.sellerId}`} name="reason" required maxLength={1000} />
        </div>
      )}
      <Feedback state={state} locale={locale} />
      <button className={suspend ? 'button secondary' : 'button'} type="submit" disabled={pending}>
        {suspend ? t.suspend : t.reinstate}
      </button>
    </form>
  );
}

/**
 * Verified badge: staff record that they saw the register document and the NIF document and
 * that both match what the seller declared, or remove the badge with a reason.
 */
export function SellerVerificationPanel({
  locale,
  sellerId,
  approved,
  legal,
  verification,
  formatDate,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly approved: boolean;
  readonly legal:
    | {
        readonly legalName: string;
        readonly registerKind: string;
        readonly registerNumber: string;
        readonly taxId: string;
      }
    | null
    | undefined;
  readonly verification:
    | { readonly verifiedAt: string; readonly verifiedBy: string | null; readonly current: boolean }
    | null
    | undefined;
  readonly formatDate: string | null;
}) {
  const [verifyState, verify, verifying] = useActionState(verifySellerAction, {});
  const [removeState, remove, removing] = useActionState(removeVerificationAction, {});
  const t = verificationCopy[locale];
  const l = legalCopy[locale];
  const state = verificationState(verification);
  const fill = (template: string) =>
    template
      .replace('{date}', formatDate ?? '')
      .replace('{who}', verification?.verifiedBy ?? t.staff);
  return (
    <div className="seller-verification">
      <p className={`notice${state === 'current' ? ' success' : ''}`}>
        {state === 'none' ? t.none : fill(t[state])}
      </p>
      {!legal ? (
        <p className="notice error">{t.legalMissing}</p>
      ) : (
        <>
          <h3>{t.declared}</h3>
          <dl className="kv-list">
            <dt>{l.legalName}</dt>
            <dd>
              <bdi>{legal.legalName}</bdi>
            </dd>
            <dt>
              {l[legal.registerKind as 'COMMERCE' | 'ARTISAN' | 'AUTO_ENTREPRENEUR'] ??
                l.registerKind}
            </dt>
            <dd>
              <bdi>{legal.registerNumber}</bdi>
            </dd>
            <dt>NIF</dt>
            <dd>
              <bdi>{legal.taxId}</bdi>
            </dd>
          </dl>
          {approved && (
            <form action={verify} className="auth-form">
              <input type="hidden" name="sellerId" value={sellerId} />
              <fieldset className="review-checks">
                <label>
                  <input type="checkbox" name="checkRegister" value="yes" required />{' '}
                  {t.checkRegister}
                </label>
                <label>
                  <input type="checkbox" name="checkTaxId" value="yes" required /> {t.checkTaxId}
                </label>
              </fieldset>
              <Feedback state={verifyState} locale={locale} />
              <button className="button" type="submit" disabled={verifying}>
                {state === 'none' ? t.verify : t.reverify}
              </button>
            </form>
          )}
        </>
      )}
      {state !== 'none' && (
        <form action={remove} className="auth-form">
          <input type="hidden" name="sellerId" value={sellerId} />
          <div className="field">
            <label htmlFor={`unverify-${sellerId}`}>{t.reason}</label>
            <input id={`unverify-${sellerId}`} name="reason" required maxLength={1000} />
          </div>
          <Feedback state={removeState} locale={locale} />
          <button className="button secondary" type="submit" disabled={removing}>
            {t.remove}
          </button>
        </form>
      )}
    </div>
  );
}

export function CategoryCreateForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(createCategoryAction, {});
  const t = adminCopy[locale];
  return (
    <form action={action} className="auth-form">
      <div className="field">
        <label htmlFor="cat-slug">{t.slug}</label>
        <input
          id="cat-slug"
          name="slug"
          dir="ltr"
          required
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          maxLength={100}
        />
      </div>
      <div className="field">
        <label htmlFor="cat-fr">{t.titleFr}</label>
        <input id="cat-fr" name="titleFr" lang="fr" dir="ltr" required maxLength={160} />
      </div>
      <div className="field">
        <label htmlFor="cat-ar">{t.titleAr}</label>
        <input id="cat-ar" name="titleAr" lang="ar" dir="rtl" required maxLength={160} />
        <label htmlFor="cat-en">{t.titleEn}</label>
        <input id="cat-en" name="titleEn" lang="en" dir="ltr" maxLength={160} />
      </div>
      <Feedback state={state} locale={locale} />
      <button className="button" type="submit" disabled={pending}>
        {t.create}
      </button>
    </form>
  );
}

export function CategoryEditForm({
  category,
  locale,
  cancelHref,
}: {
  readonly category: AdminCategory;
  readonly locale: Locale;
  /** Closes the editor (back to the list). */
  readonly cancelHref: string;
}) {
  const [state, action, pending] = useActionState(updateCategoryAction, {});
  const t = adminCopy[locale];
  const id = (name: string) => `${name}-${category.id}`;
  return (
    <form action={action} className="edit-card">
      <input type="hidden" name="id" value={category.id} />
      <div className="field">
        <label htmlFor={id('fr')}>{t.titleFr}</label>
        <input
          id={id('fr')}
          name="titleFr"
          defaultValue={category.title.fr}
          lang="fr"
          dir="ltr"
          required
          maxLength={160}
        />
      </div>
      <div className="field">
        <label htmlFor={id('ar')}>{t.titleAr}</label>
        <input
          id={id('ar')}
          name="titleAr"
          defaultValue={category.title.ar}
          lang="ar"
          dir="rtl"
          required
          maxLength={160}
        />
      </div>
      <div className="field">
        <label htmlFor={id('en')}>{t.titleEn}</label>
        <input
          id={id('en')}
          name="titleEn"
          defaultValue={category.title.en ?? ''}
          lang="en"
          dir="ltr"
          maxLength={160}
        />
      </div>
      <div className="field">
        <label htmlFor={id('status')}>{t.status}</label>
        <select id={id('status')} name="status" defaultValue={category.status}>
          <option value="ACTIVE">{t.active}</option>
          <option value="INACTIVE">{t.inactive}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={id('restriction')}>{t.restriction}</label>
        <select
          id={id('restriction')}
          name="restrictionClass"
          defaultValue={category.restrictionClass}
        >
          <option value="STANDARD">{t.standard}</option>
          <option value="REVIEW_REQUIRED">{t.reviewRequired}</option>
          <option value="PROHIBITED">{t.prohibited}</option>
        </select>
      </div>
      <div className="actions">
        <a className="button secondary" href={cancelHref}>
          {t.cancel}
        </a>
        <button className="button" type="submit" disabled={pending}>
          {t.save}
        </button>
      </div>
      <Feedback state={state} locale={locale} />
    </form>
  );
}

export function RemovePhotoForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(removePhotoAction, {});
  const t = adminCopy[locale];
  return (
    <form action={action} className="auth-form">
      <div className="field">
        <label htmlFor="photo-product">{t.photoProduct}</label>
        <input id="photo-product" name="product" dir="ltr" required maxLength={300} />
      </div>
      <div className="field">
        <label htmlFor="photo-address">{t.photoAddress}</label>
        <input id="photo-address" name="photo" dir="ltr" maxLength={300} />
      </div>
      <Feedback state={state} locale={locale} />
      <button className="button secondary" type="submit" disabled={pending}>
        {t.removePhoto}
      </button>
    </form>
  );
}

export function ReviewModerationForm({
  review,
  locale,
}: {
  readonly review: AdminReview;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(moderateReviewAction, {});
  const t = adminCopy[locale];
  const hide = review.status === 'PUBLISHED';
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="reviewId" value={review.id} />
      <input type="hidden" name="version" value={review.version} />
      <input type="hidden" name="action" value={hide ? 'HIDE' : 'PUBLISH'} />
      {hide && (
        <div className="field">
          <label htmlFor={`review-reason-${review.id}`}>{t.reviewReason}</label>
          <input
            id={`review-reason-${review.id}`}
            name="reason"
            required
            minLength={3}
            maxLength={500}
          />
        </div>
      )}
      <Feedback state={state} locale={locale} />
      <button className={hide ? 'button secondary' : 'button'} type="submit" disabled={pending}>
        {hide ? t.hideReview : t.publishReview}
      </button>
    </form>
  );
}

const actionCopy = {
  fr: {
    confirm: 'Je confirme',
    done: 'Fait.',
    conflict: 'Impossible pour le moment : des commandes sont encore en cours, ou l’état a changé.',
    error: 'Action refusée ou service indisponible.',
  },
  en: {
    confirm: 'I confirm',
    done: 'Done.',
    conflict: 'Not possible right now: orders are still in progress, or the state changed.',
    error: 'Action refused or service unavailable.',
  },
  ar: {
    confirm: 'أؤكد',
    done: 'تم.',
    conflict: 'غير ممكن حاليًا: توجد طلبات جارية أو تغيرت الحالة.',
    error: 'رُفض الإجراء أو الخدمة غير متاحة.',
  },
} as const;

/** A staff action on one account or item; destructive ones ask for an explicit confirmation. */
export function AccountActionForm({
  action,
  id,
  label,
  locale,
  danger = false,
  warning,
}: {
  readonly action: string;
  readonly id: string;
  readonly label: string;
  readonly locale: Locale;
  readonly danger?: boolean;
  /** Shown next to the confirmation box for irreversible actions. */
  readonly warning?: string;
}) {
  const [state, run, pending] = useActionState(accountAction, {});
  const t = actionCopy[locale];
  return (
    <form
      action={run}
      className={danger ? 'account-action account-action--danger' : 'account-action'}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      {danger ? (
        <label className="account-action__confirm">
          <input type="checkbox" name="confirm" value="yes" required /> {warning ?? t.confirm}
        </label>
      ) : (
        <input type="hidden" name="confirm" value="yes" />
      )}
      <button
        className={danger ? 'button small danger' : 'button secondary small'}
        disabled={pending}
        type="submit"
      >
        {pending ? '…' : label}
      </button>
      {state.done && <span role="status">{t.done}</span>}
      {state.error && (
        <span role="alert" className="account-action__error">
          {state.error === 'conflict' ? t.conflict : t.error}
        </span>
      )}
    </form>
  );
}

/**
 * Automatic approval switch: for every seller (no sellerId) or for one. While on, new offers
 * and product proposals (once their photo is attached) go live without staff; turning it on
 * also puts online what is waiting.
 */
export function AutoApproveForm({
  locale,
  sellerId,
  on,
  everyone = false,
}: {
  readonly locale: 'fr' | 'ar' | 'en';
  readonly sellerId?: string;
  readonly on: boolean;
  /** For one seller: the switch for every seller is already on. */
  readonly everyone?: boolean;
}) {
  const [state, action, pending] = useActionState(autoApproveAction, {});
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  return (
    <form action={action} className="auto-approve">
      <input type="hidden" name="lang" value={locale} />
      {sellerId && <input type="hidden" name="sellerId" value={sellerId} />}
      <input type="hidden" name="autoApprove" value={on ? 'off' : 'on'} />
      <div className="auto-approve__text">
        <strong>
          {sellerId
            ? say(
                'Validation automatique pour ce vendeur',
                'الموافقة التلقائية لهذا البائع',
                'Automatic approval for this seller',
              )
            : say(
                'Validation automatique pour tous les vendeurs',
                'الموافقة التلقائية لكل البائعين',
                'Automatic approval for every seller',
              )}{' '}
          <span className={`badge badge--${on || everyone ? 'good' : 'wait'}`}>
            {on
              ? say('Activée', 'مفعّلة', 'On')
              : everyone
                ? say('Activée pour tous', 'مفعّلة للجميع', 'On for everyone')
                : say('Désactivée', 'معطّلة', 'Off')}
          </span>
        </strong>
        <small>
          {say(
            'Activée : les nouvelles offres et les produits proposés (avec leur photo) sont en ligne sans attendre l’équipe ; vous pouvez toujours les suspendre ou les retirer. En l’activant, ce qui attend est mis en ligne.',
            'عند التفعيل: تُنشر العروض الجديدة والمنتجات المقترحة (مع صورتها) دون انتظار الفريق؛ يمكنك دائمًا إيقافها أو حذفها. عند التفعيل يُنشر ما ينتظر.',
            'On: new offers and proposed products (with their photo) go live without waiting for staff; you can still pause or remove them. Turning it on publishes what is waiting.',
          )}
        </small>
      </div>
      <button className={on ? 'button secondary' : 'button'} type="submit" disabled={pending}>
        {on ? say('Désactiver', 'تعطيل', 'Turn off') : say('Activer', 'تفعيل', 'Turn on')}
      </button>
      {state.approved && (
        <p role="status" className="notice success">
          {say(
            `Mis en ligne : ${state.approved.offers} offre(s) et ${state.approved.products} produit(s) qui attendaient.`,
            `نُشر: ${state.approved.offers} عرض و${state.approved.products} منتج كانت تنتظر.`,
            `Published: ${state.approved.offers} offer(s) and ${state.approved.products} product(s) that were waiting.`,
          )}
        </p>
      )}
      {state.error && (
        <p role="alert" className="notice error">
          {say(
            'Le changement n’a pas été enregistré. Réessayez.',
            'لم يُحفظ التغيير. أعد المحاولة.',
            'The change was not saved. Try again.',
          )}
        </p>
      )}
    </form>
  );
}

/** Saved / not saved, next to the button of a staff correction. */
export function Saved({ state, locale }: { readonly state: AdminState; readonly locale: Locale }) {
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  if (state.done)
    return (
      <small role="status" className="saved-note">
        {say('Enregistré', 'تم الحفظ', 'Saved')}
      </small>
    );
  if (!state.error) return null;
  return (
    <small role="alert" className="reject-reason">
      {state.error === 'conflict'
        ? say(
            'Modifié ailleurs entre-temps : rechargez la page.',
            'عُدّل في مكان آخر: أعد تحميل الصفحة.',
            'Changed elsewhere meanwhile: reload the page.',
          )
        : state.error === 'invalid'
          ? say('Valeur refusée.', 'قيمة مرفوضة.', 'Value refused.')
          : say('Non enregistré, réessayez.', 'لم يُحفظ، أعد المحاولة.', 'Not saved, try again.')}
    </small>
  );
}

/** The shop's public name and descriptions, corrected by staff. */
export function SellerProfileForm({
  locale,
  sellerId,
  name,
  descriptionFr,
  descriptionAr,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly name: string;
  readonly descriptionFr: string;
  readonly descriptionAr: string;
}) {
  const [state, action, pending] = useActionState(sellerProfileAction, {});
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  return (
    <details className="admin-edit">
      <summary>
        {say(
          'Modifier le nom et la description',
          'تعديل الاسم والوصف',
          'Edit name and description',
        )}
      </summary>
      <form action={action} className="offer-form">
        <input type="hidden" name="sellerId" value={sellerId} />
        <div className="field">
          <label htmlFor="shop-name">{say('Nom de la boutique', 'اسم المتجر', 'Shop name')}</label>
          <input id="shop-name" name="name" defaultValue={name} maxLength={160} required />
        </div>
        <div className="field">
          <label htmlFor="shop-fr">
            {say('Description — français', 'الوصف — بالفرنسية', 'Description — French')}
          </label>
          <textarea
            id="shop-fr"
            name="descriptionFr"
            defaultValue={descriptionFr}
            maxLength={8000}
            rows={4}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="shop-ar">
            {say('Description — arabe', 'الوصف — بالعربية', 'Description — Arabic')}
          </label>
          <textarea
            id="shop-ar"
            name="descriptionAr"
            lang="ar"
            dir="rtl"
            defaultValue={descriptionAr}
            maxLength={8000}
            rows={4}
            required
          />
        </div>
        <button className="button" type="submit" disabled={pending}>
          {say('Enregistrer', 'حفظ', 'Save')}
        </button>
        <Saved state={state} locale={locale} />
      </form>
    </details>
  );
}

/** An offer's price and stock, corrected by staff in the vendor's offer list. */
export function OfferTermsForm({
  locale,
  offerId,
  version,
  price,
  stock,
  title,
}: {
  readonly locale: Locale;
  readonly offerId: string;
  readonly version: number;
  readonly price: string;
  readonly stock: number;
  readonly title: string;
}) {
  const [state, action, pending] = useActionState(offerTermsAction, {});
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="offerId" value={offerId} />
      <input type="hidden" name="version" value={version} />
      <input
        name="price"
        defaultValue={price}
        inputMode="decimal"
        dir="ltr"
        maxLength={14}
        aria-label={`${say('Prix (DA)', 'السعر (دج)', 'Price (DA)')} · ${title}`}
      />
      <span className="admin-inline__unit" aria-hidden="true">
        DA
      </span>
      <input
        name="stock"
        defaultValue={stock}
        inputMode="numeric"
        dir="ltr"
        maxLength={7}
        aria-label={`${say('Stock', 'المخزون', 'Stock')} · ${title}`}
      />
      <span className="admin-inline__unit" aria-hidden="true">
        {say('en stock', 'في المخزون', 'in stock')}
      </span>
      <button className="button secondary small" type="submit" disabled={pending}>
        {say('Enregistrer', 'حفظ', 'Save')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

/** One delivery place of a shop: its price, and whether the shop delivers there. */
export function DeliveryRateForm({
  locale,
  sellerId,
  rate,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly rate: {
    readonly destinationId: string;
    readonly name: string;
    readonly enabled: boolean;
    readonly shippingFeeMinor: number;
    readonly codCollector: 'SELLER' | 'SELLER_COURIER';
    readonly version: number;
  };
}) {
  const [state, action, pending] = useActionState(deliveryRateAction, {});
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const fee =
    rate.shippingFeeMinor % 100 === 0
      ? String(rate.shippingFeeMinor / 100)
      : (rate.shippingFeeMinor / 100).toFixed(2);
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="sellerId" value={sellerId} />
      <input type="hidden" name="destinationId" value={rate.destinationId} />
      <input type="hidden" name="version" value={rate.version} />
      <input type="hidden" name="codCollector" value={rate.codCollector} />
      <input
        name="fee"
        defaultValue={fee}
        inputMode="decimal"
        dir="ltr"
        maxLength={14}
        aria-label={`${say('Prix de livraison (DA)', 'سعر التوصيل (دج)', 'Delivery price (DA)')} · ${rate.name}`}
      />
      <span className="admin-inline__unit" aria-hidden="true">
        DA
      </span>
      <label className="admin-inline__check">
        <input type="checkbox" name="enabled" value="on" defaultChecked={rate.enabled} />
        {say('Livre ici', 'يوصل هنا', 'Delivers here')}
      </label>
      <button className="button secondary small" type="submit" disabled={pending}>
        {say('Enregistrer', 'حفظ', 'Save')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

const pct = (bps: number) => String(bps / 100).replace('.', ',');
const da = (minor: number) => (minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2));
const sayIn = (locale: Locale) => (fr: string, ar: string, en: string) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;

/** Revenue prices and rates (Admin > Revenus). */
export function AdTopupDecisionForm({
  locale,
  id,
}: {
  readonly locale: Locale;
  readonly id: string;
}) {
  const [state, action, pending] = useActionState(adTopupDecisionAction, {});
  const say = sayIn(locale);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <label>
        {say('Décision', 'القرار', 'Decision')}
        <select name="approved">
          <option value="yes">
            {say(
              'Paiement reçu : créditer',
              'تم استلام الدفع: إضافة الرصيد',
              'Payment received: add credit',
            )}
          </option>
          <option value="no">{say('Refuser', 'رفض', 'Reject')}</option>
        </select>
      </label>
      <label>
        <input type="checkbox" name="confirmed" value="yes" required />
        {say(
          'J’ai vérifié le versement et cette décision.',
          'تحققت من الدفع ومن هذا القرار.',
          'I verified the payment and this decision.',
        )}
      </label>
      <button className="button secondary" disabled={pending}>
        {say('Enregistrer la décision', 'حفظ القرار', 'Record decision')}
      </button>
      <Feedback state={state} locale={locale} />
    </form>
  );
}

export function BillingSettingsForm({
  locale,
  settings,
}: {
  readonly locale: Locale;
  readonly settings: {
    readonly commissionBps: number;
    readonly proCommissionBps: number;
    readonly proPriceMinor: number;
    readonly freeOfferLimit: number;
    readonly searchDayMinor: number;
    readonly categoryDayMinor: number;
    readonly homeDayMinor: number;
    readonly featuredWeekMinor: number;
    readonly productDayMinor: number;
    readonly cartDayMinor: number;
    readonly bannerWeekMinor: number;
    readonly graceDays: number;
    readonly paymentDetails: string;
    readonly autoStart: boolean;
    readonly packDiscountBps: number;
  };
}) {
  const [state, action, pending] = useActionState(billingSettingsAction, {});
  const say = sayIn(locale);
  const fields: readonly [string, string, string][] = [
    [
      'productDay',
      say(
        'Produits similaires / jour (DA)',
        'منتجات مشابهة / يوم (دج)',
        'Similar products / day (DA)',
      ),
      da(settings.productDayMinor),
    ],
    [
      'cartDay',
      say('Panier / jour (DA)', 'السلة / يوم (دج)', 'Cart / day (DA)'),
      da(settings.cartDayMinor),
    ],
    [
      'bannerWeek',
      say('Bannière / semaine (DA)', 'لافتة / أسبوع (دج)', 'Banner / week (DA)'),
      da(settings.bannerWeekMinor),
    ],
    [
      'commission',
      say('Commission (tous, %)', 'العمولة (الكل، %)', 'Commission (all, %)'),
      pct(settings.commissionBps),
    ],
    [
      'proCommission',
      say('Commission Pro (%)', 'عمولة Pro (%)', 'Pro commission (%)'),
      pct(settings.proCommissionBps),
    ],
    [
      'proPrice',
      say('Formule Pro / mois (DA)', 'باقة Pro / شهر (دج)', 'Pro plan / month (DA)'),
      da(settings.proPriceMinor),
    ],
    [
      'freeOfferLimit',
      say('Offres max. en Gratuit', 'أقصى عروض المجاني', 'Free plan offer limit'),
      String(settings.freeOfferLimit),
    ],
    [
      'searchDay',
      say('Recherche / jour (DA)', 'البحث / يوم (دج)', 'Search / day (DA)'),
      da(settings.searchDayMinor),
    ],
    [
      'categoryDay',
      say('Catégorie / jour (DA)', 'الفئة / يوم (دج)', 'Category / day (DA)'),
      da(settings.categoryDayMinor),
    ],
    [
      'homeDay',
      say('Accueil / jour (DA)', 'الرئيسية / يوم (دج)', 'Home / day (DA)'),
      da(settings.homeDayMinor),
    ],
    [
      'featuredWeek',
      say(
        'Boutique à la une / semaine (DA)',
        'متجر مميّز / أسبوع (دج)',
        'Featured shop / week (DA)',
      ),
      da(settings.featuredWeekMinor),
    ],
    [
      'packDiscount',
      say('Remise pack (%)', 'خصم الباقة (%)', 'Pack discount (%)'),
      pct(settings.packDiscountBps),
    ],
    [
      'graceDays',
      say('Délai de paiement (jours)', 'مهلة الدفع (أيام)', 'Payment delay (days)'),
      String(settings.graceDays),
    ],
  ];
  return (
    <form action={action} className="billing-settings">
      <div className="billing-settings__grid">
        {fields.map(([name, label, value]) => (
          <div className="field" key={name}>
            <label htmlFor={`bs-${name}`}>{label}</label>
            <input
              id={`bs-${name}`}
              name={name}
              defaultValue={value}
              inputMode="decimal"
              dir="ltr"
              required
            />
          </div>
        ))}
      </div>
      <label className="admin-inline__check">
        <input type="checkbox" name="autoStart" value="yes" defaultChecked={settings.autoStart} />
        {say(
          'Démarrer les mises en avant automatiquement (boutique validée, produit en stock)',
          'بدء الإبراز تلقائيًا (متجر مقبول، منتج متوفر)',
          'Start promotions automatically (approved shop, product in stock)',
        )}
      </label>
      <div className="field">
        <label htmlFor="bs-pay">
          {say(
            'Coordonnées de paiement (CCP, RIP…)',
            'بيانات الدفع (CCP، RIP…)',
            'Payment details (CCP, RIP…)',
          )}
        </label>
        <textarea
          id="bs-pay"
          name="paymentDetails"
          defaultValue={settings.paymentDetails}
          rows={3}
          maxLength={1000}
        />
      </div>
      <button className="button" type="submit" disabled={pending}>
        {say('Enregistrer les tarifs', 'حفظ الأسعار', 'Save prices')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

export function MarkPaidForm({
  locale,
  statementId,
}: {
  readonly locale: Locale;
  readonly statementId: string;
}) {
  const [state, action, pending] = useActionState(markPaidAction, {});
  const say = sayIn(locale);
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="statementId" value={statementId} />
      <select
        name="method"
        aria-label={say('Moyen de paiement', 'طريقة الدفع', 'Payment method')}
        defaultValue="CCP"
      >
        <option value="CCP">CCP</option>
        <option value="BARIDIMOB">BaridiMob</option>
        <option value="TRANSFER">{say('Virement', 'تحويل', 'Transfer')}</option>
        <option value="CASH">{say('Espèces', 'نقدًا', 'Cash')}</option>
        <option value="OTHER">{say('Autre', 'آخر', 'Other')}</option>
      </select>
      <button className="button secondary small" type="submit" disabled={pending}>
        {say('Marquer payé', 'تسجيل الدفع', 'Mark paid')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

export function PromotionDecisionForm({
  locale,
  promotionId,
}: {
  readonly locale: Locale;
  readonly promotionId: string;
}) {
  const [state, action, pending] = useActionState(promotionDecisionAction, {});
  const say = sayIn(locale);
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="promotionId" value={promotionId} />
      <button
        className="button small"
        type="submit"
        name="decision"
        value="approve"
        disabled={pending}
      >
        {say('Valider', 'قبول', 'Approve')}
      </button>
      <button
        className="button secondary small"
        type="submit"
        name="decision"
        value="reject"
        disabled={pending}
      >
        {say('Refuser', 'رفض', 'Refuse')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

/** Admin > Revenus > Places: how many promotions each place takes at once. */
export function PlaceLimitsForm({
  locale,
  rows,
}: {
  readonly locale: Locale;
  readonly rows: readonly {
    readonly kind: string;
    readonly name: string;
    readonly limit: number | null;
    readonly scope: string;
    readonly taken: string;
    readonly shown: string;
  }[];
}) {
  const [state, action, pending] = useActionState(placeLimitsAction, {});
  const say = sayIn(locale);
  return (
    <form action={action} className="place-limits">
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label={say('Limites des places', 'حدود المواضع', 'Place limits')}
      >
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">{say('Place', 'الموضع', 'Place')}</th>
              <th scope="col">{say('Limite', 'الحد', 'Limit')}</th>
              <th scope="col">{say('Compté', 'يُحسب', 'Counted')}</th>
              <th scope="col">{say('Occupées maintenant', 'مشغولة الآن', 'Taken now')}</th>
              <th scope="col">
                {say('Montrées aux clients', 'تُعرض للزبائن', 'Shown to customers')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.kind}>
                <th scope="row">{r.name}</th>
                <td>
                  <label className="sr-only" htmlFor={`limit-${r.kind}`}>
                    {say('Limite', 'الحد', 'Limit')} {r.name}
                  </label>
                  <input
                    id={`limit-${r.kind}`}
                    name={`limit-${r.kind}`}
                    inputMode="numeric"
                    dir="ltr"
                    defaultValue={r.limit ?? ''}
                    required={r.kind !== 'SEARCH'}
                    placeholder={
                      r.kind === 'SEARCH' ? say('sans limite', 'بلا حد', 'no limit') : undefined
                    }
                  />
                </td>
                <td>{r.scope}</td>
                <td>{r.taken}</td>
                <td>{r.shown}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        {say(
          'Baisser une limite n’arrête rien : les nouvelles demandes attendent une place libre. Recherche vide : sans limite.',
          'خفض الحد لا يوقف شيئًا: الطلبات الجديدة تنتظر موضعًا شاغرًا. البحث فارغ: بلا حد.',
          'Lowering a limit stops nothing: new requests wait for a free place. Search empty: no limit.',
        )}
      </p>
      <button className="button" type="submit" disabled={pending}>
        {say('Enregistrer les limites', 'حفظ الحدود', 'Save limits')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

/** Add or remove a seller's ad credit (vendor page): reason, explanation, confirmation. */
export function AdjustCreditForm({
  locale,
  sellerId,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
}) {
  const [state, action, pending] = useActionState(adjustCreditAction, {});
  const say = sayIn(locale);
  return (
    <form action={action} className="credit-adjust">
      <input type="hidden" name="sellerId" value={sellerId} />
      <h3>{say('Ajuster le crédit', 'تعديل الرصيد', 'Adjust credit')}</h3>
      <fieldset className="credit-adjust__direction">
        <legend className="sr-only">{say('Sens', 'الاتجاه', 'Direction')}</legend>
        <label>
          <input type="radio" name="direction" value="ADD" defaultChecked />
          {say('Ajouter', 'إضافة', 'Add')}
        </label>
        <label>
          <input type="radio" name="direction" value="REMOVE" />
          {say('Retirer', 'سحب', 'Remove')}
        </label>
      </fieldset>
      <div className="credit-adjust__row">
        <label>
          {say('Montant (DA)', 'المبلغ (دج)', 'Amount (DA)')}
          <input name="amount" inputMode="decimal" dir="ltr" required />
        </label>
        <label>
          {say('Motif', 'السبب', 'Reason')}
          <select name="reason" defaultValue="GOODWILL">
            <option value="GOODWILL">{say('Geste commercial', 'بادرة تجارية', 'Goodwill')}</option>
            <option value="CORRECTION">
              {say('Correction d’une erreur', 'تصحيح خطأ', 'Correcting a mistake')}
            </option>
            <option value="REFUND">{say('Remboursement', 'استرداد', 'Refund')}</option>
            <option value="OTHER">{say('Autre', 'آخر', 'Other')}</option>
          </select>
        </label>
      </div>
      <label>
        {say(
          'Explication (vue par le vendeur)',
          'التوضيح (يراه البائع)',
          'Explanation (the seller sees it)',
        )}
        <input name="note" minLength={3} maxLength={200} required />
      </label>
      <label className="admin-inline__check">
        <input type="checkbox" name="confirm" value="yes" required />
        {say(
          'Je confirme cet ajustement du crédit publicitaire.',
          'أؤكد تعديل الرصيد الإعلاني هذا.',
          'I confirm this advertising credit change.',
        )}
      </label>
      <button className="button" type="submit" disabled={pending}>
        {say('Enregistrer l’ajustement', 'حفظ التعديل', 'Save adjustment')}
      </button>
      <p className="muted">
        {say(
          'Le solde ne peut pas passer sous 0. Chaque ajustement est inscrit dans l’historique et le journal d’audit.',
          'لا يمكن أن يقل الرصيد عن 0. يُسجَّل كل تعديل في السجل وفي سجل التدقيق.',
          'The balance cannot go below 0. Each change is kept in the history and the audit log.',
        )}
      </p>
      <Saved state={state} locale={locale} />
    </form>
  );
}

/** Stop a running promotion early (Admin > Revenus): a reason and a confirmation first. */
export function StopPromotionForm({
  locale,
  promotionId,
  name,
}: {
  readonly locale: Locale;
  readonly promotionId: string;
  readonly name: string;
}) {
  const [state, action, pending] = useActionState(stopPromotionAction, {});
  const say = sayIn(locale);
  return (
    <details className="stop-promotion">
      <summary className="button danger small">{say('Arrêter…', 'إيقاف…', 'Stop…')}</summary>
      <form action={action}>
        <input type="hidden" name="promotionId" value={promotionId} />
        <label>
          {say(
            'Raison (facultatif, vue par l’équipe)',
            'السبب (اختياري)',
            'Reason (optional, staff only)',
          )}
          <input name="reason" maxLength={300} />
        </label>
        <label className="admin-inline__check">
          <input type="checkbox" name="confirm" value="yes" required />
          {say(
            `Arrêter « ${name} » maintenant. Seuls les jours déjà écoulés restent facturés ce mois-ci.`,
            `إيقاف «${name}» الآن. تُفوتَر الأيام المنقضية فقط لهذا الشهر.`,
            `Stop “${name}” now. Only the days already run stay billed this month.`,
          )}
        </label>
        <button className="button danger small" type="submit" disabled={pending}>
          {say('Confirmer l’arrêt', 'تأكيد الإيقاف', 'Confirm stop')}
        </button>
        <Saved state={state} locale={locale} />
      </form>
    </details>
  );
}

/** A vendor's plan and own commission rate (vendor page). */
export function SellerBillingForm({
  locale,
  sellerId,
  plan,
  commissionBps,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly plan: 'FREE' | 'PRO';
  readonly commissionBps: number | null;
}) {
  const [state, action, pending] = useActionState(sellerBillingAction, {});
  const say = sayIn(locale);
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="sellerId" value={sellerId} />
      <label className="admin-inline__check">
        {say('Formule', 'الباقة', 'Plan')}
        <select name="plan" defaultValue={plan}>
          <option value="FREE">{say('Gratuit', 'مجاني', 'Free')}</option>
          <option value="PRO">Pro</option>
        </select>
      </label>
      <label className="admin-inline__check">
        {say('Commission propre (%)', 'عمولة خاصة (%)', 'Own commission (%)')}
        <input
          name="commission"
          defaultValue={commissionBps === null ? '' : pct(commissionBps)}
          placeholder={say('par défaut', 'افتراضي', 'default')}
          inputMode="decimal"
          dir="ltr"
        />
      </label>
      <button className="button secondary small" type="submit" disabled={pending}>
        {say('Enregistrer', 'حفظ', 'Save')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

export function CategoryCommissionForm({
  locale,
  categoryId,
  name,
  commissionBps,
}: {
  readonly locale: Locale;
  readonly categoryId: string;
  readonly name: string;
  readonly commissionBps: number | null;
}) {
  const [state, action, pending] = useActionState(categoryCommissionAction, {});
  const say = sayIn(locale);
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="categoryId" value={categoryId} />
      <input
        name="commission"
        defaultValue={commissionBps === null ? '' : pct(commissionBps)}
        placeholder={say('par défaut', 'افتراضي', 'default')}
        inputMode="decimal"
        dir="ltr"
        aria-label={`${say('Commission (%)', 'العمولة (%)', 'Commission (%)')} · ${name}`}
      />
      <span className="admin-inline__unit" aria-hidden="true">
        %
      </span>
      <button className="button secondary small" type="submit" disabled={pending}>
        {say('Enregistrer', 'حفظ', 'Save')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}
