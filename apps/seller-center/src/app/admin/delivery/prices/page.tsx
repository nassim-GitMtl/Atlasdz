import { COURIER_WILAYAS } from '@atlas/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { DeliveryTabs } from '@/components/delivery-tabs';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getCourierPriceGrid } from '@/lib/admin';
import { href, lang, localeFrom, money, type SearchParams } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const wilayaParam = (value: unknown, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 58 ? n : fallback;
};

/** Admin › Livraison › Grille des prix: what a customer sees, per courier and commune. */
export default async function DeliveryPrices({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const from = wilayaParam(params.from, 16);
  const to = wilayaParam(params.to, 16);
  const onlyGaps = params.gaps === '1';
  const result = await getCourierPriceGrid(token, from, to)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const grid = result.data;
  const price = (value: number | null, none: string) =>
    value === null ? <span className="muted">{none}</span> : money(value, locale);
  const rows = grid
    ? grid.communes
        .map((commune) => {
          const all = commune.prices.flatMap((p) => {
            const courier = grid.couriers.find((c) => c.id === p.accountId)?.name ?? '';
            return [
              ...(p.homeMinor === null
                ? []
                : [
                    {
                      value: p.homeMinor,
                      label: `${courier} · ${lang(locale, 'domicile', 'منزل', 'home')}`,
                    },
                  ]),
              ...(p.deskMinor === null
                ? []
                : [
                    {
                      value: p.deskMinor,
                      label: `${courier} · ${lang(locale, 'bureau', 'مكتب', 'office')}`,
                    },
                  ]),
            ];
          });
          const cheapest = all.sort((a, b) => a.value - b.value)[0] ?? null;
          return { commune, cheapest };
        })
        .filter((row) => !onlyGaps || row.cheapest === null)
    : [];
  const options = COURIER_WILAYAS.map((name, index) => (
    <option key={name} value={index + 1}>
      {String(index + 1).padStart(2, '0')} · {name}
    </option>
  ));
  return (
    <Shell locale={locale} currentPath="/admin/delivery" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Grille des prix', 'جدول الأسعار', 'Price grid')}</h1>
          <p>
            {lang(
              locale,
              'Ce que voit un client, d’une wilaya d’expédition vers chaque commune : prix du transporteur plus frais Atlas DZ.',
              'ما يراه الزبون، من ولاية الشحن إلى كل بلدية: سعر الناقل زائد رسوم Atlas DZ.',
              'What a customer sees, from a pickup wilaya to each commune: courier price plus the Atlas DZ fee.',
            )}
          </p>
        </div>
        <DeliveryTabs locale={locale} current="prices" />
      </div>
      <form method="get" className="panel panel--pad delivery-filter">
        <input type="hidden" name="lang" value={locale} />
        <label>
          {lang(locale, 'Expédié depuis', 'يُشحن من', 'Shipped from')}
          <select name="from" defaultValue={String(from)}>
            {options}
          </select>
        </label>
        <label>
          {lang(locale, 'Vers la wilaya', 'إلى الولاية', 'To the wilaya')}
          <select name="to" defaultValue={String(to)}>
            {options}
          </select>
        </label>
        <label className="admin-inline__check">
          <input type="checkbox" name="gaps" value="1" defaultChecked={onlyGaps} />
          {lang(
            locale,
            'Seulement les communes non desservies',
            'البلديات غير المخدومة فقط',
            'Unserved communes only',
          )}
        </label>
        <button className="button secondary small" type="submit">
          {lang(locale, 'Afficher', 'عرض', 'Show')}
        </button>
      </form>
      {!grid ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/delivery/prices" />
      ) : grid.couriers.length === 0 ? (
        <section className="panel">
          <p className="panel-empty">
            {lang(
              locale,
              'Aucun transporteur connecté.',
              'لا يوجد ناقل مربوط.',
              'No courier connected.',
            )}
          </p>
        </section>
      ) : (
        <section className="panel">
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label={lang(
              locale,
              'Prix par commune',
              'الأسعار حسب البلدية',
              'Prices per commune',
            )}
          >
            <table className="data-table delivery-grid">
              <thead>
                <tr>
                  <th scope="col">{lang(locale, 'Commune', 'البلدية', 'Commune')}</th>
                  {grid.couriers.flatMap((courier) => [
                    <th scope="col" className="num" key={`${courier.id}-home`}>
                      {courier.name} · {lang(locale, 'domicile', 'منزل', 'home')}
                    </th>,
                    ...(courier.offices
                      ? [
                          <th scope="col" className="num" key={`${courier.id}-desk`}>
                            {courier.name} · {lang(locale, 'bureau', 'مكتب', 'office')}
                          </th>,
                        ]
                      : []),
                  ])}
                  <th scope="col">{lang(locale, 'Le moins cher', 'الأرخص', 'Cheapest')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ commune, cheapest }) => (
                  <tr key={commune.id}>
                    <th scope="row">{commune.name}</th>
                    {grid.couriers.flatMap((courier) => {
                      const p = commune.prices.find((x) => x.accountId === courier.id);
                      return [
                        <td className="num" key={`${courier.id}-home`}>
                          {price(
                            p?.homeMinor ?? null,
                            lang(locale, 'non desservie', 'غير مخدومة', 'not served'),
                          )}
                        </td>,
                        ...(courier.offices
                          ? [
                              <td className="num" key={`${courier.id}-desk`}>
                                {price(
                                  p?.deskMinor ?? null,
                                  lang(locale, 'pas de bureau', 'لا مكتب', 'no office'),
                                )}
                              </td>,
                            ]
                          : []),
                      ];
                    })}
                    <td>
                      {cheapest ? (
                        cheapest.label
                      ) : (
                        <span className="badge badge--bad">
                          {lang(locale, 'Non livrable', 'غير قابل للتوصيل', 'Not deliverable')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted delivery-note">
            {lang(
              locale,
              '« Non desservie » : ce transporteur ne livre pas cette commune et n’est pas proposé. Une commune sans aucun transporteur ne reçoit que la livraison propre des boutiques.',
              '«غير مخدومة»: لا يوصل هذا الناقل إلى هذه البلدية ولا يُعرض. البلدية بلا أي ناقل لا تستقبل إلا توصيل المتاجر الخاص.',
              '“Not served”: this courier does not deliver there and is not offered. A commune with no courier only gets shops’ own delivery.',
            )}
          </p>
        </section>
      )}
    </Shell>
  );
}
