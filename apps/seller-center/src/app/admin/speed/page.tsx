import { SPEED_THRESHOLDS, type SpeedReport, type SpeedRow } from '@atlas/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getSpeed } from '@/lib/admin';
import { href, lang, localeFrom, type Locale, type SearchParams } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

type Metric = SpeedRow['metric'];
const COLUMNS: readonly { metric: Metric; label: readonly [string, string, string] }[] = [
  {
    metric: 'LCP',
    label: ['Contenu principal visible', 'ظهور المحتوى الرئيسي', 'Main content shown'],
  },
  { metric: 'INP', label: ['Réaction aux appuis', 'الاستجابة للنقر', 'Response to taps'] },
  { metric: 'CLS', label: ['Stabilité de la page', 'ثبات الصفحة', 'Page stability'] },
  { metric: 'TTFB', label: ['Réponse du serveur', 'استجابة الخادم', 'Server response'] },
];
const PAGES: Record<string, readonly [string, string, string]> = {
  home: ['Accueil', 'الرئيسية', 'Home'],
  search: ['Recherche', 'البحث', 'Search'],
  product: ['Produit', 'المنتج', 'Product'],
  category: ['Catégorie', 'الفئة', 'Category'],
  store: ['Boutique', 'المتجر', 'Shop page'],
  cart: ['Panier', 'السلة', 'Cart'],
  checkout: ['Commande', 'إتمام الطلب', 'Checkout'],
  orders: ['Commandes', 'الطلبات', 'Orders'],
  account: ['Compte', 'الحساب', 'Account'],
  login: ['Connexion', 'تسجيل الدخول', 'Sign-in'],
  products: ['Produits', 'المنتجات', 'Products'],
  offers: ['Offres', 'العروض', 'Offers'],
  'ads-billing': ['Publicité et factures', 'الإعلانات والفواتير', 'Ads and bills'],
  admin: ['Administration', 'الإدارة', 'Admin'],
  other: ['Autres pages', 'صفحات أخرى', 'Other pages'],
};

const format = (metric: Metric, value: number, locale: Locale) =>
  metric === 'CLS'
    ? value.toLocaleString(locale, { maximumFractionDigits: 3 })
    : value >= 1000
      ? `${(value / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} s`
      : `${Math.round(value)} ms`;

function Cell({ row, locale }: { readonly row: SpeedRow | undefined; readonly locale: Locale }) {
  if (!row) return <td className="num">—</td>;
  const [good, poor] = SPEED_THRESHOLDS[row.metric];
  const [tone, text] =
    row.p75 <= good
      ? (['good', lang(locale, 'Bon', 'جيد', 'Good')] as const)
      : row.p75 > poor
        ? (['bad', lang(locale, 'Lent', 'بطيء', 'Slow')] as const)
        : (['wait', lang(locale, 'À améliorer', 'يحتاج تحسينًا', 'Needs work')] as const);
  return (
    <td className="num">
      <span className="speed-cell">
        <strong>{format(row.metric, row.p75, locale)}</strong>
        <span className={`badge badge--${tone}`}>{text}</span>
      </span>
    </td>
  );
}

