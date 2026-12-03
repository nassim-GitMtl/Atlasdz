import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Statement } from '@atlas/contracts';
import {
  BillingSettingsForm,
  CategoryCommissionForm,
  MarkPaidForm,
  PromotionDecisionForm,
} from '@/components/admin-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getAdminBilling, getCategories } from '@/lib/admin';
import {
  href,
  intlLocale,
  lang,
  localeFrom,
  localized,
  money,
  type Locale,
  type SearchParams,
} from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const KIND = {
  SEARCH: ['Recherche', 'البحث', 'Search'],
  CATEGORY: ['Catégorie', 'الفئة', 'Category'],
  HOME: ['Accueil', 'الرئيسية', 'Home page'],
  SHOP: ['Boutique à la une', 'متجر مميّز', 'Featured shop'],
} as const;

function state(s: Statement, locale: Locale) {
  if (s.status === 'PAID')
    return ['good', `${lang(locale, 'Payé', 'مدفوع', 'Paid')} · ${s.paidMethod ?? ''}`];
  if (s.status === 'OVERDUE')
    return [
      'bad',
      lang(
        locale,
        'En retard · offres en pause',
        'متأخر · العروض متوقفة',
        'Overdue · offers paused',
      ),
    ];
  if (s.status === 'NOTHING_DUE')
    return ['plain', lang(locale, 'Rien à payer', 'لا شيء للدفع', 'Nothing to pay')];
  if (s.status === 'IN_PROGRESS')
    return ['plain', lang(locale, 'Mois en cours', 'الشهر الجاري', 'Month in progress')];
  return ['wait', lang(locale, 'À payer', 'للدفع', 'Due')];
}

