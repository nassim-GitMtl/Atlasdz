import { simpleOrderStep } from '@atlas/contracts';
import { stepLabel } from '@/components/order-steps';
import Link from 'next/link';
import Image from 'next/image';
import { WorkspaceSummary } from '@/components/workspace-summary';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listSellerOrders } from '@/lib/api';
import type { SellerOrder } from '@atlas/contracts';
import {
  href,
  localeFrom,
  money,
  type Locale,
  type SearchParams,
  localized,
  lang,
  withPack,
  withVariant,
} from '@/lib/i18n';
import {
  filterOrders,
  HISTORY_PAGE,
  MAX_HISTORY_PAGES,
  OPEN_STATUSES,
  ORDER_TABS,
  parsePages,
  parseTab,
  type OrderTab,
} from '@/lib/order-filter';
import { liveCheckoutEnabled, orderText, orderDate } from '@/lib/orders-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';
/** Colour family for a status: needs you, done, stopped, or under way. */
function statusTone(status: string): 'action' | 'good' | 'bad' | 'wait' {
  if (status === 'AWAITING_SELLER') return 'action';
  if (status === 'DELIVERED') return 'good';
  if (['DELIVERY_FAILED', 'REJECTED', 'CANCELLED', 'EXPIRED'].includes(status)) return 'bad';
  return 'wait';
}

/** The latest `pages` × 100 orders, following the API cursor; `more` when older ones remain. */
async function history(token: string, pages: number) {
  const items: SellerOrder[] = [];
  let before: string | undefined;
  for (let page = 0; page < pages; page += 1) {
    const result = await listSellerOrders(token, {
      limit: HISTORY_PAGE,
      ...(before ? { before } : {}),
    });
    items.push(...result.items);
    before = result.items.at(-1)?.id;
    if (result.items.length < HISTORY_PAGE || !before) return { items, more: false };
  }
  return { items, more: true };
}

// French puts a space before a colon.
const colonFor = (locale: string) => (locale === 'fr' ? '\u00a0:' : ':');

