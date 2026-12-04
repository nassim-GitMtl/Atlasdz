import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { RevenueChart } from '@/components/revenue-chart';
import { RevenueTabs } from '@/components/revenue-tabs';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getRevenueReport } from '@/lib/admin';
import { href, lang, localeFrom, money, type SearchParams } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const PLACE = {
  SEARCH: ['Recherche', 'البحث', 'Search'],
  CATEGORY: ['Catégorie', 'الفئة', 'Category'],
  HOME: ['Accueil', 'الرئيسية', 'Home page'],
  PRODUCT: ['Produits similaires', 'منتجات مشابهة', 'Similar products'],
  CART: ['Panier', 'السلة', 'Cart'],
  BANNER: ['Bannière de catégorie', 'لافتة الفئة', 'Category banner'],
  SHOP: ['Boutique à la une', 'متجر مميّز', 'Featured shop'],
} as const;

/** Admin > Revenus > Rapports (approved canvas N4YeoSeMT77SwJbGX7eade). */
export default async function Reports({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const months = params.months === '12' ? 12 : 6;
  const result = await getRevenueReport(token, months)
    .then((report) => ({ report, error: undefined }))
    .catch((error: unknown) => ({ report: undefined, error }));
  const r = result.report;
  const pick = (t: readonly [string, string, string]) => lang(locale, t[0], t[1], t[2]);
  const sum = (key: 'commissionMinor' | 'promotionsMinor' | 'planMinor') =>
    r ? r.months.reduce((total, m) => total + m[key], 0) : 0;
  const current = r?.months.at(-1);
  const previous = r?.months.at(-2);
  const totalOf = (m: NonNullable<typeof current>) =>
    m.commissionMinor + m.promotionsMinor + m.planMinor;
  const change =
    current && previous && totalOf(previous) > 0
      ? Math.round(((totalOf(current) - totalOf(previous)) / totalOf(previous)) * 100)
      : null;
  return (
    <Shell locale={locale} currentPath="/admin/revenue" signedIn local={local}>
      <div className="revenue-page">
        <div className="page-heading">
          <div>
            <h1>{lang(locale, 'Revenus', 'الإيرادات', 'Revenue')}</h1>
            <RevenueTabs locale={locale} current="reports" />
          </div>
          <form method="get" className="admin-inline">
            <input type="hidden" name="lang" value={locale} />
            <label className="admin-inline__check">
              {lang(locale, 'Période', 'الفترة', 'Period')}
              <select name="months" defaultValue={String(months)}>
                <option value="6">
                  {lang(locale, '6 derniers mois', 'آخر 6 أشهر', 'Last 6 months')}
                </option>
                <option value="12">
                  {lang(locale, '12 derniers mois', 'آخر 12 شهرًا', 'Last 12 months')}
                </option>
              </select>
            </label>
            <button className="button secondary small" type="submit">
              {lang(locale, 'Afficher', 'عرض', 'Show')}
            </button>
            <a
              className="button secondary small"
              href={`/admin/revenue/reports/export?months=${months}`}
              download
            >
              {lang(locale, 'Exporter (CSV)', 'تصدير CSV', 'Export (CSV)')}
            </a>
          </form>
        </div>
        {!r ? (
          <ServiceState error={result.error} locale={locale} retryPath="/admin/revenue/reports" />
        ) : (
          <>
            <div className="revenue-kpis">
              <div className="revenue-kpi">
                <span>
                  {lang(
                    locale,
                    `Revenus · ${months} mois`,
                    `الإيرادات · ${months} أشهر`,
                    `Revenue · ${months} months`,
                  )}
                </span>
                <strong>
                  {money(
                    sum('commissionMinor') + sum('promotionsMinor') + sum('planMinor'),
                    locale,
                  )}
                </strong>
                <small>
                  {lang(locale, 'Commission', 'العمولة', 'Commission')}{' '}
                  {money(sum('commissionMinor'), locale)} ·{' '}
                  {lang(locale, 'Pub', 'الإعلانات', 'Ads')} {money(sum('promotionsMinor'), locale)}{' '}
                  · Pro {money(sum('planMinor'), locale)}
                </small>
              </div>
              <div className="revenue-kpi">
                <span>
                  {lang(
                    locale,
                    'Ce mois (estimation)',
                    'هذا الشهر (تقدير)',
                    'This month (estimate)',
                  )}
                </span>
                <strong>{current ? money(totalOf(current), locale) : '—'}</strong>
                <small>
                  {change === null
                    ? lang(
                        locale,
                        'Pas de mois précédent à comparer',
                        'لا شهر سابق للمقارنة',
                        'No previous month to compare',
                      )
                    : lang(
                        locale,
                        `${change >= 0 ? '+' : ''}${change} % sur le mois précédent`,
                        `${change >= 0 ? '+' : ''}${change} % مقارنة بالشهر السابق`,
                        `${change >= 0 ? '+' : ''}${change} % on the previous month`,
                      )}
                </small>
              </div>
              <div className="revenue-kpi">
                <span>
                  {lang(
                    locale,
                    'Crédit pub détenu par les vendeurs',
                    'رصيد إعلاني لدى البائعين',
                    'Ad credit held by sellers',
                  )}
                </span>
                <strong>{money(r.creditHeldMinor, locale)}</strong>
                <small>
                  {lang(
                    locale,
                    'Payé d’avance, pas encore dépensé',
                    'مدفوع مسبقًا ولم يُنفق بعد',
                    'Paid in advance, not spent yet',
                  )}
                </small>
              </div>
            </div>

            <section className="panel panel--pad" aria-labelledby="by-month">
              <h2 id="by-month" className="panel-title">
                {lang(locale, 'Revenus par mois', 'الإيرادات حسب الشهر', 'Revenue by month')}
              </h2>
              <p className="muted">
                {lang(
                  locale,
                  'Relevés clos ; le mois en cours est une estimation (barre plus claire).',
                  'كشوف مغلقة؛ الشهر الجاري تقدير (عمود أفتح).',
                  'Closed statements; the current month is an estimate (lighter bar).',
                )}
              </p>
              <RevenueChart months={r.months} locale={locale} />
            </section>

            <section className="panel" aria-labelledby="places">
              <div className="panel-head">
                <h2 id="places">
                  {lang(
                    locale,
                    'Places : remplissage et résultats · ce mois',
                    'المواضع: الامتلاء والنتائج · هذا الشهر',
                    'Places: fill and results · this month',
                  )}
                </h2>
                <Link href={href('/admin/revenue/places', locale)}>
                  {lang(locale, 'Changer les limites', 'تغيير الحدود', 'Change limits')}
                </Link>
              </div>
              <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="places">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">{lang(locale, 'Place', 'الموضع', 'Place')}</th>
                      <th scope="col">{lang(locale, 'Remplissage', 'الامتلاء', 'Fill')}</th>
                      <th scope="col" className="num">
                        {lang(locale, 'Vues', 'مشاهدات', 'Views')}
                      </th>
                      <th scope="col" className="num">
                        {lang(locale, 'Clics', 'نقرات', 'Clicks')}
                      </th>
                      <th scope="col" className="num">
                        {lang(locale, 'Taux', 'النسبة', 'Rate')}
                      </th>
                      <th scope="col" className="num">
                        {lang(locale, 'Commandes', 'طلبات', 'Orders')}
                      </th>
                      <th scope="col" className="num">
                        {lang(locale, 'Revenus', 'الإيرادات', 'Revenue')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.places.map((p) => {
                      const fill = p.capacity
                        ? Math.min(100, Math.round((p.taken / p.capacity) * 100))
                        : null;
                      return (
                        <tr key={p.kind}>
                          <th scope="row">{pick(PLACE[p.kind])}</th>
                          <td>
                            <span className="place-fill">
                              <span className="place-fill__bar" aria-hidden="true">
                                <span style={{ width: `${fill ?? 0}%` }} />
                              </span>
                              <span>
                                {p.capacity === null
                                  ? `${p.taken} · ${lang(locale, 'sans limite', 'بلا حد', 'no limit')}`
                                  : `${p.taken} / ${p.capacity}${p.perCategory ? ` (${p.limit} ${lang(locale, 'par catégorie', 'لكل فئة', 'per category')})` : ''} · ${fill} %`}
                              </span>
                            </span>
                          </td>
                          <td className="num">{p.views}</td>
                          <td className="num">{p.clicks}</td>
                          <td className="num">
                            {p.views > 0
                              ? `${((p.clicks / p.views) * 100).toFixed(1).replace('.', ',')} %`
                              : '—'}
                          </td>
                          <td className="num">{p.orders}</td>
                          <td className="num strong">{money(p.revenueMinor, locale)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel" aria-labelledby="top">
              <div className="panel-head">
                <h2 id="top">
                  {lang(
                    locale,
                    `Meilleurs annonceurs · ${months} mois`,
                    `أفضل المعلنين · ${months} أشهر`,
                    `Top advertisers · ${months} months`,
                  )}
                </h2>
              </div>
              {r.top.length === 0 ? (
                <p className="panel-empty">
                  {lang(
                    locale,
                    'Aucune mise en avant payée sur la période.',
                    'لا إبراز مدفوع في هذه الفترة.',
                    'No paid promotion in this period.',
                  )}
                </p>
              ) : (
                <ol className="plain-list top-advertisers">
                  {r.top.map((t, i) => (
                    <li key={t.sellerId}>
                      <span className="top-advertisers__rank">{i + 1}</span>
                      <Link href={href(`/admin/sellers/${t.sellerId}`, locale)}>{t.name}</Link>
                      <span>
                        <small>{lang(locale, 'Dépensé', 'المُنفق', 'Spent')}</small>
                        {money(t.spentMinor, locale)}
                      </span>
                      <span>
                        <small>{lang(locale, 'Commandes', 'طلبات', 'Orders')}</small>
                        {t.orders}
                      </span>
                      <span>
                        <small>{lang(locale, 'Ventes', 'مبيعات', 'Sales')}</small>
                        {money(t.salesMinor, locale)}
                      </span>
                      <span className={`badge badge--${t.plan === 'PRO' ? 'good' : 'plain'}`}>
                        {t.plan === 'PRO' ? 'Pro' : lang(locale, 'Gratuite', 'مجانية', 'Free')}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}
