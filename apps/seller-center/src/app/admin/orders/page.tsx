import { CallShop } from '@/components/call-shop';
import { MagnifyingGlass, Receipt } from '@phosphor-icons/react/dist/ssr';
import { EmptyState } from '@/components/status-badge';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { AdminApiError, getAdminOrders } from '@/lib/admin';
import { ADMIN_ORDER_VIEWS, adminOrdersCopy, statusTone } from '@/lib/admin-orders-copy';
import { href, localeFrom, money, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';

/** Staff orders desk: every order across shops, searched and filtered (read-only). */
export default async function AdminOrders({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const t = adminOrdersCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 254) : '';
  const asked = typeof params.view === 'string' ? params.view : 'all';
  const view = (ADMIN_ORDER_VIEWS as readonly string[]).includes(asked) ? asked : 'all';
  const cursor = typeof params.cursor === 'string' ? params.cursor : undefined;
  const result = await getAdminOrders(token, { q, view, ...(cursor ? { cursor } : {}) })
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const link = (next: Record<string, string>) => {
    const query = new URLSearchParams({ lang: locale, ...next });
    return `/admin/orders?${query.toString()}`;
  };
  const invalidSearch = result.error instanceof AdminApiError && result.error.code === 'invalid';
  return (
    <Shell locale={locale} currentPath="/admin/orders" signedIn>
      <div className="page-heading">
        <div>
          <h1>{t.title}</h1>
          <p>{t.body}</p>
        </div>
      </div>
      <section className="panel">
        <div className="toolbar">
          <form action="/admin/orders" className="search-field" role="search">
            <input type="hidden" name="lang" value={locale} />
            <input type="hidden" name="view" value={view} />
            <MagnifyingGlass aria-hidden="true" size={16} />
            <label htmlFor="admin-order-q" className="sr-only">
              {t.search}
            </label>
            <input
              id="admin-order-q"
              name="q"
              type="search"
              maxLength={254}
              defaultValue={q}
              placeholder={t.search}
              aria-describedby="admin-order-q-hint"
            />
            <button type="submit">{t.searchButton}</button>
          </form>
          <ul className="filter-chips" aria-label={t.status}>
            {ADMIN_ORDER_VIEWS.map((which) => (
              <li key={which}>
                <Link
                  href={link({ view: which, ...(q ? { q } : {}) })}
                  aria-current={which === view ? 'page' : undefined}
                >
                  {t.views[which]}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <p id="admin-order-q-hint" className="panel-note">
          {t.searchHint}
        </p>
      </section>
      {invalidSearch ? (
        <p className="notice error" role="alert">
          {t.invalid}
        </p>
      ) : result.data === undefined ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/orders" />
      ) : result.data.items.length === 0 ? (
        <section className="panel">
          <EmptyState icon={Receipt} title={t.empty} />
        </section>
      ) : (
        <section className="panel" aria-live="polite">
          <div className="table-scroll">
            <table className="data-table data-table--stack">
              <thead>
                <tr>
                  <th scope="col">{t.date}</th>
                  <th scope="col">{t.reference}</th>
                  <th scope="col">{t.shop}</th>
                  <th scope="col">{t.buyer}</th>
                  <th scope="col">{t.status}</th>
                  <th scope="col" className="num">
                    {t.total}
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.data.items.map((row) => (
                  <tr key={row.sellerOrderId}>
                    <td>{orderDate(row.createdAt, locale)}</td>
                    <td data-label={t.reference}>
                      <Link
                        className="mono"
                        href={href(`/admin/orders/${row.sellerOrderId}`, locale)}
                      >
                        {row.sellerOrderId.slice(0, 8)}
                      </Link>
                    </td>
                    <td data-label={t.shop}>
                      <span>
                        {row.seller.name}
                        {row.late && (
                          <CallShop
                            phone={row.seller.phone}
                            order={{ ...row, id: row.sellerOrderId }}
                            origin={
                              process.env['SELLER_WEB_ORIGIN'] ?? 'https://vendeur.atlasdz.shop'
                            }
                            locale={locale}
                          />
                        )}
                      </span>
                    </td>
                    <td data-label={t.buyer}>
                      <span>
                        {row.buyer.name ?? '—'}
                        <br />
                        <small className="muted" dir="ltr">
                          {row.buyer.phone ?? row.buyer.email ?? ''}
                        </small>
                      </span>
                    </td>
                    <td data-label={t.status}>
                      <span className={`badge badge--${statusTone(row.status)}`}>
                        {t.statuses[row.status as keyof typeof t.statuses] ?? row.status}
                      </span>{' '}
                      {row.late && <span className="badge badge--bad">{t.late}</span>}{' '}
                      {!row.live && <span className="badge">{t.test}</span>}
                    </td>
                    <td className="num" data-label={t.total}>
                      <bdi>{money(row.totalMinor, locale)}</bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.data.nextCursor && (
            <p>
              <Link
                className="button secondary small"
                href={link({ view, ...(q ? { q } : {}), cursor: result.data.nextCursor })}
              >
                {t.more}
              </Link>
            </p>
          )}
        </section>
      )}
    </Shell>
  );
}