export default async function Orders({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const t = orderText(locale, liveCheckoutEnabled());
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const tab = parseTab(params.tab);
  const query = typeof params.q === 'string' ? params.q.slice(0, 80) : '';
  const pages = parsePages(params.pages);
  // Every open order (never cut off by older history) plus the latest history, 100 per page.
  const result = await Promise.all([
    listSellerOrders(token, { statuses: OPEN_STATUSES, limit: 500 }),
    history(token, pages),
  ])
    .then(([open, recent]) => {
      const byId = new Map([...open.items, ...recent.items].map((order) => [order.id, order]));
      const items = [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { items, more: recent.more, lastId: recent.items.at(-1)?.id, error: undefined };
    })
    .catch((error: unknown) => ({ items: undefined, more: false, lastId: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/orders" signedIn local={local}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{t.title}</span>
          <h1>{t.inbox}</h1>
          <p>{t.body}</p>
        </div>
        <div className="page-heading__actions">
          {/* A sale by phone, WhatsApp or in the shop (owner, 2026-12-22). */}
          <Link className="button" href={href('/orders/new', locale)}>
            {lang(locale, '+ Nouvelle commande', '+ طلب جديد', '+ New order')}
          </Link>
          <a className="button secondary" href="/orders/export" download>
            {lang(locale, 'Exporter (CSV)', 'تصدير CSV', 'Export (CSV)')}
          </a>
        </div>
      </div>
      <p className="notice order-mode-notice">{t.notice}</p>
      {result.items ? (
        <OrderList
          orders={result.items}
          tab={tab}
          query={query}
          pages={pages}
          more={result.more}
          lastId={result.lastId}
          locale={locale}
          t={t}
        />
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/orders" />
      )}
    </Shell>
  );
}

const tabLabels = {
  todo: ['À traiter', 'قيد المعالجة', 'To handle'],
  shipped: ['Expédiées', 'مشحونة', 'Shipped'],
  closed: ['Terminées', 'منتهية', 'Closed'],
  all: ['Toutes', 'الكل', 'All'],
} as const;

function OrderList({
  orders,
  tab,
  query,
  pages,
  more,
  lastId,
  locale,
  t,
}: {
  readonly orders: readonly SellerOrder[];
  readonly tab: OrderTab;
  readonly query: string;
  /** History pages shown, and whether older orders remain past `lastId`. */
  readonly pages: number;
  readonly more: boolean;
  readonly lastId: string | undefined;
  readonly locale: Locale;
  readonly t: ReturnType<typeof orderText>;
}) {
  const { items, counts } = filterOrders(orders, tab, query);
  const index = locale === 'fr' ? 0 : locale === 'ar' ? 1 : 2;
  const tabHref = (which: OrderTab, pageCount = pages) =>
    `${href('/orders', locale)}&tab=${which}${query ? `&q=${encodeURIComponent(query)}` : ''}${
      pageCount > 1 ? `&pages=${pageCount}` : ''
    }`;
  const historyShown = tab === 'closed' || tab === 'all' || query !== '';
  return (
    <>
      <div className="order-summary">
        <WorkspaceSummary
          items={[
            { label: tabLabels.todo[index], value: counts.todo, tone: 'wait' },
            { label: tabLabels.shipped[index], value: counts.shipped },
            { label: tabLabels.closed[index], value: counts.closed, tone: 'good' },
          ]}
        />
      </div>
      <div className="order-filters">
        <nav
          className="category-chips"
          aria-label={lang(locale, 'Filtrer les commandes', 'تصفية الطلبات', 'Filter orders')}
        >
          {ORDER_TABS.map((which) => (
            <Link
              key={which}
              href={tabHref(which)}
              className={which === tab ? 'is-selected' : ''}
              aria-current={which === tab ? 'page' : undefined}
            >
              {tabLabels[which][index]} <span className="chip-count">{counts[which]}</span>
            </Link>
          ))}
        </nav>
        <form key={`${tab}-${query}`} action="/orders" className="order-search" role="search">
          <input type="hidden" name="lang" value={locale} />
          <input type="hidden" name="tab" value={tab} />
          {pages > 1 && <input type="hidden" name="pages" value={pages} />}
          <label htmlFor="order-q" className="sr-only">
            {lang(locale, 'Rechercher une commande', 'البحث عن طلب', 'Search orders')}
          </label>
          <input
            id="order-q"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={80}
            placeholder={lang(
              locale,
              'Nom, téléphone, n° ou produit',
              'الاسم، الهاتف، الرقم أو المنتج',
              'Name, phone, number or product',
            )}
          />
          <button className="button secondary small" type="submit">
            {lang(locale, 'Rechercher', 'بحث', 'Search')}
          </button>
        </form>
      </div>
      <p className="order-result-note" role="status">
        {items.length} {lang(locale, 'commande(s) affichée(s)', 'طلب معروض', 'order(s) shown')}
        {tab === 'todo' &&
          ` · ${lang(locale, 'Réponses attendues en premier, par échéance', 'الطلبات التي تنتظر الرد أولاً حسب الموعد', 'Awaiting responses first, by deadline')}`}
      </p>
      {historyShown && more && (
        <p className="muted order-history-note">
          {lang(
            locale,
            `Toutes les commandes en cours sont affichées ; l’historique montre les ${pages * HISTORY_PAGE} dernières.`,
            `تُعرض كل الطلبات الجارية؛ ويعرض السجل آخر ${pages * HISTORY_PAGE} طلب.`,
            `Every order in progress is shown; history shows the latest ${pages * HISTORY_PAGE}.`,
          )}
        </p>
      )}
      <section className="seller-order-list">
        {items.length === 0 && (
          <div className="empty-state">
            <h2>
              {orders.length === 0
                ? t.empty
                : lang(
                    locale,
                    'Aucune commande ne correspond.',
                    'لا يوجد طلب مطابق.',
                    'No matching order.',
                  )}
            </h2>
          </div>
        )}
        {items.map((order) => (
          <article
            className={`seller-order-card order-inbox-card ${order.status === 'AWAITING_SELLER' ? 'needs-response' : ''}`}
            key={order.id}
            id={`order-${order.id}`}
          >
            <div className="order-preview">
              {order.snapshot.items.slice(0, 3).map((item) => (
                <Image key={item.offerId} src={item.imageUrl} alt="" width={48} height={48} />
              ))}
              <span className="order-preview__reference">#{order.id.slice(0, 8)}</span>
              <time dateTime={order.createdAt}>{orderDate(order.createdAt, locale)}</time>
            </div>
            <div className="order-row__head">
              <h2>
                <Link href={href(`/orders/${order.id}`, locale)}>
                  {order.snapshot.items
                    .map(
                      (item) =>
                        `${withPack(withVariant(localized(item.title, locale), item.variantLabel), item.packSize, locale)} × ${item.quantity}`,
                    )
                    .join(', ')}
                </Link>
              </h2>
              <span className={`badge badge--${statusTone(order.status)}`} title={t[order.status]}>
                {stepLabel(simpleOrderStep(order.status), locale)}
              </span>
              {order.status === 'AWAITING_SELLER' &&
                order.customerConfirmation &&
                (order.customerConfirmation.disowned ? (
                  <span className="badge badge--bad">
                    {lang(locale, 'Client : « pas moi »', 'الزبون: «لست أنا»', 'Client: “not me”')}
                  </span>
                ) : !order.customerConfirmation.shopConfirmedAt ? (
                  <span className="badge badge--wait">
                    {lang(locale, 'À confirmer (appel)', 'للتأكيد (اتصال)', 'To confirm (call)')}
                  </span>
                ) : (
                  <span className="badge badge--good">
                    {lang(locale, 'Confirmée', 'مؤكَّد', 'Confirmed')}
                  </span>
                ))}
            </div>
            <p className="order-row__meta">
              {t.recorded}
              {colonFor(locale)} {orderDate(order.createdAt, locale)} · {t.total}
              {colonFor(locale)} <bdi>{money(order.snapshot.totalMinor, locale)}</bdi>
              {order.deliveryContact && (
                <>
                  {' '}
                  · <bdi>{order.deliveryContact.recipientName}</bdi>
                  {order.snapshot.deliveryRate
                    ? ` (${localized(order.snapshot.deliveryRate.destination.name, locale)})`
                    : ''}
                </>
              )}
            </p>
            <p className="order-row__meta">
              <span className="mono" title={order.id}>
                {order.id.slice(0, 8)}
              </span>
              {order.status === 'AWAITING_SELLER' && (
                <>
                  {' '}
                  · {t.deadline}: {orderDate(order.acceptanceDeadline, locale)}
                </>
              )}
            </p>
            <Link
              className={
                order.status === 'AWAITING_SELLER' ? 'button small' : 'button secondary small'
              }
              href={href(`/orders/${order.id}`, locale)}
            >
              {order.status === 'AWAITING_SELLER'
                ? lang(locale, 'Examiner et répondre', 'مراجعة والرد', 'Review and respond')
                : order.status === 'ACCEPTED' || order.status === 'PREPARING'
                  ? lang(
                      locale,
                      'Continuer la préparation',
                      'متابعة التحضير',
                      'Continue preparation',
                    )
                  : lang(locale, 'Ouvrir le suivi', 'فتح المتابعة', 'Open tracking')}
            </Link>
          </article>
        ))}
      </section>
      {historyShown && more && pages < MAX_HISTORY_PAGES && (
        <p className="order-history-more">
          {/* Back at the last order already seen: the older ones follow it. */}
          <Link
            className="button secondary"
            href={`${tabHref(tab, pages + 1)}${lastId ? `#order-${lastId}` : ''}`}
          >
            {lang(
              locale,
              `Afficher ${HISTORY_PAGE} commandes plus anciennes`,
              `عرض ${HISTORY_PAGE} طلب أقدم`,
              `Show ${HISTORY_PAGE} older orders`,
            )}
          </Link>
        </p>
      )}
    </>
  );
}
