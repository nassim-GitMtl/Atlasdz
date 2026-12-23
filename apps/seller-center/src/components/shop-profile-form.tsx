'use client';
import { ONBOARDING_SHOP_DESCRIPTION_MIN } from '@atlas/contracts';
import { CountedTextarea } from './counted-textarea';

import type { ShopProfile } from '@atlas/contracts';
import { useActionState, useState } from 'react';
import { cancelShopAction, saveShopAction, type ShopState } from '@/app/shop/actions';
import { lang, type Locale } from '@/lib/i18n';

function Message({ state, locale }: { readonly state: ShopState; readonly locale: Locale }) {
  if (state.done)
    return (
      <p className="notice success" role="status">
        {state.done === 'sent'
          ? lang(
              locale,
              'Envoyé pour validation. Vos clients voient la version actuelle jusque-là.',
              'أُرسل للمراجعة. يرى زبائنك النسخة الحالية حتى ذلك الحين.',
              'Sent for approval. Customers see the current version until then.',
            )
          : lang(locale, 'Modification annulée.', 'أُلغي التعديل.', 'Change cancelled.')}
      </p>
    );
  if (!state.error) return null;
  return (
    <p className="notice error" role="alert">
      {state.error === 'invalid'
        ? lang(
            locale,
            'Vérifiez : nom de 2 à 160 caractères, descriptions en français et en arabe obligatoires.',
            'تحقق: اسم من 2 إلى 160 حرفًا، والوصف بالفرنسية والعربية إلزامي.',
            'Check: name 2 to 160 characters, French and Arabic descriptions required.',
          )
        : state.error === 'logo'
          ? lang(
              locale,
              'Logo : une image JPEG, PNG ou WebP de 5 Mo au plus.',
              'الشعار: صورة JPEG أو PNG أو WebP بحجم 5 ميغابايت على الأكثر.',
              'Logo: a JPEG, PNG or WebP image of 5 MB at most.',
            )
          : state.error === 'forbidden' || state.error === 'unauthorized'
            ? lang(
                locale,
                'Réservé au propriétaire de la boutique (code de sécurité requis).',
                'مخصص لمالك المتجر (رمز الأمان مطلوب).',
                'For the shop owner (security code required).',
              )
            : lang(
                locale,
                'Envoi impossible. Réessayez.',
                'تعذّر الإرسال. أعد المحاولة.',
                'Could not send. Try again.',
              )}
    </p>
  );
}

/** Ma boutique: name, descriptions and logo, published once staff approve. */
export function ShopProfileForm({
  profile,
  locale,
}: {
  readonly profile: ShopProfile;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(saveShopAction, {});
  const [cancelState, cancel, cancelling] = useActionState(cancelShopAction, {});
  // The form starts from the waiting version, else from what customers see.
  const shown = profile.pending ?? profile.current;
  const [removeLogo, setRemoveLogo] = useState(false);
  return (
    <div className="shop-profile">
      {profile.pending && (
        <div className="shop-profile__status shop-profile__status--wait" role="status">
          <span className="badge badge--wait">
            {lang(locale, 'En attente de validation', 'في انتظار المراجعة', 'Waiting for approval')}
          </span>
          <span>
            {lang(locale, 'Envoyé le', 'أُرسل في', 'Sent on')}{' '}
            {new Date(profile.pending.submittedAt).toLocaleDateString(
              locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ',
            )}
          </span>
          <form action={cancel}>
            <button className="button secondary small" type="submit" disabled={cancelling}>
              {lang(locale, 'Annuler la modification', 'إلغاء التعديل', 'Cancel the change')}
            </button>
          </form>
        </div>
      )}
      {!profile.pending && profile.last?.status === 'REFUSED' && (
        <div className="shop-profile__status shop-profile__status--bad" role="status">
          <span className="badge badge--bad">
            {lang(locale, 'Modification refusée', 'رُفض التعديل', 'Change refused')}
          </span>
          <span>« {profile.last.reason} »</span>
        </div>
      )}
      {!profile.pending && profile.last?.status === 'APPROVED' && (
        <div className="shop-profile__status shop-profile__status--good" role="status">
          <span className="badge badge--good">
            {lang(
              locale,
              'Dernière modification publiée',
              'نُشر آخر تعديل',
              'Last change published',
            )}
          </span>
        </div>
      )}
      <Message state={cancelState} locale={locale} />
      <form action={action} className="shop-profile__form">
        <label>
          {lang(locale, 'Nom de la boutique', 'اسم المتجر', 'Shop name')}
          <input name="name" required minLength={2} maxLength={160} defaultValue={shown.name} />
        </label>
        <label>
          {lang(locale, 'Description en français', 'الوصف بالفرنسية', 'Description in French')}
          <CountedTextarea
            name="descriptionFr"
            required
            rows={5}
            maxLength={8000}
            lang="fr"
            min={ONBOARDING_SHOP_DESCRIPTION_MIN}
            locale={locale}
            defaultValue={shown.description.fr}
          />
        </label>
        <label>
          {lang(locale, 'Description en arabe', 'الوصف بالعربية', 'Description in Arabic')}
          <CountedTextarea
            name="descriptionAr"
            required
            rows={5}
            maxLength={8000}
            lang="ar"
            dir="rtl"
            min={ONBOARDING_SHOP_DESCRIPTION_MIN}
            locale={locale}
            defaultValue={shown.description.ar}
          />
        </label>
        <label>
          {lang(
            locale,
            'Description en anglais (facultatif)',
            'الوصف بالإنجليزية (اختياري)',
            'Description in English (optional)',
          )}
          <textarea
            name="descriptionEn"
            rows={4}
            maxLength={8000}
            lang="en"
            defaultValue={shown.description.en ?? ''}
          />
        </label>
        <fieldset className="shop-profile__logo">
          <legend>{lang(locale, 'Logo', 'الشعار', 'Logo')}</legend>
          {shown.logoUrl ? (
            <img loading="eager" src={shown.logoUrl} alt="" width={96} height={96} />
          ) : (
            <span className="shop-profile__nologo">
              {lang(locale, 'Aucun logo', 'لا يوجد شعار', 'No logo')}
            </span>
          )}
          <label>
            {lang(
              locale,
              'Nouveau logo (carré conseillé)',
              'شعار جديد (يُفضّل مربعًا)',
              'New logo (square works best)',
            )}
            <input
              name="logo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={removeLogo}
            />
          </label>
          {shown.logoUrl && (
            <label className="check-inline">
              <input
                type="checkbox"
                name="removeLogo"
                value="1"
                checked={removeLogo}
                onChange={(event) => setRemoveLogo(event.target.checked)}
              />
              {lang(locale, 'Retirer le logo', 'إزالة الشعار', 'Remove the logo')}
            </label>
          )}
        </fieldset>
        <p className="muted">
          {lang(
            locale,
            'Vos clients voient la version actuelle jusqu’à la validation par l’équipe Atlas DZ.',
            'يرى زبائنك النسخة الحالية حتى يوافق فريق Atlas DZ.',
            'Customers see the current version until the Atlas DZ team approves.',
          )}
        </p>
        <button className="button" type="submit" disabled={pending}>
          {pending
            ? lang(locale, 'Envoi…', 'جارٍ الإرسال…', 'Sending…')
            : lang(locale, 'Envoyer pour validation', 'إرسال للمراجعة', 'Send for approval')}
        </button>
        {/* The answer right under the button, where the phone user is looking. */}
        <Message state={state} locale={locale} />
      </form>
    </div>
  );
}
