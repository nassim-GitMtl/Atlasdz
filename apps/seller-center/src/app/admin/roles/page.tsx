import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RolesView } from '@/components/roles-view';
import { Shell } from '@/components/shell';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';
import { staffCopy } from '@/lib/staff-copy';

/** Admin › Équipe › Rôles: the administrator builds roles for the Atlas DZ team. */
export default async function AdminRoles({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  return (
    <Shell locale={locale} currentPath="/admin/staff" signedIn>
      <Link className="back-link" href={href('/admin/staff', locale)}>
        <span aria-hidden="true">←</span>
        {staffCopy[locale].title}
      </Link>
      <div className="page-heading">
        <div>
          <h1>
            {lang(
              locale,
              'Rôles de l’équipe Atlas DZ',
              'أدوار فريق Atlas DZ',
              'Atlas DZ team roles',
            )}
          </h1>
          <p>
            {lang(
              locale,
              'Choisissez ce que chaque rôle voit et modifie. Les administrateurs gardent l’accès complet et gèrent seuls l’équipe.',
              'اختر ما يعرضه كل دور وما يعدّله. يحتفظ المسؤولون بالوصول الكامل ويديرون الفريق وحدهم.',
              'Choose what each role sees and changes. Administrators keep full access and alone manage the team.',
            )}
          </p>
        </div>
      </div>
      <RolesView space="staff" token={token} locale={locale} retryPath="/admin/roles" />
    </Shell>
  );
}
