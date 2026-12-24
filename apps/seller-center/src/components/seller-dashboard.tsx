import { messagesToAnswer } from '@/lib/messages-to-answer';
import { Plus, Warning } from '@phosphor-icons/react/dist/ssr';
import { orderTone, todoHref, todoTiles } from '@/lib/dashboard-todo';
import { orderCopy } from '@/lib/orders-copy';
import Link from 'next/link';
import type { SellerOrder } from '@atlas/contracts';
import { OnboardingCard } from '@/components/onboarding';
import { sellerAccount } from '@/lib/auth';
import { shopPage } from '@/lib/shop-links';
import {
  getOnboarding,
  listOfferProducts,
  listOffers,
  listSellerOrders,
  listReturns,
  listSellerQuestions,
  listSupport,
} from '@/lib/api';
import { dashboardCopy, fill } from '@/lib/dashboard-copy';
import { promoPrice } from '@/lib/promo-plan';
import {
  href,
  money,
  type Locale,
  localized,
  intlLocale,
  lang,
  withPack,
  withVariant,
} from '@/lib/i18n';

const LOW_STOCK = 3;
const time = (value: string, locale: Locale) =>
  new Intl.DateTimeFormat(intlLocale(locale), {
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone: 'Africa/Algiers',
  }).format(new Date(value));
const today = (locale: Locale) =>
  new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Algiers',
  }).format(new Date());

/** Delivered and confirmed in the last 30 days: what customers paid (not profit). */
function deliveredSince(orders: readonly SellerOrder[], days = 30) {
  const since = Date.now() - days * 86_400_000;
  const recent = orders.filter((order) => {
    if (order.status !== 'DELIVERED') return false;
    const at = order.history.find((entry) => entry.status === 'DELIVERED')?.occurredAt;
    return at !== undefined && new Date(at).getTime() >= since;
  });
  return {
    count: recent.length,
    totalMinor: recent.reduce((sum, o) => sum + o.snapshot.totalMinor, 0),
  };
}

