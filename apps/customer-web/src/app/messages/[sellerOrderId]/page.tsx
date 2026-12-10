import { UuidSchema } from '@atlas/contracts';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OrderChat } from '@/components/order-chat';
import { OrderError } from '@/components/order-summary';
import { SiteChrome } from '@/components/site-chrome';
import { customerToken } from '@/lib/cart-api';
import { lang, localizedHref, resolveLocale, type SearchParams } from '@/lib/i18n';
import { getOrderSupport, listOrders, OrderApiError, readThread } from '@/lib/orders-api';

/** One order's conversation with its shop (owner, 2026-12-10); opening it marks it read. */
export default async function Thread({
  params,
  searchParams,
}: {
  readonly params: Promise<{ sellerOrderId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ sellerOrderId }, query] = await Promise.all([params, searchParams]);
  if (!UuidSchema.safeParse(sellerOrderId).success) notFound();
  const locale = resolveLocale(query.lang);
  const token = await customerToken();
  const result = token
    ? await Promise.all([getOrderSupport(token, sellerOrderId), listOrders(token, 50)])
        .then(([detail, orders]) => ({ detail, orders: orders.items, error: undefined }))
        .catch((error: unknown) => ({ detail: undefined, orders: [], error }))
    : { detail: undefined, orders: [], error: new OrderApiError('auth') };
  const order = result.orders.find((o) => o.sellerOrders.some((s) => s.id === sellerOrderId));
  const shop = order?.sellerOrders.find((s) => s.id === sellerOrderId);
  if (token && result.detail) await readThread(token, result.detail.case.id).catch(() => null);
  return (
    <SiteChrome locale={locale} pathname="/messages" searchParams={query}>
      <section className="page-container order-page messages-page">
        <Link href={localizedHref('/messages', locale)}>
          ← {lang(locale, 'Messages', 'الرسائل', 'Messages')}
        </Link>
        <h1>
          {result.detail?.case.sellerName ??
            shop?.snapshot.sellerName ??
            lang(locale, 'Boutique', 'المتجر', 'Shop')}
        </h1>
        {order && (
          <p>
            <Link href={localizedHref(`/orders/${order.id}`, locale)}>
              {lang(locale, 'Commande', 'طلب', 'Order')} #{sellerOrderId.slice(0, 8).toUpperCase()}
            </Link>
          </p>
        )}
        {result.error ? (
          <OrderError error={result.error} locale={locale} path={`/messages/${sellerOrderId}`} />
        ) : !shop && !result.detail ? (
          <p>{lang(locale, 'Commande introuvable.', 'الطلب غير موجود.', 'Order not found.')}</p>
        ) : (
          <OrderChat
            detail={result.detail ?? null}
            sellerOrderId={sellerOrderId}
            shopName={result.detail?.case.sellerName ?? shop?.snapshot.sellerName ?? ''}
            locale={locale}
          />
        )}
      </section>
    </SiteChrome>
  );
}
