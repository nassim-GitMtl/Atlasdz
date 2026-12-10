import type { StaffInboxItem } from '@atlas/contracts';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bell } from '@phosphor-icons/react/dist/ssr';
import { Shell } from '@/components/shell';
import { StaffInboxRow } from '@/components/staff-inbox-row';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getInbox } from '@/lib/admin';
import { href, lang, localeFrom, type Locale, type SearchParams } from '@/lib/i18n';
import { dayLabel } from '@/lib/notification-copy';
import { accessToken } from '@/lib/session';

type Group = 'APPROVAL' | 'SUPPORT' | undefined;
const pageHref = (locale: Locale, group: Group) =>
  `${href('/admin/notifications', locale)}${group ? `&group=${group}` : ''}`;

/**
 * Admin › Notifications (approved 2026-12-10): everything waiting for the team, newest first,
 * grouped by day, as the member's role allows; a click opens where it is handled.
 */
export default async function AdminNotifications({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const group: Group =
    query.group === 'APPROVAL' || query.group === 'SUPPORT' ? query.group : undefined;
  const result = await getInbox(token, group)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const days: { label: string; items: StaffInboxItem[] }[] = [];
  for (const item of result.data?.items ?? []) {
    const label = dayLabel(item.at, locale);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(item);
    else days.push({ label, items: [item] });
  }
  const tabs: [Group, string][] = [
    [undefined, lang(locale, 'Tout', 'الكل', 'Everything')],
    ['APPROVAL', lang(locale, 'Validation', 'المراجعة', 'Approvals')],
    ['SUPPORT', lang(locale, 'Support', 'الدعم', 'Support')],
  ];
  return (
    <Shell locale={locale} currentPath="/admin/notifications" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'À traiter', 'للمعالجة', 'To handle')}</h1>
          <p>
            {lang(
              locale,
              'Tout ce qui attend l’équipe, du plus récent au plus ancien. Un élément disparaît une fois traité.',
              'كل ما ينتظر الفريق، من الأحدث إلى الأقدم. يختفي العنصر بعد معالجته.',
              'Everything waiting for the team, newest first. An item leaves once handled.',
            )}
          </p>
        </div>
      </div>
      {result.data ? (
        <section className="panel note-feed">
          <div className="note-filters">
            <nav className="chips" aria-label={lang(locale, 'Type', 'النوع', 'Type')}>
              {tabs.map(([value, label]) => (
                <Link
                  key={label}
                  aria-current={group === value ? 'page' : undefined}
                  href={pageHref(locale, value)}
                >
                  {label}
                </Link>
              ))}
            </nav>
            <span className="muted">
              {result.data.total} {lang(locale, 'en attente', 'في الانتظار', 'waiting')}
            </span>
          </div>
          {days.length === 0 ? (
            <EmptyState
              icon={Bell}
              title={lang(locale, 'Rien en attente.', 'لا شيء في الانتظار.', 'Nothing waiting.')}
            />
          ) : (
            days.map((day) => (
              <div key={day.label} className="note-day">
                <h2 className="note-day__label">{day.label}</h2>
                {day.items.map((item) => (
                  <StaffInboxRow key={`${item.type}:${item.id}`} item={item} locale={locale} />
                ))}
              </div>
            ))
          )}
        </section>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/notifications" />
      )}
    </Shell>
  );
}
