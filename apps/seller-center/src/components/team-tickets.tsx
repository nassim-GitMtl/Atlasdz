import type { TeamTicket } from '@atlas/contracts';
import Link from 'next/link';
import { href, lang, type Locale } from '@/lib/i18n';
import {
  requester,
  statusLabel,
  statusTone,
  ticketWhen,
  topicLabel,
} from '@/lib/team-tickets-copy';

/** The requests list (shop: its own; team: every shop's), newest first. */
export function TeamTicketList({
  tickets,
  locale,
  staff,
}: {
  readonly tickets: readonly TeamTicket[];
  readonly locale: Locale;
  readonly staff: boolean;
}) {
  if (tickets.length === 0)
    return (
      <p className="empty-state">
        {staff
          ? lang(locale, 'Aucune demande ici.', 'لا توجد طلبات هنا.', 'No requests here.')
          : lang(
              locale,
              'Aucune demande pour l’instant. Une question pour l’équipe Atlas ? Ouvrez une demande.',
              'لا توجد طلبات بعد. سؤال لفريق أطلس؟ افتح طلبًا.',
              'No requests yet. A question for the Atlas team? Open a request.',
            )}
      </p>
    );
  return (
    <ul className="team-tickets">
      {tickets.map((ticket) => (
        <li key={ticket.id}>
          <Link
            className={`team-ticket ${ticket.unread ? 'is-unread' : ''}`}
            href={href(`${staff ? '/admin/help' : '/help'}/${ticket.id}`, locale)}
          >
            <span className="team-ticket__top">
              {ticket.unread && (
                <span
                  className="team-ticket__dot"
                  aria-label={lang(locale, 'Non lu', 'غير مقروء', 'Unread')}
                />
              )}
              <strong>
                {staff ? `${requester(locale, ticket)} · ` : ''}
                {topicLabel(locale, ticket.topic)} · {ticket.subject}
              </strong>
              <span className={`badge badge--${statusTone(ticket.status, staff)}`}>
                {statusLabel(locale, ticket.status, staff)}
              </span>
            </span>
            <span className="team-ticket__last">
              {ticket.last?.body ??
                (ticket.last?.photo ? lang(locale, '📷 Photo', '📷 صورة', '📷 Photo') : '')}{' '}
              · <time dateTime={ticket.updatedAt}>{ticketWhen(ticket.updatedAt, locale)}</time>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
