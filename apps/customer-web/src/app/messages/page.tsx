import Link from 'next/link';
import { OrderError } from '@/components/order-summary';
import { SiteChrome } from '@/components/site-chrome';
import { customerToken } from '@/lib/cart-api';
import { lang, localizedHref, resolveLocale, type SearchParams } from '@/lib/i18n';
import { relativeTime } from '@/lib/notification-copy';
import { getMessages, OrderApiError } from '@/lib/orders-api';

/** Messages (owner, 2026-12-10): one conversation per shop order, newest first. */
export default async function Messages({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = resolveLocale(query.lang);
  const token = await customerToken();
  const result = token
    ? await getMessages(token)
        .then((data) => ({ data, error: undefined }))
        .catch((error: unknown) => ({ data: undefined, error }))
    : { data: undefined, error: new OrderApiError('auth') };
  return (
    <SiteChrome locale={locale} pathname="/messages" searchParams={query}>
      <section className="page-container order-page messages-page">
        <h1>{lang(locale, 'Messages', 'الرسائل', 'Messages')}</h1>
        <p>
          {lang(
            locale,
            'Vos conversations avec les boutiques, une par commande. Écrivez depuis une commande.',
            'محادثاتك مع المتاجر، واحدة لكل طلب. اكتب من صفحة الطلب.',
            'Your conversations with shops, one per order. Write from an order.',
          )}
        </p>
        {result.data ? (
          result.data.items.length === 0 ? (
            <p className="note-empty">
              {lang(locale, 'Aucune conversation.', 'لا توجد محادثات.', 'No conversations yet.')}{' '}
              <Link href={localizedHref('/orders', locale)}>
                {lang(locale, 'Mes commandes', 'طلباتي', 'My orders')}
              </Link>
            </p>
          ) : (
            <ul className="thread-list">
              {result.data.items.map((thread) => (
                <li key={thread.case.id} className={thread.unread ? 'is-unread' : ''}>
                  <Link href={localizedHref(`/messages/${thread.case.sellerOrderId}`, locale)}>
                    <span className="thread-list__head">
                      <strong>{thread.case.sellerName}</strong>
                      <time dateTime={thread.last.createdAt}>
                        {relativeTime(thread.last.createdAt, locale)}
                      </time>
                    </span>
                    <span className="thread-list__preview">
                      {thread.last.attribution === 'CUSTOMER'
                        ? `${lang(locale, 'Vous', 'أنت', 'You')} : `
                        : ''}
                      {thread.last.body}
                    </span>
                    <span className="thread-list__ref">
                      {lang(locale, 'Commande', 'طلب', 'Order')} #
                      {thread.case.sellerOrderId.slice(0, 8).toUpperCase()}
                      {thread.unread && (
                        <span className="note-count">{lang(locale, 'Nouveau', 'جديد', 'New')}</span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : (
          <OrderError error={result.error} locale={locale} path="/messages" />
        )}
      </section>
    </SiteChrome>
  );
}
