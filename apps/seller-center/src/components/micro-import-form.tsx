'use client';

import type { MicroImportProfile } from '@atlas/contracts';
import { useActionState } from 'react';
import { saveMicroImportAction, type MicroImportState } from '@/app/micro-import/actions';
import { lang, type Locale } from '@/lib/i18n';

function Message({ state, locale }: { readonly state: MicroImportState; readonly locale: Locale }) {
  if (state.done)
    return (
      <p className="notice success" role="status">
        {lang(
          locale,
          'Envoyé. L’équipe Atlas DZ vérifie vos documents.',
          'أُرسل. يتحقق فريق Atlas DZ من وثائقك.',
          'Sent. The Atlas DZ team is checking your documents.',
        )}
      </p>
    );
  if (!state.error) return null;
  const text =
    state.error === 'invalid'
      ? lang(
          locale,
          'Vérifiez : n° de carte (4 à 40 caractères), NIF (15 à 20 chiffres), n° d’autorisation, 4 derniers chiffres du compte BEA.',
          'تحقق: رقم البطاقة (4 إلى 40 حرفًا)، الرقم الجبائي (15 إلى 20 رقمًا)، رقم الرخصة، آخر 4 أرقام من حساب BEA.',
          'Check: card number (4 to 40 characters), NIF (15 to 20 digits), authorisation number, last 4 digits of the BEA account.',
        )
      : state.error === 'photo'
        ? lang(
            locale,
            'Photo : une image JPEG, PNG ou WebP de 5 Mo au plus.',
            'الصورة: JPEG أو PNG أو WebP بحجم 5 ميغابايت على الأكثر.',
            'Photo: a JPEG, PNG or WebP image of 5 MB at most.',
          )
        : state.error === 'photoMissing'
          ? lang(
              locale,
              'Ajoutez la photo de votre carte auto-entrepreneur.',
              'أضف صورة بطاقة المقاول الذاتي.',
              'Add the photo of your auto-entrepreneur card.',
            )
          : state.error === 'forbidden'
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
              );
  return (
    <p className="notice error" role="alert">
      {text}
    </p>
  );
}

function Status({
  profile,
  locale,
}: {
  readonly profile: MicroImportProfile;
  readonly locale: Locale;
}) {
  if (profile.status === 'PENDING')
    return (
      <div className="shop-profile__status shop-profile__status--wait" role="status">
        <span className="badge badge--wait">
          {lang(locale, 'En cours de vérification', 'قيد التحقق', 'Being checked')}
        </span>
        <span>
          {lang(
            locale,
            'Rien n’est affiché tant que l’équipe n’a pas vérifié.',
            'لا يُعرض شيء قبل تحقق الفريق.',
            'Nothing is shown until the team has checked.',
          )}
        </span>
      </div>
    );
  if (profile.status === 'VERIFIED')
    return (
      <div className="shop-profile__status shop-profile__status--good" role="status">
        <span className="badge badge--good">
          ✓{' '}
          {lang(
            locale,
            'Micro-importateur vérifié',
            'مستورد مصغّر موثَّق',
            'Verified micro-importer',
          )}
        </span>
        <span>
          {lang(
            locale,
            'Toute modification retire le badge jusqu’à une nouvelle vérification.',
            'أي تعديل يُزيل الشارة حتى تحقق جديد.',
            'Any change removes the badge until it is checked again.',
          )}
        </span>
      </div>
    );
  if (profile.status === 'REFUSED')
    return (
      <div className="shop-profile__status shop-profile__status--bad" role="status">
        <span className="badge badge--bad">{lang(locale, 'Refusé', 'مرفوض', 'Refused')}</span>
        <span>« {profile.reason} »</span>
      </div>
    );
  return null;
}

/** The shop's micro-importation documents; the card photo is seen only by staff. */
export function MicroImportForm({
  profile,
  locale,
}: {
  readonly profile: MicroImportProfile;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(saveMicroImportAction, {});
  return (
    <div className="shop-profile">
      <Status profile={profile} locale={locale} />
      <form action={action} className="shop-profile__form">
        <label>
          {lang(
            locale,
            'N° de carte auto-entrepreneur (activité micro-importation)',
            'رقم بطاقة المقاول الذاتي (نشاط الاستيراد المصغّر)',
            'Auto-entrepreneur card number (micro-importation activity)',
          )}
          <input
            name="cardNumber"
            required
            minLength={4}
            maxLength={40}
            autoComplete="off"
            defaultValue={profile.cardNumber ?? ''}
            aria-invalid={state.field === 'cardNumber' || undefined}
          />
        </label>
        <label>
          NIF
          <input
            name="taxId"
            required
            inputMode="numeric"
            pattern="[0-9 ]{15,25}"
            maxLength={25}
            autoComplete="off"
            defaultValue={profile.taxId ?? ''}
            aria-invalid={state.field === 'taxId' || undefined}
          />
        </label>
        <label>
          {lang(
            locale,
            'N° d’autorisation du ministère du Commerce extérieur',
            'رقم رخصة وزارة التجارة الخارجية',
            'Ministry of Foreign Trade authorisation number',
          )}
          <input
            name="authorisation"
            required
            minLength={3}
            maxLength={60}
            autoComplete="off"
            defaultValue={profile.authorisation ?? ''}
            aria-invalid={state.field === 'authorisation' || undefined}
          />
        </label>
        <label>
          {lang(
            locale,
            'Compte devises BEA (4 derniers chiffres)',
            'حساب العملة الصعبة BEA (آخر 4 أرقام)',
            'BEA currency account (last 4 digits)',
          )}
          <input
            name="beaLast4"
            required
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            autoComplete="off"
            defaultValue={profile.beaLast4 ?? ''}
            aria-invalid={state.field === 'beaLast4' || undefined}
          />
        </label>
        <label>
          {lang(
            locale,
            'Photo de la carte auto-entrepreneur',
            'صورة بطاقة المقاول الذاتي',
            'Photo of the auto-entrepreneur card',
          )}
          {profile.hasPhoto && (
            <small>
              {lang(
                locale,
                'Photo déjà envoyée. Choisissez-en une autre pour la remplacer.',
                'الصورة مُرسلة. اختر أخرى لاستبدالها.',
                'Photo already sent. Choose another to replace it.',
              )}
            </small>
          )}
          <input
            name="cardPhoto"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required={!profile.hasPhoto}
          />
          <small>
            {lang(
              locale,
              'Vue seulement par l’équipe Atlas DZ.',
              'لا يراها إلا فريق Atlas DZ.',
              'Seen only by the Atlas DZ team.',
            )}
          </small>
        </label>
        <button className="button" type="submit" disabled={pending}>
          {pending
            ? lang(locale, 'Envoi…', 'جارٍ الإرسال…', 'Sending…')
            : lang(locale, 'Envoyer pour vérification', 'إرسال للتحقق', 'Send for checking')}
        </button>
        <Message state={state} locale={locale} />
      </form>
    </div>
  );
}
