'use client';
import type { SellerSocials, SocialNetwork } from '@atlas/contracts';
import { useActionState } from 'react';
import { socialsAction } from '@/app/auth-actions';
import { SaveButton } from '@/components/save-button';
import { copy, lang, type Locale } from '@/lib/i18n';

const NETWORKS: readonly { key: SocialNetwork; label: string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', placeholder: '@votre_compte' },
  { key: 'facebook', label: 'Facebook', placeholder: 'facebook.com/votre.page' },
  { key: 'tiktok', label: 'TikTok', placeholder: '@votre_compte' },
];

/** « Réseaux sociaux » (owner, 2026-12-22): only the ones filled in show on the shop's page. */
export function SocialsForm({
  locale,
  socials,
}: {
  readonly locale: Locale;
  readonly socials: SellerSocials | undefined;
}) {
  const [state, action, pending] = useActionState(socialsAction, {});
  const refused = new Set(state.refused ?? []);
  return (
    <section aria-labelledby="socials-title">
      <h2 id="socials-title">
        {lang(locale, 'Réseaux sociaux', 'مواقع التواصل الاجتماعي', 'Social networks')}
      </h2>
      <p>
        {lang(
          locale,
          'Facultatif. Seuls les réseaux remplis s’affichent sur votre boutique.',
          'اختياري. تظهر في متجرك الشبكات المملوءة فقط.',
          'Optional. Only the networks you fill in show on your shop.',
        )}
      </p>
      <form action={action} className="holiday-form">
        {NETWORKS.map((network) => (
          <div className="field" key={network.key}>
            <label htmlFor={`social-${network.key}`}>{network.label}</label>
            <input
              id={`social-${network.key}`}
              name={network.key}
              dir="ltr"
              autoComplete="off"
              maxLength={200}
              placeholder={network.placeholder}
              defaultValue={socials?.[network.key] ?? ''}
              aria-invalid={refused.has(network.key) || undefined}
            />
            {refused.has(network.key) && (
              <small className="reject-reason" role="alert">
                {lang(
                  locale,
                  `Nom de compte ${network.label} ou lien ${network.label} attendu.`,
                  `يجب إدخال اسم حساب ${network.label} أو رابط ${network.label}.`,
                  `A ${network.label} account name or ${network.label} link is expected.`,
                )}
              </small>
            )}
          </div>
        ))}
        <small>
          {lang(
            locale,
            'Votre nom d’utilisateur (@…) ou le lien de votre page.',
            'اسم المستخدم (@…) أو رابط صفحتك.',
            'Your username (@…) or the link to your page.',
          )}
        </small>
        {state.error && state.error !== 'invalid' && (
          <p className="notice error" role="alert">
            {copy[locale][state.error]}
          </p>
        )}
        {state.done && (
          <p className="notice" role="status">
            {lang(locale, 'Réseaux enregistrés.', 'تم حفظ الشبكات.', 'Networks saved.')}
          </p>
        )}
        <SaveButton
          className="button"
          locale={locale}
          pending={pending}
          result={state}
          ok={!!state.done && !state.error}
        >
          {lang(locale, 'Enregistrer', 'حفظ', 'Save')}
        </SaveButton>
      </form>
    </section>
  );
}
