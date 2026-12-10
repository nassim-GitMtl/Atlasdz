import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RolesView } from '@/components/roles-view';
import { Shell } from '@/components/shell';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

/** Équipe › Rôles: the owner builds roles for the shop's team. */
export default async function TeamRoles({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  return (
    <Shell locale={locale} currentPath="/team" signedIn>
      <Link className="back-link" href={href('/team', locale)}>
        <span aria-hidden="true">←</span>
        {lang(locale, 'Équipe', 'الفريق', 'Team')}
      </Link>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Rôles de l’équipe', 'أدوار الفريق', 'Team roles')}</h1>
          <p>
            {lang(
              locale,
              'Choisissez ce que chaque rôle voit et modifie. Vous gardez l’accès complet ; seul le propriétaire gère l’équipe.',
              'اختر ما يعرضه كل دور وما يعدّله. تحتفظ بالوصول الكامل؛ وحده المالك يدير الفريق.',
              'Choose what each role sees and changes. You keep full access; only the owner manages the team.',
            )}
          </p>
        </div>
      </div>
      <RolesView space="shop" token={token} locale={locale} retryPath="/team/roles" />
    </Shell>
  );
}
