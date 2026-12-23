import { WaitingMessageRow } from '@/components/waiting-message-row';
import { messagesToAnswer } from '@/lib/messages-to-answer';
import {
  NotificationKindSchema,
  type NotificationKind,
  type OrderNotification,
} from '@atlas/contracts';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Bell } from '@phosphor-icons/react/dist/ssr';
import { MarkAllRead } from '@/components/notification-bell';
import { NotificationRow } from '@/components/notification-row';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { listNotifications } from '@/lib/api';
import { href, localeFrom, type SearchParams, lang, type Locale } from '@/lib/i18n';
import { dayLabel, kindLabel } from '@/lib/notification-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const KINDS = NotificationKindSchema.options;

/** The page address with the filters (unread first by default). */
function pageHref(
  locale: Locale,
  filters: { all: boolean; kind?: NotificationKind | undefined; cursor?: string | undefined },
) {
  const query = new URLSearchParams();
  if (filters.all) query.set('view', 'all');
  if (filters.kind) query.set('kind', filters.kind);
  if (filters.cursor) query.set('cursor', filters.cursor);
  const extra = query.toString();
  return `${href('/notifications', locale)}${extra ? `&${extra}` : ''}`;
}

/**
 * Notifications (approved 2026-12-10): unread first, filters by kind, grouped by day, each line
 * says what happened with the order's items, amount and commune; a click opens the order and
 * marks it read; « Tout marquer comme lu ».
 */
export default async function Notifications({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  const all = query.view === 'all';
  const parsedKind = NotificationKindSchema.safeParse(query.kind);
  const kind = parsedKind.success ? parsedKind.data : undefined;
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await listNotifications(token, { cursor, unread: !all, kind })
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  // Customer messages to answer stay on top until answered or closed (owner, 2026-12-23).
  const messages = kind || cursor ? null : await messagesToAnswer(token).catch(() => null);
  // Day groups, in order.
  const days: { label: string; items: OrderNotification[] }[] = [];
  for (const item of result.data?.items ?? []) {
    const label = dayLabel(item.occurredAt, locale);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(item);
    else days.push({ label, items: [item] });
  }
  return (
    <Shell locale={locale} currentPath="/notifications" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Notifications', 'الإشعارات', 'Notifications')}</h1>
          <p>
            {lang(
              locale,
              'Les messages à répondre et les nouvelles de vos commandes. Cliquez sur une ligne pour l’ouvrir.',
              'الرسائل التي تنتظر ردّك وأخبار طلباتك. اضغط على سطر لفتحه.',
              'Messages to answer and news about your orders. Click a line to open it.',
            )}
          </p>
        </div>
        {result.data && result.data.unreadCount > 0 && <MarkAllRead locale={locale} />}
      </div>
      {result.data ? (
        <section className="panel note-feed">
          <div className="note-filters">
            <nav
              className="segmented"
              aria-label={lang(locale, 'Lues ou non', 'المقروءة أم لا', 'Read or not')}
            >
              <Link
                aria-current={!all ? 'page' : undefined}
                href={pageHref(locale, { all: false, kind })}
              >
                {lang(locale, 'Non lues', 'غير مقروءة', 'Unread')}
                <span className="nav-count">{result.data.unreadCount}</span>
              </Link>
              <Link
                aria-current={all ? 'page' : undefined}
                href={pageHref(locale, { all: true, kind })}
              >
                {lang(locale, 'Toutes', 'الكل', 'All')}
              </Link>
            </nav>
            <nav className="chips" aria-label={lang(locale, 'Type', 'النوع', 'Type')}>
              <Link aria-current={!kind ? 'page' : undefined} href={pageHref(locale, { all })}>
                {lang(locale, 'Tout', 'الكل', 'Everything')}
              </Link>
              {KINDS.map((option) => (
                <Link
                  key={option}
                  aria-current={kind === option ? 'page' : undefined}
                  href={pageHref(locale, { all, kind: option })}
                >
                  {kindLabel(option, locale)}
                </Link>
              ))}
            </nav>
          </div>
          {messages && messages.items.length > 0 && (
            <div className="note-day">
              <h2 className="note-day__label">
                {lang(locale, 'Messages à répondre', 'رسائل في انتظار ردّك', 'Messages to answer')}
              </h2>
              {messages.items.map((item) => (
                <WaitingMessageRow key={item.threadId} item={item} locale={locale} />
              ))}
            </div>
          )}
          {days.length === 0 && messages?.items.length ? null : days.length === 0 ? (
            <EmptyState
              icon={Bell}
              title={
                all
                  ? lang(locale, 'Aucune notification.', 'لا توجد إشعارات.', 'No notifications.')
                  : lang(locale, 'Tout est à jour.', 'كل شيء محدَّث.', 'You are all caught up.')
              }
            >
              {!all &&
                lang(
                  locale,
                  'Les nouvelles commandes apparaîtront ici.',
                  'ستظهر الطلبات الجديدة هنا.',
                  'New orders will show here.',
                )}
            </EmptyState>
          ) : (
            days.map((day) => (
              <div key={day.label} className="note-day">
                <h2 className="note-day__label">{day.label}</h2>
                {day.items.map((item) => (
                  <NotificationRow
                    key={`${item.sellerOrderId}:${item.version}`}
                    item={item}
                    locale={locale}
                  />
                ))}
              </div>
            ))
          )}
          {result.data.nextCursor && (
            <div className="note-more">
              <Link
                className="button secondary"
                href={pageHref(locale, { all, kind, cursor: result.data.nextCursor })}
              >
                {lang(locale, 'Plus anciennes', 'أقدم', 'Older')}
              </Link>
            </div>
          )}
        </section>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/notifications" />
      )}
    </Shell>
  );
}
