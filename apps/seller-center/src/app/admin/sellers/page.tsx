import { CaretRight, IdentificationCard, MagnifyingGlass } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState, StatusBadge } from '@/components/status-badge';
import { getSellers, getSellerPerformance, type AdminSeller } from '@/lib/admin';
import { PerformanceTable } from '@/components/performance-table';
import { performanceCopy } from '@/lib/performance-copy';
import { accountsCopy } from '@/lib/accounts-copy';
import { statusLabel } from '@/lib/status-labels';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

const PAGE = 25;
const STATUSES = ['APPROVED', 'PENDING_REVIEW', 'SUSPENDED', 'REJECTED', 'CLOSED'] as const;
const param = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');
const statusOf = (seller: AdminSeller) => (seller.closedAt ? 'CLOSED' : seller.status);
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Every shop: search, filter by status, 25 per page, with its last 90 days and alerts. */
export default async function AdminSellers({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const t = accountsCopy[locale];
  const p = performanceCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const [result, performance] = await Promise.all([
    getSellers(token)
      .then((data) => ({ items: data.items, error: undefined }))
      .catch((error: unknown) => ({ items: undefined, error })),
    getSellerPerformance(token).catch(() => null),
  ]);
  const search = param(query.q).trim().slice(0, 80);
  const status = (STATUSES as readonly string[]).includes(param(query.status))
    ? param(query.status)
    : '';
  const sort =
    param(query.sort) === 'name' || param(query.sort) === 'recent' ? param(query.sort) : 'alerts';
  const stats = new Map(performance?.items.map((item) => [item.sellerId, item]));
  const all = result.items ?? [];
  const matching = all.filter(
    (seller) => search === '' || plain(`${seller.name} ${seller.slug}`).includes(plain(search)),
  );
  const counts = Object.fromEntries(
    STATUSES.map((code) => [code, matching.filter((s) => statusOf(s) === code).length]),
  );
  const alerts = (seller: AdminSeller) => stats.get(seller.sellerId)?.flags.length ?? 0;
  const rows = matching
    .filter((seller) => status === '' || statusOf(seller) === status)
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : sort === 'recent'
          ? b.createdAt.localeCompare(a.createdAt)
          : alerts(b) - alerts(a) || b.orders - a.orders || a.name.localeCompare(b.name),
    );
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(param(query.page), 10) || 1));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const link = (change: Record<string, string>) => {
    const next = new URLSearchParams({
      ...(search ? { q: search } : {}),
      ...(status ? { status } : {}),
      ...(sort !== 'alerts' ? { sort } : {}),
      ...change,
    });
    for (const [key, value] of [...next.entries()]) if (value === '') next.delete(key);
    const rest = next.toString();
    return `${href('/admin/sellers', locale)}${rest ? `&${rest}` : ''}`;
  };
  const percent = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)} %`);
  return (
    <Shell locale={locale} currentPath="/admin/sellers" signedIn>
      <div className="page-heading">
        <div>
          <h1>
            {t.sellers}
            {result.items && <span className="page-count">{all.length}</span>}
          </h1>
          <p>{t.sellersBody}</p>
        </div>
      </div>
      {result.items ? (
        <section className="panel" aria-label={t.sellers}>
          <div className="toolbar">
            <form action="/admin/sellers" method="get" role="search" className="search-field">
              <input type="hidden" name="lang" value={locale} />
              {status && <input type="hidden" name="status" value={status} />}
              {sort !== 'alerts' && <input type="hidden" name="sort" value={sort} />}
              <MagnifyingGlass aria-hidden="true" size={16} />
              <label htmlFor="seller-search" className="sr-only">
                {lang(locale, 'Rechercher une boutique', 'البحث عن متجر', 'Search a shop')}
              </label>
              <input
                id="seller-search"
                name="q"
                type="search"
                maxLength={80}
                defaultValue={search}
                placeholder={lang(
                  locale,
                  'Nom ou adresse de la boutique',
                  'اسم المتجر أو عنوانه',
                  'Shop name or address',
                )}
              />
              <button type="submit">{lang(locale, 'Chercher', 'بحث', 'Search')}</button>
            </form>
            <ul className="filter-chips" aria-label={t.status}>
              <li>
                <Link
                  href={link({ status: '', page: '' })}
                  aria-current={status === '' ? 'true' : undefined}
                >
                  {lang(locale, 'Toutes', 'الكل', 'All')} <span>{matching.length}</span>
                </Link>
              </li>
              {STATUSES.filter((code) => counts[code] || status === code).map((code) => (
                <li key={code}>
                  <Link
                    href={link({ status: code, page: '' })}
                    aria-current={status === code ? 'true' : undefined}
                  >
                    {code === 'CLOSED' ? t.closed : statusLabel(code, locale).label}{' '}
                    <span>{counts[code]}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <nav className="segmented end" aria-label={lang(locale, 'Trier', 'ترتيب', 'Sort')}>
              {(['alerts', 'recent', 'name'] as const).map((key) => (
                <Link
                  key={key}
                  href={link({ sort: key === 'alerts' ? '' : key, page: '' })}
                  aria-current={sort === key ? 'page' : undefined}
                >
                  {key === 'alerts'
                    ? lang(locale, 'Alertes', 'التنبيهات', 'Alerts')
                    : key === 'recent'
                      ? lang(locale, 'Récentes', 'الأحدث', 'Newest')
                      : lang(locale, 'Nom', 'الاسم', 'Name')}
                </Link>
              ))}
            </nav>
          </div>
          {shown.length === 0 ? (
            <EmptyState
              icon={IdentificationCard}
              title={lang(locale, 'Aucune boutique.', 'لا توجد متاجر.', 'No shops.')}
            />
          ) : (
            <div className="table-scroll">
              <table className="data-table data-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{lang(locale, 'Boutique', 'المتجر', 'Shop')}</th>
                    <th scope="col">{t.status}</th>
                    <th scope="col" className="num">
                      {t.offers}
                    </th>
                    <th scope="col" className="num">
                      {t.orders}
                    </th>
                    <th scope="col" className="num">
                      {p.acceptance}
                    </th>
                    <th scope="col" className="num">
                      {p.rating}
                    </th>
                    <th scope="col">{p.alerts}</th>
                    <th scope="col">
                      <span className="sr-only">{t.open}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((seller) => {
                    const stat = stats.get(seller.sellerId);
                    return (
                      <tr key={seller.sellerId}>
                        <td>
                          <span className="entity">
                            <span className="entity-mark" aria-hidden="true">
                              {seller.name.slice(0, 1).toUpperCase()}
                            </span>
                            <span>
                              <strong>{seller.name}</strong>
                              <small className="row-ref">/{seller.slug}</small>
                            </span>
                          </span>
                        </td>
                        <td data-label={t.status}>
                          {seller.closedAt ? (
                            <span className="badge badge--bad">{t.closed}</span>
                          ) : (
                            <StatusBadge code={seller.status} locale={locale} />
                          )}
                        </td>
                        <td className="num" data-label={t.offers}>
                          {seller.approvedOffers}
                        </td>
                        <td className="num" data-label={t.orders}>
                          {seller.orders}
                        </td>
                        <td className="num" data-label={p.acceptance}>
                          {percent(stat?.acceptanceRate ?? null)}
                        </td>
                        <td className="num" data-label={p.rating}>
                          {stat?.rating == null ? '—' : stat.rating.toFixed(1)}
                        </td>
                        <td data-label={p.alerts}>
                          {stat && stat.flags.length > 0 ? (
                            stat.flags.map((flag) => (
                              <span key={flag} className="alert-chip">
                                {p.flags[flag]}
                              </span>
                            ))
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="end">
                          <Link
                            className="row-open"
                            href={href(`/admin/sellers/${seller.sellerId}`, locale)}
                            aria-label={`${t.open} · ${seller.name}`}
                          >
                            {t.open}
                            <CaretRight aria-hidden="true" size={14} weight="bold" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="pager">
            <span>
              {rows.length === 0
                ? '0'
                : `${(page - 1) * PAGE + 1}–${Math.min(page * PAGE, rows.length)} / ${rows.length}`}
            </span>
            <nav aria-label={lang(locale, 'Pages', 'الصفحات', 'Pages')}>
              <Link
                className="button secondary small"
                href={link({ page: String(page - 1) })}
                aria-disabled={page <= 1 ? 'true' : undefined}
                tabIndex={page <= 1 ? -1 : undefined}
              >
                {lang(locale, 'Précédent', 'السابق', 'Previous')}
              </Link>
              <Link
                className="button secondary small"
                href={link({ page: String(page + 1) })}
                aria-disabled={page >= pages ? 'true' : undefined}
                tabIndex={page >= pages ? -1 : undefined}
              >
                {lang(locale, 'Suivant', 'التالي', 'Next')}
              </Link>
            </nav>
          </div>
        </section>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/sellers" />
      )}
      {performance && performance.items.length > 0 && (
        <section className="panel" aria-labelledby="performance">
          <div className="panel-head">
            <h2 id="performance">{p.title}</h2>
          </div>
          <p className="panel-note">{p.body}</p>
          <PerformanceTable items={performance.items} locale={locale} />
        </section>
      )}
    </Shell>
  );
}
