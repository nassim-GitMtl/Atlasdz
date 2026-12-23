'use client';

import { MAX_PROPOSAL_PHOTOS } from '@atlas/contracts';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import {
  forgotPasswordAction,
  resetPasswordAction,
  galleryPhotoAction,
  proposalPhotoAction,
  removePhotoAction,
  reviewSellerAction,
  uploadPhotoAction,
  sellerLoginAction,
  sellerRegisterAction,
  type LoginState,
} from '@/app/auth-actions';
import { authCopy } from '@/lib/auth-copy';
import { copy, href, type Locale, lang } from '@/lib/i18n';

function Field({
  id,
  label,
  hint,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

export function SellerLoginForm({
  locale,
  space,
}: {
  readonly locale: Locale;
  /** Preselected space (switching from the other one). */
  readonly space?: 'staff' | 'seller_user';
}) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sellerLoginAction, {
    step: 'password',
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const t = authCopy[locale];
  const needsCode = state.step === 'code' || state.step === 'enroll';
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="lang" value={locale} />
      {state.step !== 'space' && (state.space ?? space) && (
        <input type="hidden" name="space" value={state.space ?? space} />
      )}
      <Field id="login-email" label={t.email}>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="username"
          dir="ltr"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          readOnly={needsCode}
        />
      </Field>
      <Field id="login-password" label={t.password}>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          required
          maxLength={128}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          readOnly={needsCode}
        />
      </Field>
      {state.step === 'enroll' && state.secret && (
        <section className="enroll-box" aria-labelledby="enroll-title">
          <h2 id="enroll-title">{t.enrollTitle}</h2>
          <p>{t.enrollBody}</p>
          <p>
            <strong>{t.enrollKey}</strong>
            <br />
            <code dir="ltr" className="enroll-key">
              {state.secret.match(/.{1,4}/g)?.join(' ')}
            </code>
          </p>
          {state.otpauthUri && (
            <p>
              <a href={state.otpauthUri}>{t.enrollLink}</a>
            </p>
          )}
        </section>
      )}
      {needsCode && (
        <Field id="login-code" label={t.code} hint={t.codeHint}>
          <input
            id="login-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            dir="ltr"
            required
            autoFocus
            aria-describedby="login-code-hint"
          />
        </Field>
      )}
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error]}
        </p>
      )}
      {state.step === 'space' ? (
        // One account with both spaces: each choice signs in to that space.
        <fieldset className="space-choice">
          <legend>{t.spaceTitle}</legend>
          <button
            className="button full"
            type="submit"
            name="space"
            value="staff"
            disabled={pending}
          >
            {t.spaceStaff}
          </button>
          <button
            className="button secondary full"
            type="submit"
            name="space"
            value="seller_user"
            disabled={pending}
          >
            {t.spaceSeller}
          </button>
        </fieldset>
      ) : (
        <button className="button full" type="submit" disabled={pending}>
          {pending ? t.busy : needsCode ? t.continue : t.signIn}
        </button>
      )}
    </form>
  );
}

/** Short sign-up (owner, 2026-12-11): shop name, e-mail and password; the rest in « Démarrage ». */
export function SellerRegisterForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(sellerRegisterAction, {});
  const t = authCopy[locale];
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="lang" value={locale} />
      <Field id="reg-store" label={t.storeName}>
        <input
          id="reg-store"
          name="storeName"
          required
          maxLength={160}
          defaultValue={state.values?.storeName}
        />
      </Field>
      <Field id="reg-phone" label={t.shopPhone}>
        <input
          id="reg-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          required
          maxLength={20}
          placeholder="0555 12 34 56"
          aria-describedby="reg-phone-hint"
          defaultValue={state.values?.phone}
        />
      </Field>
      <p id="reg-phone-hint" className="muted field-hint">
        {t.shopPhoneHint}
      </p>
      <Field id="reg-email" label={t.email}>
        <input
          id="reg-email"
          name="email"
          type="email"
          autoComplete="email"
          dir="ltr"
          required
          maxLength={254}
          defaultValue={state.values?.email}
        />
      </Field>
      <Field id="reg-password" label={t.password} hint={t.passwordHint}>
        <input
          id="reg-password"
          name="password"
          type="password"
          autoComplete="new-password"
          dir="ltr"
          required
          minLength={6}
          maxLength={128}
          aria-describedby="reg-password-hint"
        />
      </Field>
      <p className="muted">
        {lang(
          locale,
          'La présentation de la boutique et les informations légales se remplissent ensuite, dans « Démarrage ».',
          'يُملأ تقديم المتجر والمعلومات القانونية لاحقًا في «البداية».',
          'The shop presentation and legal details are filled in next, in « Getting started ».',
        )}
      </p>
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error]}
        </p>
      )}
      <button className="button full" type="submit" disabled={pending}>
        {pending ? t.busy : t.becomeSeller}
      </button>
    </form>
  );
}

