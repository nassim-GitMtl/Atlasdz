import { SubscriptionDecisionForm } from '@/components/seller-terms-forms';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Promotion, Statement } from '@atlas/contracts';
import {
  BillingSettingsForm,
  AdTopupDecisionForm,
  CategoryCommissionForm,
  MarkPaidForm,
  PromotionDecisionForm,
  StopPromotionForm,
} from '@/components/admin-forms';
import { RevenueTabs } from '@/components/revenue-tabs';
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
  PRODUCT: ['Produits similaires', 'منتجات مشابهة', 'Similar products'],
  CART: ['Panier', 'السلة', 'Cart'],
  BANNER: ['Bannière de catégorie', 'لافتة الفئة', 'Category banner'],
} as const;

/** Why shoppers don't see a promotion now (approved canvas 3aACCQeZwK9xED3GoxDK39). */
const NOT_SHOWN = {
  NO_STOCK: [
    'Aucun produit disponible : la boutique est cachée de « Boutiques à la une » tant qu’elle n’a pas de stock.',
    'لا يوجد منتج متوفر: المتجر مخفي من «متاجر مميّزة» حتى يتوفر مخزون.',
    'No product in stock: the shop is hidden from “Featured shops” until it has stock.',
  ],
  PRODUCT_UNAVAILABLE: [
    'Produit indisponible (stock épuisé ou retiré) : la mise en avant n’est pas montrée.',
    'المنتج غير متوفر (نفد أو سُحب): لا يظهر الإبراز.',
    'Product unavailable (sold out or removed): the promotion is not shown.',
  ],
  SHOP_PAUSED: [
    'Boutique en pause pour impayé : rien n’est montré.',
    'المتجر متوقف بسبب عدم الدفع: لا يظهر شيء.',
    'Shop paused for an unpaid statement: nothing is shown.',
  ],
  SHOP_HOLIDAY: [
    'Boutique en congé : rien n’est montré jusqu’à son retour.',
    'المتجر في عطلة: لا يظهر شيء حتى عودته.',
    'Shop on holiday: nothing is shown until it returns.',
  ],
  SHOP_NOT_APPROVED: [
    'Boutique non validée ou suspendue : rien n’est montré.',
    'المتجر غير مقبول أو معلّق: لا يظهر شيء.',
    'Shop not approved or suspended: nothing is shown.',
  ],
} as const;

const TABS = ['requests', 'active', 'ended'] as const;
type Tab = (typeof TABS)[number];
const FILTERS = ['all', 'DUE', 'OVERDUE', 'PAID'] as const;
type Filter = (typeof FILTERS)[number];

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

/** The public shop's address, when configured: "Voir dans la boutique" links need it. */
function shopOrigin(): string | null {
  const raw = process.env['CUSTOMER_WEB_ORIGIN'];
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch {
    return null;
  }
}

