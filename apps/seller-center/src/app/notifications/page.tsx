import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { NotificationReadForm } from '@/components/notification-read-form';
import { listNotifications } from '@/lib/api';
import { href, localeFrom, type SearchParams, lang } from '@/lib/i18n';
import { orderCopy, orderDate } from '@/lib/orders-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';
import { Bell, Receipt } from '@phosphor-icons/react/dist/ssr';
import { EmptyState } from '@/components/status-badge';
import { WorkspaceSummary } from '@/components/workspace-summary';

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
  const view = query.view === 'unread' || query.view === 'read' ? query.view : 'all';
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await listNotifications(token, cursor)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/notifications" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Notifications', 'الإشعارات', 'Notifications')}</h1>
          <p>
            {lang(
              locale,
              'Les nouvelles des commandes de votre boutique. Lire une notification n’accepte pas la commande et ne change pas son statut.',
              'تحديثات طلبات متجرك. قراءة الإشعار لا تقبل الطلب ولا تغيّر حالته.',
              'News about your shop’s orders. Reading a notification does not accept the order or change its status.',
            )}
          </p>
        </div>
      </div>
      <p className="notification-context">
        {lang(
          locale,
          'Historique des événements de commande. Ouvrez une commande pour consulter son état actuel. Les filtres portent sur cette page uniquement.',
          'سجل أحداث الطلبات. افتح الطلب لمعرفة حالته الحالية. تنطبق الفلاتر على هذه الصفحة فقط.',
          'Order event history. Open an order to see its current status. Filters apply to this page only.',
        )}
      </p>
      <Link
        className="button secondary small notification-refresh"
        href={href('/notifications', locale)}
      >
        {lang(locale, 'Actualiser la liste', 'تحديث القائمة', 'Refresh the list')}
      </Link>
      {result.data ? (
        <>
          <nav
            className="workspace-tabs"
            aria-label={lang(
              locale,
              'Filtrer les notifications de cette page',
              'تصفية إشعارات هذه الصفحة',
              'Filter notifications on this page',
            )}
          >
            {(['all', 'unread', 'read'] as const).map((filter) => (
              <Link
                key={filter}
                aria-current={view === filter ? 'page' : undefined}
                href={`${href('/notifications', locale)}&view=${filter}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`}
              >
                {filter === 'all'
                  ? lang(locale, 'Toutes', 'الكل', 'All')
                  : filter === 'unread'
                    ? lang(locale, 'Non lues', 'غير مقروءة', 'Unread')
                    : lang(locale, 'Lues', 'مقروءة', 'Read')}
              </Link>
            ))}
          </nav>
          <div className="notification-summary">
            <WorkspaceSummary
              items={[
                {
                  label: lang(locale, 'Non lues', 'غير مقروءة', 'Unread'),
                  value: result.data.unreadCount,
                  tone: 'wait',
                },
                {
                  label: lang(locale, 'Sur cette page', 'في هذه الصفحة', 'On this page'),
                  value: result.data.items.length,
                },
              ]}
            />
          </div>
          <section className="panel notification-feed">
            {result.data.items.filter(
              (item) => view === 'all' || (view === 'read' ? !!item.readAt : !item.readAt),
            ).length === 0 && (
              <EmptyState
                icon={Bell}
                title={lang(
                  locale,
                  'Aucune notification à afficher.',
                  'لا توجد إشعارات لعرضها.',
                  'No notifications to show.',
                )}
              />
            )}
            {result.data.items
              .filter((item) => view === 'all' || (view === 'read' ? !!item.readAt : !item.readAt))
              .map((item) => (
                <article
                  className={`notification-entry ${item.readAt ? '' : 'is-unread'}`}
                  key={`${item.sellerOrderId}:${item.version}`}
                >
                  <span className="notification-entry__icon">
                    <Receipt size={22} aria-hidden="true" />
                  </span>
                  <div className="notification-entry__body">
                    <span className="badge">
                      {item.readAt
                        ? lang(locale, 'Lue', 'مقروءة', 'Read')
                        : lang(locale, 'Nouvelle', 'جديدة', 'New')}
                    </span>
                    <h2>{orderCopy[locale][item.status]}</h2>
                    <p className="notification-reference" title={item.sellerOrderId}>
                      #{item.sellerOrderId.slice(0, 8)}
                    </p>
                    <p>
                      <time dateTime={item.occurredAt}>{orderDate(item.occurredAt, locale)}</time>
                    </p>
                    <p>
                      <Link href={href(`/orders/${item.sellerOrderId}`, locale)}>
                        {lang(locale, 'Voir la commande', 'عرض الطلب', 'View the order')}
                      </Link>
                    </p>
                  </div>
                  {!item.readAt && (
                    <NotificationReadForm
                      locale={locale}
                      input={{ sellerOrderId: item.sellerOrderId, version: item.version }}
                    />
                  )}
                </article>
              ))}
          </section>
          {result.data.nextCursor && (
            <Link
              className="button secondary"
              href={`${href('/notifications', locale)}&view=${view}&cursor=${encodeURIComponent(result.data.nextCursor)}`}
            >
              {lang(locale, 'Notifications plus anciennes', 'إشعارات أقدم', 'Older notifications')}
            </Link>
          )}
        </>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/notifications" />
      )}
    </Shell>
  );
}