export function SellerReviewForm({
  locale,
  sellerId,
  checks = true,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  /** The register and NIF confirmations (only when the legal identity is switched on). */
  readonly checks?: boolean;
}) {
  const [state, action, pending] = useActionState(reviewSellerAction, {});
  const t = authCopy[locale];
  const common = copy[locale];
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="sellerId" value={sellerId} />
      {checks && (
        <fieldset className="review-checks">
          <legend>{lang(locale, 'Avant de valider', 'قبل الموافقة', 'Before approving')}</legend>
          <label>
            <input type="checkbox" name="checkRegister" value="yes" />{' '}
            {lang(
              locale,
              'J’ai vu l’extrait du registre (RC, carte d’artisan ou d’auto-entrepreneur) et il correspond au numéro et au nom déclarés.',
              'اطلعت على مستخرج السجل (السجل التجاري أو بطاقة الحرفي أو المقاول الذاتي) وهو مطابق للرقم والاسم المصرّح بهما.',
              'I saw the register extract (commerce register, craftsman or auto-entrepreneur card) and it matches the declared number and name.',
            )}
          </label>
          <label>
            <input type="checkbox" name="checkTaxId" value="yes" />{' '}
            {lang(
              locale,
              'J’ai vu le document du NIF et il correspond au numéro déclaré.',
              'اطلعت على وثيقة رقم التعريف الجبائي وهي مطابقة للرقم المصرّح به.',
              'I saw the tax ID (NIF) document and it matches the declared number.',
            )}
          </label>
        </fieldset>
      )}
      <Field id={`reason-${sellerId}`} label={t.reason}>
        <input id={`reason-${sellerId}`} name="reason" maxLength={1000} />
      </Field>
      {state.error && (
        <p className="notice error" role="alert">
          {state.error === 'csrf'
            ? t.csrf
            : state.error === 'checks'
              ? lang(
                  locale,
                  'Cochez les deux vérifications avant de valider.',
                  'ضع علامة على التحققين قبل الموافقة.',
                  'Tick both checks before approving.',
                )
              : state.error === 'legal'
                ? lang(
                    locale,
                    'Boutique incomplète : le vendeur doit d’abord remplir ses informations légales et la présentation de la boutique (40 caractères en français et en arabe), depuis « Démarrage ».',
                    'المتجر غير مكتمل: على البائع أولًا إدخال معلوماته القانونية وتقديم المتجر (40 حرفًا بالفرنسية والعربية) من «البداية».',
                    'Shop incomplete: the seller must first fill in the legal details and the shop presentation (40 characters in French and Arabic), from « Getting started ».',
                  )
                : state.error === 'profile'
                  ? lang(
                      locale,
                      'Boutique incomplète : la présentation doit faire au moins 40 caractères en français et en arabe.',
                      'المتجر غير مكتمل: يجب أن يتضمن تقديم المتجر 40 حرفًا على الأقل بالفرنسية والعربية.',
                      'Shop incomplete: the presentation needs at least 40 characters in French and Arabic.',
                    )
                  : common[state.error]}
        </p>
      )}
      <div className="review-actions">
        <button className="button" type="submit" name="decision" value="APPROVE" disabled={pending}>
          {t.approve}
        </button>
        <button
          className="button secondary"
          type="submit"
          name="decision"
          value="REJECT"
          disabled={pending}
        >
          {t.reject}
        </button>
      </div>
    </form>
  );
}

export function ForgotPasswordForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(forgotPasswordAction, {});
  const t = authCopy[locale];
  if (state.done)
    return (
      <p role="status" className="notice success">
        {t.forgotSent}
      </p>
    );
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="lang" value={locale} />
      <Field id="forgot-email" label={t.email}>
        <input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          dir="ltr"
          required
          maxLength={254}
        />
      </Field>
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error]}
        </p>
      )}
      <button className="button full" type="submit" disabled={pending}>
        {pending ? t.busy : t.forgotSend}
      </button>
    </form>
  );
}

