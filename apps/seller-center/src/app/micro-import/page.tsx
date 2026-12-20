import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { MicroImportForm } from '@/components/micro-import-form';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getMicroImportProfile } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

/** Micro-importation (decree 25-170): the shop's documents, checked by staff for the badge. */
export default async function MicroImport({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await getMicroImportProfile(token)
    .then((profile) => ({ profile, error: undefined }))
    .catch((error: unknown) => ({ profile: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/micro-import" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Micro-importation', 'الاستيراد المصغّر', 'Micro-importation')}</h1>
          <p>
            {lang(
              locale,
              'Pour vendre en précommande ce que vous rapportez de vos voyages (décret 25-170). L’équipe Atlas DZ vérifie vos documents avant d’afficher le badge.',
              'لبيع ما تجلبه من رحلاتك بالطلب المسبق (المرسوم 25-170). يتحقق فريق Atlas DZ من وثائقك قبل عرض الشارة.',
              'To sell on pre-order what you bring back from your trips (decree 25-170). The Atlas DZ team checks your documents before showing the badge.',
            )}
          </p>
        </div>
      </div>
      {result.profile ? (
        <section className="panel panel--pad">
          <MicroImportForm profile={result.profile} locale={locale} />
        </section>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/micro-import" />
      )}
    </Shell>
  );
}
