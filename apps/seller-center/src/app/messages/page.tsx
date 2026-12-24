import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChatCircleText } from '@phosphor-icons/react/dist/ssr';
import type { MessageThread } from '@atlas/contracts';
import { CloseMessage } from '@/components/close-message';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getMessages, getWaitingMessages, listShopChats } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { relativeTime } from '@/lib/notification-copy';
import { accessToken } from '@/lib/session';

type ShopChats = Awaited<ReturnType<typeof listShopChats>>['items'];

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
  // Closed ones leave the list and stay readable below (owner, 2026-12-24).
  const closed = new Set(waiting?.closed);
  /** Who has the last word: the shop answered, it closed the conversation, or it has to answer. */
  const settled = (id: string, answered: boolean) =>
    waiting !== null && !open.has(id) && (closed.has(id) || !answered);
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
        {settled(id, answered)
          ? lang(locale, 'Fermée', 'مغلقة', 'Closed')
          : lang(locale, 'Répondu', 'تم الرد', 'Answered')}
      </span>
    );
  };
  const chatRow = (thread: ShopChats[number]) => {
    const answered = thread.last?.author === 'SELLER';
    return (
      <li key={thread.id} className={open.has(thread.id) || thread.unread ? 'is-unread' : ''}>
        <Link href={href(`/messages/clients/${thread.id}`, locale)}>
          <span className="thread-list__head">
            <strong>
              {thread.client}
              {thread.product?.title
                ? ` · ${locale === 'ar' ? thread.product.title.ar : thread.product.title.fr}`
                : ''}
            </strong>
            <time dateTime={thread.updatedAt}>{relativeTime(thread.updatedAt, locale)}</time>
          </span>
          {thread.last && (
            <span className="thread-list__preview">
              {thread.last.author === 'SELLER' ? `${lang(locale, 'Vous', 'أنت', 'You')} : ` : ''}
              {thread.last.body}
            </span>
          )}
          {state(thread.id, thread.last?.author === 'SELLER', thread.unread)}
        </Link>
        {waiting?.closed && thread.last && !settled(thread.id, answered) && (
          <CloseMessage
            kind="SHOP"
            threadId={thread.id}
            at={thread.updatedAt}
            locale={locale}
            short
          />
        )}
      </li>
    );
  };
  const orderRow = (thread: MessageThread) => {
    const answered = thread.last.attribution !== 'CUSTOMER';
    return (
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
        {waiting?.closed && !settled(thread.case.id, answered) && (
          <CloseMessage
            kind="ORDER"
            threadId={thread.case.id}
            at={thread.last.createdAt}
            locale={locale}
            short
          />
        )}
      </li>
    );
  };
  const chats = clients?.items ?? [];
  const threads = result.data?.items ?? [];
  const chatOpen = chats.filter((c) => !settled(c.id, c.last?.author === 'SELLER'));
  const threadOpen = threads.filter((c) => !settled(c.case.id, c.last.attribution !== 'CUSTOMER'));
  const closedCount = chats.length + threads.length - chatOpen.length - threadOpen.length;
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
      {chatOpen.length > 0 && (
        <section className="panel">
          <h2>
            {lang(
              locale,
              'Questions avant commande',
              'أسئلة قبل الطلب',
              'Questions before ordering',
            )}
          </h2>
          <ul className="thread-list">{chatOpen.map(chatRow)}</ul>
        </section>
      )}
      {!result.data ? (
        <ServiceState error={result.error} locale={locale} retryPath="/messages" />
      ) : result.data.items.length === 0 ? (
        <EmptyState
          icon={ChatCircleText}
          title={lang(locale, 'Aucune conversation.', 'لا توجد محادثات.', 'No conversations yet.')}
        />
      ) : threadOpen.length > 0 ? (
        <section className="panel">
          <ul className="thread-list">{threadOpen.map(orderRow)}</ul>
        </section>
      ) : chatOpen.length === 0 ? (
        <EmptyState
          icon={ChatCircleText}
          title={lang(
            locale,
            'Tout est réglé : aucune conversation ouverte.',
            'كل شيء محلول: لا توجد محادثات مفتوحة.',
            'All settled: no open conversation.',
          )}
        />
      ) : null}
      {closedCount > 0 && (
        <details className="panel closed-threads">
          <summary>
            {lang(locale, 'Conversations fermées', 'المحادثات المغلقة', 'Closed conversations')} (
            {closedCount})
          </summary>
          <ul className="thread-list">
            {chats.filter((c) => !chatOpen.includes(c)).map(chatRow)}
            {threads.filter((c) => !threadOpen.includes(c)).map(orderRow)}
          </ul>
        </details>
      )}
    </Shell>
  );
}