/** What a seller has to do now, from their own orders, offers and customer requests. */
export async function SellerDashboard({
  token,
  locale,
}: {
  readonly token: string;
  readonly locale: Locale;
}) {
  const t = dashboardCopy[locale];
  // Each block degrades on its own: one failing call never hides the others.
  const [orders, offers, products, support, questions, returns, onboarding, account, messages] =
    await Promise.all([
      listSellerOrders(token)
        .then((r) => r.items)
        .catch(() => null),
      listOffers(token)
        .then((r) => r.items)
        .catch(() => null),
      listOfferProducts(token)
        .then((r) => r.items)
        .catch(() => []),
      listSupport(token, false).catch(() => null),
      // Optional: an outage only hides the question count.
      listSellerQuestions(token).catch(() => null),
      listReturns(token, 'RETURNING').catch(() => null),
      // Shop set-up progress; hidden when unavailable or complete.
      getOnboarding(token).catch(() => null),
      // « Voir ma boutique »: the shop's public page once approved.
      sellerAccount(token).catch(() => null),
      // Customer messages to answer, before an order or about one, as on the menu.
      messagesToAnswer(token).catch(() => null),
    ]);
  const all = orders ?? [];
  const count = (...statuses: SellerOrder['status'][]) =>
    all.filter((o) => statuses.includes(o.status)).length;
  const waiting = all
    .filter((o) => o.status === 'AWAITING_SELLER')
    .sort((a, b) => a.acceptanceDeadline.localeCompare(b.acceptanceDeadline));
  const first = waiting[0];
  const low = (offers ?? [])
    .filter((offer) => offer.status === 'APPROVED' && offer.availableQuantity <= LOW_STOCK)
    .sort((a, b) => a.availableQuantity - b.availableQuantity)
    .slice(0, 4);
  const titleOf = (productId: string) =>
    localized(products.find((p) => p.id === productId)?.title, locale) ?? '—';
  const cases = support?.items ?? [];
  const more = support?.nextCursor ? '+' : '';
  const sales = deliveredSince(all);
  const storeName = all[0]?.snapshot.sellerName;

  const tiles = todoTiles({
    toAccept: waiting.length,
    toShip: count('ACCEPTED', 'PREPARING'),
    unread: messages?.count ?? null,
    returns: returns?.totals ?? null,
    lowStock: low.map((offer) => ({
      title: withVariant(titleOf(offer.productId), offer.variantLabel),
      left: offer.availableQuantity,
    })),
  });
  const tileText = {
    accept: [
      t.toAccept,
      first
        ? fill(t.acceptBefore, { time: time(first.acceptanceDeadline, locale) })
        : t.nothingToAccept,
    ],
    ship: [lang(locale, 'À expédier', 'للشحن', 'To ship'), t.preparingBody],
    returns: [
      lang(locale, 'Colis à récupérer', 'طرود للاسترجاع', 'Parcels to collect'),
      lang(
        locale,
        'Non livrés, à remettre en stock',
        'غير مسلّمة، لإعادتها إلى المخزون',
        'Not delivered, to restock',
      ),
    ],
    messages: [
      lang(locale, 'Messages clients', 'رسائل العملاء', 'Customer messages'),
      lang(locale, 'Sans réponse', 'دون رد', 'Unanswered'),
    ],
    stock: [t.lowStock, ''],
  } as const;
  const latest = [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  // « Lancez une promotion » (owner, 2026-12-23): an example with one of the shop's own
  // live products at −20 %, and how many promotions run now. Hidden without a live offer.
  const live = (offers ?? []).filter((offer) => offer.status === 'APPROVED');
  const running = live.filter(
    (offer) => offer.promotion && Date.parse(offer.promotion.endsAt) > Date.now(),
  ).length;
  const example = live.find(
    (offer) => offer.sellsUnit !== false && !offer.promotion && offer.availableQuantity > 0,
  );
  const shortcuts = [
    [
      '/orders/new',
      lang(
        locale,
        '+ Nouvelle commande (WhatsApp, téléphone)',
        '+ طلب جديد (واتساب، هاتف)',
        '+ New order (WhatsApp, phone)',
      ),
    ],
    ['/delivery', lang(locale, 'Prix de livraison', 'أسعار التوصيل', 'Delivery prices')],
    ['/coupons', lang(locale, 'Codes promo', 'رموز التخفيض', 'Promo codes')],
    [
      '/help',
      lang(locale, 'Écrire à l’équipe Atlas', 'مراسلة فريق أطلس', 'Write to the Atlas team'),
    ],
  ] as const;

  return (
    <div className="dashboard">
      <header className="dashboard-head">
        <div>
          <span className="dashboard-date">
            {storeName ? lang(locale, 'Bonjour,', 'مرحباً،', 'Hello,') : today(locale)}
          </span>
          <h1>{storeName ?? t.title}</h1>
        </div>
        <div className="dashboard-head-actions">
          {account?.status === 'APPROVED' && account.slug && (
            <a
              className="button secondary"
              href={shopPage(`/store/${account.slug}`, locale)}
              target="_blank"
              rel="noopener"
            >
              {lang(locale, 'Voir ma boutique', 'عرض متجري', 'View my shop')} ↗
            </a>
          )}
          <Link className="button" href={href('/offers/new', locale)}>
            <Plus aria-hidden="true" size={16} weight="bold" />
            {t.addOffer}
          </Link>
        </div>
      </header>
      {(orders === null || offers === null || support === null) && (
        <p className="notice">{t.unavailable}</p>
      )}
      {onboarding && <OnboardingCard onboarding={onboarding} locale={locale} />}

      <section aria-labelledby="todo-title">
        <h2 id="todo-title" className="todo-heading">
          {lang(locale, 'À faire maintenant', 'المهام الآن', 'To do now')}
        </h2>
        <div className="todo-tiles">
          {tiles.map((tile) => {
            const [label, sub] = tileText[tile.key];
            return (
              <Link
                key={tile.key}
                className={tile.warn ? 'todo-tile todo-tile--warn' : 'todo-tile'}
                href={todoHref(tile.key, locale)}
              >
                <strong>{tile.count}</strong>
                <span>{label}</span>
                <small>{tile.detail ?? sub}</small>
              </Link>
            );
          })}
        </div>
      </section>

      {live.length > 0 && (
        <section className="promo-invite" aria-labelledby="promo-invite-title">
          <div>
            <h2 id="promo-invite-title">
              {lang(
                locale,
                'Lancez une promotion en 1 minute',
                'أطلق تخفيضاً في دقيقة',
                'Start a sale in 1 minute',
              )}
            </h2>
            <p>
              {lang(
                locale,
                'Vos produits en promo apparaissent avec le badge rouge et le compte à rebours sur l’accueil, la page Promotions et l’app.',
                'تظهر منتجاتك المخفّضة بالشارة الحمراء والعدّ التنازلي في الرئيسية وصفحة العروض والتطبيق.',
                'Your products on sale show the red badge and the countdown on the home page, the Deals page and the app.',
              )}
            </p>
            {example && (
              <p>
                {lang(locale, 'Exemple avec', 'مثال مع', 'Example with')} «{' '}
                {withVariant(titleOf(example.productId), example.variantLabel)} » ·{' '}
                {money(example.priceMinor, locale)} →{' '}
                <b>{money(promoPrice(example.priceMinor, 20), locale)}</b>{' '}
                {lang(locale, 'à −20 %', 'بـ −20٪', 'at −20 %')}
              </p>
            )}
            {running > 0 && (
              <small>
                {lang(
                  locale,
                  `${running} promotion${running > 1 ? 's' : ''} en cours`,
                  `${running} تخفيض جارٍ`,
                  `${running} sale${running > 1 ? 's' : ''} running`,
                )}
              </small>
            )}
          </div>
          <Link
            className="button promo-invite__go"
            href={`${href('/promotions', locale)}${example ? `&ids=${example.id}` : ''}`}
          >
            {lang(
              locale,
              'Mettre des produits en promo',
              'وضع منتجات في تخفيض',
              'Put products on sale',
            )}
          </Link>
        </section>
      )}

      <div className="dashboard-grid">
        <section className="panel" aria-labelledby="latest-title">
          <div className="panel-head">
            <h2 id="latest-title">
              {lang(locale, 'Dernières commandes', 'آخر الطلبات', 'Latest orders')}
            </h2>
            <Link href={href('/orders', locale)}>
              {lang(locale, 'Tout voir', 'عرض الكل', 'See all')}
            </Link>
          </div>
          {latest.length === 0 ? (
            <p className="panel-empty">
              {lang(locale, 'Pas encore de commande.', 'لا توجد طلبات بعد.', 'No orders yet.')}
            </p>
          ) : (
            <ul className="latest-orders">
              {latest.map((order) => (
                <li key={order.id}>
                  <Link className="mono" href={href(`/orders/${order.id}`, locale)}>
                    #{order.id.slice(0, 6).toUpperCase()}
                  </Link>
                  <span className="latest-orders__items">
                    {order.snapshot.items
                      .map(
                        (item) =>
                          `${withPack(withVariant(localized(item.title, locale), item.variantLabel), item.packSize, locale)} × ${item.quantity}`,
                      )
                      .join(', ')}
                    {order.deliveryContact ? ` — ${order.deliveryContact.recipientName}` : ''}
                  </span>
                  <strong>
                    <bdi>{money(order.snapshot.totalMinor, locale)}</bdi>
                  </strong>
                  <span className={`status-pill status-pill--${orderTone(order.status)}`}>
                    {orderCopy[locale][order.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="panel-note">{t.totalNote}</p>
        </section>

        <div className="side-panels">
          <section className="panel panel--pad" aria-labelledby="shortcuts-title">
            <h2 id="shortcuts-title" className="panel-title">
              {lang(locale, 'Raccourcis', 'اختصارات', 'Shortcuts')}
            </h2>
            <div className="shortcut-list">
              {shortcuts.map(([path, label]) => (
                <Link key={path} href={href(path, locale)}>
                  {label}
                </Link>
              ))}
            </div>
          </section>
          {low.length > 0 && (
            <section className="panel panel--pad" aria-labelledby="stock-title">
              <h2 id="stock-title" className="panel-title">
                <Warning aria-hidden="true" size={18} className="warn" />
                {t.lowStock}
              </h2>
              <ul className="plain-list">
                {low.map((offer) => (
                  <li key={offer.id}>
                    <span>
                      {withVariant(titleOf(offer.productId), offer.variantLabel)}
                      <small className="warn">{fill(t.left, { n: offer.availableQuantity })}</small>
                    </span>
                    <Link href={href(`/offers/${offer.id}`, locale)}>{t.update}</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="panel panel--pad" aria-labelledby="requests-title">
            <h2 id="requests-title" className="panel-title">
              {t.requests}
            </h2>
            <p className="kv">
              <span>{t.awaitingYou}</span>
              <strong>
                {cases.filter((c) => c.status === 'OPEN').length}
                {more}
              </strong>
            </p>
            <p className="kv muted">
              <span>{t.awaitingCustomer}</span>
              <strong>
                {cases.filter((c) => c.status === 'WAITING_CUSTOMER').length}
                {more}
              </strong>
            </p>
            <Link href={href('/support', locale)}>{t.answer}</Link>
            {questions && (
              <>
                <p className="kv">
                  <span>
                    {lang(
                      locale,
                      'Questions produits sans réponse',
                      'أسئلة منتجات دون رد',
                      'Unanswered product questions',
                    )}
                  </span>
                  <strong>
                    {questions.items.filter((item) => item.answer === null && !item.closed).length}
                  </strong>
                </p>
                <Link href={href('/questions', locale)}>
                  {lang(locale, 'Répondre aux questions', 'الرد على الأسئلة', 'Answer questions')}
                </Link>
              </>
            )}
          </section>
          <section className="panel panel--dark" aria-labelledby="sales-title">
            <h2 id="sales-title">{t.delivered}</h2>
            <strong>
              <bdi>{money(sales.totalMinor, locale)}</bdi>
            </strong>
            <p>{fill(t.deliveredBody, { n: sales.count })}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