export function ResetPasswordForm({
  locale,
  token,
}: {
  readonly locale: Locale;
  readonly token: string;
}) {
  const [state, action, pending] = useActionState(resetPasswordAction, {});
  const t = authCopy[locale];
  if (state.done)
    return (
      <p role="status" className="notice success">
        {t.resetDone} <Link href={href('/login', locale)}>{t.signIn}</Link>
      </p>
    );
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="token" value={token} />
      <Field id="reset-password" label={t.password} hint={t.passwordHint}>
        <input
          id="reset-password"
          name="password"
          type="password"
          autoComplete="new-password"
          dir="ltr"
          required
          minLength={6}
          maxLength={128}
          aria-describedby="reset-password-hint"
        />
      </Field>
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error]}{' '}
          {state.error === 'resetInvalid' && (
            <Link href={href('/forgot-password', locale)}>{t.forgot}</Link>
          )}
        </p>
      )}
      <button className="button full" type="submit" disabled={pending}>
        {pending ? t.busy : t.resetSubmit}
      </button>
    </form>
  );
}

const photoCopy = {
  fr: {
    label: 'Photo du produit (JPEG, PNG ou WebP, 5 Mo max.)',
    submit: 'Envoyer la photo',
    done: 'Photo publiée.',
    invalid: 'Fichier refusé : choisissez une image JPEG, PNG ou WebP de 5 Mo maximum.',
    forbidden: 'Seul le vendeur à l’origine du produit, une fois validé, peut ajouter sa photo.',
    remove: 'Retirer la photo actuelle',
    removed: 'Photo retirée.',
    galleryLabel: 'Photo supplémentaire (JPEG, PNG ou WebP, 5 Mo max.)',
    gallerySubmit: 'Ajouter la photo',
    galleryTitle: 'Photos du produit',
    galleryNote: 'La photo principale, puis jusqu’à 7 photos supplémentaires.',
    cover: 'Photo principale',
    makeCover: 'Mettre en photo principale',
    removeExtra: 'Retirer',
    full: 'Ce produit a déjà 7 photos supplémentaires : retirez-en une d’abord.',
    proposalTitle: 'Photos de la proposition',
    proposalNote:
      'Vues par l’équipe avant validation : 1 photo au moins, 2 au plus, réduites à moins de 2 mégapixels. La première devient la photo principale.',
    proposalMissing:
      'Aucune photo : l’équipe ne peut pas valider ce produit tant qu’une photo n’est pas ajoutée.',
    proposalLabel: 'Ajouter une photo (JPEG, PNG ou WebP, 5 Mo max.)',
    proposalFull: 'Cette proposition a déjà 2 photos : retirez-en une d’abord.',
    proposalClosed:
      'Cette proposition n’attend plus de validation : ses photos ne changent plus ici.',
    changed: 'Photos mises à jour.',
  },
  en: {
    label: 'Product photo (JPEG, PNG or WebP, 5 MB max.)',
    submit: 'Upload the photo',
    done: 'Photo published.',
    invalid: 'File refused: choose a JPEG, PNG or WebP image of at most 5 MB.',
    forbidden: 'Only the seller who proposed the product, once approved, can add its photo.',
    remove: 'Remove the current photo',
    removed: 'Photo removed.',
    galleryLabel: 'Extra photo (JPEG, PNG or WebP, 5 MB max.)',
    gallerySubmit: 'Add the photo',
    galleryTitle: 'Product photos',
    galleryNote: 'The main photo, then up to 7 extra photos.',
    cover: 'Main photo',
    makeCover: 'Make main photo',
    removeExtra: 'Remove',
    full: 'This product already has 7 extra photos: remove one first.',
    proposalTitle: 'Proposal photos',
    proposalNote:
      'Staff see them before approving: at least 1 photo, 2 at most, reduced to under 2 megapixels. The first becomes the main photo.',
    proposalMissing: 'No photo: staff cannot approve this product until a photo is added.',
    proposalLabel: 'Add a photo (JPEG, PNG or WebP, 5 MB max.)',
    proposalFull: 'This proposal already has 2 photos: remove one first.',
    proposalClosed: 'This proposal is no longer awaiting review: its photos no longer change here.',
    changed: 'Photos updated.',
  },
  ar: {
    label: 'صورة المنتج (JPEG أو PNG أو WebP، 5 ميغابايت كحد أقصى)',
    submit: 'إرسال الصورة',
    done: 'تم نشر الصورة.',
    invalid: 'الملف مرفوض: اختر صورة JPEG أو PNG أو WebP لا تتجاوز 5 ميغابايت.',
    forbidden: 'يمكن فقط للبائع الذي اقترح المنتج، بعد الموافقة عليه، إضافة صورته.',
    remove: 'إزالة الصورة الحالية',
    removed: 'تمت إزالة الصورة.',
    galleryLabel: 'صورة إضافية (JPEG أو PNG أو WebP، 5 ميغابايت كحد أقصى)',
    gallerySubmit: 'إضافة الصورة',
    galleryTitle: 'صور المنتج',
    galleryNote: 'الصورة الرئيسية، ثم حتى 7 صور إضافية.',
    cover: 'الصورة الرئيسية',
    makeCover: 'جعلها الصورة الرئيسية',
    removeExtra: 'إزالة',
    full: 'لهذا المنتج 7 صور إضافية بالفعل: أزل واحدة أولًا.',
    proposalTitle: 'صور الاقتراح',
    proposalNote:
      'يراها الفريق قبل الموافقة: صورة واحدة على الأقل وصورتان كحد أقصى، تُصغَّر إلى أقل من 2 ميغابكسل. تصبح الأولى الصورة الرئيسية.',
    proposalMissing: 'لا توجد صورة: لا يمكن للفريق الموافقة على هذا المنتج قبل إضافة صورة.',
    proposalLabel: 'أضف صورة (JPEG أو PNG أو WebP، 5 ميغابايت كحد أقصى)',
    proposalFull: 'لهذا الاقتراح صورتان بالفعل: أزل واحدة أولًا.',
    proposalClosed: 'لم يعد هذا الاقتراح بانتظار المراجعة: لا تتغير صوره هنا بعد الآن.',
    changed: 'تم تحديث الصور.',
  },
} as const;

