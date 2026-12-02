import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  CategoryCreateForm,
  CategoryEditForm,
  RemovePhotoForm,
  ReviewModerationForm,
  SellerStatusForm,
} from '@/components/admin-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import {
  getCategories,
  getDashboard,
  getQueues,
  getReviews,
  getSellers,
  getTrends,
} from '@/lib/admin';
import { TrendBars } from '@/components/trend-bars';
import { adminTodoCopy, QUEUE_LINKS } from '@/lib/admin-todo-copy';
import { adminCopy } from '@/lib/admin-copy';
import { href, localeFrom, money, type SearchParams, localized, intlLocale } from '@/lib/i18n';
import { accessToken, accountKind, isAdministrator } from '@/lib/session';

export default async function Admin({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const t = adminCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  // Categories, suspensions and photo removal are the administrator's.
  const admin = (await accountKind()) !== 'staff' || (await isAdministrator());
  const result = await Promise.all([
    getDashboard(token),
    getSellers(token),
    admin ? getCategories(token) : Promise.resolve({ items: [] }),
  ])
    .then(([metrics, sellers, categories]) => ({ metrics, sellers, categories, error: undefined }))
    .catch((error: unknown) => ({
      metrics: {},
      sellers: { items: [] },
      categories: { items: [] },
      error,
    }));
  // Loaded on its own: moderation stays reachable even if one list is unavailable.
  const reviews = result.error ? null : await getReviews(token).catch(() => null);
  const query = await searchParams;
  const days = query.days === '7' ? 7 : 30;
  const [queues, trends] = await Promise.all([
    getQueues(token).catch(() => null),
    getTrends(token, days).catch(() => null),
  ]);
  const todo = adminTodoCopy[locale];
  const dayLabel = (value: string) =>
    new Intl.DateTimeFormat(intlLocale(locale), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${value}T00:00:00Z`));
  const realOrders = trends?.days.some((d) => d.orders + d.failed + d.deliveredMinor > 0);
  const day = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium' });
  return (
    <Shell locale={locale} currentPath="/admin" signedIn>
      {result.error ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin" />
      ) : (
        <>
          <div className="page-heading">
            <h1>{t.title}</h1>
          </div>
          {queues && (
            <section aria-labelledby="admin-todo">
              <h2 id="admin-todo">{todo.todo}</h2>
              <ul className="todo-grid">
                {(Object.keys(QUEUE_LINKS) as (keyof typeof QUEUE_LINKS)[]).map((key) => (
                  <li key={key} className={queues[key] > 0 ? 'is-waiting' : ''}>
                    <a href={href(QUEUE_LINKS[key], locale)}>
                      <strong>{queues[key]}</strong>
                      <span>{todo.queues[key]}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {trends && (
            <section aria-labelledby="admin-trends">
              <div className="panel-head">
                <h2 id="admin-trends">{todo.trends}</h2>
                <nav className="trend-range" aria-label={todo.trends}>
                  {([7, 30] as const).map((span) => (
                    <a
                      key={span}
                      href={`${href('/admin', locale)}&days=${span}`}
                      className={span === days ? 'button small' : 'button secondary small'}
                      aria-current={span === days ? 'page' : undefined}
                    >
                      {span === 7 ? todo.days7 : todo.days30}
                    </a>
                  ))}
                </nav>
              </div>
              {!realOrders && <p className="muted">{todo.noRealOrders}</p>}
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
            <h2 id="admin-metrics">{t.dashboard}</h2>
            <dl className="admin-metrics">
              {Object.entries(result.metrics).map(([key, value]) => (
                <div key={key}>
                  <dt>{t.metrics[key] ?? key}</dt>
                  <dd>{key.endsWith('Minor') ? money(value, locale) : value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-labelledby="admin-sellers">
            <h2 id="admin-sellers">{t.sellers}</h2>
            <ul className="seller-applications">
              {result.sellers.items.map((seller) => (
                <li key={seller.sellerId} className="offers-panel">
                  <h3>
                    <Link href={href(`/admin/sellers/${seller.sellerId}`, locale)}>
                      {seller.name}
                    </Link>{' '}
                    <span className="badge">{seller.status}</span>
                  </h3>
                  <p>
                    /{seller.slug} · {seller.approvedOffers} {t.offers} · {seller.orders} {t.orders}
                  </p>
                  {seller.suspendedReason && <p>{seller.suspendedReason}</p>}
                  {admin && <SellerStatusForm seller={seller} locale={locale} />}
                </li>
              ))}
            </ul>
          </section>
          {admin && (
            <section aria-labelledby="admin-categories">
              <h2 id="admin-categories">{t.categories}</h2>
              <div className="admin-table">
                {result.categories.items.map((category) => (
                  <CategoryEditForm key={category.id} category={category} locale={locale} />
                ))}
              </div>
              <CategoryCreateForm locale={locale} />
            </section>
          )}
          <section aria-labelledby="admin-reviews">
            <h2 id="admin-reviews">{t.reviews}</h2>
            {reviews === null ? (
              <p className="notice error">{t.reviewsUnavailable}</p>
            ) : reviews.items.length === 0 ? (
              <p>{t.reviewsEmpty}</p>
            ) : (
              <ul className="seller-applications">
                {reviews.items.map((review) => (
                  <li key={review.id} className="offers-panel">
                    <h3>
                      <span role="img" aria-label={`${review.rating}/5`}>
                        {'★'.repeat(review.rating) + '☆'.repeat(5 - review.rating)}
                      </span>{' '}
                      <span className="badge">
                        {review.status === 'HIDDEN' ? t.reviewHidden : t.reviewPublished}
                      </span>
                    </h3>
                    <p>
                      {localized(review.productTitle, locale)} · {review.sellerName} ·{' '}
                      {day.format(new Date(review.createdAt))}
                    </p>
                    {review.body && <blockquote>{review.body}</blockquote>}
                    {review.reply && (
                      <p>
                        <strong>{t.reviewReply} :</strong> {review.reply}
                      </p>
                    )}
                    {review.moderationReason && (
                      <p>
                        <strong>{t.reviewHiddenBecause} :</strong> {review.moderationReason}
                      </p>
                    )}
                    <ReviewModerationForm review={review} locale={locale} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          {admin && (
            <section aria-labelledby="admin-photos" className="offers-panel">
              <h2 id="admin-photos">{t.photos}</h2>
              <RemovePhotoForm locale={locale} />
            </section>
          )}
        </>
      )}
    </Shell>
  );
}
