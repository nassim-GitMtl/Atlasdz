import {
  Flag,
  Lifebuoy,
  Package,
  Receipt,
  ShieldCheck,
  Storefront,
} from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getDashboard, getQueues, getTrends } from '@/lib/admin';
import { TrendBars } from '@/components/trend-bars';
import { adminTodoCopy, QUEUE_LINKS } from '@/lib/admin-todo-copy';
import { adminCopy } from '@/lib/admin-copy';
import { href, localeFrom, money, type SearchParams, intlLocale } from '@/lib/i18n';
import { accessToken } from '@/lib/session';
import Link from 'next/link';
import { listSellerApplications } from '@/lib/auth';
import { listTeamTickets } from '@/lib/api';
import { isUrgent, newest } from '@/lib/admin-home';
import { requester, topicLabel } from '@/lib/team-tickets-copy';
import { lang } from '@/lib/i18n';

const QUEUE_ICONS: Record<keyof typeof QUEUE_LINKS, Icon> = {
  sellers: Storefront,
  offers: ShieldCheck,
  lateOrders: Receipt,
  products: Package,
  reports: Flag,
  escalations: Lifebuoy,
};
/** The figures shown first; every other indicator stays one click away. */
const KEY_METRICS = [
  'activeSellers',
  'customers',
  'openOrders',
  'medianAcceptanceMinutes30d',
  'expiredOrders30d',
  'waitingStockAlerts',
  'stuckNotifications',
  'sellersOnHoliday',
];
/** Already counted in « À traiter ». */
const QUEUE_METRICS = new Set([
  'pendingSellers',
  'pendingProducts',
  'pendingOffers',
  'openReports',
  'lateOrders',
  'openEscalations',
]);
/** Worth a look when above zero. */
const WARN_METRICS = new Set(['stuckNotifications', 'expiredOrders30d', 'failedDeliveries30d']);