const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** Admin "Revenus" (approved canvases EDjqPJg5qiN7FN6SWesqmN and 3aACCQeZwK9xED3GoxDK39). */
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
  const day = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'short' })
      : '—';
  const say = (t: readonly [string, string, string]) => lang(locale, t[0], t[1], t[2]);
  const shop = shopOrigin();

  if (!b)
    return (
      <Shell locale={locale} currentPath="/admin/revenue" signedIn local={local}>
        <ServiceState error={result.error} locale={locale} retryPath="/admin/revenue" />
      </Shell>
    );

  const lists: Record<Tab, readonly Promotion[]> = {
    requests: b.requests,
    active: b.active,
    ended: b.ended,
  };
  const tab: Tab = TABS.includes(params.promos as Tab)
    ? (params.promos as Tab)
    : b.requests.length > 0
      ? 'requests'
      : 'active';
  const filter: Filter = FILTERS.includes(params.status as Filter)
    ? (params.status as Filter)
    : 'all';
  const sellerQuery = typeof params.seller === 'string' ? params.seller.trim().slice(0, 100) : '';
  const link = (change: Record<string, string>) => {
    const q = new URLSearchParams({ lang: locale });
    if (month) q.set('month', month);
    q.set('promos', tab);
    if (filter !== 'all') q.set('status', filter);
    if (sellerQuery) q.set('seller', sellerQuery);
    for (const [key, value] of Object.entries(change))
      if (value) q.set(key, value);
      else q.delete(key);
    return `/admin/revenue?${q.toString()}`;
  };
  const matching = b.statements.filter(
    (s) => !sellerQuery || fold(s.sellerName).includes(fold(sellerQuery)),
  );
  const shown = matching.filter((s) => filter === 'all' || s.status === filter);
  const count = (f: Filter) =>
    f === 'all' ? matching.length : matching.filter((s) => s.status === f).length;
  const sum = (pick: (s: Statement) => number) => b.statements.reduce((t, s) => t + pick(s), 0);
  const running = b.active.filter((p) => p.status === 'ACTIVE');
  const activeShops = running.filter((p) => p.kind === 'SHOP').length;
  const sellerPage = (id: string) => href(`/admin/sellers/${id}`, locale);
  const shopLink = (p: Promotion) =>
    !shop
      ? null
      : p.kind === 'SHOP'
        ? `${shop}/store/${encodeURIComponent(p.sellerSlug)}?lang=${locale}`
        : p.productSlug
          ? `${shop}/product/${encodeURIComponent(p.productSlug)}?lang=${locale}`
          : null;
  const shopState = (p: Promotion) =>
    p.notShownReason === 'SHOP_PAUSED'
      ? lang(locale, 'Boutique en pause', 'المتجر متوقف', 'Shop paused')
      : p.notShownReason === 'SHOP_HOLIDAY'
        ? lang(locale, 'Boutique en congé', 'المتجر في عطلة', 'Shop on holiday')
        : p.notShownReason === 'SHOP_NOT_APPROVED'
          ? lang(locale, 'Boutique non validée', 'المتجر غير مقبول', 'Shop not approved')
          : lang(locale, 'Boutique active', 'المتجر نشط', 'Shop active');
  const left = (p: Promotion) => {
    if (!p.startsAt || !p.endsAt) return { text: '', percent: 0 };
    const start = Date.parse(p.startsAt);
    const end = Date.parse(p.endsAt);
    const now = Date.now();
    const days = Math.max(0, Math.ceil((end - now) / 86_400_000));
    return {
      text:
        days <= 1
          ? lang(locale, 'Dernier jour', 'اليوم الأخير', 'Last day')
          : lang(locale, `${days} jours restants`, `${days} أيام متبقية`, `${days} days left`),
      percent: Math.min(100, Math.max(0, Math.round(((now - start) / (end - start)) * 100))),
    };
  };

  return (
    <Shell locale={locale} currentPath="/admin/revenue" signedIn local={local}>
      <div className="revenue-page">
        {b.topups.length > 0 && (
          <section className="panel panel--pad">
            <h2>
              {lang(
                locale,
                'Versements publicitaires à vérifier',
                'دفعات إعلانية للتحقق',
                'Advertising payments to verify',
              )}
            </h2>
            {b.topups.map((topup) => (
              <article key={topup.id}>
                <h3>
                  {topup.sellerName} · {money(topup.amountMinor, locale)}
                </h3>
                <p>
                  <bdi>{topup.reference}</bdi> · {topup.method}
                </p>
                <AdTopupDecisionForm locale={locale} id={topup.id} />
              </article>
            ))}
          </section>
        )}
        <div className="page-heading">
          <div>
            <h1>{lang(locale, 'Revenus', 'الإيرادات', 'Revenue')}</h1>
            <RevenueTabs locale={locale} current="bills" />
            <p>
              {lang(
                locale,
                'Ce que les vendeurs doivent chaque mois, leurs mises en avant et vos tarifs.',
                'ما يدين به البائعون كل شهر، وإبرازاتهم، وأسعارك.',
                'What sellers owe each month, their promotions and your prices.',
              )}
            </p>
          </div>
          <div className="admin-inline">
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
            <a
              className="button secondary small"
              href={`/admin/revenue/export?month=${b.month}`}
              download
            >
              {lang(locale, 'Exporter (CSV)', 'تصدير CSV', 'Export (CSV)')}
            </a>
          </div>
        </div>

        <div className="revenue-kpis">
          <div className="revenue-kpi revenue-kpi--dark">
            <span>{lang(locale, 'À encaisser', 'للتحصيل', 'To collect')}</span>
            <strong>{money(b.totals.dueMinor, locale)}</strong>
            <small>
              {lang(locale, 'Commission', 'العمولة', 'Commission')}{' '}
              {money(
                sum((s) => s.commissionMinor),
                locale,
              )}{' '}
              · {lang(locale, 'Mises en avant', 'الإبراز', 'Promotions')}{' '}
              {money(
                sum((s) => s.promotionsMinor),
                locale,
              )}{' '}
              · {lang(locale, 'Formules', 'الباقات', 'Plans')}{' '}
              {money(
                sum((s) => s.planMinor),
                locale,
              )}
            </small>
          </div>
          <div className="revenue-kpi">
            <span>{lang(locale, 'Encaissé', 'محصَّل', 'Collected')}</span>
            <strong>{money(b.totals.paidMinor, locale)}</strong>
            <small>
              {lang(locale, 'Ventes livrées', 'مبيعات مُسلَّمة', 'Delivered sales')}{' '}
              {money(b.totals.salesMinor, locale)}
            </small>
          </div>
          <div className="revenue-kpi revenue-kpi--warn">
            <span>{lang(locale, 'En retard', 'متأخر', 'Overdue')}</span>
            <strong>
              {b.totals.overdueSellers} {lang(locale, 'vendeur(s)', 'بائع', 'seller(s)')}
            </strong>
          </div>
          <div className="revenue-kpi">
            <span>
              {lang(locale, 'Mises en avant actives', 'إبرازات نشطة', 'Running promotions')}
            </span>
            <strong>{running.length}</strong>
            <small>
              {activeShops} {lang(locale, 'boutique(s)', 'متجر', 'shop(s)')} ·{' '}
              {running.length - activeShops} {lang(locale, 'produit(s)', 'منتج', 'product(s)')}
            </small>
          </div>
        </div>

        {(b.subscriptions ?? []).length > 0 && (
          // Pro requests and requests to go back to Free (staff approve each, 2026-12-10).
          <section className="panel panel--pad" aria-labelledby="subscriptions">
            <h2 id="subscriptions" className="panel-title">
              {lang(locale, 'Abonnements à valider', 'اشتراكات للمراجعة', 'Plans to approve')}
            </h2>
            <ul className="plain-list terms-requests">
              {(b.subscriptions ?? []).map((sub) => (
                <li key={sub.id}>
                  <span>
                    <Link href={href(`/admin/sellers/${sub.sellerId}`, locale)}>
                      <strong>{sub.sellerName}</strong>
                    </Link>{' '}
                    ·{' '}
                    {sub.status === 'REQUESTED'
                      ? lang(locale, 'Passer à Pro', 'الانتقال إلى Pro', 'Switch to Pro')
                      : lang(locale, 'Revenir au Gratuit', 'العودة إلى المجاني', 'Back to Free')}
                  </span>
                  <SubscriptionDecisionForm locale={locale} subscriptionId={sub.id} />
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="panel promo-panel" aria-labelledby="promos">
          <div className="panel-head">
            <h2 id="promos">{lang(locale, 'Mises en avant', 'الإبراز', 'Promotions')}</h2>
            <nav
              className="category-chips"
              aria-label={lang(locale, 'Mises en avant', 'الإبراز', 'Promotions')}
            >
              {TABS.map((t) => (
                <Link
                  key={t}
                  href={link({ promos: t })}
                  className={t === tab ? 'is-selected' : ''}
                  aria-current={t === tab ? 'page' : undefined}
                >
                  {t === 'requests'
                    ? lang(locale, 'À valider', 'للمراجعة', 'To review')
                    : t === 'active'
                      ? lang(locale, 'En cours', 'جارية', 'Running')
                      : lang(locale, 'Terminées', 'منتهية', 'Ended')}{' '}
                  <span className="chip-count">{lists[t].length}</span>
                </Link>
              ))}
            </nav>
          </div>
          {lists[tab].length === 0 ? (
            <p className="panel-empty">{lang(locale, 'Aucune.', 'لا شيء.', 'None.')}</p>
          ) : (
            <ul className="plain-list promo-list">
              {lists[tab].map((p) => {
                const target = p.productTitle ?? p.sellerName;
                const time = left(p);
                const rate =
                  p.views > 0
                    ? `${((p.clicks / p.views) * 100).toLocaleString(intlLocale(locale), { maximumFractionDigits: 1 })} %`
                    : '—';
                const open = shopLink(p);
                return (
                  <li key={p.promotionId} className="promo-row">
                    <div className="promo-row__who">
                      <span className="promo-row__mark" aria-hidden="true">
                        {p.sellerName.slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <span className="promo-kind">{say(KIND[p.kind])}</span>
                        {p.headline && (
                          <p>
                            <strong>{p.headline}</strong>
                          </p>
                        )}
                        <h3>{target}</h3>
                        <p>
                          {lang(locale, 'Vendeur', 'البائع', 'Seller')} :{' '}
                          <Link href={sellerPage(p.sellerId)}>{p.sellerName}</Link> ·{' '}
                          {p.sellerPlan === 'PRO'
                            ? 'Pro'
                            : lang(locale, 'Gratuite', 'مجانية', 'Free')}{' '}
                          · {shopState(p)}
                        </p>
                      </div>
                    </div>
                    <div className="promo-row__when">
                      {p.status === 'SCHEDULED' ? (
                        <>
                          <span>
                            {lang(locale, 'Prévue le', 'مبرمجة يوم', 'Planned for')} {p.startsOn}
                          </span>
                          <small>
                            {p.days} {lang(locale, 'jours', 'أيام', 'days')}
                          </small>
                        </>
                      ) : tab === 'requests' ? (
                        <>
                          <span>
                            {p.days} {lang(locale, 'jours demandés', 'أيام مطلوبة', 'days asked')}
                          </span>
                          <small>
                            {lang(locale, 'Demandé le', 'طُلب في', 'Asked on')} {day(p.createdAt)}
                          </small>
                        </>
                      ) : (
                        <>
                          <span>
                            {day(p.startsAt)} → {day(p.endsAt)}
                          </span>
                          {tab === 'active' ? (
                            <>
                              <small>{time.text}</small>
                              <span className="promo-progress" aria-hidden="true">
                                <span style={{ width: `${time.percent}%` }} />
                              </span>
                            </>
                          ) : (
                            p.reason && <small>{p.reason}</small>
                          )}
                        </>
                      )}
                    </div>
                    <dl className="promo-row__stats">
                      <div>
                        <dt>{lang(locale, 'Vues', 'مشاهدات', 'Views')}</dt>
                        <dd>{p.views}</dd>
                      </div>
                      <div>
                        <dt>{lang(locale, 'Clics', 'نقرات', 'Clicks')}</dt>
                        <dd>{p.clicks}</dd>
                      </div>
                      <div>
                        <dt>{lang(locale, 'Taux', 'النسبة', 'Rate')}</dt>
                        <dd>{rate}</dd>
                      </div>
                    </dl>
                    <div className="promo-row__actions">
                      <span className="promo-row__price">
                        {p.priceMinor === 0
                          ? lang(locale, 'Offerte (Pro)', 'مجانية (Pro)', 'Free (Pro)')
                          : money(p.priceMinor, locale)}
                      </span>
                      {tab === 'requests' && (
                        <PromotionDecisionForm locale={locale} promotionId={p.promotionId} />
                      )}
                      <Link className="button secondary small" href={sellerPage(p.sellerId)}>
                        {lang(locale, 'Voir le vendeur', 'عرض البائع', 'View seller')}
                      </Link>
                      {tab === 'active' && open && (
                        <a
                          className="button secondary small"
                          href={open}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {lang(locale, 'Voir dans la boutique', 'عرض في المتجر', 'View in shop')}
                        </a>
                      )}
                      {tab === 'active' && p.status === 'ACTIVE' && (
                        <StopPromotionForm
                          locale={locale}
                          promotionId={p.promotionId}
                          name={target}
                        />
                      )}
                    </div>
                    {tab !== 'ended' && p.notShownReason && (
                      <p className="promo-row__warn" role="status">
                        {say(NOT_SHOWN[p.notShownReason])}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="statements">
          <div className="panel-head">
            <h2 id="statements">
              {lang(locale, 'Relevés des vendeurs', 'كشوف البائعين', 'Seller statements')} ·{' '}
              {monthName(b.month)}
            </h2>
            <form method="get" className="admin-inline" role="search">
              <input type="hidden" name="lang" value={locale} />
              {month && <input type="hidden" name="month" value={month} />}
              <input type="hidden" name="promos" value={tab} />
              {filter !== 'all' && <input type="hidden" name="status" value={filter} />}
              <label htmlFor="statement-seller" className="sr-only">
                {lang(locale, 'Chercher un vendeur', 'البحث عن بائع', 'Search a seller')}
              </label>
              <input
                id="statement-seller"
                type="search"
                name="seller"
                defaultValue={sellerQuery}
                maxLength={100}
                placeholder={lang(
                  locale,
                  'Chercher un vendeur',
                  'البحث عن بائع',
                  'Search a seller',
                )}
              />
              <button className="button secondary small" type="submit">
                {lang(locale, 'Chercher', 'بحث', 'Search')}
              </button>
            </form>
          </div>
          <nav
            className="category-chips statement-filters"
            aria-label={lang(locale, 'Statut', 'الحالة', 'Status')}
          >
            {FILTERS.map((f) => (
              <Link
                key={f}
                href={link({ status: f === 'all' ? '' : f })}
                className={f === filter ? 'is-selected' : ''}
                aria-current={f === filter ? 'page' : undefined}
              >
                {f === 'all'
                  ? lang(locale, 'Tous', 'الكل', 'All')
                  : f === 'DUE'
                    ? lang(locale, 'À payer', 'للدفع', 'Due')
                    : f === 'OVERDUE'
                      ? lang(locale, 'En retard', 'متأخر', 'Overdue')
                      : lang(locale, 'Payés', 'مدفوعة', 'Paid')}{' '}
                <span className="chip-count">{count(f)}</span>
              </Link>
            ))}
          </nav>
          {shown.length === 0 ? (
            <p className="panel-empty">
              {lang(locale, 'Aucun relevé.', 'لا توجد كشوف.', 'No statement.')}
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
                  {shown.map((s) => {
                    const [tone, text] = state(s, locale);
                    return (
                      <tr key={s.statementId ?? s.sellerId}>
                        <td>
                          <Link href={sellerPage(s.sellerId)} className="strong">
                            {s.sellerName}
                          </Link>
                          {s.reference && <small className="mono"> {s.reference}</small>}
                        </td>
                        <td className="num">{money(s.commissionMinor, locale)}</td>
                        <td className="num">{money(s.promotionsMinor, locale)}</td>
                        <td className="num">{money(s.planMinor, locale)}</td>
                        <td className="num strong">{money(s.totalMinor, locale)}</td>
                        <td>
                          <span className={`badge badge--${tone}`}>{text}</span>
                        </td>
                        <td className="statement-actions">
                          <Link href={sellerPage(s.sellerId)}>
                            {lang(locale, 'Voir le vendeur', 'عرض البائع', 'View seller')}
                          </Link>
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
          <section className="panel panel--pad" aria-labelledby="prices">
            <h2 id="prices" className="panel-title">
              {lang(locale, 'Tarifs', 'الأسعار', 'Prices')}
            </h2>
            <BillingSettingsForm locale={locale} settings={b.settings} />
          </section>
          {result.categories.length > 0 && (
            <section className="panel panel--pad" aria-labelledby="category-rates">
              <h2 id="category-rates" className="panel-title">
                {lang(
                  locale,
                  'Commission par catégorie',
                  'العمولة حسب الفئة',
                  'Commission by category',
                )}
              </h2>
              <p className="muted">
                {b.categoryRates.length}{' '}
                {lang(
                  locale,
                  'catégorie(s) avec un taux propre.',
                  'فئة بنسبة خاصة.',
                  'category(ies) with their own rate.',
                )}
              </p>
              <details className="category-rates">
                <summary>
                  {lang(
                    locale,
                    `Voir les ${result.categories.length} catégories`,
                    `عرض ${result.categories.length} فئة`,
                    `Show the ${result.categories.length} categories`,
                  )}
                </summary>
                <ul className="plain-list panel-list">
                  {[...result.categories]
                    .sort(
                      (x, y) =>
                        Number(b.categoryRates.some((r) => r.categoryId === y.id)) -
                        Number(b.categoryRates.some((r) => r.categoryId === x.id)),
                    )
                    .map((c) => (
                      <li key={c.id}>
                        <span>{localized(c.title, locale)}</span>
                        <CategoryCommissionForm
                          locale={locale}
                          categoryId={c.id}
                          name={localized(c.title, locale) ?? ''}
                          commissionBps={
                            b.categoryRates.find((r) => r.categoryId === c.id)?.commissionBps ??
                            null
                          }
                        />
                      </li>
                    ))}
                </ul>
              </details>
            </section>
          )}
        </div>
      </div>
    </Shell>
  );
}
