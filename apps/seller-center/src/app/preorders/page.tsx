import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Package } from '@phosphor-icons/react/dist/ssr';
import type { SellerOrder } from '@atlas/contracts';
import { PreorderImportGroup } from '@/components/preorder-import';
import { ProcessOrderForm } from '@/components/process-order-form';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getSellerPreorders } from '@/lib/api';
import {
  href,
  lang,
  localeFrom,
  localized,
  money,
  withPack,
  withVariant,
  type SearchParams,
} from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { preorderTab } from '@/lib/preorders';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const TABS = ['ACCEPT', 'IMPORT', 'ARRIVED'] as const;
type Tab = (typeof TABS)[number];

/**
 * Précommandes (owner, 2026-12-20, mockups approved): accept with the deposit received, then the
 * import list grouped by product (bought, arrived in Algeria), then send like any order.
 */
export default async function Preorders({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const tab: Tab = TABS.find((which) => which === params.tab) ?? 'ACCEPT';
  const result = await getSellerPreorders(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  const items = result.items ?? [];
  const inTab = (which: Tab) => items.filter((order) => preorderTab(order) === which);
  const labels: Record<Tab, string> = {
    ACCEPT: lang(locale, 'À accepter', 'للقبول', 'To accept'),
    IMPORT: lang(locale, 'Liste d’importation', 'قائمة الاستيراد', 'Import list'),
    ARRIVED: lang(locale, 'Arrivés', 'وصلت', 'Arrived'),
  };
  const shown = inTab(tab);
  // The import list, one group per product (and option).
  const groups = new Map<string, { title: string; orders: SellerOrder[] }>();
  if (tab === 'IMPORT')
    for (const order of shown) {
      const first = order.snapshot.items[0];
      if (!first) continue;
      const key = `${first.offerId}`;
      const group = groups.get(key) ?? {
        title: withVariant(localized(first.title, locale), first.variantLabel),
        orders: [],
      };
      group.orders.push(order);
      groups.set(key, group);
    }
  return (
    <Shell locale={locale} currentPath="/preorders" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Précommandes', 'الطلبات المسبقة', 'Pre-orders')}</h1>
          <p>
            {lang(
              locale,
              'Les clients précommandent ; vous acceptez après avoir reçu l’acompte. Sans réponse sous 48 h, la précommande est annulée. Chaque étape prévient le client.',
              'يطلب الزبائن مسبقًا؛ تقبل بعد استلام العربون. دون رد خلال 48 ساعة يُلغى الطلب. كل مرحلة تُعلم الزبون.',
              'Clients pre-order; you accept once the deposit is received. Without an answer within 48 h it is cancelled. Each step tells the client.',
            )}
          </p>
        </div>
      </div>
      <div className="order-filters">
        <nav className="category-chips" aria-label={labels[tab]}>
          {TABS.map((which) => (
            <Link
              key={which}
              href={href(`/preorders?tab=${which}`, locale)}
              className={which === tab ? 'is-selected' : ''}
              aria-current={which === tab ? 'page' : undefined}
            >
              {labels[which]} <span className="chip-count">{inTab(which).length}</span>
            </Link>
          ))}
        </nav>
      </div>
      {!result.items ? (
        <ServiceState error={result.error} locale={locale} retryPath="/preorders" />
      ) : shown.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon={Package}
            title={lang(
              locale,
              'Rien ici pour le moment.',
              'لا شيء هنا حاليًا.',
              'Nothing here yet.',
            )}
          />
        </section>
      ) : tab === 'IMPORT' ? (
        [...groups.entries()].map(([key, group]) => (
          <PreorderImportGroup
            key={key}
            title={group.title}
            orders={group.orders}
            locale={locale}
          />
        ))
      ) : (
        shown.map((order) => (
          <section className="panel panel--pad preorder-card" key={order.id}>
            <div className="panel-head">
              <h2>
                <Link href={href(`/orders/${order.id}`, locale)}>#{order.id.slice(0, 8)}</Link>{' '}
                {order.deliveryContact?.recipientName ?? ''}
              </h2>
              <small>
                {tab === 'ACCEPT'
                  ? `${lang(locale, 'Répondre avant le', 'الرد قبل', 'Answer by')} ${orderDate(order.acceptanceDeadline, locale)}`
                  : `${lang(locale, 'Arrivé le', 'وصل في', 'Arrived on')} ${orderDate(order.preorderImport?.arrivedAt ?? order.createdAt, locale)}`}
              </small>
            </div>
            <ul className="preorder-items">
              {order.snapshot.items.map((item) => (
                <li key={item.offerId}>
                  {withPack(
                    withVariant(localized(item.title, locale), item.variantLabel),
                    item.packSize,
                    locale,
                  )}{' '}
                  × {item.quantity}
                </li>
              ))}
            </ul>
            <p>
              <strong>{money(order.snapshot.totalMinor, locale)}</strong>
              {tab === 'ARRIVED' && order.preorderImport && (
                <>
                  {' '}
                  · {lang(locale, 'acompte', 'عربون', 'deposit')}{' '}
                  {money(order.preorderImport.depositMinor, locale)} ·{' '}
                  <strong>
                    {money(
                      Math.max(0, order.snapshot.totalMinor - order.preorderImport.depositMinor),
                      locale,
                    )}{' '}
                    {lang(locale, 'à encaisser', 'للتحصيل', 'to collect')}
                  </strong>
                </>
              )}
            </p>
            {tab === 'ACCEPT' ? (
              <>
                <ProcessOrderForm order={order} locale={locale} />
                <Link href={href(`/orders/${order.id}`, locale)}>
                  {lang(locale, 'Refuser…', 'رفض…', 'Refuse…')}
                </Link>
              </>
            ) : (
              <Link className="button" href={href(`/orders/${order.id}`, locale)}>
                {lang(
                  locale,
                  'Envoyer comme une commande',
                  'إرسال كطلب عادي',
                  'Send like an order',
                )}
              </Link>
            )}
          </section>
        ))
      )}
    </Shell>
  );
}
