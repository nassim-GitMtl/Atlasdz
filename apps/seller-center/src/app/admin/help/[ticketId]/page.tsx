import { UuidSchema } from '@atlas/contracts';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { TeamTicketChat } from '@/components/team-ticket-chat';
import { getTeamTicket } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';
import { requester, statusLabel, topicLabel } from '@/lib/team-tickets-copy';

/** One request with the Atlas team; opening it marks it read. */
export default async function AdminHelpTicket({
  params,
  searchParams,
}: {
  readonly params: Promise<{ ticketId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ ticketId }, query] = await Promise.all([params, searchParams]);
  if (!UuidSchema.safeParse(ticketId).success) notFound();
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await getTeamTicket(token, ticketId, true)
    .then((ticket) => ({ ticket, error: undefined }))
    .catch((error: unknown) => ({ ticket: undefined, error }));
  const ticket = result.ticket;
  return (
    <Shell locale={locale} currentPath="/admin/help" signedIn>
      <Link className="back-link" href={href('/admin/help', locale)}>
        <span aria-hidden="true">←</span>
        {lang(locale, 'Messages', 'الرسائل', 'Messages')}
      </Link>
      {ticket ? (
        <>
          <div className="page-heading">
            <div>
              <h1>
                {requester(locale, ticket)} · {ticket.subject}
              </h1>
              <p>
                {topicLabel(locale, ticket.topic)} · {statusLabel(locale, ticket.status, true)}
                {ticket.sellerOrderId && (
                  <>
                    {' · '}
                    <Link href={href(`/admin/orders/${ticket.sellerOrderId}`, locale)}>
                      {lang(locale, 'Commande', 'الطلب', 'Order')} #
                      {ticket.sellerOrderId.slice(0, 8).toUpperCase()}
                    </Link>
                  </>
                )}
              </p>
            </div>
          </div>
          <TeamTicketChat ticket={ticket} locale={locale} staff />
        </>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath={`/admin/help/${ticketId}`} />
      )}
    </Shell>
  );
}