export function ProductPhotoForm({
  locale,
  productId,
  gallery = false,
  proposal = false,
}: {
  readonly locale: Locale;
  /** The product, or (with `proposal`) the proposal awaiting review. */
  readonly productId: string;
  /** Adds an extra photo instead of replacing the main one. */
  readonly gallery?: boolean;
  /** Adds a photo to a proposal awaiting review. */
  readonly proposal?: boolean;
}) {
  const [state, action, pending] = useActionState(uploadPhotoAction, {});
  const t = photoCopy[locale];
  const common = copy[locale];
  const id = `${proposal ? 'proposal' : gallery ? 'gallery' : 'photo'}-${productId}`;
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="productId" value={productId} />
      {(gallery || proposal) && (
        <input type="hidden" name="target" value={proposal ? 'proposal' : 'gallery'} />
      )}
      <Field id={id} label={proposal ? t.proposalLabel : gallery ? t.galleryLabel : t.label}>
        <input id={id} name="photo" type="file" accept="image/jpeg,image/png,image/webp" required />
      </Field>
      {state.done && (
        <p role="status" className="notice success">
          {t.done}
        </p>
      )}
      {state.error && (
        <p className="notice error" role="alert">
          {state.error === 'invalid'
            ? t.invalid
            : state.error === 'forbidden'
              ? proposal
                ? t.proposalClosed
                : t.forbidden
              : state.error === 'full'
                ? proposal
                  ? t.proposalFull
                  : t.full
                : state.error === 'csrf'
                  ? authCopy[locale].csrf
                  : common[state.error]}
        </p>
      )}
      <button className="button secondary" type="submit" disabled={pending}>
        {pending ? authCopy[locale].busy : gallery || proposal ? t.gallerySubmit : t.submit}
      </button>
    </form>
  );
}

export function RemovePhotoButton({
  locale,
  productId,
}: {
  readonly locale: Locale;
  readonly productId: string;
}) {
  const [state, action, pending] = useActionState(removePhotoAction, {});
  const t = photoCopy[locale];
  if (state.done)
    return (
      <p role="status" className="notice success">
        {t.removed}
      </p>
    );
  return (
    <form action={action}>
      <input type="hidden" name="productId" value={productId} />
      {state.error && (
        <p className="notice error" role="alert">
          {t.forbidden}
        </p>
      )}
      <button className="button secondary" type="submit" disabled={pending}>
        {t.remove}
      </button>
    </form>
  );
}

