import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { PlaceLimitsForm } from '@/components/admin-forms';
import { RevenueTabs } from '@/components/revenue-tabs';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getPlaces, getRevenueReport } from '@/lib/admin';
import { href, intlLocale, lang, localeFrom, localized, type SearchParams } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const PLACES = [
  ['SEARCH', ['Recherche', 'البحث', 'Search'], ['2 par recherche', '2 لكل بحث', '2 per search']],
  [
    'CATEGORY',
    ['Catégorie', 'الفئة', 'Category'],
    ['2 par page de catégorie', '2 لكل صفحة فئة', '2 per category page'],
  ],
  ['HOME', ['Accueil', 'الرئيسية', 'Home page'], ['6 au hasard', '6 عشوائيًا', '6 at random']],
  [
    'PRODUCT',
    ['Produits similaires', 'منتجات مشابهة', 'Similar products'],
    ['3 par fiche produit', '3 لكل صفحة منتج', '3 per product page'],
  ],
  ['CART', ['Panier', 'السلة', 'Cart'], ['4 par panier', '4 لكل سلة', '4 per cart']],
  [
    'BANNER',
    ['Bannière de catégorie', 'لافتة الفئة', 'Category banner'],
    ['1 en haut de la catégorie', '1 أعلى الفئة', '1 at the top of the category'],
  ],
  [
    'SHOP',
    ['Boutique à la une', 'متجر مميّز', 'Featured shop'],
    [
      'jusqu’à 6 en haut de l’accueil',
      'حتى 6 أعلى الرئيسية',
      'up to 6 at the top of the home page',
    ],
  ],
] as const;
const PER_CATEGORY = new Set(['CATEGORY', 'PRODUCT', 'BANNER']);
const STATUS = {
  ACTIVE: ['En cours', 'جارية', 'Running'],
  SCHEDULED: ['Prévue', 'مبرمجة', 'Planned'],
  REQUESTED: ['À valider', 'للمراجعة', 'To review'],
} as const;

/** Admin > Revenus > Places et calendrier (approved canvas N4YeoSeMT77SwJbGX7eade). */
export default async function Places({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await Promise.all([getPlaces(token), getRevenueReport(token, 6)])
    .then(([places, report]) => ({ places, report, error: undefined }))
    .catch((error: unknown) => ({ places: undefined, report: undefined, error }));
  const pick = (t: readonly [string, string, string]) => lang(locale, t[0], t[1], t[2]);
  const week = (day: string) => {
    const start = new Date(`${day}T12:00:00Z`);
    const end = new Date(start.getTime() + 6 * 86_400_000);
    const f = (d: Date) =>
      d.toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'short' });
    return `${f(start)} – ${f(end)}`;
  };
  return (
    <Shell locale={locale} currentPath="/admin/revenue" signedIn local={local}>
      <div className="revenue-page">
        <div className="page-heading">
          <div>
            <h1>{lang(locale, 'Revenus', 'الإيرادات', 'Revenue')}</h1>
            <RevenueTabs locale={locale} current="places" />
          </div>
        </div>
        {!result.places || !result.report ? (
          <ServiceState error={result.error} locale={locale} retryPath="/admin/revenue/places" />
        ) : (
          <>
            <section className="panel panel--pad" aria-labelledby="limits">
              <h2 id="limits" className="panel-title">
                {lang(locale, 'Limites des places', 'حدود المواضع', 'Place limits')}
              </h2>
              <p className="muted">
                {lang(
                  locale,
                  'Combien de mises en avant chaque place accepte à la fois (en attente, prévues ou en cours).',
                  'كم إبرازًا يقبل كل موضع في الوقت نفسه (منتظرة أو مبرمجة أو جارية).',
                  'How many promotions each place takes at once (waiting, planned or running).',
                )}
              </p>
              <PlaceLimitsForm
                locale={locale}
                rows={PLACES.map(([kind, name, shown]) => {
                  const stat = result.report?.places.find((p) => p.kind === kind);
                  return {
                    kind,
                    name: pick(name),
                    limit: result.places?.limits[kind] ?? null,
                    scope: PER_CATEGORY.has(kind)
                      ? lang(locale, 'par catégorie', 'لكل فئة', 'per category')
                      : kind === 'SEARCH'
                        ? '—'
                        : lang(locale, 'au total', 'إجمالًا', 'in total'),
                    taken: String(stat?.taken ?? 0),
                    shown: pick(shown),
                  };
                })}
              />
            </section>

            <section className="panel" aria-labelledby="calendar">
              <div className="panel-head">
                <h2 id="calendar">
                  {lang(
                    locale,
                    'Calendrier des bannières de catégorie',
                    'تقويم لافتات الفئات',
                    'Category banner calendar',
                  )}
                </h2>
                <ul className="banner-calendar__legend">
                  <li>
                    <span className="is-active" aria-hidden="true" />
                    {pick(STATUS.ACTIVE)}
                  </li>
                  <li>
                    <span className="is-scheduled" aria-hidden="true" />
                    {pick(STATUS.SCHEDULED)}
                  </li>
                  <li>
                    <span className="is-requested" aria-hidden="true" />
                    {pick(STATUS.REQUESTED)}
                  </li>
                </ul>
              </div>
              <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="calendar">
                <table className="banner-calendar">
                  <thead>
                    <tr>
                      <th scope="col">{lang(locale, 'Catégorie', 'الفئة', 'Category')}</th>
                      {result.places.weeks.map((w) => (
                        <th scope="col" key={w}>
                          {week(w)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.places.banners.map((row) => (
                      <tr key={row.categoryId}>
                        <th scope="row">{localized(row.category, locale)}</th>
                        {row.cells.map((cell, i) => (
                          <td key={result.places?.weeks[i]}>
                            {cell ? (
                              <Link
                                className={`banner-calendar__cell is-${cell.status.toLowerCase()}`}
                                href={href(`/admin/sellers/${cell.sellerId}`, locale)}
                                title={pick(STATUS[cell.status as keyof typeof STATUS])}
                              >
                                {cell.sellerName}
                                <span className="sr-only">
                                  {' '}
                                  · {pick(STATUS[cell.status as keyof typeof STATUS])}
                                </span>
                              </Link>
                            ) : (
                              <span className="banner-calendar__free">
                                {lang(locale, 'Libre', 'شاغر', 'Free')}
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}
