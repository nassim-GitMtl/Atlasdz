import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChatCircleText } from '@phosphor-icons/react/dist/ssr';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getMessages } from '@/lib/api';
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
  return (
    <Shell locale={locale} currentPath="/messages" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Messages', 'الرسائل', 'Messages')}</h1>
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
              <li key={thread.case.id} className={thread.unread ? 'is-unread' : ''}>
                <Link href={href(`/messages/${thread.case.sellerOrderId}`, locale)}>
                  <span className="thread-list__head">
                    <strong>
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
                  {thread.unread && (
                    <span className="badge badge--action">
                      {lang(locale, 'Nouveau', 'جديد', 'New')}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Shell>
  );
}
