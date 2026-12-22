import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { TeamTicketList } from '@/components/team-tickets';
import { listTeamTickets } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

/** Shops' requests to the team (owner, 2026-12-22): to handle first, or all of them. */
export default async function AdminHelp({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const all = query.view === 'all';
  const result = await listTeamTickets(token, true, all ? undefined : 'OPEN')
    .then((list) => ({ list, error: undefined }))
    .catch((error: unknown) => ({ list: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/admin/help" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Demandes des boutiques', 'طلبات المتاجر', 'Shop requests')}</h1>
          <p>
            {lang(
              locale,
              'Les boutiques écrivent à l’équipe depuis « Aide Atlas ». Pour écrire à une boutique, ouvrez sa fiche.',
              'تكتب المتاجر للفريق من «مساعدة أطلس». لمراسلة متجر، افتح بطاقته.',
              'Shops write to the team from « Atlas help ». To write to a shop, open its page.',
            )}
          </p>
        </div>
        <Link className="button button--secondary" href={href('/admin/sellers', locale)}>
          {lang(locale, 'Écrire à une boutique', 'راسل متجرًا', 'Write to a shop')}
        </Link>
      </div>
      <nav className="tabs" aria-label={lang(locale, 'Filtre', 'تصفية', 'Filter')}>
        <Link
          className={`tab ${all ? '' : 'is-current'}`}
          aria-current={all ? undefined : 'page'}
          href={href('/admin/help', locale)}
        >
          {lang(locale, 'À traiter', 'بانتظار المعالجة', 'To handle')}
        </Link>
        <Link
          className={`tab ${all ? 'is-current' : ''}`}
          aria-current={all ? 'page' : undefined}
          href={href('/admin/help?view=all', locale)}
        >
          {lang(locale, 'Toutes', 'الكل', 'All')}
        </Link>
      </nav>
      {result.list ? (
        <TeamTicketList tickets={result.list.items} locale={locale} staff />
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/help" />
      )}
    </Shell>
  );
}
