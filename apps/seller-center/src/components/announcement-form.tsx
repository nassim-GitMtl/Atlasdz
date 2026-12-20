'use client';

import { useActionState } from 'react';
import { sendAnnouncementAction } from '@/app/admin/actions';
import { adminCopy } from '@/lib/admin-copy';
import { lang, type Locale } from '@/lib/i18n';

/** Admin › Annonces: title and text in the three languages, an optional page to open. */
export function AnnouncementForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(sendAnnouncementAction, {});
  const t = adminCopy[locale];
  const languages = [
    ['Fr', 'fr', 'ltr', lang(locale, 'français', 'بالفرنسية', 'French')],
    ['Ar', 'ar', 'rtl', lang(locale, 'arabe', 'بالعربية', 'Arabic')],
    [
      'En',
      'en',
      'ltr',
      lang(locale, 'anglais (facultatif)', 'بالإنجليزية (اختياري)', 'English (optional)'),
    ],
  ] as const;
  return (
    <form action={action} className="auth-form">
      {languages.map(([suffix, code, dir, name]) => (
        <fieldset key={code} className="field">
          <legend>{name}</legend>
          <label htmlFor={`title${suffix}`}>{lang(locale, 'Titre', 'العنوان', 'Title')}</label>
          <input
            id={`title${suffix}`}
            name={`title${suffix}`}
            lang={code}
            dir={dir}
            required={code !== 'en'}
            maxLength={80}
          />
          <label htmlFor={`body${suffix}`}>{lang(locale, 'Message', 'الرسالة', 'Message')}</label>
          <textarea
            id={`body${suffix}`}
            name={`body${suffix}`}
            lang={code}
            dir={dir}
            required={code !== 'en'}
            maxLength={300}
            rows={3}
          />
        </fieldset>
      ))}
      <div className="field">
        <label htmlFor="path">
          {lang(
            locale,
            'Page à ouvrir (facultatif)',
            'الصفحة المراد فتحها (اختياري)',
            'Page to open (optional)',
          )}
        </label>
        <input
          id="path"
          name="path"
          dir="ltr"
          placeholder="/flash · /cart · /product/… · /store/…"
          pattern="/(flash|cart|(product|store)/[a-z0-9]+(-[a-z0-9]+)*)"
          maxLength={200}
        />
      </div>
      <div className="field">
        <label htmlFor="audience">{lang(locale, 'Destinataires', 'المستلمون', 'Recipients')}</label>
        <select id="audience" name="audience" defaultValue="ALL">
          <option value="ALL">
            {lang(
              locale,
              'Tous les clients — information de service',
              'كل الزبائن — معلومة خدمة',
              'Every client — service information',
            )}
          </option>
          <option value="DEALS">
            {lang(
              locale,
              'Bons plans — clients qui ne les ont pas désactivés (notification + e-mail)',
              'العروض — الزبائن الذين لم يوقفوها (إشعار + بريد)',
              'Deals — clients who have not turned them off (notification + e-mail)',
            )}
          </option>
        </select>
      </div>
      {state.done ? (
        <p role="status" className="notice success">
          {lang(locale, 'Annonce envoyée.', 'أُرسل الإعلان.', 'Announcement sent.')}
        </p>
      ) : state.error ? (
        <p role="alert" className="notice error">
          {t.errors[state.error]}
        </p>
      ) : null}
      <button className="button" type="submit" disabled={pending}>
        {lang(locale, 'Envoyer', 'إرسال', 'Send')}
      </button>
    </form>
  );
}