/** Current photos of an approved product: the main one, then extras with their actions. */
export function ProductPhotos({
  locale,
  productId,
  imageUrl,
  gallery,
}: {
  readonly locale: Locale;
  readonly productId: string;
  readonly imageUrl: string | null | undefined;
  readonly gallery: readonly { readonly id: string; readonly url: string }[];
}) {
  const t = photoCopy[locale];
  const cover = imageUrl?.startsWith('/media/') ? imageUrl : null;
  if (cover === null && gallery.length === 0) return null;
  return (
    <section className="photo-strip" aria-label={t.galleryTitle}>
      <h3>{t.galleryTitle}</h3>
      <p className="muted">{t.galleryNote}</p>
      <ul>
        {cover && (
          <li>
            <img
              loading="lazy"
              src={cover.replace(/\.webp$/, '-640.webp')}
              alt=""
              width={120}
              height={120}
            />
            <strong>{t.cover}</strong>
          </li>
        )}
        {gallery.map((photo) => (
          <li key={photo.id}>
            <img
              loading="lazy"
              src={photo.url.replace(/\.webp$/, '-640.webp')}
              alt=""
              width={120}
              height={120}
            />
            <GalleryPhotoButton
              locale={locale}
              productId={productId}
              mediaId={photo.id}
              change="cover"
            />
            <GalleryPhotoButton
              locale={locale}
              productId={productId}
              mediaId={photo.id}
              change="remove"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A proposal's photos: the seller adds and removes them while it awaits review (`editable`);
 * staff see them read-only while reviewing.
 */
export function ProposalPhotos({
  locale,
  submissionId,
  photos,
  editable,
  pending,
}: {
  readonly locale: Locale;
  readonly submissionId: string;
  readonly photos: readonly { readonly id: string; readonly url: string }[];
  readonly editable: boolean;
  /** Awaiting review: a proposal without a photo is flagged (it cannot be approved). */
  readonly pending: boolean;
}) {
  const t = photoCopy[locale];
  if (!editable && !pending && photos.length === 0) return null;
  return (
    <section className="photo-strip" aria-label={t.proposalTitle}>
      <h3>{t.proposalTitle}</h3>
      <p className="muted">{t.proposalNote}</p>
      {pending && photos.length === 0 && (
        <p className="notice error" role="status">
          {t.proposalMissing}
        </p>
      )}
      {photos.length > 0 && (
        <ul>
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <img
                loading="lazy"
                src={photo.url.replace(/\.webp$/, '-640.webp')}
                alt=""
                width={120}
                height={120}
              />
              {index === 0 && <strong>{t.cover}</strong>}
              {editable && (
                <ProposalPhotoRemove
                  locale={locale}
                  submissionId={submissionId}
                  mediaId={photo.id}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && photos.length < MAX_PROPOSAL_PHOTOS && (
        <ProductPhotoForm locale={locale} productId={submissionId} proposal />
      )}
    </section>
  );
}

function ProposalPhotoRemove({
  locale,
  submissionId,
  mediaId,
}: {
  readonly locale: Locale;
  readonly submissionId: string;
  readonly mediaId: string;
}) {
  const [state, action, pending] = useActionState(proposalPhotoAction, {});
  const t = photoCopy[locale];
  if (state.done)
    return (
      <p role="status" className="notice success">
        {t.changed}
      </p>
    );
  return (
    <form action={action}>
      <input type="hidden" name="submissionId" value={submissionId} />
      <input type="hidden" name="mediaId" value={mediaId} />
      {state.error && (
        <p className="notice error" role="alert">
          {t.proposalClosed}
        </p>
      )}
      <button className="button secondary small" type="submit" disabled={pending}>
        {t.removeExtra}
      </button>
    </form>
  );
}

function GalleryPhotoButton({
  locale,
  productId,
  mediaId,
  change,
}: {
  readonly locale: Locale;
  readonly productId: string;
  readonly mediaId: string;
  readonly change: 'remove' | 'cover';
}) {
  const [state, action, pending] = useActionState(galleryPhotoAction, {});
  const t = photoCopy[locale];
  if (state.done)
    return (
      <p role="status" className="notice success">
        {t.changed}
      </p>
    );
  return (
    <form action={action}>
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="mediaId" value={mediaId} />
      <input type="hidden" name="change" value={change} />
      {state.error && (
        <p className="notice error" role="alert">
          {t.forbidden}
        </p>
      )}
      <button className="button secondary small" type="submit" disabled={pending}>
        {change === 'cover' ? t.makeCover : t.removeExtra}
      </button>
    </form>
  );
}
