import { MonthSchema } from '@atlas/contracts';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AddExpense, ExpenseRow } from '@/components/accounts-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { addMonths, marginPercent, moneyLines } from '@/lib/accounts';
import { getAccounts } from '@/lib/api';
import {
  href,
  intlLocale,
  lang,
  localeFrom,
  localized,
  money,
  withVariant,
  type Locale,
  type SearchParams,
} from '@/lib/i18n';
import { accessToken } from '@/lib/session';

const monthName = (month: string, locale: Locale, style: 'long' | 'short' = 'long') =>
  new Intl.DateTimeFormat(intlLocale(locale), {
    month: style,
    ...(style === 'long' ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));

/** « Bilan » (owner, 2026-12-24): what the shop sold, spent and really earned, month by month. */
export default async function AccountsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const asked = MonthSchema.safeParse(params.month);
  const result = await getAccounts(token, asked.success ? asked.data : undefined)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const a = result.data;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date());
  const day = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(locale), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`));
  const to = (month: string) => href(`/accounts?month=${month}`, locale);
  const margin = a ? marginPercent(a.profitMinor, a.salesMinor) : null;
  const most = Math.max(1, ...(a?.trend ?? []).map((item) => Math.abs(item.profitMinor)));
  // One scale above and below the line: the tallest bar is 110 px.
  const bar = (minor: number) => Math.max(3, Math.round((Math.abs(minor) / most) * 110));
  const lowest = Math.min(0, ...(a?.trend ?? []).map((item) => item.profitMinor));
  const below = lowest < 0;
  return (
    <Shell locale={locale} currentPath="/accounts" signedIn>
      <div className="page-heading">
        <div>
          <h1>{say('Bilan', 'الحصيلة', 'Accounts')}</h1>
          <p>
            {say(
              'Ce que vous vendez, ce que vous dépensez et ce qu’il vous reste vraiment.',
              'ما تبيعه وما تنفقه وما يبقى لك فعلًا.',
              'What you sell, what you spend and what you really keep.',
            )}
          </p>
        </div>
        {a && (
          <div className="heading-actions">
            <Link className="button secondary" href={href('/accounts/costs', locale)}>
              {say('Mes prix d’achat', 'أسعار الشراء', 'My purchase prices')}
            </Link>
            <a className="button secondary" href={`/accounts/export?month=${a.month}`}>
              {say('Exporter (Excel)', 'تصدير (Excel)', 'Export (Excel)')}
            </a>
          </div>
        )}
      </div>
      {!a ? (
        <ServiceState error={result.error} locale={locale} retryPath="/accounts" />
      ) : (
        <div className="accounts">
          <section className="accounts-hero" aria-labelledby="accounts-month">
            <nav aria-label={say('Mois', 'الشهر', 'Month')}>
              <Link href={to(addMonths(a.month, -1))} rel="prev">
                <span aria-hidden="true">‹</span>
                <span className="sr-only">
                  {say('Mois précédent', 'الشهر السابق', 'Previous month')}
                </span>
              </Link>
              <h2 id="accounts-month">{monthName(a.month, locale)}</h2>
              {a.current ? (
                <span />
              ) : (
                <Link href={to(addMonths(a.month, 1))} rel="next">
                  <span aria-hidden="true">›</span>
                  <span className="sr-only">
                    {say('Mois suivant', 'الشهر التالي', 'Next month')}
                  </span>
                </Link>
              )}
            </nav>
            <p>
              {a.profitMinor < 0
                ? say('Perte', 'خسارة', 'Loss')
                : say('Bénéfice', 'الربح', 'Profit')}
              {a.current && say(' à ce jour', ' حتى اليوم', ' so far')}
            </p>
            <strong>{money(a.profitMinor, locale)}</strong>
            <p>
              {margin === null
                ? say(
                    'Pas encore de vente livrée',
                    'لا توجد مبيعات مسلّمة بعد',
                    'No delivered sale yet',
                  )
                : `${say('sur', 'من', 'on')} ${money(a.salesMinor, locale)} ${say('de ventes', 'مبيعات', 'of sales')} · ${margin} %`}
            </p>
          </section>
          {a.missingCostPieces > 0 && (
            <p className="notice warning" role="status">
              {a.missingCostPieces}{' '}
              {say(
                'pièce(s) vendue(s) sans prix d’achat : le bénéfice affiché est trop haut.',
                'قطعة مباعة دون سعر شراء: الربح المعروض أعلى من الحقيقي.',
                'piece(s) sold without a purchase price: the profit shown is too high.',
              )}{' '}
              <Link href={href('/accounts/costs', locale)}>
                {say('Ajouter mes prix d’achat', 'إضافة أسعار الشراء', 'Add my purchase prices')}
              </Link>
            </p>
          )}
          <div className="accounts-grid">
            <section className="panel panel--pad" aria-labelledby="accounts-lines">
              <h2 id="accounts-lines">
                {say(
                  'De vos ventes à votre bénéfice',
                  'من مبيعاتك إلى ربحك',
                  'From sales to profit',
                )}
              </h2>
              <dl className="money-lines">
                {moneyLines(a).map((line) => (
                  <div key={line.key}>
                    <dt>{say(...line.words)}</dt>
                    <dd>
                      <bdi>{money(line.minor, locale)}</bdi>
                    </dd>
                  </div>
                ))}
                <div className="is-total">
                  <dt>{say('Ce qu’il vous reste', 'ما يبقى لك', 'What you keep')}</dt>
                  <dd className={a.profitMinor < 0 ? 'money-loss' : 'money-gain'}>
                    <bdi>{money(a.profitMinor, locale)}</bdi>
                  </dd>
                </div>
              </dl>
              <small className="muted">
                {say(
                  'La livraison payée par vos clients va au transporteur : elle n’est pas comptée.',
                  'ثمن التوصيل الذي يدفعه الزبائن يذهب لشركة التوصيل: لا يُحتسب هنا.',
                  'Delivery paid by customers goes to the carrier: it is not counted.',
                )}
              </small>
            </section>
            <section className="panel panel--pad" aria-labelledby="accounts-trend">
              <h2 id="accounts-trend">
                {say('Bénéfice des 6 derniers mois', 'ربح آخر 6 أشهر', 'Profit, last 6 months')}
              </h2>
              <ol className={`profit-bars${below ? ' has-loss' : ''}`}>
                {a.trend.map((item) => (
                  <li key={item.month}>
                    <Link
                      href={to(item.month)}
                      aria-current={item.month === a.month ? 'true' : undefined}
                      title={money(item.profitMinor, locale)}
                    >
                      <span className="sr-only">
                        {monthName(item.month, locale)} : {money(item.profitMinor, locale)}
                      </span>
                      <span className="profit-bars__up" aria-hidden="true">
                        {item.profitMinor > 0 && <i style={{ height: bar(item.profitMinor) }} />}
                      </span>
                      {below && (
                        <span
                          className="profit-bars__down"
                          style={{ height: bar(lowest) }}
                          aria-hidden="true"
                        >
                          {item.profitMinor < 0 && <i style={{ height: bar(item.profitMinor) }} />}
                        </span>
                      )}
                      <small aria-hidden="true">{monthName(item.month, locale, 'short')}</small>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          </div>
          <dl className="accounts-facts">
            {(
              [
                [
                  say('Commandes livrées', 'طلبات مسلّمة', 'Orders delivered'),
                  String(a.orders),
                  '',
                ],
                [
                  say('Colis non livrés', 'طرود غير مسلّمة', 'Not delivered'),
                  String(a.failedOrders),
                  '',
                ],
                [
                  say('Panier moyen', 'متوسط السلة', 'Average order'),
                  a.orders > 0
                    ? money(Math.round(a.salesMinor / a.orders / 100) * 100, locale)
                    : '—',
                  '',
                ],
                [
                  say('Argent en route', 'أموال في الطريق', 'Money on the way'),
                  money(a.pending.amountMinor, locale),
                  `${a.pending.orders} ${say('commande(s)', 'طلب', 'order(s)')}`,
                ],
                [
                  say('Stock au prix d’achat', 'المخزون بسعر الشراء', 'Stock at purchase price'),
                  money(a.stock.costMinor, locale),
                  a.stock.missingCostOffers > 0
                    ? `${a.stock.missingCostOffers} ${say('produit(s) sans prix', 'منتج دون سعر', 'without a price')}`
                    : '',
                ],
                [
                  say('Stock au prix de vente', 'المخزون بسعر البيع', 'Stock at selling price'),
                  money(a.stock.salesMinor, locale),
                  '',
                ],
              ] as const
            ).map(([label, value, note]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <bdi>{value}</bdi>
                  {note && <small className="muted">{note}</small>}
                </dd>
              </div>
            ))}
          </dl>
          <div className="accounts-grid">
            <section className="panel panel--pad" aria-labelledby="accounts-expenses">
              <h2 id="accounts-expenses">
                {say('Dépenses du mois', 'مصاريف الشهر', 'Expenses this month')}
              </h2>
              {a.freeDeliveryOrders > 0 &&
                !a.expenses.some((item) => item.category === 'DELIVERY') && (
                  <p>
                    {a.freeDeliveryOrders}{' '}
                    {say(
                      'commande(s) en livraison gratuite : ajoutez ce que vous avez payé au transporteur.',
                      'طلب بتوصيل مجاني: أضف ما دفعته لشركة التوصيل.',
                      'order(s) with free delivery: add what you paid the carrier.',
                    )}
                  </p>
                )}
              <AddExpense locale={locale} today={today} />
              {a.expenses.length > 0 && (
                <ul className="plain-list expense-list">
                  {a.expenses.map((item) => (
                    <ExpenseRow key={item.id} item={item} day={day(item.spentOn)} locale={locale} />
                  ))}
                </ul>
              )}
            </section>
            <section className="panel panel--pad" aria-labelledby="accounts-products">
              <h2 id="accounts-products">{say('Vos produits', 'منتجاتك', 'Your products')}</h2>
              {a.products.length === 0 ? (
                <p className="muted">
                  {say(
                    'Aucune vente livrée ce mois-ci.',
                    'لا مبيعات مسلّمة هذا الشهر.',
                    'No delivered sale this month.',
                  )}
                </p>
              ) : (
                <ul className="plain-list expense-list">
                  {a.products.map((item) => {
                    const share =
                      item.profitMinor === null
                        ? null
                        : marginPercent(item.profitMinor, item.salesMinor);
                    return (
                      <li key={item.offerId}>
                        <span>
                          {withVariant(localized(item.title, locale), item.variantLabel)}
                          <small className="muted">
                            {item.pieces} {say('vendu(s)', 'مباع', 'sold')} ·{' '}
                            {money(item.salesMinor, locale)}
                          </small>
                        </span>
                        <span className="expense-list__end">
                          <strong
                            className={
                              item.profitMinor !== null && item.profitMinor < 0
                                ? 'money-loss'
                                : undefined
                            }
                          >
                            {item.profitMinor === null ? '—' : money(item.profitMinor, locale)}
                          </strong>
                          <small className="muted">
                            {share === null
                              ? say('prix d’achat ?', 'سعر الشراء؟', 'purchase price?')
                              : `${share} %`}
                          </small>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </Shell>
  );
}
