import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChatCircleText } from '@phosphor-icons/react/dist/ssr';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getMessages, getWaitingMessages, listShopChats } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { relativeTime } from '@/lib/notification-copy';
import { accessToken } from '@/lib/session';

/** Messages (owner, 2026-12-10): conversations with customers, one per order, newest first. */
export default async function Messages({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await getMessages(token)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  // Clients who wrote before ordering (owner, 2026-12-18).
  const clients = await listShopChats(token).catch(() => null);
  // « À répondre » until answered or closed, read or not (owner, 2026-12-23).
  const waiting = await getWaitingMessages(token).catch(() => null);
  const open = new Set(waiting?.items.map((item) => item.threadId));
  const names = new Map(waiting?.items.map((item) => [item.threadId, item.name]));
  /** Who has the last word: the shop answered, it closed the conversation, or it has to answer. */
  const state = (id: string, answered: boolean, unread: boolean) => {
    if (!waiting)
      return unread ? (
        <span className="badge badge--action">{lang(locale, 'Nouveau', 'جديد', 'New')}</span>
      ) : null;
    if (open.has(id))
      return (
        <span className="badge badge--wait">
          {lang(locale, 'À répondre', 'في انتظار ردّك', 'To answer')}
        </span>
      );
    return (
      <span className="badge badge--good">
        {answered
          ? lang(locale, 'Répondu', 'تم الرد', 'Answered')
          : lang(locale, 'Réglé', 'تم الحل', 'Settled')}
      </span>
    );
  };
  return (
    <Shell locale={locale} currentPath="/messages" signedIn>
      <div className="page-heading">
        <div>
          <h1>
            {lang(locale, 'Messages', 'الرسائل', 'Messages')}{' '}
            {waiting && waiting.count > 0 && (
              <span className="badge badge--wait">
                {waiting.count} {lang(locale, 'à répondre', 'في انتظار ردّك', 'to answer')}
              </span>
            )}
          </h1>
          <p>
            {lang(
              locale,
              'Vos conversations avec les clients, une par commande. Écrivez aussi depuis une commande.',
              'محادثاتك مع الزبائن، واحدة لكل طلب. يمكنك الكتابة من صفحة الطلب أيضًا.',
              'Your conversations with customers, one per order. You can also write from an order.',
            )}
          </p>
        </div>
      </div>
      {clients && clients.items.length > 0 && (
        <section className="panel">
          <h2>
            {lang(
              locale,
              'Questions avant commande',
              'أسئلة قبل الطلب',
              'Questions before ordering',
            )}
          </h2>
          <ul className="thread-list">
            {clients.items.map((thread) => (
              <li
                key={thread.id}
                className={open.has(thread.id) || thread.unread ? 'is-unread' : ''}
              >
                <Link href={href(`/messages/clients/${thread.id}`, locale)}>
                  <span className="thread-list__head">
                    <strong>
                      {thread.client}
                      {thread.product?.title
                        ? ` · ${locale === 'ar' ? thread.product.title.ar : thread.product.title.fr}`
                        : ''}
                    </strong>
                    <time dateTime={thread.updatedAt}>
                      {relativeTime(thread.updatedAt, locale)}
                    </time>
                  </span>
                  {thread.last && (
                    <span className="thread-list__preview">
                      {thread.last.author === 'SELLER'
                        ? `${lang(locale, 'Vous', 'أنت', 'You')} : `
                        : ''}
                      {thread.last.body}
                    </span>
                  )}
                  {state(thread.id, thread.last?.author === 'SELLER', thread.unread)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!result.data ? (
        <ServiceState error={result.error} locale={locale} retryPath="/messages" />
      ) : result.data.items.length === 0 ? (
        <EmptyState
          icon={ChatCircleText}
          title={lang(locale, 'Aucune conversation.', 'لا توجد محادثات.', 'No conversations yet.')}
        />
      ) : (
        <section className="panel">
          <ul className="thread-list">
            {result.data.items.map((thread) => (
              <li
                key={thread.case.id}
                className={open.has(thread.case.id) || thread.unread ? 'is-unread' : ''}
              >
                <Link href={href(`/messages/${thread.case.sellerOrderId}`, locale)}>
                  <span className="thread-list__head">
                    <strong>
                      {names.get(thread.case.id) ? `${names.get(thread.case.id)} · ` : ''}
                      {lang(locale, 'Commande', 'طلب', 'Order')} #
                      {thread.case.sellerOrderId.slice(0, 8).toUpperCase()}
                    </strong>
                    <time dateTime={thread.last.createdAt}>
                      {relativeTime(thread.last.createdAt, locale)}
                    </time>
                  </span>
                  <span className="thread-list__preview">
                    {thread.last.attribution === 'SELLER'
                      ? `${lang(locale, 'Vous', 'أنت', 'You')} : `
                      : thread.last.attribution === 'STAFF'
                        ? 'Atlas DZ : '
                        : ''}
                    {thread.last.body}
                  </span>
                  {state(thread.case.id, thread.last.attribution !== 'CUSTOMER', thread.unread)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Shell>
  );
}