/** Admin "Revenus" (approved canvas EDjqPJg5qiN7FN6SWesqmN). */
export default async function Revenue({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const month =
    typeof params.month === 'string' && /^\d{4}-\d{2}$/.test(params.month)
      ? params.month
      : undefined;
  const result = await Promise.all([
    getAdminBilling(token, month),
    getCategories(token).catch(() => ({ items: [] })),
  ])
    .then(([billing, categories]) => ({ billing, categories: categories.items, error: undefined }))
    .catch((error: unknown) => ({ billing: undefined, categories: [], error }));
  const b = result.billing;
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(15);
    d.setUTCMonth(d.getUTCMonth() - i);
    return d.toISOString().slice(0, 7);
  });
  const monthName = (m: string) =>
    new Date(`${m}-15T12:00:00Z`).toLocaleDateString(intlLocale(locale), {
      month: 'long',
      year: 'numeric',
    });
  return (
    <Shell locale={locale} currentPath="/admin/revenue" signedIn local={local}>
      {!b ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/revenue" />
      ) : (
        <div className="revenue-page">
          <div className="page-heading">
            <div>
              <h1>{lang(locale, 'Revenus', 'الإيرادات', 'Revenue')}</h1>
              <p>
                {lang(
                  locale,
                  'Ce que les vendeurs doivent chaque mois, et vos tarifs.',
                  'ما يدين به البائعون كل شهر، وأسعارك.',
                  'What sellers owe each month, and your prices.',
                )}
              </p>
            </div>
            <form method="get" className="admin-inline">
              <input type="hidden" name="lang" value={locale} />
              <label className="admin-inline__check">
                {lang(locale, 'Mois', 'الشهر', 'Month')}
                <select name="month" defaultValue={b.month}>
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {monthName(m)}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button secondary small" type="submit">
                {lang(locale, 'Afficher', 'عرض', 'Show')}
              </button>
            </form>
          </div>
          <div className="revenue-kpis">
            <div className="revenue-kpi revenue-kpi--dark">
              <span>{lang(locale, 'À encaisser', 'للتحصيل', 'To collect')}</span>
              <strong>{money(b.totals.dueMinor, locale)}</strong>
            </div>
            <div className="revenue-kpi">
              <span>{lang(locale, 'Encaissé', 'محصَّل', 'Collected')}</span>
              <strong>{money(b.totals.paidMinor, locale)}</strong>
            </div>
            <div className="revenue-kpi revenue-kpi--warn">
              <span>{lang(locale, 'En retard', 'متأخر', 'Overdue')}</span>
              <strong>
                {b.totals.overdueSellers} {lang(locale, 'vendeurs', 'بائعين', 'sellers')}
              </strong>
            </div>
            <div className="revenue-kpi">
              <span>{lang(locale, 'Ventes livrées', 'مبيعات مُسلَّمة', 'Delivered sales')}</span>
              <strong>{money(b.totals.salesMinor, locale)}</strong>
            </div>
          </div>
          <section className="panel" aria-labelledby="statements">
            <div className="panel-head">
              <h2 id="statements">
                {lang(locale, 'Relevés des vendeurs', 'كشوف البائعين', 'Seller statements')} ·{' '}
                {monthName(b.month)}
              </h2>
              <span>{b.statements.length}</span>
            </div>
            {b.statements.length === 0 ? (
              <p className="panel-empty">
                {lang(locale, 'Rien ce mois-ci.', 'لا شيء هذا الشهر.', 'Nothing this month.')}
              </p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">{lang(locale, 'Vendeur', 'البائع', 'Seller')}</th>
                      <th scope="col" className="num">
                        {lang(locale, 'Commission', 'العمولة', 'Commission')}
                      </th>
                      <th scope="col" className="num">
                        {lang(locale, 'Mises en avant', 'الإبراز', 'Promotions')}
                      </th>
                      <th scope="col" className="num">
                        {lang(locale, 'Formule', 'الباقة', 'Plan')}
                      </th>
                      <th scope="col" className="num">
                        Total
                      </th>
                      <th scope="col">{lang(locale, 'Statut', 'الحالة', 'Status')}</th>
                      <th scope="col">
                        <span className="sr-only">{lang(locale, 'Action', 'إجراء', 'Action')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.statements.map((s) => {
                      const [tone, text] = state(s, locale);
                      return (
                        <tr key={s.statementId ?? s.sellerId}>
                          <td>
                            <strong>{s.sellerName}</strong>
                            {s.reference && <small className="mono"> {s.reference}</small>}
                          </td>
                          <td className="num">{money(s.commissionMinor, locale)}</td>
                          <td className="num">{money(s.promotionsMinor, locale)}</td>
                          <td className="num">{money(s.planMinor, locale)}</td>
                          <td className="num strong">{money(s.totalMinor, locale)}</td>
                          <td>
                            <span className={`badge badge--${tone}`}>{text}</span>
                          </td>
                          <td>
                            {s.statementId && (s.status === 'DUE' || s.status === 'OVERDUE') && (
                              <MarkPaidForm locale={locale} statementId={s.statementId} />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <div className="admin-grid">
            <section className="panel" aria-labelledby="requests">
              <div className="panel-head">
                <h2 id="requests">
                  {lang(locale, 'Demandes à valider', 'طلبات للمراجعة', 'Requests to review')}
                </h2>
                <span>{b.requests.length}</span>
              </div>
              {b.requests.length === 0 ? (
                <p className="panel-empty">{lang(locale, 'Aucune.', 'لا شيء.', 'None.')}</p>
              ) : (
                <ul className="plain-list panel-list">
                  {b.requests.map((p) => (
                    <li key={p.promotionId}>
                      <span>
                        <strong>
                          {p.productTitle ?? lang(locale, KIND.SHOP[0], KIND.SHOP[1], KIND.SHOP[2])}
                        </strong>{' '}
                        · {lang(locale, KIND[p.kind][0], KIND[p.kind][1], KIND[p.kind][2])} ·{' '}
                        {p.days} {lang(locale, 'jours', 'أيام', 'days')}
                        <small>
                          {p.sellerName} · {money(p.priceMinor, locale)}
                        </small>
                      </span>
                      <PromotionDecisionForm locale={locale} promotionId={p.promotionId} />
                    </li>
                  ))}
                </ul>
              )}
              {b.active.length > 0 && (
                <>
                  <div className="panel-head">
                    <h2>{lang(locale, 'En cours', 'جارية', 'Running')}</h2>
                    <span>{b.active.length}</span>
                  </div>
                  <ul className="plain-list panel-list">
                    {b.active.map((p) => (
                      <li key={p.promotionId}>
                        <span>
                          <strong>{p.productTitle ?? p.sellerName}</strong> ·{' '}
                          {lang(locale, KIND[p.kind][0], KIND[p.kind][1], KIND[p.kind][2])}
                          <small>
                            {p.sellerName} · {p.views} {lang(locale, 'vues', 'مشاهدة', 'views')} ·{' '}
                            {p.clicks} {lang(locale, 'clics', 'نقرة', 'clicks')}
                          </small>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            <section className="panel panel--pad" aria-labelledby="prices">
              <h2 id="prices" className="panel-title">
                {lang(locale, 'Tarifs', 'الأسعار', 'Prices')}
              </h2>
              <BillingSettingsForm locale={locale} settings={b.settings} />
            </section>
          </div>
          {result.categories.length > 0 && (
            <section className="panel" aria-labelledby="category-rates">
              <div className="panel-head">
                <h2 id="category-rates">
                  {lang(
                    locale,
                    'Commission par catégorie',
                    'العمولة حسب الفئة',
                    'Commission by category',
                  )}
                </h2>
              </div>
              <ul className="plain-list panel-list">
                {result.categories.map((c) => (
                  <li key={c.id}>
                    <span>{localized(c.title, locale)}</span>
                    <CategoryCommissionForm
                      locale={locale}
                      categoryId={c.id}
                      name={localized(c.title, locale) ?? ''}
                      commissionBps={
                        b.categoryRates.find((r) => r.categoryId === c.id)?.commissionBps ?? null
                      }
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Shell>
  );
}
