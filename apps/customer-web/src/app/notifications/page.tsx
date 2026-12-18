import type { OrderNotification } from '@atlas/contracts';
import Link from 'next/link';
import { MarkAllRead } from '@/components/notification-bell';
import { InboxRow } from '@/components/inbox-row';
import { NotificationRow } from '@/components/notification-row';
import { OrderError } from '@/components/order-summary';
import { SiteChrome } from '@/components/site-chrome';
import { customerToken } from '@/lib/cart-api';
import { lang, localizedHref, resolveLocale, type Locale, type SearchParams } from '@/lib/i18n';
import { dayLabel } from '@/lib/notification-copy';
import { listInbox, listNotifications, OrderApiError } from '@/lib/orders-api';

const pageHref = (locale: Locale, unread: boolean, cursor?: string) =>
  `${localizedHref('/notifications', locale)}${unread ? '&view=unread' : ''}${
    cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
  }`;

/**
 * The customer's order updates (approved 2026-12-10): unread or all, grouped by day, with the
 * product photo, shop and amount; a click opens the order and marks it read; mark all.
 */
export default async function Notifications({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = resolveLocale(query.lang);
  const token = await customerToken();
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  const unread = query.view === 'unread';
  const result = token
    ? await listNotifications(token, { cursor, unread })
        .then((data) => ({ data, error: undefined }))
        .catch((error: unknown) => ({ data: undefined, error }))
    : { data: undefined, error: new OrderApiError('auth') };
  // Messages, reminders, price drops and announcements (owner, 2026-12-18), on the first page.
  const inbox =
    token && !cursor
      ? await listInbox(token)
          .then((data) => data.items.filter((item) => !unread || !item.readAt))
          .catch(() => [])
      : [];
  const days: { label: string; items: OrderNotification[] }[] = [];
  for (const item of result.data?.items ?? []) {
    const label = dayLabel(item.occurredAt, locale);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(item);
    else days.push({ label, items: [item] });
  }
  return (
    <SiteChrome locale={locale} pathname="/notifications" searchParams={query}>
      <section className="page-container order-page notifications-page">
        <div className="note-heading">
          <div>
            <h1>{lang(locale, 'Notifications', 'الإشعارات', 'Notifications')}</h1>
            <p>
              {lang(
                locale,
                'Vos commandes, messages et nouveautés. Touchez une ligne pour l’ouvrir.',
                'طلباتك ورسائلك ومستجداتك. اضغط على سطر لفتحه.',
                'Your orders, messages and news. Tap a line to open it.',
              )}
            </p>
          </div>
          {result.data && (result.data.unreadCount > 0 || inbox.some((item) => !item.readAt)) && (
            <MarkAllRead locale={locale} />
          )}
        </div>
        {result.data ? (
          <div className="note-feed">
            <nav
              className="note-segmented"
              aria-label={lang(locale, 'Lues ou non', 'المقروءة أم لا', 'Read or not')}
            >
              <Link aria-current={!unread ? 'page' : undefined} href={pageHref(locale, false)}>
                {lang(locale, 'Toutes', 'الكل', 'All')}
              </Link>
              <Link aria-current={unread ? 'page' : undefined} href={pageHref(locale, true)}>
                {lang(locale, 'Non lues', 'غير مقروءة', 'Unread')}
                <span className="note-count">{result.data.unreadCount}</span>
              </Link>
            </nav>
            {inbox.length > 0 && (
              <div className="note-day">
                <h2 className="note-day__label">
                  {lang(locale, 'Messages et nouveautés', 'رسائل ومستجدات', 'Messages and news')}
                </h2>
                {inbox.map((item) => (
                  <InboxRow key={item.id} item={item} locale={locale} />
                ))}
              </div>
            )}
            {days.length === 0 && inbox.length === 0 ? (
              <p className="note-empty">
                {unread
                  ? lang(locale, 'Tout est à jour.', 'كل شيء محدَّث.', 'You are all caught up.')
                  : lang(
                      locale,
                      'Les nouvelles de vos commandes apparaîtront ici.',
                      'ستظهر هنا مستجدات طلباتك.',
                      'News about your orders will show here.',
                    )}
              </p>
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
                  className="button button--secondary"
                  href={pageHref(locale, unread, result.data.nextCursor)}
                >
                  {lang(locale, 'Plus anciennes', 'أقدم', 'Older')}
                </Link>
              </div>
            )}
          </div>
        ) : (
          <OrderError error={result.error} locale={locale} path="/notifications" />
        )}
      </section>
    </SiteChrome>
  );
}
