import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { TeamTicketForm } from '@/components/team-ticket-form';
import { TeamTicketList } from '@/components/team-tickets';
import { listTeamTickets } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

/** « Aide Atlas » (owner, 2026-12-22): the shop's requests to the Atlas team. */
export default async function Help({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const writing = query.new === '1';
  const result = await listTeamTickets(token)
    .then((list) => ({ list, error: undefined }))
    .catch((error: unknown) => ({ list: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/help" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Aide Atlas', 'مساعدة أطلس', 'Atlas help')}</h1>
          <p>
            {lang(
              locale,
              'Une question, un problème ? Écrivez à l’équipe Atlas : elle vous répond ici et par email.',
              'سؤال أو مشكلة؟ راسل فريق أطلس: يردّ عليك هنا وبالبريد الإلكتروني.',
              'A question or a problem? Write to the Atlas team: it answers here and by email.',
            )}
          </p>
        </div>
        {!writing && (
          <Link className="button button--primary" href={href('/help?new=1', locale)}>
            + {lang(locale, 'Nouvelle demande', 'طلب جديد', 'New request')}
          </Link>
        )}
      </div>
      {writing && <TeamTicketForm locale={locale} />}
      {result.list ? (
        <TeamTicketList tickets={result.list.items} locale={locale} staff={false} />
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/help" />
      )}
    </Shell>
  );
}