function AppTable({
  report,
  app,
  device,
  locale,
}: {
  readonly report: SpeedReport;
  readonly app: SpeedRow['app'];
  readonly device: SpeedRow['device'];
  readonly locale: Locale;
}) {
  const rows = report.rows.filter((r) => r.app === app && r.device === device);
  const pages = [...new Set(rows.map((r) => r.page))].sort(
    (a, b) =>
      Math.max(...rows.filter((r) => r.page === b).map((r) => r.samples)) -
      Math.max(...rows.filter((r) => r.page === a).map((r) => r.samples)),
  );
  const id = `speed-${app.toLowerCase()}`;
  const title =
    app === 'SHOP'
      ? lang(locale, 'Boutique en ligne', 'المتجر الإلكتروني', 'Shop')
      : lang(
          locale,
          'Espace vendeur et administration',
          'فضاء البائع والإدارة',
          'Seller Center and admin',
        );
  return (
    <section className="panel" aria-labelledby={id}>
      <div className="panel-head">
        <h2 id={id}>{title}</h2>
      </div>
      {pages.length === 0 ? (
        <p className="panel-empty">
          {lang(
            locale,
            'Pas encore de visites mesurées sur cette période.',
            'لا توجد زيارات مُقاسة في هذه الفترة بعد.',
            'No measured visits in this period yet.',
          )}
        </p>
      ) : (
        <div className="table-scroll" tabIndex={0} role="region" aria-labelledby={id}>
          <table className="data-table speed-table">
            <thead>
              <tr>
                <th scope="col">{lang(locale, 'Page', 'الصفحة', 'Page')}</th>
                <th scope="col" className="num">
                  {lang(locale, 'Visites', 'الزيارات', 'Visits')}
                </th>
                {COLUMNS.map((c) => (
                  <th scope="col" className="num" key={c.metric}>
                    {lang(locale, ...c.label)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pages.map((page) => {
                const of = (metric: Metric) =>
                  rows.find((r) => r.page === page && r.metric === metric);
                const visits = Math.max(
                  ...rows.filter((r) => r.page === page).map((r) => r.samples),
                );
                const name = PAGES[page] ?? PAGES.other;
                return (
                  <tr key={page}>
                    <th scope="row">{name ? lang(locale, ...name) : page}</th>
                    <td className="num">{visits.toLocaleString(locale)}</td>
                    {COLUMNS.map((c) => (
                      <Cell key={c.metric} row={of(c.metric)} locale={locale} />
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Admin > Vitesse: how fast pages really are on visitors' phones and computers. */
export default async function Speed({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const days = params.days === '1' ? 1 : params.days === '28' ? 28 : 7;
  const device = params.device === 'COMPUTER' ? 'COMPUTER' : 'PHONE';
  const result = await getSpeed(token, days)
    .then((report) => ({ report, error: undefined }))
    .catch((error: unknown) => ({ report: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/admin/speed" signedIn local={local}>
      <div className="speed-page">
        <div className="page-heading">
          <div>
            <h1>{lang(locale, 'Vitesse réelle', 'السرعة الفعلية', 'Real speed')}</h1>
            <p className="muted">
              {lang(
                locale,
                'Mesurée sur les téléphones et ordinateurs des visiteurs. Chaque chiffre : 75 % des visites sont à ce temps ou mieux.',
                'مُقاسة على هواتف وحواسيب الزوار. كل رقم: 75٪ من الزيارات بهذا الوقت أو أفضل.',
                "Measured on visitors' phones and computers. Each figure: 75% of visits are at this time or better.",
              )}
            </p>
          </div>
          <form method="get" className="admin-inline">
            <input type="hidden" name="lang" value={locale} />
            <label className="admin-inline__check">
              {lang(locale, 'Appareil', 'الجهاز', 'Device')}
              <select name="device" defaultValue={device}>
                <option value="PHONE">{lang(locale, 'Téléphones', 'الهواتف', 'Phones')}</option>
                <option value="COMPUTER">
                  {lang(locale, 'Ordinateurs', 'الحواسيب', 'Computers')}
                </option>
              </select>
            </label>
            <label className="admin-inline__check">
              {lang(locale, 'Période', 'الفترة', 'Period')}
              <select name="days" defaultValue={String(days)}>
                <option value="1">{lang(locale, "Aujourd'hui", 'اليوم', 'Today')}</option>
                <option value="7">
                  {lang(locale, '7 derniers jours', 'آخر 7 أيام', 'Last 7 days')}
                </option>
                <option value="28">
                  {lang(locale, '28 derniers jours', 'آخر 28 يومًا', 'Last 28 days')}
                </option>
              </select>
            </label>
            <button className="button secondary small" type="submit">
              {lang(locale, 'Afficher', 'عرض', 'Show')}
            </button>
          </form>
        </div>
        {result.report ? (
          <>
            <AppTable report={result.report} app="SHOP" device={device} locale={locale} />
            <AppTable report={result.report} app="SELLER" device={device} locale={locale} />
            <p className="muted speed-goals">
              {lang(
                locale,
                'Objectifs de Google pour un « Bon » : contenu principal en 2,5 s, réaction en 0,2 s, stabilité 0,1, serveur en 0,8 s.',
                'أهداف Google لتقييم «جيد»: المحتوى الرئيسي خلال 2.5 ث، الاستجابة خلال 0.2 ث، الثبات 0.1، الخادم خلال 0.8 ث.',
                'Google’s targets for “Good”: main content in 2.5 s, response in 0.2 s, stability 0.1, server in 0.8 s.',
              )}
            </p>
          </>
        ) : (
          <ServiceState error={result.error} locale={locale} retryPath="/admin/speed" />
        )}
      </div>
    </Shell>
  );
}