export default async function Admin({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const t = adminCopy[locale];
  const todo = adminTodoCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const days = query.days === '7' ? 7 : 30;
  const [metrics, queues, trends, applications, tickets] = await Promise.all([
    getDashboard(token)
      .then((data) => ({ data, error: undefined }))
      .catch((error: unknown) => ({ data: undefined, error })),
    getQueues(token).catch(() => null),
    getTrends(token, days).catch(() => null),
    // The two lists of the mockup; each is left out when it cannot be read.
    listSellerApplications(token)
      .then((r) => r.items)
      .catch(() => null),
    listTeamTickets(token, true, 'OPEN')
      .then((r) => r.items)
      .catch(() => null),
  ]);
  const dayLabel = (value: string) =>
    new Intl.DateTimeFormat(intlLocale(locale), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${value}T00:00:00Z`));
  const realOrders = trends?.days.some((d) => d.orders + d.failed + d.deliveredMinor > 0);
  const today = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'full' }).format(
    new Date(),
  );
  const queueKeys = Object.keys(QUEUE_LINKS) as (keyof typeof QUEUE_LINKS)[];
  // Waiting queues first, the late orders among them.
  const ordered = queues
    ? [...queueKeys].sort((a, b) => Number(queues[b] > 0) - Number(queues[a] > 0))
    : [];
  const waiting = queues ? queueKeys.reduce((sum, key) => sum + queues[key], 0) : 0;
  const metric = (key: string, value: number) => (
    <div key={key} className={WARN_METRICS.has(key) && value > 0 ? 'is-warn' : undefined}>
      <dt>{t.metrics[key] ?? key}</dt>
      <dd>{key.endsWith('Minor') ? money(value, locale) : value}</dd>
    </div>
  );
  const entries = Object.entries(metrics.data ?? {});
  return (
    <Shell locale={locale} currentPath="/admin" signedIn>
      <div className="page-heading">
        <div>
          <span className="dashboard-date">{today}</span>
          <h1>{todo.title}</h1>
          <p>{todo.lead}</p>
        </div>
      </div>
      {queues && (
        <section aria-labelledby="admin-todo">
          <div className="section-head" style={{ marginTop: 0 }}>
            <div>
              <h2 id="admin-todo">{todo.todo}</h2>
              <p>{waiting > 0 ? `${waiting} ${todo.waiting}` : todo.nothing}</p>
            </div>
          </div>
          <ul className="todo-grid">
            {ordered.map((key) => {
              const QueueIcon = QUEUE_ICONS[key];
              const classes = [
                queues[key] > 0 ? 'is-waiting' : '',
                isUrgent(key, queues[key]) ? 'is-late' : '',
              ].join(' ');
              return (
                <li key={key} className={classes.trim()}>
                  <a href={href(QUEUE_LINKS[key], locale)}>
                    <span className="todo-top">
                      <span className="todo-icon">
                        <QueueIcon aria-hidden="true" size={20} />
                      </span>
                      <strong>{queues[key]}</strong>
                    </span>
                    <span className="todo-label">{todo.queues[key]}</span>
                    <small>{queues[key] > 0 ? todo.open : todo.nothing}</small>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {(applications || tickets) && (
        <div className="admin-lists">
          {applications && (
            <section className="panel panel--pad" aria-labelledby="admin-shops">
              <div className="panel-head">
                <h2 id="admin-shops">
                  {lang(locale, 'Boutiques à approuver', 'متاجر للموافقة', 'Shops to approve')}
                </h2>
                <Link href={href('/moderation/sellers', locale)}>
                  {lang(locale, 'Tout voir', 'عرض الكل', 'See all')}
                </Link>
              </div>
              {applications.length === 0 ? (
                <p className="panel-empty">{todo.nothing}</p>
              ) : (
                <ul className="admin-list">
                  {newest(applications, (a) => a.createdAt).map((shop) => (
                    <li key={shop.sellerId}>
                      <span className="admin-list__mark" aria-hidden="true">
                        {shop.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="admin-list__text">
                        <strong>{shop.name}</strong>
                        <small>{dayLabel(shop.createdAt.slice(0, 10))}</small>
                      </span>
                      <Link
                        className="button secondary small"
                        href={href('/moderation/sellers', locale)}
                      >
                        {lang(locale, 'Examiner', 'مراجعة', 'Review')}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {tickets && (
            <section className="panel panel--pad" aria-labelledby="admin-messages">
              <div className="panel-head">
                <h2 id="admin-messages">{lang(locale, 'Messages', 'الرسائل', 'Messages')}</h2>
                <Link href={href('/admin/help', locale)}>
                  {lang(locale, 'Tout voir', 'عرض الكل', 'See all')}
                </Link>
              </div>
              {tickets.length === 0 ? (
                <p className="panel-empty">{todo.nothing}</p>
              ) : (
                <ul className="admin-list">
                  {newest(tickets, (ticket) => ticket.updatedAt).map((ticket) => (
                    <li key={ticket.id}>
                      <span
                        className={`status-pill status-pill--${ticket.shop ? 'amber' : 'blue'}`}
                      >
                        {ticket.shop
                          ? lang(locale, 'Boutique', 'متجر', 'Shop')
                          : lang(locale, 'Client', 'عميل', 'Customer')}
                      </span>
                      <span className="admin-list__text">
                        <Link href={href(`/admin/help/${ticket.id}`, locale)}>
                          <strong>{requester(locale, ticket)}</strong>
                        </Link>
                        <small>
                          {topicLabel(locale, ticket.topic)} · {ticket.subject}
                        </small>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
      {trends && (
        <section aria-labelledby="admin-trends">
          <div className="section-head">
            <div>
              <h2 id="admin-trends">{todo.activity}</h2>
              <p>{realOrders ? todo.activityNote : todo.noRealOrders}</p>
            </div>
            <nav className="segmented trend-range" aria-label={todo.activity}>
              {([7, 30] as const).map((span) => (
                <a
                  key={span}
                  href={`${href('/admin', locale)}&days=${span}`}
                  aria-current={span === days ? 'page' : undefined}
                >
                  {span === 7 ? todo.days7 : todo.days30}
                </a>
              ))}
            </nav>
          </div>
          <div className="trend-grid">
            <TrendBars
              id="trend-orders"
              title={todo.orders}
              days={trends.days.map((d) => d.day)}
              values={trends.days.map((d) => d.orders)}
              format={(value) => String(value)}
              dayLabel={dayLabel}
              showTable={todo.showTable}
            />
            <TrendBars
              id="trend-delivered"
              title={todo.delivered}
              days={trends.days.map((d) => d.day)}
              values={trends.days.map((d) => d.deliveredMinor)}
              format={(value) => money(value, locale)}
              dayLabel={dayLabel}
              showTable={todo.showTable}
            />
            <TrendBars
              id="trend-failed"
              title={todo.failed}
              days={trends.days.map((d) => d.day)}
              values={trends.days.map((d) => d.failed)}
              format={(value) => String(value)}
              dayLabel={dayLabel}
              showTable={todo.showTable}
            />
          </div>
        </section>
      )}
      <section aria-labelledby="admin-metrics">
        <div className="section-head">
          <div>
            <h2 id="admin-metrics">{todo.platform}</h2>
          </div>
        </div>
        {metrics.error ? (
          <ServiceState error={metrics.error} locale={locale} retryPath="/admin" />
        ) : (
          <>
            <dl className="kpi-grid admin-metrics">
              {entries
                .filter(([key]) => KEY_METRICS.includes(key))
                .sort(([a], [b]) => KEY_METRICS.indexOf(a) - KEY_METRICS.indexOf(b))
                .map(([key, value]) => metric(key, value))}
            </dl>
            <details className="kpi-more">
              <summary>{todo.allMetrics}</summary>
              <dl className="kpi-grid">
                {entries
                  .filter(([key]) => !KEY_METRICS.includes(key) && !QUEUE_METRICS.has(key))
                  .map(([key, value]) => metric(key, value))}
              </dl>
            </details>
          </>
        )}
      </section>
    </Shell>
  );
}
