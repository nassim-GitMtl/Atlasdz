'use client';

import { useActionState } from 'react';
import {
  accountAction,
  createCategoryAction,
  moderateReviewAction,
  removePhotoAction,
  removeVerificationAction,
  sellerStatusAction,
  updateCategoryAction,
  verifySellerAction,
  autoApproveAction,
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
